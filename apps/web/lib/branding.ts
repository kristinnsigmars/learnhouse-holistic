import type { PlanLevel } from '@services/plans/plans'

/**
 * Whether the badge is part of the deal: the Cloud Free plan and the community
 * edition. The API refuses to turn it off for these two as well
 * (update_org_watermark_config).
 */
export function isBrandingRequired(plan: PlanLevel): boolean {
  return plan === 'free' || plan === 'oss'
}

/** holistic: no LearnHouse badge anywhere; the legal notices live on /legal. */
export function brandsEmbeddedPages(_plan: PlanLevel): boolean {
  return false
}

/** holistic: no LearnHouse marks anywhere; the legal notices live on /legal. */
export function showLearnHouseBranding(_org: any, _plan: PlanLevel, _mode?: string): boolean {
  return false
}
