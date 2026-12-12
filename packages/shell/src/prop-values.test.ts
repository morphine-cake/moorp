import test from 'node:test'
import assert from 'node:assert/strict'
import type { PropControl } from '@moorp/core'
import { UNSET, extraProps, optionsFor, parseField, selectValue, withProp } from './prop-values.ts'

const select = (o: Partial<PropControl> = {}) => ({ name: 'size', type: '', required: false, kind: 'select', options: ['sm', 1, true], ...o }) as PropControl

test('select options keep value types apart and start with the default when optional', () => {
  assert.deepEqual(optionsFor(select({ default: 'sm' })), [
    { value: UNSET, label: 'Default (sm)' },
    { value: '"sm"', label: 'sm' },
    { value: '1', label: '1' },
    { value: 'true', label: 'true' },
  ])
  assert.equal(optionsFor(select({ required: true })).length, 3)
  assert.deepEqual(optionsFor({ name: 'open', type: 'boolean', required: false, kind: 'boolean' }).map((o) => o.label), ['Not set', 'true', 'false'])
  assert.equal(selectValue(undefined), UNSET)
  assert.equal(selectValue('sm'), '"sm"')
})

test('setting and clearing one prop', () => {
  assert.deepEqual(withProp({ a: 1 }, 'b', 'x'), { a: 1, b: 'x' })
  assert.deepEqual(withProp({ a: 1, b: 2 }, 'b', undefined), { a: 1 })
  assert.equal(withProp({ a: 1 }, 'a', undefined), undefined)
  assert.deepEqual(withProp(undefined, 'a', false), { a: false })
})

test('field text to prop values', () => {
  const text = { name: 'label', type: 'string', required: false, kind: 'text' } as PropControl
  const num = { name: 'count', type: 'number', required: false, kind: 'number' } as PropControl
  const json = { name: 'rows', type: 'Row[]', required: false, kind: 'json' } as PropControl
  assert.deepEqual(parseField(text, ' hi '), { value: ' hi ' })
  assert.deepEqual(parseField(text, ''), { value: undefined })
  assert.deepEqual(parseField(num, '42'), { value: 42 })
  assert.ok('error' in parseField(num, 'abc'))
  assert.deepEqual(parseField(json, '[{"id":1}]'), { value: [{ id: 1 }] })
  assert.ok('error' in parseField(json, '[{id:1}]'))
})

test('props the component does not declare', () => {
  assert.deepEqual(extraProps({ a: 1, old: 2 }, [select({ name: 'a' })]), ['old'])
})
