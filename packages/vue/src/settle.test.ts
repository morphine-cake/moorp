import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { EMPTY_MS, SETTLE_MS, showsNothing, stillSettling, type Shown } from './settle.ts'

type El = Shown & { sized?: boolean; id?: string }
const el = (tagName: string, children = 0, text = '', more: Partial<El> = {}): El => ({ tagName, childElementCount: children, textContent: text, ...more })
/** Has a box of some size. */
const sized = (e: El) => !!e.sized

describe('a page that shows nothing yet', () => {
  it('is one whose root holds no element and no text', () => {
    // What a component leaves that waits for its story: a comment, which is neither.
    const root = el('DIV')
    assert.equal(showsNothing(root, [root, el('SCRIPT')], sized), true)
    // (White space between nodes is not text.)
    const spaced = el('DIV', 0, '\n  ')
    assert.equal(showsNothing(spaced, [spaced], sized), true)
    // The root's own size says nothing: a frame of a fixed size makes it as tall as the page.
    const tall = el('DIV', 0, '', { sized: true })
    assert.equal(showsNothing(tall, [tall], sized), true)
  })

  it('is not one once the root holds an element, or text', () => {
    const page = el('DIV', 1)
    assert.equal(showsNothing(page, [page], sized), false)
    const text = el('DIV', 0, 'Nothing here yet')
    assert.equal(showsNothing(text, [text], sized), false)
  })

  it('is not one when something is drawn beside the root (a dialog, a menu, a toast)', () => {
    const root = el('DIV')
    // A dialog's wrapper may have no height of its own (what it holds is laid over the page).
    assert.equal(showsNothing(root, [root, el('SCRIPT'), el('DIV', 3)], sized), false)
    // Holding nothing the page can see into, and covering it: the dev server's error overlay.
    assert.equal(showsNothing(root, [root, el('vite-error-overlay', 0, '', { sized: true })], sized), false)
  })

  it('is one when all there is beside the root is an empty element of no size', () => {
    // What a project's setup adds for its dialogs to go into.
    const root = el('DIV')
    assert.equal(showsNothing(root, [root, el('SCRIPT'), el('DIV')], sized), true)
  })

  it('does not count what is in the page without being drawn, nor what the preview keeps there itself', () => {
    const root = el('DIV')
    const sandbox = el('IFRAME', 0, '', { sized: true, id: '__SANDBOX__1' })
    const hidden = ['SCRIPT', 'style', 'LINK', 'TEMPLATE', 'NOSCRIPT'].map((tag) => el(tag, 0, 'p { color: red }', { sized: true }))
    assert.equal(showsNothing(root, [root, ...hidden, sandbox], sized, (e) => e.id?.startsWith('__SANDBOX__') === true), true)
    assert.equal(showsNothing(root, [root, ...hidden, sandbox], sized), false)
  })
})

describe('how long a page counts as settling', () => {
  it('is a while from when it first showed something', () => {
    // Mounted at 1000 and showing at once.
    assert.equal(stillSettling(1000 + SETTLE_MS - 1, 1000, 1000), true)
    assert.equal(stillSettling(1000 + SETTLE_MS, 1000, 1000), false)
  })

  it('starts when the content comes, however late that was', () => {
    // Empty for 4 s (a busy machine): what comes after is watched for as long as it would have been at once.
    const shown = 1000 + 4000
    assert.equal(stillSettling(shown + SETTLE_MS - 1, 1000, shown), true)
    assert.equal(stillSettling(shown + SETTLE_MS, 1000, shown), false)
  })

  it('ends for a page that never shows anything', () => {
    assert.equal(stillSettling(1000 + EMPTY_MS - 1, 1000, 0), true)
    assert.equal(stillSettling(1000 + EMPTY_MS, 1000, 0), false)
  })
})
