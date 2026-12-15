#!/usr/bin/env node
// Publishes the tarballs `pnpm release:check` left in dist-release/, in dependency order, skipping what is
// already published. Safe to run again: when a browser approval times out, run it again and it carries on.
//
//   pnpm release:publish            publish what is missing
//   pnpm release:publish --dry-run  only show what it would do
//
// npm runs attached to this terminal, so its "Press ENTER to open in the browser" approval works as usual.
// What counts as published: the version is on the registry, or an earlier run of this script published it
// (kept in dist-release/published.json, since the registry can take minutes to show a new version).
import { spawn, spawnSync } from 'node:child_process'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { packages, tarballName } from './release-packages.mjs'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const out = path.join(root, 'dist-release')
const dryRun = process.argv.includes('--dry-run')
const stateFile = path.join(out, 'published.json')

const readJson = (file) => JSON.parse(readFileSync(file, 'utf8'))
const npm = (args, opts = {}) => spawnSync('npm', args, { cwd: root, encoding: 'utf8', ...opts })
const stop = (msg) => {
  console.error(`\n${msg}`)
  process.exit(1)
}

// One version for all four, and its tarballs.
const versions = packages.map((p) => readJson(path.join(root, 'packages', p.dir, 'package.json')).version)
const version = versions[0]
if (versions.some((v) => v !== version)) stop(`The packages have different versions (${versions.join(', ')}). Bump all four to the same one.`)
const tag = readJson(path.join(root, 'packages/moorp/package.json')).publishConfig?.tag ?? 'latest'
const tarballs = packages.map((p) => ({ ...p, file: path.join(out, tarballName(p.name, version)) }))
const missing = tarballs.filter((t) => !existsSync(t.file))
if (missing.length) stop(`No tarball for ${missing.map((t) => t.name).join(', ')} ${version} in dist-release/. Run \`pnpm release:check\` first.`)

// What is already out: on the registry, or published by an earlier run.
const state = existsSync(stateFile) ? readJson(stateFile) : {}
function onRegistry(name) {
  const r = npm(['view', name, 'versions', '--json', '--prefer-online'])
  try {
    return r.status === 0 && [].concat(JSON.parse(r.stdout)).includes(version)
  } catch {
    return false
  }
}
const done = new Set(tarballs.filter((t) => state[path.basename(t.file)] || onRegistry(t.name)).map((t) => t.name))
const todo = tarballs.filter((t) => !done.has(t.name))

console.log(`Moorp ${version}, tag ${tag}`)
for (const t of tarballs) console.log(`  ${done.has(t.name) ? 'published ' : 'to publish'}  ${t.name}`)
if (!todo.length) {
  console.log(`\nAll four are published. npm can take a few minutes to show a new version: \`npm view moorp version\`.`)
  process.exit(0)
}
if (dryRun) {
  console.log('\n--dry-run: nothing was published.')
  process.exit(0)
}

// Logged in? An expired session makes `npm publish` fail with a misleading 404.
if (npm(['whoami']).status !== 0) {
  console.log('\nNot logged in to npm: running `npm login`.')
  if (npm(['login'], { stdio: 'inherit' }).status !== 0) stop('npm login did not finish. Run `pnpm release:publish` again.')
}

console.log(`\nEach package asks for approval: press Enter, approve in the browser straight away, then wait for "+ name@${version}".`)
// stdin and stdout stay this terminal's (npm only offers the browser approval on a terminal); stderr is
// passed on and kept, to tell why a publish failed.
const publish = (file) =>
  new Promise((resolve) => {
    // `./` so npm reads a file path, not a GitHub owner/repo; --tag because npm ignores publishConfig.tag for tarballs.
    const child = spawn('npm', ['publish', `./${path.relative(root, file)}`, '--tag', tag], { cwd: root, stdio: ['inherit', 'inherit', 'pipe'] })
    let err = ''
    child.stderr.on('data', (d) => (process.stderr.write(d), (err += d)))
    child.on('close', (code) => resolve({ code, err }))
  })

for (const t of todo) {
  console.log(`\n── ${t.name}@${version}`)
  const r = await publish(t.file)
  if (r.code !== 0) {
    if (/EPUBLISHCONFLICT|cannot publish over the previously published/.test(r.err) || onRegistry(t.name)) {
      console.log(`${t.name}@${version} was already published; carrying on.`)
    } else {
      const left = todo.slice(todo.indexOf(t)).map((x) => x.name).join(', ')
      const why = r.err.includes('/-/v1/done')
        ? 'The browser approval was not completed in time.'
        : /E40[134]|ENEEDAUTH| 40[134] /.test(r.err)
          ? 'npm did not accept the login: check `npm whoami`, and that the account is an owner of the @moorp organization.'
          : 'See the npm error above.'
      stop(`${t.name} was not published. ${why}\nStill to publish: ${left}. Run \`pnpm release:publish\` again to carry on from there.`)
    }
  }
  state[path.basename(t.file)] = new Date().toISOString()
  writeFileSync(stateFile, JSON.stringify(state, null, 2) + '\n')
}

console.log(`\nPublished ${todo.map((t) => t.name).join(', ')} ${version}. npm can take a few minutes to show it: \`npm view moorp version\`.`)
