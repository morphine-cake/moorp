// Preview protocol between the canvas shell and a frame's preview iframe (postMessage).
import type { Presentation } from './manifest.ts'

export const PROTOCOL = 'moorp/1'

/**
 * A hug frame (sized by its content) is first measured: its preview runs in a viewport this large, in px, in each
 * direction it hugs, and reports the size of what it shows (`size`). The frame then gets that size.
 */
export const MEASURE_SIZE = 2000

/** A snapshot this wide, in picture pixels, is enough for a frame that is only seen zoomed out. */
export const SNAPSHOT_WIDTH = 960
/** The most pixels a snapshot has, however sharp it was asked for: a very large frame gets a softer one. */
export const SNAPSHOT_PIXELS = 8_000_000

/**
 * How sharp a preview takes the snapshot of a frame of this size, in picture pixels per frame pixel, when the canvas
 * asks for `wanted`: within the limit above, and never less than the small one (what it takes when nothing is asked).
 * The canvas works it out the same way, so it does not keep asking for a sharpness a large frame cannot have.
 */
export function snapshotScaleFor(width: number, height: number, wanted?: number): number {
  const small = Math.min(1, SNAPSHOT_WIDTH / Math.max(1, width))
  if (!wanted || wanted <= small) return small
  return Math.max(small, Math.min(wanted, Math.sqrt(SNAPSHOT_PIXELS / Math.max(1, width * height))))
}

export type ShellToPreview =
  | { protocol: typeof PROTOCOL; type: 'init'; frameId: string; source: { file: string; export?: string }; scenario?: string; hug: boolean; /** With `hug`: the width is one of the sizes that follow the content (a frame can also keep its width and hug its height). Not sent by an older shell. */ hugWidth?: boolean; presentation?: Presentation; props?: Record<string, unknown>; /** A page frame: lay out like a web page (full width, the document scrolls). */ page?: boolean; /** Take snapshots for the canvas (after it is ready and after each change), labelled with this key. */ snapshotKey?: string; /** How sharp: picture pixels per frame pixel (the frame may take less for a very large frame). */ snapshotScale?: number }
  /** A running prototype: the browser bar's back, forward, reload, or an address typed into it. */
  | { protocol: typeof PROTOCOL; type: 'navigate'; frameId: string; action: 'push' | 'back' | 'forward' | 'reload'; path?: string }
  /** The frame is selected on the canvas: only then may a wheel scroll its content (otherwise it pans the canvas). */
  | { protocol: typeof PROTOCOL; type: 'active'; frameId: string; active: boolean }
  /** Frame presentation or props changed; the component is not remounted. */
  | { protocol: typeof PROTOCOL; type: 'update'; frameId: string; presentation?: Presentation; props?: Record<string, unknown>; snapshotKey?: string }
  /** Take a snapshot now (project code changed, or the frame is looked at closer than its picture is sharp: `scale`, kept for later ones). */
  | { protocol: typeof PROTOCOL; type: 'take-snapshot'; frameId: string; scale?: number }
  /** The canvas shows the frame again after covering it with its picture: answer `painted` once it has drawn where it is now. */
  | { protocol: typeof PROTOCOL; type: 'paint'; frameId: string; token: number }
  /**
   * A canvas gesture that this frame forwards (`pan`, `zoom`) is in progress. Until it ends the frame is covered by
   * its picture and kept under the pointer, wherever the canvas moves: a press that reaches it is not for the
   * component, and is reported as `press` instead.
   */
  | { protocol: typeof PROTOCOL; type: 'gesture'; frameId: string; active: boolean }
  /**
   * Nobody uses the frame (`resting`: it is not selected and not under the pointer), or somebody does again. At rest
   * nothing in a frame should go on by itself: the preview pauses its animations where they are, and sets them going
   * again when the frame is used. The frame stays in the page and shows what it showed; with nothing moving in it the
   * browser has nothing to draw. A preview that does not know this message (an older adapter) keeps running.
   */
  | { protocol: typeof PROTOCOL; type: 'rest'; frameId: string; resting: boolean }
  | { protocol: typeof PROTOCOL; type: 'dispose'; frameId: string }

export type PreviewToShell =
  | { protocol: typeof PROTOCOL; type: 'ready'; frameId: string }
  | { protocol: typeof PROTOCOL; type: 'size'; frameId: string; width: number; height: number }
  | { protocol: typeof PROTOCOL; type: 'error'; frameId: string; message: string }
  /** A hot update has been applied in the frame and changed what it shows. (A frame at rest then runs for a while again.) */
  | { protocol: typeof PROTOCOL; type: 'hmr'; frameId: string }
  /** The component has drawn and its late parts (data, fonts) have settled: the canvas can swap its snapshot for it. */
  | { protocol: typeof PROTOCOL; type: 'settled'; frameId: string }
  /**
   * A picture of the frame as it shows now (its viewport, at a reduced scale), for the canvas to show while the frame
   * does not run. `error` instead of `image` when it could not be taken. `key` is the `snapshotKey` it was taken for.
   */
  | { protocol: typeof PROTOCOL; type: 'snapshot'; frameId: string; key: string; image?: Blob; width: number; height: number; /** Picture pixels per frame pixel. */ scale?: number; /** What the page had fetched from the dev server when the picture was taken: URL paths, and when each was last fetched (ms since the epoch). Missing from a page that cannot tell. */ deps?: [path: string, time: number][]; /** Images the frame shows that the picture cannot hold. */ images?: SnapshotImage[]; error?: string }
  /** The frame has drawn since `paint` asked (same `token`). */
  | { protocol: typeof PROTOCOL; type: 'painted'; frameId: string; token: number }
  /** The pointer went down inside the frame while it only stood in for the pointer (see `gesture`). Coordinates are in the iframe's own CSS pixels. */
  | { protocol: typeof PROTOCOL; type: 'press'; frameId: string; clientX: number; clientY: number }
  /** A running prototype navigated; drives the browser bar around it. */
  | { protocol: typeof PROTOCOL; type: 'route'; frameId: string; path: string; canBack: boolean; canForward: boolean }
  /** Space pressed or released inside a frame, so the canvas hand tool works while a component has focus. */
  | { protocol: typeof PROTOCOL; type: 'space'; frameId: string; down: boolean }
  /** Pinch / ctrl+wheel inside a frame, forwarded so the canvas can zoom. Coordinates are in the iframe's own CSS pixels. */
  | { protocol: typeof PROTOCOL; type: 'zoom'; frameId: string; deltaY: number; clientX: number; clientY: number }
  /** A wheel inside a frame that the frame does not scroll with: the canvas pans. Deltas as the WheelEvent has them. */
  | { protocol: typeof PROTOCOL; type: 'pan'; frameId: string; deltaX: number; deltaY: number; deltaMode: number }
  /** The pointer went down inside the frame: the canvas selects it (which also makes it `active`). */
  | { protocol: typeof PROTOCOL; type: 'focus'; frameId: string }
  /** A shortcut key pressed inside the preview, forwarded so canvas shortcuts keep working while a component has focus. */
  | { protocol: typeof PROTOCOL; type: 'key'; frameId: string; key: string; code: string; metaKey: boolean; ctrlKey: boolean; shiftKey: boolean; altKey: boolean }

/**
 * An image a frame shows that its snapshot cannot hold: it comes from another site, and that site does not allow
 * reading it (no CORS headers), only showing it. The canvas shows it over the snapshot, from the same address, so the
 * snapshot looks like the frame. Places are in the frame's CSS pixels, from its top left.
 */
export type SnapshotImage = {
  src: string
  x: number
  y: number
  width: number
  height: number
  /** CSS `object-fit` and `object-position`, when they are not the defaults. */
  fit?: string
  position?: string
  /** CSS `border-radius` of the image. */
  radius?: string
  /** Below 1 when the image, or something it is in, is see-through. */
  opacity?: number
  /** What cuts the image off (the boxes of what it is in that hide their overflow), outermost first. */
  clips?: { x: number; y: number; width: number; height: number; radius?: string }[]
}

const FITS = new Set(['fill', 'contain', 'cover', 'none', 'scale-down'])
/** A length or a few of them (`4px`, `50%`, `8px 8px 0px 0px / 4px`, `3.35544e+07px`), as computed styles give them. */
const lengths = (v: unknown) => (typeof v === 'string' && v.length <= 120 && /^[\d.\s%/a-z+-]+$/i.test(v) ? v : undefined)
const finite = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && Math.abs(v) < 1e6 ? v : null)

/**
 * The images of a snapshot message, checked: they come from a preview, which runs the project's own code, and end up
 * as elements and styles in the canvas. Anything that is not an http(s) image address with a place is left out.
 */
export function snapshotImages(value: unknown): SnapshotImage[] {
  if (!Array.isArray(value)) return []
  const images: SnapshotImage[] = []
  for (const v of value) {
    if (images.length >= 200) break
    if (!v || typeof v !== 'object') continue
    const o = v as Record<string, unknown>
    const [x, y, width, height] = [finite(o.x), finite(o.y), finite(o.width), finite(o.height)]
    if (typeof o.src !== 'string' || o.src.length > 4096 || !/^https?:\/\//i.test(o.src)) continue
    if (x === null || y === null || width === null || height === null || width <= 0 || height <= 0) continue
    const image: SnapshotImage = { src: o.src, x, y, width, height }
    if (typeof o.fit === 'string' && FITS.has(o.fit)) image.fit = o.fit
    const position = lengths(o.position)
    if (position) image.position = position
    const radius = lengths(o.radius)
    if (radius) image.radius = radius
    const opacity = finite(o.opacity)
    if (opacity !== null && opacity >= 0 && opacity < 1) image.opacity = opacity
    if (Array.isArray(o.clips)) {
      const clips: NonNullable<SnapshotImage['clips']> = []
      for (const c of o.clips.slice(0, 8)) {
        if (!c || typeof c !== 'object') continue
        const k = c as Record<string, unknown>
        const [cx, cy, cw, ch] = [finite(k.x), finite(k.y), finite(k.width), finite(k.height)]
        if (cx === null || cy === null || cw === null || ch === null || cw <= 0 || ch <= 0) continue
        const r = lengths(k.radius)
        clips.push(r ? { x: cx, y: cy, width: cw, height: ch, radius: r } : { x: cx, y: cy, width: cw, height: ch })
      }
      if (clips.length) image.clips = clips
    }
    images.push(image)
  }
  return images
}

export function isProtocolMessage(data: unknown): data is ShellToPreview | PreviewToShell {
  return typeof data === 'object' && data !== null && (data as { protocol?: unknown }).protocol === PROTOCOL
}
