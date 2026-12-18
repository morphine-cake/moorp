/**
 * What a snapshot leaves out. A frame's picture shows the top left of its page, so what starts below or to the right
 * of that is not copied: a long page or list would cost seconds for nothing.
 *
 * Leaving something out must not move what stays. A table shares its height among the rows it has, a flex box its
 * room among its items, columns balance what they hold: there, an element past the view stays as an empty box of
 * its own size and only what is in it is left out. (Without this a long table's picture had rows nearly twice as
 * tall as the frame's.) Elsewhere, one block under another, it is left out whole.
 */

/** Layouts that give each child a share of the room: taking one out moves the others. */
const SHARES = /^(inline-)?(flex|grid|table)$|^table-(row|row-group|header-group|footer-group)$/
/** Copying one of these costs far more than an empty box of it is worth: they are left out whole, as before. */
const HEAVY = /^(CANVAS|VIDEO|IFRAME|OBJECT|EMBED)$/

/** Whether an element starts below or right of the view. Elements with no box (head, display: contents) do not. */
function pastView(el: Element, width: number, height: number): boolean {
  const r = el.getBoundingClientRect()
  if (!r.width && !r.height) return false
  return r.top > height || r.left > width
}

/** For one snapshot of the page's top left `width` × `height`. */
export function viewFilter(width: number, height: number) {
  const past = new Map<Element, boolean>()
  const shares = new Map<Element, boolean>()
  /** Addresses of the images that are copied, and of those kept as empty boxes. */
  const shown = new Set<string>()
  const empty = new Set<string>()
  const isPast = (el: Element): boolean => {
    let known = past.get(el)
    if (known === undefined) past.set(el, (known = pastView(el, width, height)))
    return known
  }
  const sharesRoom = (el: Element): boolean => {
    let known = shares.get(el)
    if (known === undefined) {
      const s = getComputedStyle(el)
      // A `display: contents` wrapper has no box: its children are laid out by what is around it.
      known = s.display === 'contents' ? !!el.parentElement && sharesRoom(el.parentElement) : SHARES.test(s.display) || s.columnCount !== 'auto' || s.columnWidth !== 'auto'
      shares.set(el, known)
    }
    return known
  }
  const address = (img: HTMLImageElement) => img.currentSrc || img.src
  return {
    /** Is this node copied? (Asked for every node, parents before what is in them.) */
    keep(node: Node): boolean {
      const parent = node.parentElement
      // In a box that is kept empty.
      if (parent && isPast(parent)) return false
      if (!(node instanceof Element)) return true
      if (!isPast(node)) {
        if (node instanceof HTMLImageElement) shown.add(address(node))
        return true
      }
      if (!parent || HEAVY.test(node.tagName) || !sharesRoom(parent)) return false
      if (node instanceof HTMLImageElement) empty.add(address(node))
      return true
    },
    /** An image that is only in boxes kept empty: it is not in the picture, so it need not be read. */
    unseen: (url: string) => empty.has(url) && !shown.has(url),
  }
}
