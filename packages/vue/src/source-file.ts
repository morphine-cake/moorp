/**
 * Whether `file` can be a source file of the project: a plain path from its root, the way a canvas names what a frame
 * shows (`src/components/Button.vue`).
 *
 * The path becomes part of an address the preview imports code from (the loader puts `/` before it), and a browser
 * reads an address loosely. `/host/x.js` would make `//host/x.js`, which is another site. A backslash counts as a
 * slash there. Tabs and line breaks are dropped before anything else is looked at, so a path that starts with a tab
 * and then `/host/x.js` is another site as well. Code imported that way would run as this page, with the project's
 * dev server in its reach.
 *
 * So only a plain path is let through: no slash in front, no backslash, no control character, no step up (`..`), no
 * query and no fragment. And whatever the rule above misses, the address the path makes has to be on `origin`, the
 * page's own.
 */
export function isProjectPath(file: unknown, origin: string): file is string {
  if (typeof file !== 'string' || !file) return false
  // eslint-disable-next-line no-control-regex
  if (/^\/|[\\?#\u0000-\u001f\u007f]|(^|\/)\.\.(\/|$)/.test(file)) return false
  try {
    return new URL('/' + file, origin).origin === origin
  } catch {
    return false
  }
}
