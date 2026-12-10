// Mock data from the Data workspace (.visual-canvas/data/people.json). `useTable` makes an in-memory copy every
// screen shares, so the "New person" dialog adds to the directory while the prototype runs (until a reload).
import { useTable } from '@moorp/vue'
import data from '../../.visual-canvas/data/people.json'

export type Person = (typeof data)[number]

export const people = useTable('people', data)
