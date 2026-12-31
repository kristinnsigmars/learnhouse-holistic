/**
 * Locale-aware date and number formatting in one place, so a locale change
 * reaches every date on screen.
 *
 * Before this existed, all 12 dayjs call sites extended `relativeTime` locally
 * and none imported a `dayjs/locale/*`, so "2 hours ago" rendered in English
 * in all 22 languages.
 */

import dayjs from 'dayjs'
import isLocale from 'dayjs/locale/is'
import relativeTime from 'dayjs/plugin/relativeTime'
import { baseCode } from './direction'
import { intlLocale, parseApiDate } from './intl'

export { canonicalTag, intlLocale, parseApiDate } from './intl'

dayjs.extend(relativeTime)
// holistic: "fyrir 2 klukkustundum", without dayjs's trailing "síðan".
dayjs.locale({ ...isLocale, relativeTime: { ...isLocale.relativeTime, past: 'fyrir %s' } }, undefined, true)
// holistic: the interface is always Icelandic.
dayjs.locale('is')

/** Mirrors LOCALE_LOADERS in lib/i18n.ts. English is dayjs's built-in default. */
const DAYJS_LOCALES: Record<string, () => Promise<unknown>> = {
  ar: () => import('dayjs/locale/ar'),
  bn: () => import('dayjs/locale/bn'),
  de: () => import('dayjs/locale/de'),
  es: () => import('dayjs/locale/es'),
  fa: () => import('dayjs/locale/fa'),
  fr: () => import('dayjs/locale/fr'),
  hi: () => import('dayjs/locale/hi'),
  id: () => import('dayjs/locale/id'),
  is: () => import('dayjs/locale/is'),
  it: () => import('dayjs/locale/it'),
  ja: () => import('dayjs/locale/ja'),
  ko: () => import('dayjs/locale/ko'),
  nl: () => import('dayjs/locale/nl'),
  pl: () => import('dayjs/locale/pl'),
  pt: () => import('dayjs/locale/pt'),
  ru: () => import('dayjs/locale/ru'),
  sk: () => import('dayjs/locale/sk'),
  th: () => import('dayjs/locale/th'),
  tr: () => import('dayjs/locale/tr'),
  uk: () => import('dayjs/locale/uk'),
  vi: () => import('dayjs/locale/vi'),
  zh: () => import('dayjs/locale/zh'),
}

/**
 * Load and activate the dayjs locale. Called from lib/i18n.ts on startup and on
 * every language change, so `dayjs.locale` is set before anything renders.
 */
export async function loadDateLocale(lng?: string): Promise<void> {
  const code = baseCode(lng)
  if (code === 'en') {
    dayjs.locale('en')
    return
  }
  const loader = DAYJS_LOCALES[code]
  if (!loader) return
  try {
    await loader()
    dayjs.locale(code)
  } catch (e) {
    console.warn(`Failed to load date locale: ${lng}`, e)
  }
}

// holistic: Chrome ships no Icelandic Intl data and falls back to English, so
// `is` is formatted by hand everywhere, which also keeps server and browser alike.
const IS_MONTHS = [
  'janúar', 'febrúar', 'mars', 'apríl', 'maí', 'júní',
  'júlí', 'ágúst', 'september', 'október', 'nóvember', 'desember',
]
const IS_MONTHS_SHORT = [
  'jan.', 'feb.', 'mar.', 'apr.', 'maí', 'jún.',
  'júl.', 'ágú.', 'sep.', 'okt.', 'nóv.', 'des.',
]
const IS_WEEKDAYS = [
  'sunnudagur', 'mánudagur', 'þriðjudagur', 'miðvikudagur',
  'fimmtudagur', 'föstudagur', 'laugardagur',
]
const IS_WEEKDAYS_SHORT = ['sun.', 'mán.', 'þri.', 'mið.', 'fim.', 'fös.', 'lau.']

const IS_DATE_STYLES: Record<string, Intl.DateTimeFormatOptions> = {
  full: { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' },
  long: { day: 'numeric', month: 'long', year: 'numeric' },
  medium: { day: 'numeric', month: 'short', year: 'numeric' },
  short: { day: 'numeric', month: 'numeric', year: 'numeric' },
}

const pad2 = (n: number) => String(n).padStart(2, '0')

/** Calendar fields in the visitor's zone, or in `timeZone` when one is given. */
function dateParts(date: Date, timeZone?: string) {
  if (!timeZone) {
    return {
      year: date.getFullYear(),
      month: date.getMonth(),
      day: date.getDate(),
      weekday: date.getDay(),
      hour: date.getHours(),
      minute: date.getMinutes(),
      second: date.getSeconds(),
    }
  }
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    calendar: 'gregory',
    hourCycle: 'h23',
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
    hour: 'numeric',
    minute: 'numeric',
    second: 'numeric',
  }).formatToParts(date)
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value)
  const year = get('year')
  const month = get('month') - 1
  const day = get('day')
  return {
    year,
    month,
    day,
    weekday: new Date(Date.UTC(year, month, day)).getUTCDay(),
    hour: get('hour'),
    minute: get('minute'),
    second: get('second'),
  }
}

type DateParts = ReturnType<typeof dateParts>

function icelandicDay(p: DateParts, o: Intl.DateTimeFormatOptions): string {
  const day = o.day === '2-digit' ? pad2(p.day) : o.day && String(p.day)
  const year = o.year === '2-digit' ? pad2(p.year % 100) : o.year && String(p.year)
  if (o.month === 'long' || o.month === 'short' || o.month === 'narrow') {
    const name =
      o.month === 'long' ? IS_MONTHS[p.month]
      : o.month === 'short' ? IS_MONTHS_SHORT[p.month]
      : IS_MONTHS[p.month].charAt(0).toUpperCase()
    return [day && `${day}.`, name, year].filter(Boolean).join(' ')
  }
  if (!o.month) return [day, year].filter(Boolean).join(' ')
  const month = o.month === '2-digit' ? pad2(p.month + 1) : String(p.month + 1)
  if (day) return `${day}.${month}.${year || ''}`
  return year ? `${month}. ${year}` : month
}

function icelandicDate(date: Date, options: Intl.DateTimeFormatOptions): string {
  if (Number.isNaN(date.getTime())) return 'Invalid Date'
  const { dateStyle, timeStyle, timeZone } = options
  const fields = dateStyle ? IS_DATE_STYLES[dateStyle] : options
  const p = dateParts(date, timeZone)
  const hasTime = Boolean(timeStyle || options.hour || options.minute)
  const bare = !hasTime && !fields.weekday && !fields.day && !fields.month && !fields.year

  const weekday =
    fields.weekday &&
    (fields.weekday === 'long' ? IS_WEEKDAYS : IS_WEEKDAYS_SHORT)[p.weekday]
  const day = icelandicDay(p, bare ? IS_DATE_STYLES.short : fields)
  const dayText = [weekday, day].filter(Boolean).join(', ')
  if (!hasTime) return dayText

  const seconds = timeStyle ? timeStyle !== 'short' : Boolean(options.second)
  const minutes = Boolean(timeStyle || options.minute)
  const time = [p.hour, ...(minutes ? [p.minute] : []), ...(seconds ? [p.second] : [])]
    .map(pad2)
    .join(':')
  if (!dayText) return time
  return `${dayText}${fields.month === 'long' ? ' kl. ' : ', '}${time}`
}

/** Icelandic separators are the German ones, which every browser ships. */
function numberLocale(lng?: string, options?: Intl.NumberFormatOptions): string {
  const plain = !options?.notation && ['decimal', 'percent', undefined].includes(options?.style)
  return baseCode(lng) === 'is' && plain ? 'de-DE' : intlLocale(lng)
}

/**
 * Absolute date. Goes through Intl rather than dayjs on purpose: dayjs's `ar`
 * locale emits Arabic-Indic digits in its date formats, which is exactly what
 * intlLocale() is there to avoid.
 */
export function formatDate(
  value: string | number | Date,
  lng?: string,
  options?: Intl.DateTimeFormatOptions
): string {
  const merged: Intl.DateTimeFormatOptions = {
    dateStyle: 'medium',
    calendar: 'gregory',
    ...options,
  }
  if (baseCode(lng) === 'is') return icelandicDate(parseApiDate(value), merged)
  return new Intl.DateTimeFormat(intlLocale(lng), merged).format(parseApiDate(value))
}

export function formatDateTime(
  value: string | number | Date,
  lng?: string,
  options?: Intl.DateTimeFormatOptions
): string {
  return formatDate(value, lng, { dateStyle: 'medium', timeStyle: 'short', ...options })
}

/** "2 hours ago". Words, not digits, which is why dayjs is fine here. */
export function formatRelative(value: string | number | Date, lng?: string): string {
  return dayjs(parseApiDate(value)).locale(baseCode(lng)).fromNow()
}

export function formatNumber(
  value: number,
  lng?: string,
  options?: Intl.NumberFormatOptions
): string {
  return new Intl.NumberFormat(numberLocale(lng, options), options).format(value)
}

export function formatCurrency(
  value: number,
  currency: string,
  lng?: string,
  options?: Intl.NumberFormatOptions
): string {
  return new Intl.NumberFormat(intlLocale(lng), {
    style: 'currency',
    currency,
    ...options,
  }).format(value)
}

export function formatPercent(
  value: number,
  lng?: string,
  options?: Intl.NumberFormatOptions
): string {
  const merged: Intl.NumberFormatOptions = {
    style: 'percent',
    maximumFractionDigits: 0,
    ...options,
  }
  const text = new Intl.NumberFormat(numberLocale(lng, merged), merged).format(value)
  // German puts a space before "%", Icelandic doesn't.
  return baseCode(lng) === 'is' ? text.replace(/\s%/, '%') : text
}
