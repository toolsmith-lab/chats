// The "Pinned Artifacts" tab: your pinned claude.ai artifacts, the same pin list as the claude.ai sidebar.
// Source: the Claude app's artifacts connector (MCP server "claude-artifacts", tool
// "list_artifacts"). An entry you pinned says `pinned: true`. This is the only part of the panel
// that asks claude.ai; it runs only while the Pinned Artifacts tab is picked.
// Titles can come from artifacts other people shared: they are drawn as plain text only.

export type Pinned = { title: string; url: string }

/** Only this link shape opens, and only when it is in the current list. */
export const ARTIFACT_LINK = /^https:\/\/claude\.ai\/artifact\/[A-Za-z0-9_-]+$/

/** The same artifact as a claude:// link: the Claude desktop app opens it in its own window. */
export function appLink(url: string): string | undefined {
  return ARTIFACT_LINK.test(url) ? url.replace(/^https:\/\//, 'claude://') : undefined
}

const TITLE_MAX = 120

/** A title as plain, one-line text: no control characters, cut to TITLE_MAX. */
export function cleanTitle(t: unknown): string {
  const s = typeof t === 'string' ? t.replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g, ' ').replace(/\s+/g, ' ').trim() : ''
  if (s === '') return 'Untitled'
  return s.length > TITLE_MAX ? `${s.slice(0, TITLE_MAX - 1)}…` : s
}

/** The pinned entries of one list_artifacts page (its text block), and the next page's cursor. */
export function pinnedFrom(text: string): { items: Pinned[]; next?: string } {
  const o = JSON.parse(text) as { artifacts?: unknown; next_cursor?: unknown }
  const rows = Array.isArray(o.artifacts) ? (o.artifacts as Array<Record<string, unknown>>) : []
  const items = rows
    .filter(a => a !== null && typeof a === 'object' && a.pinned === true && a.soft_deleted !== true)
    .filter(a => typeof a.url === 'string' && ARTIFACT_LINK.test(a.url))
    .map(a => ({ title: cleanTitle(a.title), url: String(a.url) }))
  const next = typeof o.next_cursor === 'string' && o.next_cursor !== '' ? o.next_cursor : undefined
  return next !== undefined ? { items, next } : { items }
}
