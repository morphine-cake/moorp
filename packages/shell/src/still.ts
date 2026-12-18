/**
 * The arithmetic that keeps a preview exactly still on screen while the world under it moves and scales
 * (see camera.ts for why it must be exact).
 */

/**
 * A scale and a move as a CSS transform, with every digit kept. Chrome keeps the numbers of `translate()` and
 * `scale()` in 32 bits, and then a scale times its inverse is not the same number at every step; `matrix()` keeps 64.
 */
export const matrix = (scale: number, x: number, y: number) => `matrix(${scale}, 0, 0, ${scale}, ${x}, ${y})`

/** Layout places a box in 64ths of a pixel: rounding a measured place to that takes the measuring error out. */
export const layoutUnit = (v: number) => Math.round(v * 64) / 64

/**
 * A position within half a pixel of `p` (one edge of a box `size` long, on a screen `screen` long, at zoom `s`; all
 * in the page's pixels) where the browser's rounding is safe from the last digits of the arithmetic. It rounds the
 * box's edges to whole pixels (unsafe at a half), and the screen's edges, seen from inside the frame, outwards to
 * whole pixels (unsafe at a whole number).
 */
export function steady(p: number, size: number, s: number, screen: number): number {
  const part = (v: number) => v - Math.floor(v)
  const atHalf = (v: number) => Math.abs(part(v) - 0.5) < 0.05
  const atWhole = (v: number) => part(v) < 0.02 || part(v) > 0.98
  for (const d of [0, 0.07, -0.07, 0.13, -0.13, 0.19, -0.19, 0.26, -0.26, 0.33, -0.33, 0.41, -0.41]) {
    const q = p + d
    if (!atHalf(q) && !atHalf(q + size) && !atWhole(q / s) && !atWhole((screen - q) / s)) return q
  }
  return p
}
