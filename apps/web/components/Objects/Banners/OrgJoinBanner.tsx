'use client'
import React, { createContext, useContext } from 'react'

// Height of the banner in pixels
export const JOIN_BANNER_HEIGHT = 48

// Context to share banner visibility state
const JoinBannerContext = createContext<{ isVisible: boolean }>({ isVisible: false })

export function useJoinBannerVisible() {
  return useContext(JoinBannerContext)
}

// holistic: the banner only offered to join through sign-up, so it never shows.
export function OrgJoinBannerProvider({ children }: { children: React.ReactNode }) {
  return <>{children}</>
}

export function OrgJoinBanner() {
  return null
}
