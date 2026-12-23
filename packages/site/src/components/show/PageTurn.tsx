import { ViewTransition, type ReactNode } from 'react'

/**
 * A photo that travels from the card to the cover of the screen it opens. `name` must be unique among what is on the screen.
 *
 * Only small things may go in a view transition. The browser keeps a picture of whatever is wrapped, at its full height: a whole page in
 * Safari on a phone was 1.7 GB, and the system closes the tab. That is why the screens themselves change without one.
 */
export function Traveling({ name, children }: { name: string; children: ReactNode }) {
  return (
    <ViewTransition name={name} share="traveling" default="none">
      {children}
    </ViewTransition>
  )
}
