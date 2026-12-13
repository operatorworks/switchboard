import assert from 'node:assert/strict';
import test from 'node:test';
import { assertStandaloneWorklet } from '../scripts/support/worklet.mjs';
test('standalone worklet gate rejects every module dependency form', () => {
  for (const source of ["import { x } from './index.js';", "import x from 'pkg';", "import * as x from 'pkg';", "import 'pkg';", "import('pkg');", "require('pkg');"]) {
    assert.throws(() => assertStandaloneWorklet(source));
  }
  assertStandaloneWorklet('registerProcessor("voice", class Voice {}); export {};');
});
