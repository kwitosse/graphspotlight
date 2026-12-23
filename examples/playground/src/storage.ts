const KEY = 'graphspotlight:playground:draft'

/** The draft survives a reload and is gone when the tab is closed. */
export function readStoredDraft(): string | null {
  try {
    return sessionStorage.getItem(KEY)
  } catch {
    return null
  }
}

export function storeDraft(draft: object | null): void {
  try {
    if (draft) sessionStorage.setItem(KEY, JSON.stringify(draft))
    else sessionStorage.removeItem(KEY)
  } catch {
    // Storage can be full or denied. The playground works without it.
  }
}
