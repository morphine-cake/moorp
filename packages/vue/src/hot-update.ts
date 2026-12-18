// A hot update reaches every page the dev server has open. Most of them it does not change: these two tell.

/** Style sheets, and what a style sheet loads. */
const STYLE_OR_ASSET = /\.(css|scss|sass|less|styl|stylus|pcss|postcss|sss|woff2?|ttf|otf|eot|png|jpe?g|gif|svg|webp|avif|ico)$/i

/**
 * Was nothing fetched since then but style sheets and what they load? `fetched` is each URL path with the time it
 * was last fetched; `since` is on the same clock. (Code that was fetched again may draw something else. A style
 * sheet is fetched again at every save where Tailwind writes it, and mostly says what it said: see `hashOf`.)
 */
export function onlyStylesSince(fetched: Iterable<[path: string, times: [last: number, before: number]]>, since: number): boolean {
  for (const [path, [last]] of fetched) if (last >= since && !STYLE_OR_ASSET.test(path)) return false
  return true
}

/** One number for a list of texts, the same as long as none of them changes (FNV-1a, 32 bits). */
export function hashOf(texts: Iterable<string>): number {
  let hash = 0x811c9dc5
  for (const text of texts) {
    for (let i = 0; i < text.length; i++) hash = Math.imul(hash ^ text.charCodeAt(i), 0x01000193)
    // Where one text ends: ['ab', 'c'] is not ['a', 'bc'].
    hash = Math.imul(hash ^ 0xffff, 0x01000193)
  }
  return hash >>> 0
}
