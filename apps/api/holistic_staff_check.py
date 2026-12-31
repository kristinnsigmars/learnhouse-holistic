"""holistic: read-only report at start when HOLISTIC_STAFF_CHECK=on.
Prints the staff SSO allowlist, the staff email map is not here (members side),
and for each staff-looking account: role in the org, two-step login, locked.
Also prints cohort group membership counts. Changes nothing.
"""
import os, sys
import psycopg

TAG = "HOLISTIC_STAFF"
def log(*a):
    print(TAG, *a, flush=True)

url = os.environ.get("LEARNHOUSE_SQL_CONNECTION_STRING", "")
url = url.replace("postgresql+asyncpg://", "postgresql://").replace("postgresql+psycopg2://", "postgresql://").replace("postgresql+psycopg://", "postgresql://")
if not url:
    log("no database url"); sys.exit(0)

emails = [p.strip().lower() for p in os.environ.get("HOLISTIC_STAFF_SSO_EMAILS", "").split(",") if p.strip()]
log("sso secret set", len(os.environ.get("HOLISTIC_STAFF_SSO_SECRET", "")) >= 32)
log("sso allowlist", emails)

conn = psycopg.connect(url, autocommit=False)
cur = conn.cursor()
cur.execute("set transaction read only")
try:
    cur.execute("select to_regclass('public.usermfa')")
    has_mfa = cur.fetchone()[0] is not None
    log("mfa table", has_mfa)
    cur.execute("""select u.id, lower(u.email), uo.role_id, null, u.locked_until
                   from "user" u
                   left join userorganization uo on uo.user_id = u.id
                   
                   where uo.role_id in (1, 2) or lower(u.email) = any(%s) or lower(u.email) like 'anna%%'
                   order by u.id""", (emails,))
    for row in cur.fetchall():
        mfa = None
        if has_mfa:
            cur.execute("select confirmed_at is not null from usermfa where user_id = %s", (row[0],))
            m = cur.fetchone()
            mfa = bool(m and m[0])
        log("account", row[1], "role_id", row[2], "role", row[3], "locked", row[4], "two_step", mfa, "on_allowlist", row[1] in emails)
    cur.execute("""select g.id, g.name, count(gu.user_id), string_agg(lower(u.email), ',' order by lower(u.email))
                   from usergroup g left join usergroupuser gu on gu.usergroup_id = g.id
                   left join "user" u on u.id = gu.user_id
                   where g.id in (1, 2) group by g.id, g.name order by g.id""")
    for row in cur.fetchall():
        log("group", row[0], row[1], "members", row[2], row[3])
    cur.execute("""select s.intake_slug, s.want_source, (s.want_ends_at is not null), count(*)
                   from learn_sync.state s group by 1,2,3 order by 1,2""")
    for row in cur.fetchall():
        log("sync", *row)
except Exception as e:
    log("failed", type(e).__name__, str(e).splitlines()[0][:200])
finally:
    conn.rollback()
    conn.close()
