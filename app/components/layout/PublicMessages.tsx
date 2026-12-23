'use client'

import { createContext, useContext } from 'react'
import ca, { type PublicMessages } from '@/lib/i18n/ca'

export const PublicMessagesContext = createContext<PublicMessages>(ca)

export function usePublicMessages() {
  return useContext(PublicMessagesContext)
}

export function PublicText({ id }: { id: keyof PublicMessages }) {
  return usePublicMessages()[id]
}
