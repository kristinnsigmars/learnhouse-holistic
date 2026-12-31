"""holistic: one-click staff sign-in from the Mínar síður admin dashboard.

The members app signs a 60-second, single-use HS256 token with a secret shared
with this service and sends the staff member's browser here. API tokens cannot
mint sessions for Admin or Maintainer accounts (on purpose, see
``services/admin/admin.py``), so this is its own narrow door: it only works for
addresses on an explicit allowlist that are also Admin or Maintainer of the
default organization. Off (404) unless both settings are present.

The token travels in the query string, so it is redacted from access logs here
and in ``docker/nginx.conf``. Neither it nor the reason for a refusal is ever
put in a response.
"""

import logging
import os
import re
import time
from typing import Optional

import jwt
from fastapi import APIRouter, Depends, HTTPException, Request, Response
from sqlalchemy import func
from sqlmodel import select
from sqlmodel.ext.asyncio.session import AsyncSession

from src.core.events.database import get_db_session
from src.core.redis import get_redis_client
from src.db.organizations import Organization
from src.db.user_audit_events import UserAuditEventType
from src.db.user_organizations import UserOrganization
from src.db.users import User
from src.routers.auth import is_request_secure, set_auth_cookies
from src.security.rbac.constants import ADMIN_ROLE_ID, MAINTAINER_ROLE_ID
from src.services.audit.audit import record_audit_event
from src.services.auth.session import issue_session_or_challenge
from src.services.orgs.auth_policy import enforce_login_auth_method
from src.services.security.account_lockout import update_login_info
from src.services.security.rate_limiting import check_rate_limit, get_client_ip
from src.security.session_context import AUTH_METHOD_MAGIC_LOGIN

logger = logging.getLogger("learnhouse.auth.holistic_staff_sso")

router = APIRouter()

SECRET_ENV = "HOLISTIC_STAFF_SSO_SECRET"
EMAILS_ENV = "HOLISTIC_STAFF_SSO_EMAILS"
ISSUER = "holistic-members"
AUDIENCE = "learnhouse-staff-sso"
MIN_SECRET_LENGTH = 32
MAX_LIFETIME_SECONDS = 60
LEEWAY_SECONDS = 5
# Longer than any accepted token can live, so a spent id is remembered until
# the token itself has expired.
USED_JTI_TTL_SECONDS = 120
MAX_TOKEN_LENGTH = 2048
RATE_LIMIT_ATTEMPTS = 20
RATE_LIMIT_WINDOW_SECONDS = 300

STUDIO_PATH = "/dash"
STAFF_LOGIN_PATH = "/login?staff=1"
FAILED_PATH = "/login?staff=1&sso=failed"


class _Refused(Exception):
    """A sign-in that is turned away; the message is for the log only."""


class RedactStaffSsoToken(logging.Filter):
    """Strips the query string of this route from uvicorn's access log."""

    _query = re.compile(r"(/holistic/staff-sso)\?\S*")

    def filter(self, record: logging.LogRecord) -> bool:
        if isinstance(record.args, tuple):
            record.args = tuple(
                self._query.sub(r"\1", arg) if isinstance(arg, str) else arg
                for arg in record.args
            )
        return True


logging.getLogger("uvicorn.access").addFilter(RedactStaffSsoToken())


def _settings() -> Optional[tuple[str, frozenset[str]]]:
    secret = os.environ.get(SECRET_ENV, "")
    emails = frozenset(
        part.strip().lower()
        for part in os.environ.get(EMAILS_ENV, "").split(",")
        if part.strip()
    )
    if len(secret) < MIN_SECRET_LENGTH or not emails:
        return None
    return secret, emails


def _verify_token(token: str, secret: str) -> dict:
    try:
        claims = jwt.decode(
            token,
            secret,
            algorithms=["HS256"],
            audience=AUDIENCE,
            issuer=ISSUER,
            leeway=LEEWAY_SECONDS,
            options={"require": ["iss", "aud", "sub", "iat", "exp", "jti"]},
        )
    except jwt.PyJWTError as error:
        raise _Refused(f"token rejected ({type(error).__name__})") from None
    iat, exp = claims["iat"], claims["exp"]
    if not isinstance(iat, int) or not isinstance(exp, int):
        raise _Refused("token times are not integers")
    if exp - iat > MAX_LIFETIME_SECONDS:
        raise _Refused("token lives too long")
    if iat > time.time() + LEEWAY_SECONDS:
        raise _Refused("token issued in the future")
    if not isinstance(claims["jti"], str) or not claims["jti"]:
        raise _Refused("token has no id")
    return claims


def _spend(jti: str) -> None:
    """Mark a token id as used. Without Redis there is no single use, so refuse."""
    redis_client = get_redis_client()
    if redis_client is None:
        raise _Refused("redis unavailable")
    try:
        first_use = redis_client.set(
            f"holistic_staff_sso:jti:{jti}", "1", nx=True, ex=USED_JTI_TTL_SECONDS
        )
    except Exception as error:
        raise _Refused(f"redis failed ({type(error).__name__})") from None
    if not first_use:
        raise _Refused("token already used")


def _check_rate(request: Request) -> None:
    try:
        allowed, _, _ = check_rate_limit(
            f"holistic_staff_sso:{get_client_ip(request)}",
            RATE_LIMIT_ATTEMPTS,
            RATE_LIMIT_WINDOW_SECONDS,
        )
    except Exception as error:
        raise _Refused(f"rate limit unavailable ({type(error).__name__})") from None
    if not allowed:
        raise _Refused("rate limited")


async def _staff_member(db_session: AsyncSession, email: str) -> tuple[User, int]:
    """The allowlisted account and the default org it administers."""
    user = (
        await db_session.execute(select(User).where(func.lower(User.email) == email))
    ).scalars().first()
    if user is None:
        raise _Refused("no such user")
    if user.is_backoffice_staff:
        raise _Refused("backoffice account")

    org = (
        await db_session.execute(select(Organization).where(Organization.slug == "default"))
    ).scalars().first()
    if org is None:
        org = (
            await db_session.execute(select(Organization).order_by(Organization.id).limit(1))
        ).scalars().first()
    if org is None:
        raise _Refused("no organization")

    membership = (
        await db_session.execute(
            select(UserOrganization).where(
                UserOrganization.user_id == user.id,
                UserOrganization.org_id == org.id,
            )
        )
    ).scalars().first()
    if membership is None or membership.role_id not in {ADMIN_ROLE_ID, MAINTAINER_ROLE_ID}:
        raise _Refused("not an admin or maintainer")
    return user, org.id


def _page(target: str, label: str) -> Response:
    """A same-origin hop. The visitor arrives from another site, so a redirect
    could leave the new cookies behind; a page of our own navigating on does not."""
    href = target.replace("&", "&amp;")
    html = (
        '<!doctype html><html lang="en"><head><meta charset="utf-8">'
        '<meta name="viewport" content="width=device-width, initial-scale=1">'
        '<meta name="robots" content="noindex">'
        '<meta name="referrer" content="no-referrer">'
        f'<meta http-equiv="refresh" content="0; url={href}">'
        "<title>Studio sign-in</title></head>"
        f'<body><p><a href="{href}">{label}</a></p></body></html>'
    )
    return Response(
        content=html,
        media_type="text/html; charset=utf-8",
        headers={"Cache-Control": "no-store", "Referrer-Policy": "no-referrer"},
    )


@router.get("/staff-sso", include_in_schema=False)
async def staff_sso(
    request: Request,
    t: str = "",
    db_session: AsyncSession = Depends(get_db_session),
) -> Response:
    settings = _settings()
    if settings is None:
        raise HTTPException(status_code=404, detail="Not Found")
    secret, allowed_emails = settings

    try:
        _check_rate(request)
        if not t or len(t) > MAX_TOKEN_LENGTH:
            raise _Refused("no token")
        claims = _verify_token(t, secret)
        _spend(claims["jti"])
        email = str(claims["sub"]).strip().lower()
        if email not in allowed_emails:
            raise _Refused("address not on the allowlist")
        user, org_id = await _staff_member(db_session, email)
        try:
            await enforce_login_auth_method(db_session, org_id, AUTH_METHOD_MAGIC_LOGIN)
        except HTTPException:
            raise _Refused("sign-in method not allowed by the organization") from None
    except _Refused as refusal:
        logger.warning("staff sign-in refused: %s", refusal)
        return _page(FAILED_PATH, "Go to staff sign-in")

    user_id = user.id
    await update_login_info(user, get_client_ip(request), db_session)
    await record_audit_event(
        event_type=UserAuditEventType.LOGIN,
        user_id=user_id,
        org_id=org_id,
        ip=get_client_ip(request),
        user_agent=request.headers.get("user-agent"),
        metadata={"method": "holistic_staff_sso"},
    )
    await db_session.refresh(user)
    issue = await issue_session_or_challenge(
        db_session, user, amr=AUTH_METHOD_MAGIC_LOGIN, org_id=org_id
    )
    if issue.mfa_required:
        logger.info("staff sign-in needs a second factor: user %s", user_id)
        return _page(STAFF_LOGIN_PATH, "Sign in with your second factor")

    response = _page(STUDIO_PATH, "Open the studio")
    set_auth_cookies(response, issue.access_token, issue.refresh_token, request)
    # The readable marker the web client looks for before restoring a session
    # (apps/web/lib/auth/sessionMarker.ts).
    response.set_cookie(
        key="LH_session",
        value="1",
        secure=is_request_secure(request),
        samesite="lax",
        max_age=30 * 24 * 60 * 60,
    )
    logger.info("staff sign-in succeeded: user %s", user_id)
    return response
