'use client'
// The same answer as `actsAsPerson()`, as a hook that is safe on hydration: the server and the first client render say "bridge"
// (false), and the next render reads <html data-ator>. No mismatch warning, and the screen switches before anyone can tap.
import { useSyncExternalStore } from 'react'
import { actsAsPerson } from './acts'

const noop = () => () => {}
export const useActsAsPerson = (): boolean => useSyncExternalStore(noop, actsAsPerson, () => false)
