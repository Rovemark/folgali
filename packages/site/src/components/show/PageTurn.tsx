import { ViewTransition, type ReactNode } from 'react'

/**
 * One screen giving way to the next: the old one steps back and the new one comes up (the classes are in src/app/folgali-garland.css). It
 * lives in the `template.tsx` files, which remount on navigation; a refresh of the same screen does not animate (`default="none"`).
 */
export default function PageTurn({ children }: { children: ReactNode }) {
  return (
    <ViewTransition enter="page-in" exit="page-out" default="none">
      {children}
    </ViewTransition>
  )
}

/** A photo that travels from the card to the cover of the screen it opens. `name` must be unique among what is on the screen. */
export function Traveling({ name, children }: { name: string; children: ReactNode }) {
  return (
    <ViewTransition name={name} share="traveling" default="none">
      {children}
    </ViewTransition>
  )
}
