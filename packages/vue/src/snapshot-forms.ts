/**
 * Form fields in a snapshot.
 *
 * The copy a picture is made from holds what the page's markup says, and a field shows what its properties say: the
 * text in a text area, the option that is chosen, the box that is ticked. Those were missing from the copy, a
 * placeholder had the browser's own colour, and a font used by a field's text alone was not put into the picture (it
 * is not text in the page). So a field looked one way in the frame and another in its picture. Here each field's copy
 * is given what the field shows.
 */

type Field = HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement
const FIELD = /^(INPUT|TEXTAREA|SELECT)$/
/** Inputs that show no text of their own. */
const NO_TEXT = /^(checkbox|radio|range|color|file|hidden|image)$/

export function formFields() {
  /**
   * The fields being copied, in the order they come. A field's copy is finished in that same order (no field is
   * inside another), which is how a copy finds its field: the library hands over the copy alone.
   */
  const waiting: Field[] = []
  let lost = false
  /** How placeholders look: one class for each look (a placeholder cannot be styled on the element itself). */
  const looks = new Map<string, string>()

  return {
    /** A node that is going to be copied. */
    seen(node: Node) {
      if (FIELD.test(node.nodeName)) waiting.push(node as Field)
    },
    /** A copy that is finished. `fonts`: the fonts the picture needs, each with the characters it draws. */
    copied(cloned: Node, fonts: Map<string, Set<string>>) {
      if (lost || !FIELD.test(cloned.nodeName)) return
      const field = waiting.shift()
      // Out of step (it should not happen): leave the rest as they are instead of giving one field another's text.
      if (!field || field.nodeName !== cloned.nodeName) return void (lost = true)
      const copy = cloned as HTMLElement
      let text = ''
      if (field instanceof HTMLTextAreaElement || field.nodeName === 'TEXTAREA') {
        copy.textContent = field.value
        text = field.value || (field as HTMLTextAreaElement).placeholder
      } else if (field.nodeName === 'SELECT') {
        const from = (field as HTMLSelectElement).options
        const to = (copy as HTMLSelectElement).options
        if (to && to.length === from.length) for (let i = 0; i < from.length; i++) to[i]!.toggleAttribute('selected', from[i]!.selected)
      } else {
        const input = field as HTMLInputElement
        if (input.type === 'checkbox' || input.type === 'radio') copy.toggleAttribute('checked', input.checked)
        else if (!NO_TEXT.test(input.type)) text = input.value || input.placeholder
      }
      if (!text) return
      const style = getComputedStyle(field)
      // The field's font is one the picture needs, with these characters.
      for (const name of style.fontFamily.split(',')) {
        const family = name.trim().replace(/"|'/g, '').toLowerCase()
        if (!family) continue
        let used = fonts.get(family)
        if (!used) fonts.set(family, (used = new Set()))
        for (const ch of text) used.add(ch)
      }
      // A placeholder that shows, as the page styles it.
      if (!field.value) {
        const p = getComputedStyle(field, '::placeholder')
        // (The fill too: the field's copy has its own text colour as its fill, and a placeholder would take that.)
        const look = `color: ${p.color}; -webkit-text-fill-color: ${p.webkitTextFillColor || 'currentcolor'}; opacity: ${p.opacity}; font-style: ${p.fontStyle}; font-weight: ${p.fontWeight};`
        let name = looks.get(look)
        if (!name) looks.set(look, (name = `moorp-placeholder-${looks.size + 1}`))
        copy.classList.add(name)
      }
    },
    /** The picture's document is put together: the placeholders' looks go in with it. */
    finish(svg: SVGSVGElement) {
      if (!looks.size) return
      const style = document.createElement('style')
      style.textContent = [...looks].map(([look, name]) => `.${name}::placeholder { ${look} }`).join('\n')
      svg.insertBefore(style, svg.firstChild)
    },
  }
}
