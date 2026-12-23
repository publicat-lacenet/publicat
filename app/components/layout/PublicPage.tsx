import type { ReactNode } from 'react'
import PublicHeader from './PublicHeader'

export default function PublicPage({ home, children }: { home?: boolean; children: ReactNode }) {
  return (
    <div className="min-h-screen flex flex-col bg-[#F9FAFB]">
      <PublicHeader home={home} />
      {children}
    </div>
  )
}
