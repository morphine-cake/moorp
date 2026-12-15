// The four packages, in publish order: a package must exist on npm before something that depends on it.
// Shared by release-check.mjs (packs and checks them) and release-publish.mjs (publishes them).
export const packages = [
  { dir: 'core', name: '@moorp/core', entry: 'dist/index.js' },
  { dir: 'vue', name: '@moorp/vue', entry: 'dist/index.js' },
  { dir: 'shell', name: '@moorp/shell', entry: 'dist/index.html' },
  { dir: 'moorp', name: 'moorp', entry: 'dist/cli.js', bin: 'dist/cli.js' },
]

/** The file `pnpm pack` writes for a package: `@moorp/core` 0.5.0 → `moorp-core-0.5.0.tgz`. */
export const tarballName = (name, version) => `${name.replace('@', '').replace('/', '-')}-${version}.tgz`
