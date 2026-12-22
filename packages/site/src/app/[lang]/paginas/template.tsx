import type { ReactNode } from 'react'
import PageTurn from '@/components/show/PageTurn'

export default function Template({ children }: { children: ReactNode }) {
  return <PageTurn>{children}</PageTurn>
}
