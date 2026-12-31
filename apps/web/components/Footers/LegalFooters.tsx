'use client'
// Shared legal/footer bits, ported from the platform's look.
//
// holistic: Holistic's own terms and privacy pages apply; no LearnHouse lines.
import React from 'react'
import Link from 'next/link'

const TERMS_URL = 'https://holistic.is/skilmalar/'
const PRIVACY_URL = 'https://holistic.is/fridhelgisstefna/'

function LegalLinks({ className }: { className: string }) {
  return (
    <>
      <Link href={TERMS_URL} target="_blank" rel="noopener noreferrer" className={className}>
        Skilmálar
      </Link>
      <Link href={PRIVACY_URL} target="_blank" rel="noopener noreferrer" className={className}>
        Persónuverndarstefna
      </Link>
    </>
  )
}

export function AuthFooter({ className = '' }: { className?: string }) {
  return (
    <div className={`pb-6 pt-4 text-center px-4 sm:px-8 ${className}`}>
      <p className="flex justify-center gap-x-4 text-xs text-neutral-400 leading-relaxed">
        <LegalLinks className="text-neutral-500 underline-offset-2 hover:text-neutral-800 hover:underline transition-colors" />
      </p>
    </div>
  )
}

export function CopyrightFooter({
  className = '',
  tone = 'light',
}: {
  year: number
  className?: string
  // `light` → dark text on light bg; `dark` → light text on dark bg.
  tone?: 'light' | 'dark'
}) {
  const link = tone === 'dark' ? 'text-white/60 hover:text-white/80' : 'text-black/55 hover:text-black/75'
  return (
    <footer className={`w-full py-6 px-6 ${className}`}>
      <nav className="flex items-center justify-center gap-x-5 text-[13px] font-medium">
        <LegalLinks className={`${link} transition-colors`} />
      </nav>
    </footer>
  )
}
