/**
 * Sizes as the page has them.
 *
 * The copy of each element gets the element's computed style, and a browser writes a computed length with six
 * significant digits: a box that is 322.3125 px wide is copied as 322.312 px. A browser lays out in 64ths of a device
 * pixel and cuts a length off at that step, so the copy came out one step narrower than what is in it, and in a row
 * that wraps (or a line of text) the last item moved to the next line.
 *
 * A hair is added to each such length: more than was lost in writing it, and less than a step, so the copy lands on
 * the step the page's own box is on. (From 1,000 px a length is written with two decimals, which is coarser than a
 * step: there the copy is never narrower than the page's box, and at most a step wider.)
 */
const SIZES = ['width', 'height', 'inline-size', 'block-size'] as const

export function exactSizes(cloned: Node) {
  const style = (cloned as Partial<ElementCSSInlineStyle>).style
  if (!style) return
  for (const name of SIZES) {
    const value = style.getPropertyValue(name)
    // A whole number of pixels was written as it is.
    if (!value.endsWith('px') || !value.includes('.')) continue
    const length = parseFloat(value)
    if (!(length > 0)) continue
    style.setProperty(name, `${(length + (length < 1000 ? 0.002 : length < 10000 ? 0.005 : 0.05)).toFixed(4)}px`)
  }
}
