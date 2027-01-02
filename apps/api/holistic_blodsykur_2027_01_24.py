"""holistic: move the Blodsykurstjornun 2027-01 start from 17 Jan to 24 Jan 2027.
Runs at container start when HOLISTIC_BLODSYKUR_2027_01_24=on. One-off, idempotent,
and runs after holistic_course_fix.py. Prints counts and resulting dates only.
- course.drip_settings.start_date 2027-01-17 -> 2027-01-24 (every other setting kept).
  Chapter weeks are delays from that date, so they move with it.
- chapters with a fixed release date on/after 17 Jan (not SKJOL/AUKAEFNI, which were
  opened early): +7 days, only in the same transaction that moves the start date.
- usergroup blodsykurstjornun-2027-01: description 2027-01-17 -> 2027-01-24.
- usergroupuser.expires_at exactly 2027-05-17T00:00Z in that group -> 2027-05-24.
- learn_sync.state for this intake: want_ends_at exactly 2027-05-17 -> 2027-05-24,
  queued for reapplication. NULL, later or custom end dates are left alone.
- clears the Redis course caches, then reports (counts only) leftover 17 Jan mentions
  in course/chapter/activity content without rewriting it.
Djuphreinsun (djuphreinsun-2027-01) is never touched.
"""
import json
import os
import sys
from datetime import datetime, timedelta, timezone

import psycopg

TAG = "HOLISTIC_BLODSYKUR"
INTAKE = "blodsykurstjornun-2027-01"
COURSE_UUID = "course_8c556615-fa25-488f-9a2e-f897c2703fd7"
OLD_START = datetime(2027, 1, 17, tzinfo=timezone.utc)
NEW_START = datetime(2027, 1, 24, tzinfo=timezone.utc)
SHIFT = NEW_START - OLD_START
NEW_START_TEXT = "2027-01-24T00:00:00Z"
OLD_END = datetime(2027, 5, 17, tzinfo=timezone.utc)
NEW_END = datetime(2027, 5, 24, tzinfo=timezone.utc)
EARLY_KEYS = ("skjol", "aukaefni")
# Fixed chapter dates in this window count as derived from the 17 Jan start.
DERIVED_UNTIL = OLD_START + timedelta(days=365)
MENTION_REGEX = r"(17\.\s*jan(úar|\.)|2027-01-17)"


def log(*a):
    print(TAG, *a, flush=True)


def db_url() -> str:
    url = os.environ.get("LEARNHOUSE_SQL_CONNECTION_STRING", "")
    for prefix in ("postgresql+asyncpg://", "postgresql+psycopg2://", "postgresql+psycopg://"):
        url = url.replace(prefix, "postgresql://")
    return url


def parse_ts(value):
    if not value:
        return None
    try:
        ts = datetime.fromisoformat(str(value).replace("Z", "+00:00"))
    except ValueError:
        return None
    return ts if ts.tzinfo else ts.replace(tzinfo=timezone.utc)


def table_exists(cur, name: str) -> bool:
    cur.execute("select to_regclass(%s)", (name,))
    return cur.fetchone()[0] is not None


def columns(cur, schema: str, table: str) -> dict:
    cur.execute("select column_name, data_type from information_schema.columns where table_schema=%s and table_name=%s",
                (schema, table))
    return dict(cur.fetchall())


def find_course(cur):
    cur.execute("""select id, org_id, drip_settings from course
                   where course_uuid = %s and extra_metadata->>'holistic_intake' = %s for update""",
                (COURSE_UUID, INTAKE))
    return cur.fetchone()


def chapter_ids_sql() -> str:
    link = "union select chapter_id from coursechapter where course_id = %(cid)s" if HAS_COURSECHAPTER else ""
    return f"(select id from chapter where course_id = %(cid)s {link})"


def move_start(cur, cid: int, drip) -> bool:
    """Returns True when this run moved the start date (so chapter dates move too)."""
    drip = drip if isinstance(drip, dict) else {}
    start = parse_ts(drip.get("start_date"))
    if start == NEW_START:
        log("start_date already", NEW_START_TEXT)
        return False
    if start != OLD_START:
        log("start_date unexpected, not changed", drip.get("start_date"))
        return False
    new = {**drip, "start_date": NEW_START_TEXT}
    cur.execute("update course set drip_settings = %s::jsonb where id = %s", (json.dumps(new), cid))
    log("start_date moved", drip.get("start_date"), "->", NEW_START_TEXT,
        "other settings kept", sorted(k for k in new if k != "start_date"))
    return True


def shift_chapter_dates(cur, cid: int, moved: bool) -> None:
    cur.execute(f"""select id, coalesce(extra_metadata->>'holistic_key',''), drip_rule from chapter
                    where id in {chapter_ids_sql()} order by id""", {"cid": cid})
    shifted = kept_early = fixed_other = 0
    for chid, key, rule in cur.fetchall():
        rule = rule if isinstance(rule, dict) else {}
        release = parse_ts(rule.get("release_at"))
        if rule.get("mode") != "date" or release is None:
            continue
        if key in EARLY_KEYS:
            kept_early += 1
            log("chapter kept (early access)", key, rule.get("release_at"))
            continue
        if not (moved and OLD_START <= release < DERIVED_UNTIL):
            fixed_other += 1
            log("chapter fixed date kept", key or "?", rule.get("release_at"))
            continue
        new_release = (release + SHIFT).isoformat()
        cur.execute("update chapter set drip_rule = %s::jsonb where id = %s",
                    (json.dumps({**rule, "release_at": new_release}), chid))
        shifted += 1
        log("chapter fixed date moved", key or "?", rule.get("release_at"), "->", new_release)
    log("chapters shifted", shifted, "early kept", kept_early, "other fixed kept", fixed_other)


def update_group(cur):
    cur.execute("select id, description from usergroup where name = %s", (INTAKE,))
    row = cur.fetchone()
    if not row:
        log("group found", False)
        return None
    gid, desc = row
    if desc and "2027-01-17" in desc:
        cur.execute("update usergroup set description = %s where id = %s", (desc.replace("2027-01-17", "2027-01-24"), gid))
        log("group description updated", True)
    else:
        log("group description updated", False, "mentions 2027-01-24", bool(desc and "2027-01-24" in desc))
    cur.execute("update usergroupuser set expires_at = %s where usergroup_id = %s and expires_at = %s",
                (NEW_END, gid, OLD_END))
    log("group access extended to 2027-05-24", cur.rowcount)
    cur.execute("""select count(*) filter (where expires_at is null),
                          count(*) filter (where expires_at = %s),
                          count(*) filter (where expires_at = %s),
                          count(*) filter (where expires_at is not null and expires_at not in (%s, %s)),
                          count(*) filter (where expires_at is not null and expires_at <= now())
                   from usergroupuser where usergroup_id = %s""", (OLD_END, NEW_END, OLD_END, NEW_END, gid))
    log("group expiry counts null/05-17/05-24/other/expired", *cur.fetchone())
    return gid


def update_learn_sync(cur) -> None:
    if not table_exists(cur, "learn_sync.state"):
        log("learn_sync.state missing, skipped")
        return
    cols = columns(cur, "learn_sync", "state")
    if "want_ends_at" not in cols or "intake_slug" not in cols:
        log("learn_sync.state lacks want_ends_at/intake_slug, skipped")
        return
    kind = cols["want_ends_at"]
    if kind != "date" and not kind.startswith("timestamp"):
        log("learn_sync.state want_ends_at type unexpected, skipped", kind)
        return
    is_date = kind == "date"
    old, new = (OLD_END.date(), NEW_END.date()) if is_date else (OLD_END, NEW_END)
    sets = ["want_ends_at = %(new)s"]
    sets += [f"{c} = now()" for c in ("want_at", "next_try_at") if c in cols]
    sets += ["applied_at = null"] if "applied_at" in cols else []
    cur.execute(f"update learn_sync.state set {', '.join(sets)} where intake_slug = %(intake)s and want_ends_at = %(old)s",
                {"new": new, "old": old, "intake": INTAKE})
    log("sync wants moved to 2027-05-24 and queued", cur.rowcount)
    cur.execute("""select count(*) filter (where want_ends_at is null), count(*) filter (where want_ends_at = %(old)s),
                          count(*) filter (where want_ends_at = %(new)s),
                          count(*) filter (where want_ends_at is not null and want_ends_at not in (%(old)s, %(new)s))
                   from learn_sync.state where intake_slug = %(intake)s""", {"old": old, "new": new, "intake": INTAKE})
    log("sync want counts null/05-17/05-24/other", *cur.fetchone())


def clear_caches(cid: int, org_id: int, cur) -> None:
    redis_url = os.environ.get("LEARNHOUSE_REDIS_CONNECTION_STRING", "")
    if not redis_url:
        log("redis not configured, no cache to clear")
        return
    try:
        import redis
        cur.execute("select slug from organization where id = %s", (org_id,))
        row = cur.fetchone()
        r = redis.Redis.from_url(redis_url, socket_connect_timeout=2, socket_timeout=5)
        n = r.delete(f"courses_cache:meta:{COURSE_UUID}:slim", f"courses_cache:meta:{COURSE_UUID}:full")
        keys = list(r.scan_iter(match=f"courses_cache:list:{row[0]}:*", count=500)) if row else []
        n += r.delete(*keys) if keys else 0
        log("cache keys cleared", n)
    except Exception as e:
        log("cache clear failed (entries expire within 60s anyway)", type(e).__name__)


def report_mentions(cur, cid: int) -> None:
    """Counts only. Lesson content edited in the studio is never rewritten here."""
    targets = {
        "course": ("select count(*) from course c where c.id = %(cid)s and "
                   "(to_jsonb(c) - 'drip_settings')::text ~* %(re)s"),
        "chapter": (f"select count(*) from chapter c where c.id in {chapter_ids_sql()} and "
                    "(to_jsonb(c) - 'drip_rule')::text ~* %(re)s"),
        "activity": ("select count(*) from activity a where (a.course_id = %(cid)s or a.id in "
                     "(select activity_id from chapteractivity where course_id = %(cid)s)) and to_jsonb(a)::text ~* %(re)s"),
    }
    for name, sql in targets.items():
        cur.execute(sql, {"cid": cid, "re": MENTION_REGEX})
        log("content still mentioning 17 Jan", name, cur.fetchone()[0])
    if table_exists(cur, "public.assignment"):
        cur.execute("""select count(*), count(*) filter (where due_date is not null and due_date <> '')
                       from assignment where course_id = %s""", (cid,))
        log("assignments / with due date (not changed)", *cur.fetchone())


def main() -> None:
    global HAS_COURSECHAPTER
    url = db_url()
    if not url:
        log("no database url")
        return
    with psycopg.connect(url, autocommit=False) as conn, conn.cursor() as cur:
        try:
            cur.execute("set time zone 'UTC'")
            HAS_COURSECHAPTER = table_exists(cur, "public.coursechapter")
            course = find_course(cur)
            if not course:
                log("course found", False)
                conn.rollback()
                return
            cid, org_id, drip = course
            moved = move_start(cur, cid, drip)
            shift_chapter_dates(cur, cid, moved)
            update_group(cur)
            update_learn_sync(cur)
            conn.commit()
            log("committed")
            clear_caches(cid, org_id, cur)
            cur.execute("select drip_settings->>'start_date' from course where id = %s", (cid,))
            log("start_date now", cur.fetchone()[0])
            report_mentions(cur, cid)
            conn.rollback()
        except Exception as e:
            conn.rollback()
            log("failed", type(e).__name__, str(e)[:300])
            sys.exit(1)


HAS_COURSECHAPTER = False

if __name__ == "__main__":
    main()
