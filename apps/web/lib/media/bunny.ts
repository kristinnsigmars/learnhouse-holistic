// holistic: Bunny Stream players (player. and iframe.mediadelivery.net).

/** True when the URL is a Bunny Stream player, which needs player permissions. */
export function isBunnyEmbed(url: string): boolean {
  try {
    return /(^|\.)mediadelivery\.net$/.test(new URL(url).hostname)
  } catch {
    return false
  }
}
