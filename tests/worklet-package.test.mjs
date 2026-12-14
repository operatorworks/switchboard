import assert from 'node:assert/strict';
import { regressionTest } from './voice/fixtures/realtime-regression-register.mjs';
const test = regressionTest(import.meta.url);
import { assertStandaloneWorklet } from '../scripts/support/worklet.mjs';
test('standalone worklet gate rejects every module dependency form', () => {
  for (const source of ["import { x } from './index.js';", "import x from 'pkg';", "import * as x from 'pkg';", "import 'pkg';", "import('pkg');", "require('pkg');", "export { x } from './dep.js';", "export * from './dep.js';", "export * as x from './dep.js';", "import /* comment */ x from 'pkg';", "import /* comment */ ('pkg');", "require /* comment */ ('pkg');", "export { x } /* comment */ from 'pkg';"]) {
    assert.throws(() => assertStandaloneWorklet(source));
  }
  assertStandaloneWorklet('// import helpers here; require(x); export * from x\n/* import x from y */\nconst prose = "import x from y";');
  assertStandaloneWorklet('registerProcessor("voice", class Voice {}); export {};');
});
test('standalone gate parses templates, regular expressions and optional calls', () => {
  for (const source of ['const s = `${1}`; import("pkg"); const t = `tail`;', 'const s = `voice-${1}`; export * from "pkg";', 'const r = /\\/*/;\nimport x from "pkg";', 'require?.("pkg");']) assert.throws(() => assertStandaloneWorklet(source));
  for (const source of ['const r = /import/; r.test("x");', 'const s = `${1} import helpers`;', 'const s = `${`${1}`} require helpers`;']) assert.doesNotThrow(() => assertStandaloneWorklet(source));
});

test('standalone gate rejects parenthesized require including optional invocation', () => {
  for (const source of ['(require)("pkg");', '((require))("pkg");', '(require)?.("pkg");', '((require))?.("pkg");']) {
    assert.throws(() => assertStandaloneWorklet(source), /module dependencies/);
  }
});
