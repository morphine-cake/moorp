// Preview protocol between the canvas shell and a frame's preview iframe (postMessage).
import type { Presentation } from './manifest.ts'

export const PROTOCOL = 'moorp/1'

export type ShellToPreview =
  | { protocol: typeof PROTOCOL; type: 'init'; frameId: string; source: { file: string; export?: string }; scenario?: string; hug: boolean; presentation?: Presentation; props?: Record<string, unknown>; /** A page frame: lay out like a web page (full width, the document scrolls). */ page?: boolean }
  /** A running prototype: the browser bar's back, forward, reload, or an address typed into it. */
  | { protocol: typeof PROTOCOL; type: 'navigate'; frameId: string; action: 'push' | 'back' | 'forward' | 'reload'; path?: string }
  /** The frame is selected on the canvas: only then may a wheel scroll its content (otherwise it pans the canvas). */
  | { protocol: typeof PROTOCOL; type: 'active'; frameId: string; active: boolean }
  /** Frame presentation or props changed; the component is not remounted. */
  | { protocol: typeof PROTOCOL; type: 'update'; frameId: string; presentation?: Presentation; props?: Record<string, unknown> }
  | { protocol: typeof PROTOCOL; type: 'dispose'; frameId: string }

export type PreviewToShell =
  | { protocol: typeof PROTOCOL; type: 'ready'; frameId: string }
  | { protocol: typeof PROTOCOL; type: 'size'; frameId: string; width: number; height: number }
  | { protocol: typeof PROTOCOL; type: 'error'; frameId: string; message: string }
  | { protocol: typeof PROTOCOL; type: 'hmr'; frameId: string }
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

export function isProtocolMessage(data: unknown): data is ShellToPreview | PreviewToShell {
  return typeof data === 'object' && data !== null && (data as { protocol?: unknown }).protocol === PROTOCOL
}
