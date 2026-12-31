# Dropping in the Icelandic translation

The learner interface is Icelandic with English fallback. Translations live in
`apps/web/locales/holistic/is.json`. It sits in a subfolder on purpose: upstream's
tests expect every file directly in `locales/` to carry every English key, and
this one holds only customer-facing keys so the studio stays English.

## Steps

1. English strings to translate, per tier (T1 classroom, T2 account, T3 community):

       node scripts/holistic/extract-en.mjs T1      # /tmp/lh-is/T1-en.json

2. The translation is one JSON file, dotted keys (`"common.save": "Vista"`) or nested.
3. Import it (merges into `is.json`; writes nothing if any string has an error):

       node scripts/holistic/import-is.mjs path/to/translation.json [--dry-run]

   Errors: unknown or studio-only key, empty string, `{{placeholders}}` or tags that
   differ from English, a plural pair with only one of `_one`/`_other`
   (`{{count}}` may differ on plural keys, since `_one` also serves 21, 31...).
   Warnings: same as English, straight quotes, trailing space. Words that are
   meant to stay English go in `scripts/holistic/same-as-english.txt`.
4. `node scripts/holistic/check-is.mjs --tiers T1,T2` checks completeness.
5. Grammar check: `node scripts/holistic/is-to-text.mjs T1`, then run Greynir on
   `/tmp/lh-is/T1.txt`.
6. Commit `is.json` and redeploy.

`scripts/holistic/customer-keys.json` lists the keys per tier
(`node scripts/holistic/customer-keys.mjs` regenerates it).

## Branding

Learners and staff see only Holistic. The LearnHouse name, copyright, licence,
warranty statement and source link are on the public `/legal` page, linked from
the org footer and the studio sidebar. Keep that page and its links.

- Images under `apps/web/public/` keep upstream's file names, with Holistic art.
- `lib/i18n.ts` shows "LearnHouse" as "Holistic" in every translated string,
  so `en.json` is untouched. Hard-coded names are edited where they are.
- Upstream's attribution check is left as shipped, so builds report themselves
  as modified. That is expected.
