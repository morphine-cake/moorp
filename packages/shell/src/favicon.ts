// The browser tab's icon. Moorp's mark comes in two files with no background: black for light tab bars, white for dark
// ones. The tab bar follows the browser's colour scheme, not the shell's theme, so that is what picks. index.html links
// both by `media` for the first paint; here one icon is kept, which also follows a change of scheme while the page is
// open. A project's own icon (`.visual-canvas/brand.json`: `favicon`, `faviconDark`) replaces Moorp's.
import type { Brand } from './api'

const MOORP = {
  light: `${import.meta.env.BASE_URL}favicon-light.svg`,
  dark: `${import.meta.env.BASE_URL}favicon-dark.svg`,
}

const scheme = window.matchMedia('(prefers-color-scheme: dark)')
let icons: { light: string; dark: string } = MOORP
let link: HTMLLinkElement | null = null

function render() {
  if (!link) {
    for (const old of document.querySelectorAll('link[rel="icon"]')) old.remove()
    link = document.createElement('link')
    link.rel = 'icon'
    document.head.append(link)
  }
  const href = scheme.matches ? icons.dark : icons.light
  if (link.getAttribute('href') !== href) link.href = href
}

/** Shows the project's icon from `brand`, or Moorp's when it sets none. */
export function applyFavicon(brand: Brand | undefined) {
  icons = brand?.favicon ? { light: brand.favicon, dark: brand.faviconDark ?? brand.favicon } : MOORP
  render()
}

scheme.addEventListener('change', render)
