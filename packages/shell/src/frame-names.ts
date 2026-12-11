/** A frame name from a component file: "src/StatCard.vue" -> "Stat card", "invoice-table.vue" -> "Invoice table". */
export function frameNameFor(file: string): string {
  const base = file.split('/').pop()!.replace(/\.vue$/, '')
  const words = base.replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/[-_]+/g, ' ').trim().toLowerCase()
  return words ? words[0]!.toUpperCase() + words.slice(1) : base
}

/** A page frame name from its URL: a prototype screen by its route ("/invoices/INV-1042"), "/" as "Page". */
export function pageNameFor(url: string): string {
  const m = /^\/__moorp\/preview\.html\?prototype=[^#&]+#(.*)$/.exec(url)
  // A prototype screen, or a hash-history route ("/#/settings"): the part after "#".
  const hash = /^\/?#(\/.*)$/.exec(url)
  const path = m ? m[1] || '/' : hash ? hash[1]! : url
  return path === '/' || path === '' ? 'Page' : path
}
