// The mpg123-decoder bundle pulls in a CJS web-worker shim that dynamically
// requires Node builtins, which plain ESM output cannot resolve. Reintroduce a
// CommonJS require for the bundled output.
export default () => ({
  banner: {
    js: "import { createRequire } from 'node:module'; const require = createRequire(import.meta.url);",
  },
})
