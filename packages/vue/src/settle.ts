/**
 * A page that shows nothing yet.
 *
 * A component can load what it shows after it has mounted: a story, a lazy part, data. Until that arrives the page is
 * empty, for a moment on an idle machine and for seconds on a busy one (a canvas that has just opened loads several
 * frames at once, and they all ask the same dev server). A picture taken then is a blank one, and the canvas keeps a
 * picture until the frame's files change. So while the page is empty no picture is taken of it, and the canvas is not
 * told that the frame has settled. Not for ever: some components show nothing.
 */

/** How long an empty page is waited for, from mounting, before it is taken for what the component shows (ms). */
export const EMPTY_MS = 10_000
/** How long changes to the page are watched for once there is something to see (ms). */
export const SETTLE_MS = 5_000

/** What is looked at of an element (an `Element` is one). */
export type Shown = { tagName: string; childElementCount: number; textContent: string | null }

/** In `<body>` beside the app's root without being drawn. */
const NOT_DRAWN = /^(script|style|link|template|noscript)$/i
/** Holds an element or text. */
const holds = (el: Shown) => el.childElementCount > 0 || !!el.textContent?.trim()

/**
 * Whether the page shows nothing: the app's root holds no element and no text, and nothing is drawn beside it in
 * `<body>`, where a dialog, a menu or a toast is put. An element there counts when it holds something or has a box
 * of some size (`sized`): a project's setup often adds an empty one for its dialogs to go into, which shows nothing.
 * `ours` names what the preview itself keeps in the page.
 */
export function showsNothing<T extends Shown>(root: T, body: Iterable<T>, sized: (el: T) => boolean, ours: (el: T) => boolean = () => false): boolean {
  if (holds(root)) return false
  for (const el of body) {
    if (el === root || NOT_DRAWN.test(el.tagName) || ours(el)) continue
    if (holds(el) || sized(el)) return false
  }
  return true
}

/**
 * Whether changes to the page still count as the component arriving (they put its picture off, and take it again):
 * for `SETTLE_MS` from when the page first showed something (`shown`, 0 while it has not), and while it shows nothing,
 * for `EMPTY_MS` from mounting. Times in ms on one clock.
 */
export function stillSettling(now: number, mounted: number, shown: number): boolean {
  return shown ? now - shown < SETTLE_MS : now - mounted < EMPTY_MS
}
