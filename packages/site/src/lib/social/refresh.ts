// The page refresh after a person's gesture or publication on the real relay (the server renders roles, members and counts again).
// The router is only reachable from a component inside the app router, so the layout mounts one (src/components/RouterRefresher.tsx)
// that registers it here. Outside the app (tests, isolated islands) nothing is registered and the call does nothing.
let refresher: (() => void) | null = null

export function setRefresher(f: (() => void) | null): void {
  refresher = f
}

export function refreshPage(): void {
  refresher?.()
}
