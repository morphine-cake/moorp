// Small display helpers for notes and their replies.

/** "just now", "5m", "3h", "2d", then a short date. */
export function timeAgo(iso: string | undefined, now = Date.now()): string {
  if (!iso) return ''
  const t = Date.parse(iso)
  if (Number.isNaN(t)) return ''
  const s = Math.max(0, Math.round((now - t) / 1000))
  if (s < 60) return 'just now'
  if (s < 3600) return `${Math.floor(s / 60)}m`
  if (s < 86400) return `${Math.floor(s / 3600)}h`
  if (s < 7 * 86400) return `${Math.floor(s / 86400)}d`
  const d = new Date(t)
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', ...(d.getFullYear() !== new Date(now).getFullYear() ? { year: 'numeric' } : {}) })
}

/** Up to two initials for an avatar: "Burak Basci" -> "BB", "claude" -> "C". */
export function initials(name: string | undefined): string {
  const words = (name ?? '').trim().split(/\s+/).filter(Boolean)
  if (!words.length) return '?'
  return (words.length === 1 ? words[0]!.slice(0, 1) : words[0]!.slice(0, 1) + words.at(-1)!.slice(0, 1)).toUpperCase()
}

/** A stable avatar colour per name. */
export function avatarHue(name: string | undefined): number {
  let h = 0
  for (const ch of name ?? '') h = (h * 31 + ch.charCodeAt(0)) % 360
  return h
}
