// Mock data from the Data workspace (.visual-canvas/data/*.json). `useTable` gives every screen the same
// in-memory copy: creating an invoice or recording a payment shows up everywhere while the prototype runs.
import { useTable } from '@moorp/vue'
import customerRows from '../../.visual-canvas/data/customers.json'
import invoiceRows from '../../.visual-canvas/data/invoices.json'
import itemRows from '../../.visual-canvas/data/invoice_items.json'
import settingsRows from '../../.visual-canvas/data/settings.json'

export type Status = 'draft' | 'open' | 'overdue' | 'paid'
export type Invoice = Omit<(typeof invoiceRows)[number], 'status'> & { status: Status }
export type Customer = (typeof customerRows)[number]
export type Item = (typeof itemRows)[number]

export const customers = useTable('customers', customerRows)
export const invoices = useTable('invoices', invoiceRows as Invoice[])
export const items = useTable('invoice_items', itemRows)
export const settings = useTable('settings', settingsRows)[0]!

export const STATUSES: Status[] = ['draft', 'open', 'overdue', 'paid']

export type Plan = 'Starter' | 'Growth' | 'Enterprise'
export const PLANS: Plan[] = ['Enterprise', 'Growth', 'Starter']

export const customerOf = (id: string) => customers.find((c) => c.id === id)
export const itemsOf = (invoice: string) => items.filter((i) => i.invoice === invoice)
export const totalOf = (invoice: string) => itemsOf(invoice).reduce((sum, i) => sum + i.quantity * i.price, 0)
export const invoicesOf = (customer: string) => invoices.filter((i) => i.customer === customer)
/** What a customer still owes: their open and overdue invoices. */
export const outstandingOf = (customer: string) =>
  invoicesOf(customer)
    .filter((i) => i.status === 'open' || i.status === 'overdue')
    .reduce((sum, i) => sum + totalOf(i.id), 0)

export const money = (n: number) => new Intl.NumberFormat('en-US', { style: 'currency', currency: settings.currency || 'USD', maximumFractionDigits: 0 }).format(n)
export const shortDate = (iso: string) => (iso ? new Date(iso + 'T00:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : '—')
export const today = () => new Date().toISOString().slice(0, 10)
export const addDays = (iso: string, days: number) => {
  const d = new Date(iso + 'T00:00:00')
  d.setDate(d.getDate() + days)
  return d.toISOString().slice(0, 10)
}

export function createInvoice(input: { customer: string; description: string; quantity: number; price: number; status: Status }) {
  const next = Math.max(1000, ...invoices.map((i) => Number(i.id.replace(/\D/g, '')) || 0)) + 1
  const id = `INV-${next}`
  const issued = today()
  invoices.push({ id, customer: input.customer, status: input.status, issued, due: addDays(issued, Number(settings.terms) || 30), paid: '' })
  items.push({ id: `item-${Date.now()}`, invoice: id, description: input.description, quantity: input.quantity, price: input.price })
  return id
}

export function createCustomer(input: { name: string; email: string; country: string; plan: Plan }) {
  const base = input.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'customer'
  let id = base
  for (let n = 2; customers.some((c) => c.id === id); n++) id = `${base}-${n}`
  customers.push({ id, ...input })
  return id
}

export function deleteInvoice(id: string) {
  const at = invoices.findIndex((i) => i.id === id)
  if (at >= 0) invoices.splice(at, 1)
  for (let i = items.length - 1; i >= 0; i--) if (items[i]!.invoice === id) items.splice(i, 1)
}
