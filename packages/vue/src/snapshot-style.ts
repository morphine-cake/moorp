/**
 * The CSS properties a picture is made with.
 *
 * The copy of each element gets the element's computed style, one property at a time, and that is most of a
 * picture's time: a browser lists close to a thousand properties for every element. Left out are the ones a still
 * picture does not show:
 *
 * - custom properties (`--…`). A computed style has every `var()` resolved already, and with a design system's
 *   tokens they are half of the list;
 * - what moves, and when (animations, transitions, their timelines). The copy shows the page as it is at that moment;
 * - how the page answers a pointer, a touch, a key or a scroll;
 * - the order things are read out or reached in;
 * - the logical twin of a physical property (`margin-block-start` beside `margin-top`): a computed style has both,
 *   with the same value;
 * - an older name of a property that is in the list under its own.
 *
 * Some properties read as if they belonged to one of these groups and stay, because they change where or how a thing
 * is drawn: `will-change` and `view-transition-name` (the element becomes a layer of its own, and with `will-change`
 * the box that what is fixed inside it is placed against), `break-*`, `orphans` and `widows` (where columns break),
 * `scrollbar-*` and `scroll-marker-group` (a scrollbar's room and look, a box of markers), `anchor-*` and
 * `position-try-*` (where something placed against an anchor goes).
 */

/** Left out: a name ending in `-` stands for every property that begins with it. */
const NOT_SHOWN: readonly string[] = [
  // What moves, and when.
  'animation-',
  'transition-',
  'timeline-',
  'scroll-timeline-',
  'view-timeline-',
  'view-transition-class',
  'view-transition-group',
  'view-transition-scope',
  'trigger-scope',
  'interpolate-size',
  'caret-animation',
  // How the page answers a pointer, a touch, a key or a scroll.
  'cursor',
  'pointer-events',
  'touch-action',
  'user-select',
  'interactivity',
  'interest-delay-',
  'app-region',
  'window-drag',
  'overscroll-behavior-',
  'overflow-anchor',
  'scroll-behavior',
  'scroll-snap-',
  'scroll-margin-',
  'scroll-padding-',
  'scroll-axis-lock',
  'scroll-initial-target',
  'scroll-target-group',
  '-webkit-tap-highlight-color',
  '-webkit-user-drag',
  '-webkit-user-modify',
  // The order things are read out or reached in, and how they are spoken.
  'reading-flow',
  'reading-order',
  'speak',
  // An older name of a property that is in the list under its own.
  '-webkit-border-image',
  '-webkit-ruby-position',
  '-webkit-writing-mode',
]

/** The logical twin of a physical property. */
const LOGICAL = /^((min-|max-)?(block|inline)-size|(margin|padding|inset|border|overflow|contain-intrinsic)-(block|inline)(-.+)?|(border|corner)-(start|end)-(start|end)-(radius|shape))$/

/** Whether the property `name` is copied into a picture. */
export function inPicture(name: string): boolean {
  if (name.startsWith('--') || LOGICAL.test(name)) return false
  return !NOT_SHOWN.some((entry) => (entry.endsWith('-') ? name.startsWith(entry) : name === entry))
}

let properties: string[] | undefined
/** The properties this browser knows that a picture is made with, read once. */
export function pictureProperties(): string[] {
  if (!properties) {
    const style = getComputedStyle(document.documentElement)
    properties = []
    for (let i = 0; i < style.length; i++) if (inPicture(style[i]!)) properties.push(style[i]!)
  }
  return properties
}
