// Draft schema (page 08 of the spec): not yet approved, validated by the Phase 0 spike.

export type FrameType = 'page' | 'design'

export const FRAME_TYPES: readonly FrameType[] = ['page', 'design']

export type SourceRef = {
  file: string
  export?: string
}

export type Presentation = {
  background?: string
  padding?: number
  alignment?: 'start' | 'center' | 'end'
  /** Vertical position of the component in a fixed-size frame. */
  verticalAlignment?: 'start' | 'center' | 'end'
  overflow?: 'visible' | 'hidden' | 'scroll'
  /**
   * The frame's colour theme. `dark` follows one convention: `class="dark"` and `color-scheme: dark` on the preview's
   * `<html>` (Tailwind's class mode and shadcn work as they are). Projects with another theme switch read
   * `context.theme` in `.visual-canvas/preview.ts`. Absent means light.
   */
  theme?: 'light' | 'dark'
  /** Attributes set on the preview document's `<html>` element, e.g. `{ "class": "dark" }` or `{ "data-theme": "dark" }`. */
  htmlAttributes?: Record<string, string>
}

/** A reply in a note's thread. */
export type AnnotationReply = {
  text: string
  /** Who wrote it: a person's name (Moorp uses `git config user.name`) or an assistant's ("Claude Code"). */
  author?: string
  /** When it was written, as an ISO 8601 date-time. */
  at?: string
}

/** A note pinned to a point in a frame (Figma-style annotation). `x`, `y` are in the frame's own pixels, from its top left. */
export type Annotation = {
  /** `note-<n>`, unique within the frame. */
  id: string
  x: number
  y: number
  text: string
  author?: string
  at?: string
  /** The conversation under the note, oldest first. */
  replies?: AnnotationReply[]
  /** Set when someone marks the note completed: who and when. Completed notes are hidden on the canvas and listed in
   *  the frame's panel. Absent means open. */
  done?: { author?: string; at?: string }
}

export type Frame = {
  /** Immutable technical id, e.g. `frame-34`. */
  id: string
  /** Editable display name. */
  name: string
  type: FrameType
  /**
   * The .vue file the frame draws, for both types: a component frame fits its content, a page frame is a screen size.
   * Null until Claude Code/Codex (or the user) binds a source.
   */
  source: SourceRef | null
  /** Older page frames: a URL of the running app to embed, used when the frame has no `source`. */
  url?: string
  x: number
  y: number
  width: number | 'hug'
  height: number | 'hug'
  presentation?: Presentation
  /** A name your `preview.ts` can read (for example a locale or a store preset) to set the frame up differently. */
  scenario?: string
  /** JSON props passed to the root component of a design frame (for example `{ "isDark": true }`). */
  props?: Record<string, unknown>
  /** Notes pinned to points in the frame: what a screen should do or show, for designers, developers and AI assistants. */
  annotations?: Annotation[]
}

export type Canvas = {
  version: 1
  /** The colour behind the frames (a CSS colour). Without it, the canvas follows Moorp's light or dark theme. */
  background?: string
  frames: Frame[]
}

export function createEmptyCanvas(): Canvas {
  return { version: 1, frames: [] }
}

/** Next unused `frame-N` id for a canvas. Ids are never reused after deletion by callers that track a max. */
export function nextFrameId(canvas: Canvas): string {
  let max = 0
  for (const f of canvas.frames) {
    const m = /^frame-(\d+)$/.exec(f.id)
    if (m) max = Math.max(max, Number(m[1]))
  }
  return `frame-${max + 1}`
}

/** Next unused `note-N` id within a frame. */
export function nextAnnotationId(frame: Pick<Frame, 'annotations'>): string {
  let max = 0
  for (const a of frame.annotations ?? []) {
    const m = /^note-(\d+)$/.exec(a.id)
    if (m) max = Math.max(max, Number(m[1]))
  }
  return `note-${max + 1}`
}

function validateByline(o: Record<string, unknown>, p: string): string[] {
  const errors: string[] = []
  if (o.author !== undefined && typeof o.author !== 'string') errors.push(`${p}.author must be a string`)
  if (o.at !== undefined && (typeof o.at !== 'string' || Number.isNaN(Date.parse(o.at)))) errors.push(`${p}.at must be an ISO date-time`)
  return errors
}

function validateAnnotations(input: unknown, p: string): string[] {
  if (input === undefined) return []
  if (!Array.isArray(input)) return [`${p} must be an array`]
  const errors: string[] = []
  const seen = new Set<string>()
  input.forEach((raw, i) => {
    const q = `${p}[${i}]`
    if (typeof raw !== 'object' || raw === null) return void errors.push(`${q} must be an object`)
    const a = raw as Record<string, unknown>
    if (typeof a.id !== 'string' || !/^note-\d+$/.test(a.id)) errors.push(`${q}.id must match note-<n>`)
    else if (seen.has(a.id)) errors.push(`${q}.id "${a.id}" is duplicated`)
    else seen.add(a.id)
    for (const k of ['x', 'y'] as const) if (typeof a[k] !== 'number' || !Number.isFinite(a[k])) errors.push(`${q}.${k} must be a number`)
    if (typeof a.text !== 'string') errors.push(`${q}.text must be a string`)
    errors.push(...validateByline(a, q))
    if (a.done !== undefined) {
      if (typeof a.done !== 'object' || a.done === null || Array.isArray(a.done)) errors.push(`${q}.done must be an object`)
      else errors.push(...validateByline(a.done as Record<string, unknown>, `${q}.done`))
    }
    if (a.replies !== undefined) {
      if (!Array.isArray(a.replies)) errors.push(`${q}.replies must be an array`)
      else
        a.replies.forEach((r, j) => {
          const rq = `${q}.replies[${j}]`
          if (typeof r !== 'object' || r === null) return void errors.push(`${rq} must be an object`)
          const reply = r as Record<string, unknown>
          if (typeof reply.text !== 'string') errors.push(`${rq}.text must be a string`)
          errors.push(...validateByline(reply, rq))
        })
    }
  })
  return errors
}

/** Returns a list of problems; empty means valid. Meant for hand-edited manifests. */
export function validateCanvas(input: unknown): string[] {
  const errors: string[] = []
  if (typeof input !== 'object' || input === null) return ['canvas must be an object']
  const c = input as Record<string, unknown>
  if (c.version !== 1) errors.push('version must be 1')
  if (c.background !== undefined && typeof c.background !== 'string') errors.push('background must be a string')
  if (!Array.isArray(c.frames)) return [...errors, 'frames must be an array']
  const seen = new Set<string>()
  c.frames.forEach((raw, i) => {
    const p = `frames[${i}]`
    if (typeof raw !== 'object' || raw === null) return void errors.push(`${p} must be an object`)
    const f = raw as Record<string, unknown>
    if (typeof f.id !== 'string' || !/^frame-\d+$/.test(f.id)) errors.push(`${p}.id must match frame-<n>`)
    else if (seen.has(f.id)) errors.push(`${p}.id "${f.id}" is duplicated`)
    else seen.add(f.id)
    if (typeof f.name !== 'string') errors.push(`${p}.name must be a string`)
    if (!FRAME_TYPES.includes(f.type as FrameType)) errors.push(`${p}.type must be "page" or "design"`)
    errors.push(...validatePresentation(f.presentation, `${p}.presentation`))
    if (f.scenario !== undefined && typeof f.scenario !== 'string') errors.push(`${p}.scenario must be a string`)
    if (f.props !== undefined && (typeof f.props !== 'object' || f.props === null || Array.isArray(f.props))) errors.push(`${p}.props must be an object`)
    errors.push(...validateAnnotations(f.annotations, `${p}.annotations`))
    if (f.url !== undefined && typeof f.url !== 'string') errors.push(`${p}.url must be a string`)
    if (f.source !== null) {
      const s = f.source as Record<string, unknown> | undefined
      if (typeof s !== 'object' || s === null || typeof s.file !== 'string') errors.push(`${p}.source must be null or { file }`)
    }
    for (const k of ['x', 'y'] as const) if (typeof f[k] !== 'number') errors.push(`${p}.${k} must be a number`)
    for (const k of ['width', 'height'] as const) {
      if (typeof f[k] !== 'number' && f[k] !== 'hug') errors.push(`${p}.${k} must be a number or "hug"`)
    }
  })
  return errors
}

/** A copy of a frame with a new id and name, offset so it does not sit on top of the original. Source files are never copied. */
export function duplicateFrame(canvas: Canvas, id: string): Frame | null {
  const original = canvas.frames.find((f) => f.id === id)
  if (!original) return null
  return {
    // JSON clone (not structuredClone): callers may pass a reactive proxy, which structuredClone rejects.
    ...(JSON.parse(JSON.stringify(original)) as Frame),
    id: nextFrameId(canvas),
    name: `${original.name} copy`,
    x: original.x + 40,
    y: original.y + 40,
  }
}

/** Canvas paths look like `Folder/Sub/Name` (no extension): letters, digits, space, `-`, `_`, `.` inside names, `/` between them. */
export function isValidCanvasPath(path: unknown): path is string {
  if (typeof path !== 'string' || path.length === 0 || path.length > 200) return false
  return path.split('/').every((part) => /^[\w][\w .-]*$/.test(part) && part !== '.' && part !== '..' && !part.endsWith('.') && !part.endsWith(' '))
}

const ATTRIBUTE_NAME = /^[a-zA-Z][a-zA-Z0-9_:.-]*$/

function validatePresentation(value: unknown, at: string): string[] {
  if (value === undefined) return []
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return [`${at} must be an object`]
  const p = value as Record<string, unknown>
  const errors: string[] = []
  if (p.background !== undefined && typeof p.background !== 'string') errors.push(`${at}.background must be a string`)
  if (p.padding !== undefined && (typeof p.padding !== 'number' || !Number.isFinite(p.padding) || p.padding < 0)) errors.push(`${at}.padding must be a number of 0 or more`)
  if (p.verticalAlignment !== undefined && !['start', 'center', 'end'].includes(p.verticalAlignment as string)) errors.push(`${at}.verticalAlignment must be "start", "center" or "end"`)
  if (p.alignment !== undefined && !['start', 'center', 'end'].includes(p.alignment as string)) errors.push(`${at}.alignment must be "start", "center" or "end"`)
  if (p.overflow !== undefined && !['visible', 'hidden', 'scroll'].includes(p.overflow as string)) errors.push(`${at}.overflow must be "visible", "hidden" or "scroll"`)
  if (p.theme !== undefined && p.theme !== 'light' && p.theme !== 'dark') errors.push(`${at}.theme must be "light" or "dark"`)
  if (p.htmlAttributes !== undefined) {
    const a = p.htmlAttributes
    if (typeof a !== 'object' || a === null || Array.isArray(a)) errors.push(`${at}.htmlAttributes must be an object`)
    else {
      for (const [k, v] of Object.entries(a)) {
        if (!ATTRIBUTE_NAME.test(k) || /^on/i.test(k)) errors.push(`${at}.htmlAttributes."${k}" is not an allowed attribute name`)
        else if (typeof v !== 'string') errors.push(`${at}.htmlAttributes."${k}" must be a string`)
      }
    }
  }
  return errors
}

