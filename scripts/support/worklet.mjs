import assert from 'node:assert/strict';
export function assertStandaloneWorklet(source) {
  assert.doesNotMatch(source, /\bimport\s*(?:[{*("']|[A-Za-z_$])|\brequire\s*\(/, 'The AudioWorklet must load without module dependencies.');
}
