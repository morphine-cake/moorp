import type { SnapshotImage } from '@moorp/core'

/**
 * Images a snapshot cannot hold.
 *
 * A snapshot is made by copying the page into a picture, and an image can only be copied when its bytes can be read.
 * An image from another site that sends no CORS headers (a favicon service, many CDNs) can be shown but not read, so
 * it was missing from the picture: logos and avatars disappeared whenever a frame showed its snapshot. Here each such
 * image is found, with where it is and how it is cut off, for the canvas to show the same image over the snapshot.
 *
 * Only what can be done faithfully: an image that is turned, filtered, or under something that draws over it is left
 * out (and stays missing from the picture, as before).
 */

/** An element in view, with its box. */
type Boxed = [element: Element, box: DOMRect]

type Box = { left: number; top: number; right: number; bottom: number }

const MOST = 200
const round = (v: number) => Math.round(v * 100) / 100
const meet = (a: Box, b: Box): Box => ({ left: Math.max(a.left, b.left), top: Math.max(a.top, b.top), right: Math.min(a.right, b.right), bottom: Math.min(a.bottom, b.bottom) })
const empty = (b: Box) => b.right - b.left < 0.5 || b.bottom - b.top < 0.5
const holds = (outer: Box, inner: Box, by = 0) => inner.left >= outer.left + by - 0.5 && inner.top >= outer.top + by - 0.5 && inner.right <= outer.right - by + 0.5 && inner.bottom <= outer.bottom - by + 0.5
const rect = (b: Box) => ({ x: round(b.left), y: round(b.top), width: round(b.right - b.left), height: round(b.bottom - b.top) })
const px = (v: string) => parseFloat(v) || 0

/** How solid a computed colour is: 0 for a transparent one. */
export function alphaOf(color: string): number {
  if (!color || color === 'transparent') return 0
  const slash = /\/\s*([\d.]+)(%?)\s*\)$/.exec(color)
  if (slash) return parseFloat(slash[1] ?? '1') / (slash[2] ? 100 : 1)
  const rgba = /^rgba\((?:[^,]+,){3}\s*([\d.]+)\s*\)$/.exec(color)
  return rgba ? parseFloat(rgba[1] ?? '1') : 1
}

/** The furthest a rounded corner reaches into its box, in px: the largest radius. */
function reach(radius: string, box: Box): number {
  let most = 0
  for (const part of radius.match(/[\d.e+]+(px|%)/g) ?? []) {
    const n = parseFloat(part)
    most = Math.max(most, part.endsWith('%') ? (Math.max(box.right - box.left, box.bottom - box.top) * n) / 100 : n)
  }
  return most
}

/** Does this element draw anything of its own (not counting what is in it)? */
function draws(e: Element): boolean {
  if (!(e instanceof HTMLElement) || /^(IMG|PICTURE|CANVAS|VIDEO|IFRAME|OBJECT|EMBED|INPUT|TEXTAREA|SELECT)$/.test(e.tagName)) return true
  const s = getComputedStyle(e)
  if (s.backgroundImage !== 'none' || alphaOf(s.backgroundColor) > 0 || s.boxShadow !== 'none' || (s.backdropFilter ?? 'none') !== 'none') return true
  if (px(s.borderTopWidth) && alphaOf(s.borderTopColor)) return true
  if (px(s.borderRightWidth) && alphaOf(s.borderRightColor)) return true
  if (px(s.borderBottomWidth) && alphaOf(s.borderBottomColor)) return true
  if (px(s.borderLeftWidth) && alphaOf(s.borderLeftColor)) return true
  for (const n of e.childNodes) if (n.nodeType === Node.TEXT_NODE && n.textContent?.trim()) return true
  return false
}

/** Does one of the element's generated boxes (`::before`, `::after`) draw anything? */
function pseudoDraws(e: Element): boolean {
  for (const which of ['::before', '::after']) {
    const s = getComputedStyle(e, which)
    if (s.content === 'none' || s.content === 'normal' || s.display === 'none' || s.visibility !== 'visible') continue
    if (s.backgroundImage !== 'none' || alphaOf(s.backgroundColor) > 0 || s.boxShadow !== 'none' || (s.backdropFilter ?? 'none') !== 'none') return true
    if ((px(s.borderTopWidth) && alphaOf(s.borderTopColor)) || (px(s.borderRightWidth) && alphaOf(s.borderRightColor)) || (px(s.borderBottomWidth) && alphaOf(s.borderBottomColor)) || (px(s.borderLeftWidth) && alphaOf(s.borderLeftColor))) return true
    // Text or an image of its own (`""` is the empty box a stretched link is made of).
    if (s.content !== '""' && s.content !== "''") return true
  }
  return false
}

/** Does this element draw anything at this point of the page? */
function drawsAt(e: Element, x: number, y: number): boolean {
  // (Faded out altogether, it draws nothing wherever it is.)
  if (parseFloat(getComputedStyle(e).opacity) === 0) return false
  for (const r of e.getClientRects()) if (x >= r.left && x <= r.right && y >= r.top && y <= r.bottom) return draws(e) || pseudoDraws(e)
  // Hit outside its own box: one of its generated boxes is there (a link stretched over a card with `::after`).
  return pseudoDraws(e)
}

/** Is something drawn over the image at this point of the page? */
function coveredAt(img: Element, x: number, y: number): boolean {
  const top = document.elementFromPoint(x, y)
  if (!top || top === img) return false
  // What is on top there, and is not around the image, lies over it. A see-through element there (a link stretched
  // over a card) covers nothing.
  for (let e: Element | null = top; e && !e.contains(img); e = e.parentElement) if (drawsAt(e, x, y)) return true
  return false
}

/**
 * Until the function it returns is called, every element takes the pointer: asking the browser what is at a point
 * then finds what is drawn on top there, not only what can be clicked (a gradient, a badge or a caption laid over an
 * image usually lets the pointer through). Nothing is drawn in between, and the page's own elements are not touched.
 */
function hitEverything(): () => void {
  try {
    const sheet = new CSSStyleSheet()
    sheet.replaceSync('*, *::before, *::after { pointer-events: auto !important }')
    document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet]
    return () => (document.adoptedStyleSheets = document.adoptedStyleSheets.filter((s) => s !== sheet))
  } catch {
    // A browser without such style sheets: what lets the pointer through is not seen, as before.
    return () => {}
  }
}

/** The elements in the page's top left `width` × `height`, each with its box (read once, for all the images). */
function boxesInView(width: number, height: number): Boxed[] {
  const boxes: Boxed[] = []
  for (const e of document.body.getElementsByTagName('*')) {
    const r = e.getBoundingClientRect()
    if (r.width >= 0.5 && r.height >= 0.5 && r.right > 0 && r.bottom > 0 && r.left < width && r.top < height) boxes.push([e, r])
  }
  return boxes
}

/** The most places looked at for one image. */
const MOST_POINTS = 64

/**
 * Where to look for something drawn over an image that shows in `shown`: across it (a cover as large as the image, or
 * what a link stretched over its card is made of), and in the middle of what each other element shares with it (a
 * badge on its corner, a caption along its edge: too small to be met by chance).
 */
function pointsOver(img: Element, shown: Box, boxes: Boxed[]): [number, number][] {
  const points = new Map<string, [number, number]>()
  const add = (x: number, y: number) => points.size < MOST_POINTS && points.set(`${Math.round(x * 2)},${Math.round(y * 2)}`, [x, y])
  const inX = Math.min(1, (shown.right - shown.left) / 4)
  const inY = Math.min(1, (shown.bottom - shown.top) / 4)
  for (const x of [shown.left + inX, (shown.left + shown.right) / 2, shown.right - inX]) for (const y of [shown.top + inY, (shown.top + shown.bottom) / 2, shown.bottom - inY]) add(x, y)
  for (const [e, r] of boxes) {
    if (r.right <= shown.left + 0.5 || r.left >= shown.right - 0.5 || r.bottom <= shown.top + 0.5 || r.top >= shown.bottom - 0.5) continue
    if (e === img || e.contains(img)) continue
    add((Math.max(r.left, shown.left) + Math.min(r.right, shown.right)) / 2, (Math.max(r.top, shown.top) + Math.min(r.bottom, shown.bottom)) / 2)
  }
  return [...points.values()]
}

/** Does this element's own transform turn, skew or mirror it? (Moved or resized, an image is still an upright box.) */
function turned(s: CSSStyleDeclaration): boolean {
  if ((s.rotate ?? 'none') !== 'none' || (s.scale ?? 'none').includes('-')) return true
  if (s.transform === 'none' || !s.transform) return false
  const m = /^matrix\(([^)]+)\)$/.exec(s.transform)
  // `matrix3d`: not flat.
  if (!m) return true
  const [a = 0, b = 0, c = 0, d = 0] = m[1]!.split(',').map(Number)
  return Math.abs(b) > 1e-6 || Math.abs(c) > 1e-6 || a <= 0 || d <= 0
}

/** Is this element what its fixed descendants are placed in (and so cut off by)? */
const holdsFixed = (s: CSSStyleDeclaration) =>
  s.transform !== 'none' || (s.rotate ?? 'none') !== 'none' || (s.scale ?? 'none') !== 'none' || (s.translate ?? 'none') !== 'none' || s.perspective !== 'none' || s.filter !== 'none' || /paint|layout|strict|content/.test(s.contain) || /transform|perspective|filter/.test(s.willChange)

/** Where an image is and how it shows, or null when the canvas could not show it the same way. */
function placeOf(img: HTMLImageElement, src: string, width: number, height: number, boxes: Boxed[]): SnapshotImage | null {
  const r = img.getBoundingClientRect()
  if (r.width < 1 || r.height < 1 || r.right <= 0 || r.bottom <= 0 || r.left >= width || r.top >= height) return null
  const cs = getComputedStyle(img)
  if (cs.visibility !== 'visible' || cs.filter !== 'none' || cs.clipPath !== 'none' || cs.mixBlendMode !== 'normal' || turned(cs)) return null
  const ow = img.offsetWidth
  const oh = img.offsetHeight
  if (!ow || !oh) return null
  // The picture itself is inside the image's border and padding.
  const sx = r.width / ow
  const sy = r.height / oh
  const edge = { left: px(cs.borderLeftWidth) + px(cs.paddingLeft), top: px(cs.borderTopWidth) + px(cs.paddingTop), right: px(cs.borderRightWidth) + px(cs.paddingRight), bottom: px(cs.borderBottomWidth) + px(cs.paddingBottom) }
  const box: Box = { left: r.left + edge.left * sx, top: r.top + edge.top * sy, right: r.right - edge.right * sx, bottom: r.bottom - edge.bottom * sy }
  if (empty(box)) return null

  let opacity = parseFloat(cs.opacity)
  // The part of the page the image can show in, and the boxes that cut it off: straight ones together, rounded ones
  // each on its own.
  let seen: Box = { left: 0, top: 0, right: width, bottom: height }
  let straight: Box | null = null
  const rounded: { box: Box; radius: string }[] = []
  // An element placed out of the flow is cut off only by what it is placed in, and by what is around that.
  let placed = cs.position
  for (let a = img.parentElement; a; a = a.parentElement) {
    const s = getComputedStyle(a)
    if (s.display === 'contents') continue
    if (s.filter !== 'none' || s.clipPath !== 'none' || s.mixBlendMode !== 'normal' || (s.maskImage ?? 'none') !== 'none' || turned(s)) return null
    opacity *= parseFloat(s.opacity)
    if (placed === 'fixed' ? !holdsFixed(s) : placed === 'absolute' && s.position === 'static' && !holdsFixed(s)) continue
    placed = s.position
    // The page's own overflow is its scrolling, not a box that cuts off.
    if (a === document.body || a === document.documentElement) continue
    if (s.overflowX === 'visible' && s.overflowY === 'visible') continue
    const b = a.getBoundingClientRect()
    const kx = a.offsetWidth ? b.width / a.offsetWidth : 1
    const ky = a.offsetHeight ? b.height / a.offsetHeight : 1
    const inner: Box = { left: b.left + a.clientLeft * kx, top: b.top + a.clientTop * ky, right: b.left + (a.clientLeft + a.clientWidth) * kx, bottom: b.top + (a.clientTop + a.clientHeight) * ky }
    seen = meet(seen, inner)
    // A rounded box only matters when the image comes near its corners.
    if (/[1-9]/.test(s.borderRadius) && !holds(inner, box, reach(s.borderRadius, inner))) rounded.unshift({ box: inner, radius: s.borderRadius })
    else straight = straight ? meet(straight, inner) : inner
  }
  if (!(opacity > 0.01)) return null
  const shown = meet(box, seen)
  if (empty(shown)) return null

  // Nothing may be drawn over it: the canvas shows it on top of the whole picture.
  for (const [x, y] of pointsOver(img, shown, boxes)) if (coveredAt(img, x, y)) return null

  const image: SnapshotImage = { src, ...rect(box) }
  if (cs.objectFit !== 'fill') image.fit = cs.objectFit
  if (cs.objectPosition !== '50% 50%') image.position = cs.objectPosition
  if (/[1-9]/.test(cs.borderRadius) && !(edge.left || edge.top || edge.right || edge.bottom)) image.radius = cs.borderRadius
  if (opacity < 0.995) image.opacity = Math.round(opacity * 1000) / 1000
  const clips: NonNullable<SnapshotImage['clips']> = []
  if (straight && !holds(straight, box)) clips.push(rect(meet(straight, { left: 0, top: 0, right: width, bottom: height })))
  for (const c of rounded) clips.push({ ...rect(c.box), radius: c.radius })
  if (clips.length) image.clips = clips
  return image
}

/** Is this the address of an image on another site? (One on this site can always be read.) */
export function otherSite(src: string): boolean {
  if (!/^https?:/i.test(src)) return false
  try {
    return new URL(src).origin !== location.origin
  } catch {
    return false
  }
}

/**
 * The other sites' images in view (the page's top left `width` × `height`), each with its place. `wanted` leaves out
 * addresses already known to be readable.
 */
export function imagesInView(width: number, height: number, wanted: (src: string) => boolean): SnapshotImage[] {
  const found: SnapshotImage[] = []
  // Set up with the first such image: most pages have none.
  let boxes: Boxed[] | undefined
  let done: (() => void) | undefined
  try {
    for (const img of Array.from(document.images)) {
      if (found.length >= MOST) break
      const src = img.currentSrc || img.src
      if (!otherSite(src) || !wanted(src) || !img.complete || !img.naturalWidth) continue
      done ??= hitEverything()
      boxes ??= boxesInView(width, height)
      const image = placeOf(img, src, width, height, boxes)
      if (image) found.push(image)
    }
  } finally {
    done?.()
  }
  return found
}
