export type RGBA = { r: number; g: number; b: number; a: number }
export type HSVA = { h: number; s: number; v: number; a: number }

let ctx: CanvasRenderingContext2D | null = null

/** Any CSS colour (hex, rgb(), oklch(), names, ...) as RGBA, or null when the browser does not understand it. */
export function parseColor(css: string): RGBA | null {
  const value = css.trim()
  if (!value) return null
  ctx ??= document.createElement('canvas').getContext('2d', { willReadFrequently: true })
  if (!ctx) return null
  // An unparseable value leaves fillStyle unchanged, so try it against two different seeds.
  const read = (seed: string) => {
    ctx!.clearRect(0, 0, 1, 1)
    ctx!.fillStyle = seed
    ctx!.fillStyle = value
    ctx!.fillRect(0, 0, 1, 1)
    return ctx!.getImageData(0, 0, 1, 1).data
  }
  const a = read('#000000')
  const b = read('#ffffff')
  const same = a[3] === b[3] && (a[3] === 0 || (a[0] === b[0] && a[1] === b[1] && a[2] === b[2]))
  if (!same) return null
  return { r: a[0]!, g: a[1]!, b: a[2]!, a: a[3]! / 255 }
}

export function rgbToHsv({ r, g, b, a }: RGBA): HSVA {
  const R = r / 255, G = g / 255, B = b / 255
  const max = Math.max(R, G, B), min = Math.min(R, G, B), d = max - min
  let h = 0
  if (d) h = max === R ? ((G - B) / d + 6) % 6 : max === G ? (B - R) / d + 2 : (R - G) / d + 4
  return { h: h * 60, s: max ? d / max : 0, v: max, a }
}

export function hsvToRgb({ h, s, v, a }: HSVA): RGBA {
  const f = (n: number) => {
    const k = (n + h / 60) % 6
    return v - v * s * Math.max(0, Math.min(k, 4 - k, 1))
  }
  return { r: Math.round(f(5) * 255), g: Math.round(f(3) * 255), b: Math.round(f(1) * 255), a }
}

const hex2 = (n: number) => n.toString(16).padStart(2, '0')

/** `#rrggbb`, or `#rrggbbaa` when not fully opaque. */
export function toHex({ r, g, b, a }: RGBA): string {
  return `#${hex2(r)}${hex2(g)}${hex2(b)}${a < 1 ? hex2(Math.round(a * 255)) : ''}`
}
