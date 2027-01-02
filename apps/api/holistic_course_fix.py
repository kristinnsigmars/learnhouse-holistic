"""holistic: one-off course fixes, run at container start when HOLISTIC_COURSE_FIX=on.
Idempotent. Prints counts only (plus whether Anna and the test learner are in their groups).
- publish every migrated lesson except the native ones (rating/review/questionnaire/assignment)
- SKJOL and AUKAEFNI chapters: release on a past date so enrolled learners can open them before the start
- make sure both courses are published
- add Anna (anna@holistic.is) to the Blodsykurstjornun cohort group until 2027-05-24
- remove the test learner (holisticbots+hi143b@...) from the cohort groups and clear its sync want
- report counts
"""
import json, os, sys
import psycopg

TAG = "HOLISTIC_FIX"
def log(*a):
    print(TAG, *a, flush=True)

url = os.environ.get("LEARNHOUSE_SQL_CONNECTION_STRING", "")
url = url.replace("postgresql+asyncpg://", "postgresql://").replace("postgresql+psycopg2://", "postgresql://").replace("postgresql+psycopg://", "postgresql://")
if not url:
    log("no database url"); sys.exit(0)

NATIVE = ("rating", "review", "questionnaire", "assignment")
TEST_EMAIL = "holisticbots+hi143b@mail.grokbot.com"
ANNA = "anna@holistic.is"

conn = psycopg.connect(url, autocommit=False)
cur = conn.cursor()

def cols(table):
    cur.execute("select column_name from information_schema.columns where table_schema='public' and table_name=%s", (table,))
    return {r[0] for r in cur.fetchall()}

try:
    for t in ("course", "chapter", "activity", "usergroup", "usergroupuser", "user", "userorganization"):
        log("columns", t, ",".join(sorted(cols(t))))

    cur.execute("select id, course_uuid, name, published, extra_metadata, drip_settings from course where extra_metadata->>'holistic_intake' in ('blodsykurstjornun-2027-01','djuphreinsun-2027-01') order by id")
    courses = cur.fetchall()
    for cid, cuuid, name, published, meta, drip in courses:
        intake = meta.get("holistic_intake")
        log("course", intake, "published_before", published, "drip", json.dumps(drip))
        if not published:
            cur.execute("update course set published = true where id = %s", (cid,))
            log("course", intake, "published now")

        cur.execute("""select coalesce(a.extra_metadata->>'holistic_kind','?') as kind,
                              coalesce((a.extra_metadata->>'holistic_native')::boolean,false) as native,
                              a.published, count(*)
                       from activity a join chapteractivity ca on ca.activity_id = a.id join chapter ch on ch.id = ca.chapter_id
                       where ch.course_id = %s group by 1,2,3 order by 1,2,3""", (cid,))
        for kind, native, pub, n in cur.fetchall():
            log("before", intake, "kind", kind, "native", native, "published", pub, "count", n)

        cur.execute("""update activity a set published = true
                       where a.course_id = %s
                         and a.extra_metadata ? 'holistic_key'
                         and not coalesce((a.extra_metadata->>'holistic_native')::boolean, false)
                         and coalesce(a.extra_metadata->>'holistic_kind','') not in ('rating', 'review', 'questionnaire', 'assignment')
                         and a.published is distinct from true""", (cid,))
        log("published lessons", intake, cur.rowcount)

        cur.execute("select id, name, extra_metadata->>'holistic_key', drip_rule from chapter where course_id = %s order by id", (cid,))
        for chid, chname, key, rule in cur.fetchall():
            log("chapter", intake, key, json.dumps(rule, ensure_ascii=False))
            if key in ("skjol", "aukaefni"):
                new = dict(rule or {})
                new.update({"mode": "date", "release_at": "2026-01-01T00:00:00+00:00"})
                cur.execute("update chapter set drip_rule = %s where id = %s", (json.dumps(new), chid))
                log("chapter opened", intake, key)

        cur.execute("""select a.published, count(*) from activity a join chapteractivity ca on ca.activity_id = a.id join chapter ch on ch.id = ca.chapter_id
                       where ch.course_id = %s group by 1 order by 1""", (cid,))
        for pub, n in cur.fetchall():
            log("after", intake, "published", pub, "count", n)

    # groups
    cur.execute("select id, name from usergroup where name in ('blodsykurstjornun-2027-01','djuphreinsun-2027-01')")
    groups = {name: gid for gid, name in cur.fetchall()}
    log("groups", json.dumps(groups))

    cur.execute('select id from "user" where lower(email) = %s', (ANNA,))
    row = cur.fetchone()
    gid = groups.get("blodsykurstjornun-2027-01")
    if row and gid:
        anna_id = row[0]
        cur.execute("select id, expires_at from usergroupuser where usergroup_id = %s and user_id = %s", (gid, anna_id))
        m = cur.fetchone()
        if m:
            log("anna already in group", "expires", m[1])
            if m[1] is not None:
                cur.execute("update usergroupuser set expires_at = %s where id = %s", ("2027-05-24T00:00:00+00:00", m[0]))
        else:
            cur.execute("select org_id from usergroup where id = %s", (gid,))
            org_id = cur.fetchone()[0]
            cur.execute("select 1 from userorganization where user_id = %s and org_id = %s", (anna_id, org_id))
            in_org = cur.fetchone() is not None
            cur.execute("""insert into usergroupuser (usergroup_id, user_id, org_id, creation_date, update_date, expires_at)
                           values (%s, %s, %s, now()::text, now()::text, %s)""", (gid, anna_id, org_id, "2027-05-24T00:00:00+00:00"))
            log("anna added to group", "in_org", in_org)
    else:
        log("anna account found", bool(row), "group found", bool(gid))

    cur.execute('select id from "user" where lower(email) = %s', (TEST_EMAIL,))
    row = cur.fetchone()
    if row:
        tid = row[0]
        cur.execute("delete from usergroupuser where user_id = %s and usergroup_id = any(%s)", (tid, list(groups.values())))
        log("test learner removed from groups", cur.rowcount)
    else:
        log("test learner classroom account found", False)
    cur.execute("select to_regclass('learn_sync.lh_user')")
    if cur.fetchone()[0]:
        cur.execute("""update learn_sync.state s set want_ends_at = null, want_source = 'staff', want_at = now(), applied_at = null, next_try_at = now()
                       from learn_sync.lh_user u where u.person = s.person and lower(u.email) = %s and s.want_ends_at is not null""", (TEST_EMAIL,))
        log("test learner sync wants cleared", cur.rowcount)

    conn.commit()
    log("committed")
    # report (read only)
    for name, gid in groups.items():
        cur.execute("""select count(*), count(*) filter (where g.expires_at is not null and g.expires_at <= now())
                       from usergroupuser g where g.usergroup_id = %s""", (gid,))
        n, expired = cur.fetchone()
        log("group members", name, n, "expired", expired)
        cur.execute("""select lower(u.email) = %s, lower(u.email) = %s, lower(u.email) like 'holisticbots%%', g.expires_at
                       from usergroupuser g join "user" u on u.id = g.user_id where g.usergroup_id = %s""", (ANNA, TEST_EMAIL, gid))
        rows = cur.fetchall()
        log("group", name, "anna_in", any(r[0] for r in rows), "test_in", any(r[1] for r in rows), "bot_accounts", sum(1 for r in rows if r[2]))
    cur.execute("select to_regclass('learn_sync.state')")
    if cur.fetchone()[0]:
        cur.execute("""select s.intake_slug, s.want_source, (s.want_ends_at is not null) as wanted, (s.applied_at is not null) as applied,
                              (u.lh_user_id is not null) as has_account, lower(u.email) like 'holisticbots%%' as bot, lower(u.email) = %s as anna, count(*)
                       from learn_sync.state s join learn_sync.lh_user u on u.person = s.person
                       group by 1,2,3,4,5,6,7 order by 1,2""", (ANNA,))
        for r in cur.fetchall():
            log("sync", *r)
    conn.commit()
    log("committed")
except Exception as e:
    conn.rollback()
    log("failed", type(e).__name__, str(e)[:300])
