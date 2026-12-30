// What a valid is.json looks like. `errors` break the interface; `warnings`
// are style points for a person to look at.

const PLURAL = /_(zero|one|two|few|many|other)$/

const tokens = (text, keepCount) => [
  ...(text.match(/\{\{[^}]*\}\}|<\/?[A-Za-z0-9]+\s*\/?>/g) ?? []),
].filter((t) => keepCount || t !== '{{count}}').sort().join(' ')

function structureError(key, value, en, allowed) {
  if (!(key in en)) return 'not a key in en.json'
  if (!allowed.has(key)) return 'not a customer key (studio strings stay English)'
  if (typeof value !== 'string' || !value.trim()) return 'empty or not a string'
  // Icelandic "_one" also serves 21, 31..., so {{count}} may differ on plurals.
  const keepCount = !PLURAL.test(key)
  if (tokens(value, keepCount) !== tokens(en[key], keepCount)) return 'placeholders or tags differ from English'
  return null
}

function pluralErrors(is, en) {
  return Object.keys(is)
    .filter((k) => /_(one|other)$/.test(k))
    .map((k) => k.replace(/_(one|other)$/, (_, form) => (form === 'one' ? '_other' : '_one')))
    .filter((pair) => pair in en && !(pair in is))
    .map((pair) => `${pair}: missing plural form`)
}

/** `required` lists keys that must be present; `sameAllowed` may equal English. */
export function validate({ is, en, allowed, required = [], sameAllowed = [] }) {
  const same = new Set(sameAllowed)
  const structural = Object.entries(is).flatMap(([key, value]) => {
    const problem = structureError(key, value, en, allowed)
    return problem ? [`${key}: ${problem}`] : []
  })
  const missing = required.filter((k) => !(k in is)).map((k) => `${k}: missing`)
  const warnings = Object.entries(is).flatMap(([key, value]) => {
    if (typeof value !== 'string') return []
    return [
      ...(value === en[key] && !same.has(key) ? [`${key}: same as English`] : []),
      ...(/"[^"<>=]+"/.test(value) ? [`${key}: straight quotes, use „ “`] : []),
      ...(value.endsWith(' ') && !String(en[key]).endsWith(' ') ? [`${key}: ends with a space`] : []),
    ]
  })
  return Object.freeze({ errors: [...structural, ...pluralErrors(is, en), ...missing], warnings })
}
