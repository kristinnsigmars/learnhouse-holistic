'use client'

import i18n from 'i18next';
import { initReactI18next, setI18n } from 'react-i18next';
// English is split in two at build time (scripts/split-en-locale.js, run from
// next.config.js): the strings public and learner pages can render ship with
// every page, the admin-only ones load when the dashboard, editor or
// backoffice opens (loadAdminStrings below).
import enCore from '../locales/generated/en.core.json';
import isStrings from '../locales/holistic/is.json';
import { EDITION_LOCALES } from '@ee/locales';
import { loadDateLocale } from './format';

// holistic: no lazily loaded languages. Icelandic is bundled (see `resources`).
const LOCALE_LOADERS: Record<string, () => Promise<{ default: any }>> = {};

// The server keeps every English string: it renders the admin areas too, and
// nothing it loads reaches the browser. Next compiles `typeof window` to a
// constant per bundle, so this require is dropped from client code.
const enStrings: Record<string, unknown> =
  typeof window === 'undefined'
    ? require('../locales/generated/en.full.json')
    : enCore

// holistic: Icelandic is bundled and forced; English stays as the fallback
// for every key is.json does not carry (the studio's strings).
const resources = {
  en: { common: enStrings },
  is: { common: isStrings as Record<string, unknown> },
};

// holistic: server and browser both start in Icelandic, so the queue below only
// matters for the admin strings. Upstream's note: the server renders English. If a locale bundle lands before React hydrates, the first
// client render is in that language and hydration fails (React #418), which
// throws away the server HTML. So bundles that arrive before hydration wait
// here until I18nProvider has mounted (markHydrated) and the browser is idle:
// Suspense boundaries hydrate in later tasks than the root, and idle time is
// the first point where all of that work is done.
let hydrated = typeof window === 'undefined'
let releaseScheduled = false
let pendingBundles: Array<() => void> = []

function releasePendingBundles() {
  hydrated = true
  const run = pendingBundles
  pendingBundles = []
  run.forEach((add) => add())
}

export function markHydrated() {
  if (hydrated || releaseScheduled) return
  releaseScheduled = true
  const idle = (window as any).requestIdleCallback as
    | ((cb: () => void, opts?: { timeout: number }) => number)
    | undefined
  if (idle) idle(releasePendingBundles, { timeout: 1500 })
  else window.setTimeout(releasePendingBundles, 300)
}

// Every bundle goes through here, so none can land mid-hydration.
function queueBundle(code: string, data: Record<string, unknown>, onAdded?: () => void) {
  const add = () => i18n.addResourceBundle(code, 'common', data, true, true) && onAdded?.();
  if (hydrated) add();
  else pendingBundles.push(add);
}

async function loadLocale(lng: string) {
  const code = lng.split('-')[0]
  if (code === 'en' || !LOCALE_LOADERS[code]) return;
  if (i18n.hasResourceBundle(code, 'common')) return;

  try {
    const [mod, edition] = await Promise.all([
      LOCALE_LOADERS[code](),
      // The edition's own strings are an extra: without them the rest still loads.
      EDITION_LOCALES[code]?.().catch((e) => {
        console.warn(`Failed to load edition strings: ${lng}`, e);
        return null;
      }),
    ]);
    queueBundle(code, mod.default);
    if (edition) queueBundle(code, edition.default);
  } catch (e) {
    console.warn(`Failed to load locale: ${lng}`, e);
  }
}

// ---------------------------------------------------------------------------
// Admin-only English strings
// ---------------------------------------------------------------------------
// A promise React's use() can read without suspending: the server already
// holds every string, and so does the browser once the admin file is in.
type Thenable = Promise<void> & { status?: 'fulfilled'; value?: undefined }
function fulfilled(): Thenable {
  const p = Promise.resolve() as Thenable
  p.status = 'fulfilled'
  p.value = undefined
  return p
}

let adminStrings: Thenable | null = typeof window === 'undefined' ? fulfilled() : null
let adminStringsLoaded = typeof window === 'undefined'

/**
 * Load the admin-only English strings. Returns the same promise on every call,
 * so AdminStrings can hand it to use(). Never rejects: if the file can't be
 * fetched the admin areas still render (with keys for the missing labels) and
 * the next call tries again.
 */
export function loadAdminStrings(): Promise<void> {
  if (adminStrings) return adminStrings
  const pending: Thenable = import('../locales/generated/en.admin.json')
    .then(
      (mod) =>
        new Promise<void>((resolve) =>
          queueBundle('en', mod.default as Record<string, unknown>, () => {
            adminStringsLoaded = true
            pending.status = 'fulfilled'
            pending.value = undefined
            resolve()
          }),
        ),
    )
    .catch((e) => {
      console.warn('Failed to load admin strings', e)
      adminStrings = null
    })
  adminStrings = pending
  return pending
}

export function adminStringsReady(): boolean {
  return adminStringsLoaded
}

i18n
  .use(initReactI18next)
  // holistic: the product shows as Holistic in every string, English included.
  .use({
    type: 'postProcessor',
    name: 'holisticBrand',
    process: (value: unknown) =>
      typeof value === 'string' ? value.replaceAll('LearnHouse', 'Holistic') : value,
  } as any)
  .init({
    resources,
    lng: 'is',
    postProcess: ['holisticBrand'],
    fallbackLng: 'en',
    ns: ['common'],
    defaultNS: 'common',
    interpolation: {
      escapeValue: false, // react already safes from xss
    },
    // A key the browser doesn't have may be an admin-only string rendered
    // outside the admin areas. Fetch the admin file (the consumer re-renders
    // when it lands, via bindI18nStore) and answer exactly as i18next would
    // otherwise: the default value, or the key.
    parseMissingKeyHandler: (key: string, defaultValue?: unknown) => {
      if (!adminStringsLoaded) void loadAdminStrings()
      return (defaultValue ?? key) as string
    },
    react: {
      useSuspense: false,
      // Non-English bundles arrive after the first render (see loadLocale).
      // Adding a bundle doesn't change the language, so without this the `t`
      // from useTranslation keeps its identity and anything memoized on it
      // (useMemo(..., [t])) stays in English until a full reload. Re-rendering
      // on the store's 'added' event hands every consumer a fresh `t`.
      bindI18nStore: 'added',
    }
  });

// The `is` strings are already bundled, so this resolves at once; only the date
// locale is loaded. Exported for callers that need both in place before acting.
export const initialLocaleReady = Promise.all([
  loadLocale(i18n.language.split('-')[0]),
  loadDateLocale(i18n.language),
]).then(() => undefined);

/** Every UI language the app ships. holistic: Icelandic only. */
export const SUPPORTED_LANGUAGES = ['is']

/** holistic: the language is fixed. Kept so callers (pickers, OrgLanguageSync) need no change. */
export async function changeLanguage(_lng: string) {
  return Promise.resolve()
}

/**
 * holistic: the studio (dash, editor, backoffice) stays English. A clone shares
 * the resource store, so loadAdminStrings() feeds it too.
 */
export const adminI18n = i18n.cloneInstance({ lng: 'en' })
// Keep react-i18next's global instance on the learner one, whatever cloning
// does, or every learner page would turn English.
setI18n(i18n)

export default i18n;
