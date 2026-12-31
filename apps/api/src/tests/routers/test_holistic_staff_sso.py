"""holistic: staff sign-in from the Mínar síður admin."""

import logging
import time
import uuid
from datetime import datetime
from unittest.mock import AsyncMock, patch

import jwt
import pytest
from fastapi import FastAPI
from httpx import ASGITransport, AsyncClient

from src.core.events.database import get_db_session
from src.db.user_mfa import UserMFA
from src.db.users import User
from src.routers import holistic_staff_sso as sso
from src.security.auth import decode_jwt
from src.security.session_context import AMR_CLAIM, SORG_CLAIM
from src.services.auth.mfa import encrypt_secret, generate_totp_secret

SECRET = "test-only-shared-secret-0123456789abcdef"
URL = "/api/v1/holistic/staff-sso"
FAILED = "/login?staff=1&amp;sso=failed"


class FakeRedis:
    def __init__(self):
        self.keys = {}

    def set(self, key, value, nx=False, ex=None):
        if nx and key in self.keys:
            return None
        self.keys[key] = (value, ex)
        return True


@pytest.fixture
def redis_store():
    return FakeRedis()


@pytest.fixture(autouse=True)
def environment(monkeypatch, redis_store):
    monkeypatch.setenv(sso.SECRET_ENV, SECRET)
    monkeypatch.setenv(sso.EMAILS_ENV, "Admin@Test.com, user@test.com")
    monkeypatch.setattr(sso, "get_redis_client", lambda: redis_store)
    monkeypatch.setattr(sso, "check_rate_limit", lambda *a, **k: (True, 1, 300))
    with patch.object(sso, "record_audit_event", new_callable=AsyncMock):
        yield


@pytest.fixture
async def client(db):
    app = FastAPI()
    app.include_router(sso.router, prefix="/api/v1/holistic")
    app.dependency_overrides[get_db_session] = lambda: db
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as c:
        yield c


def _token(secret=SECRET, **overrides):
    now = int(time.time())
    claims = {
        "iss": "holistic-members",
        "aud": "learnhouse-staff-sso",
        "sub": "admin@test.com",
        "iat": now,
        "exp": now + 60,
        "jti": uuid.uuid4().hex,
    }
    claims.update(overrides)
    return jwt.encode({k: v for k, v in claims.items() if v is not None}, secret, algorithm="HS256")


def _assert_refused(response):
    assert response.status_code == 200
    assert FAILED in response.text
    assert "set-cookie" not in response.headers


async def test_valid_token_signs_the_admin_in(client, admin_user, org):
    token = _token()
    response = await client.get(URL, params={"t": token})

    assert response.status_code == 200
    assert 'content="0; url=/dash"' in response.text
    assert "Open the studio" in response.text
    assert token not in response.text
    assert response.headers["cache-control"] == "no-store"
    assert response.headers["referrer-policy"] == "no-referrer"
    assert {"LH_access", "LH_refresh", "LH_session"} <= set(response.cookies.keys())
    claims = decode_jwt(response.cookies["LH_access"])
    assert claims["sub"] == admin_user.email
    assert claims[AMR_CLAIM] == "magic_login"
    assert claims[SORG_CLAIM] == org.id


async def test_token_works_once(client, admin_user):
    token = _token()
    assert "url=/dash" in (await client.get(URL, params={"t": token})).text
    client.cookies.clear()
    _assert_refused(await client.get(URL, params={"t": token}))


@pytest.mark.parametrize(
    "overrides",
    [
        {"iat": int(time.time()) - 300, "exp": int(time.time()) - 240},
        {"exp": int(time.time()) + 3600},
        {"iat": int(time.time()) + 120, "exp": int(time.time()) + 180},
        {"aud": "something-else"},
        {"iss": "someone-else"},
        {"secret": "another-secret-another-secret-another"},
        {"jti": None},
        {"exp": None},
        {"sub": "stranger@test.com"},
    ],
    ids=[
        "expired", "too-long-lived", "from-the-future", "audience", "issuer",
        "signature", "no-jti", "no-exp", "not-allowlisted",
    ],
)
async def test_bad_tokens_are_refused(client, admin_user, overrides):
    claims = dict(overrides)
    secret = claims.pop("secret", SECRET)
    _assert_refused(await client.get(URL, params={"t": _token(secret, **claims)}))


async def test_missing_or_garbage_token_is_refused(client, admin_user):
    _assert_refused(await client.get(URL))
    _assert_refused(await client.get(URL, params={"t": "not-a-token"}))


async def test_allowlisted_learner_is_refused(client, admin_user, regular_user):
    _assert_refused(await client.get(URL, params={"t": _token(sub="user@test.com")}))


async def test_allowlisted_unknown_user_is_refused(client, org):
    _assert_refused(await client.get(URL, params={"t": _token()}))


async def test_backoffice_account_is_refused(client, db, admin_user):
    row = await db.get(User, admin_user.id)
    row.is_backoffice_staff = True
    await db.commit()
    _assert_refused(await client.get(URL, params={"t": _token()}))


async def test_no_redis_means_no_sign_in(client, admin_user, monkeypatch):
    monkeypatch.setattr(sso, "get_redis_client", lambda: None)
    _assert_refused(await client.get(URL, params={"t": _token()}))


async def test_rate_limited(client, admin_user, monkeypatch):
    monkeypatch.setattr(sso, "check_rate_limit", lambda *a, **k: (False, 21, 300))
    _assert_refused(await client.get(URL, params={"t": _token()}))


async def test_second_factor_is_not_skipped(client, db, admin_user):
    now = str(datetime.now())
    db.add(
        UserMFA(
            user_id=admin_user.id,
            secret_encrypted=encrypt_secret(generate_totp_secret()),
            confirmed_at=now,
            creation_date=now,
            update_date=now,
        )
    )
    await db.commit()

    response = await client.get(URL, params={"t": _token()})

    assert 'content="0; url=/login?staff=1"' in response.text
    assert "set-cookie" not in response.headers


@pytest.mark.parametrize(
    "name,value",
    [
        (sso.SECRET_ENV, None),
        (sso.SECRET_ENV, "too-short"),
        (sso.EMAILS_ENV, None),
        (sso.EMAILS_ENV, " , "),
    ],
)
async def test_disabled_without_settings(client, admin_user, monkeypatch, name, value):
    if value is None:
        monkeypatch.delenv(name)
    else:
        monkeypatch.setenv(name, value)
    response = await client.get(URL, params={"t": _token()})
    assert response.status_code == 404


def test_access_log_drops_the_token():
    record = logging.LogRecord(
        "uvicorn.access", logging.INFO, "", 0, '%s - "%s %s HTTP/%s" %d',
        ("10.0.0.1:1", "GET", "/api/v1/holistic/staff-sso?t=abc.def.ghi", "1.1", 200), None,
    )
    assert sso.RedactStaffSsoToken().filter(record) is True
    assert "abc.def.ghi" not in record.getMessage()
    assert "/api/v1/holistic/staff-sso" in record.getMessage()


def test_route_is_registered():
    from src.router import v1_router

    assert str(v1_router.url_path_for("staff_sso")) == URL
