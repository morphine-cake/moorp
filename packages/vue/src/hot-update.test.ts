import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { hashOf, onlyStylesSince } from './hot-update.ts'

/** Each path with the time it was last fetched. */
const fetched = (times: Record<string, number>) => Object.entries(times).map(([path, last]) => [path, [last, 0]] as [string, [number, number]])

describe('what a hot update brought a page', () => {
  it('is nothing when nothing was fetched since', () => {
    assert.equal(onlyStylesSince(fetched({ '/src/Page.vue': 1_000, '/src/main.css': 1_000 }), 2_000), true)
    assert.equal(onlyStylesSince([], 2_000), true)
  })

  it('is only styles when a style sheet, a font or a picture was fetched again', () => {
    assert.equal(onlyStylesSince(fetched({ '/src/Page.vue': 1_000, '/src/assets/main.css': 2_500, '/fonts/Inter-Variable.ttf': 2_600, '/src/logo.svg': 2_700 }), 2_000), true)
    assert.equal(onlyStylesSince(fetched({ '/src/theme.SCSS': 2_500 }), 2_000), true)
  })

  it('is more when code was fetched again', () => {
    assert.equal(onlyStylesSince(fetched({ '/src/Page.vue': 2_500, '/src/assets/main.css': 2_500 }), 2_000), false)
    assert.equal(onlyStylesSince(fetched({ '/src/data.ts': 2_000 }), 2_000), false)
    assert.equal(onlyStylesSince(fetched({ '/@id/__x00__virtual:moorp/data': 2_500 }), 2_000), false)
    // A file whose name only ends like a style sheet's does not count as one.
    assert.equal(onlyStylesSince(fetched({ '/src/css': 2_500 }), 2_000), false)
    assert.equal(onlyStylesSince(fetched({ '/src/main.css.ts': 2_500 }), 2_000), false)
  })
})

describe('one number for the style sheets', () => {
  it('is the same for the same texts', () => {
    assert.equal(hashOf(['a { color: red }', 'b { margin: 0 }']), hashOf(['a { color: red }', 'b { margin: 0 }']))
    assert.equal(hashOf([]), hashOf([]))
  })

  it('changes with any text, with their order, and with where one ends', () => {
    const one = hashOf(['a { color: red }', 'b { margin: 0 }'])
    assert.notEqual(hashOf(['a { color: blue }', 'b { margin: 0 }']), one)
    assert.notEqual(hashOf(['b { margin: 0 }', 'a { color: red }']), one)
    assert.notEqual(hashOf(['a { color: red }b { margin: 0 }']), one)
    assert.notEqual(hashOf(['ab', 'c']), hashOf(['a', 'bc']))
    assert.notEqual(hashOf(['']), hashOf([]))
  })
})
