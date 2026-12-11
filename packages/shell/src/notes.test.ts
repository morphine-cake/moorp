import test from 'node:test'
import assert from 'node:assert/strict'
import { avatarHue, initials, timeAgo } from './notes.ts'

test('timeAgo', () => {
  const now = Date.parse('2026-12-11T12:00:00Z')
  assert.equal(timeAgo(undefined, now), '')
  assert.equal(timeAgo('nonsense', now), '')
  assert.equal(timeAgo('2026-12-11T11:59:30Z', now), 'just now')
  assert.equal(timeAgo('2026-12-11T11:55:00Z', now), '5m')
  assert.equal(timeAgo('2026-12-11T09:00:00Z', now), '3h')
  assert.equal(timeAgo('2026-12-09T12:00:00Z', now), '2d')
  assert.equal(timeAgo('2026-11-02T12:00:00Z', now), 'Nov 2')
  assert.equal(timeAgo('2025-11-02T12:00:00Z', now), 'Nov 2, 2025')
})

test('initials and avatar colour', () => {
  assert.equal(initials('Burak Basci'), 'BB')
  assert.equal(initials('claude'), 'C')
  assert.equal(initials('Ada  Mary Lovelace'), 'AL')
  assert.equal(initials(''), '?')
  assert.equal(avatarHue('Ada'), avatarHue('Ada'))
  assert.ok(avatarHue('Ada') >= 0 && avatarHue('Ada') < 360)
})
