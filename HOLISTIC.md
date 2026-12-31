# Holistic's LearnHouse

Source for the service running at https://namskeid.holistic.is, offered under AGPL-3.0.
A fork of [LearnHouse](https://github.com/learnhouse/learnhouse) release 2.0.1
(commit `04969d46`). `LICENSE` and `NOTICE` are unchanged.

## Patches (one commit each)

| Patch | What |
|---|---|
| P1 | Icelandic for learners (bundled and forced, English fallback); the studio stays English |
| P2 | Learners are sent to Mínar síður instead of LearnHouse's login, sign-up, password and security pages |
| P3 | Source link (AGPL) in the footer |
| P4 | Bunny Stream embeds are trusted and get player permissions |
| P5 | No `localhost` CORS origins outside development mode |
| P6 | Translation tooling in `scripts/holistic/` |
| P7 | `railway.json` and this file |
| P8 | One-click staff sign-in from the Mínar síður admin (`/api/v1/holistic/staff-sso`) |

## Staff sign-in

- https://namskeid.holistic.is/login?staff=1
- https://namskeid.holistic.is/account/security?staff=1

## One-click staff sign-in (P8)

The members app sends staff to `/api/v1/holistic/staff-sso?t=<token>` with a 60-second,
single-use token signed with the shared secret. Only allowlisted addresses that are Admin
or Maintainer of the default organization get a session; two-step login still applies.
API tokens still cannot sign staff in.

## Settings added by the fork

`HOLISTIC_LOGIN_REDIRECT_URL`: where learners without a session are sent from
`/login`, `/signup` and `/forgot`. Unset means upstream behaviour.

`HOLISTIC_STAFF_SSO_SECRET` (32+ characters, the same value as in the members app) and
`HOLISTIC_STAFF_SSO_EMAILS` (comma list): both needed for P8, otherwise the route answers 404.

## Rebuild

    docker build --build-arg LEARNHOUSE_PUBLIC=true -t learnhouse-holistic:dev .

Web checks: `cd apps/web && bun install --frozen-lockfile && bun run build && bun run test`.

## Upgrading

Take the new upstream tag and cherry-pick P1 to P8. Then run
`node scripts/holistic/customer-keys.mjs` and `node scripts/holistic/check-is.mjs --tiers T1,T2`
to find new and removed strings. Translations: see `docs/holistic.md`.

This fork shows no "Made with LearnHouse" badge and has removed the script that
re-added it (`scripts/attribution-guard.js`). The notices are on `/legal`; keep it.
Upstream's `NOTICE` and `apps/web/AGENTS.md` say the badge should stay: that is the
owner's call to confirm with LearnHouse. Leave `scripts/attribution.js` and its lock
file as they are, so builds keep reporting themselves as modified.
