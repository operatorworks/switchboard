import assert from 'node:assert/strict';
import nodeTest, { after } from 'node:test';
import { regressionMap } from './realtime-regression-map.mjs';

// Register the actual scenario body. A binding is discharged only after its
// promise succeeds; a skipped/renamed/missing body fails the file's audit hook.
export function regressionTest(url) {
  const file = new URL(url).pathname.split('/tests/').at(-1);
  const bindings = regressionMap.flatMap(row => row.cases.filter(c => c.file === `tests/${file}`).map(c => ({ ...c, source: row.source, id: row.id })));
  const passed = new Set(); const registered = new Set();
  after(() => {
    for (const binding of bindings) assert(passed.has(binding.test), `unexecuted ${binding.source}: ${binding.test}`);
  });
  const register = (name, options, callback) => {
    if (typeof options === 'function') { callback = options; options = {}; }
    assert(!registered.has(name), `duplicate test registration ${name}`); registered.add(name);
    return nodeTest(name, options ?? {}, async t => {
      const bound = bindings.some(b => b.test === name);
      if (bound) assert(!options?.skip && !options?.todo, `disabled mapped test ${name}`);
      const context = bound ? new Proxy(t, { get(target, property) {
        if (property === 'skip' || property === 'todo') return () => assert.fail(`disabled mapped test ${name}`);
        const value = Reflect.get(target, property); return typeof value === 'function' ? value.bind(target) : value;
      } }) : t;
      await callback(context);
      passed.add(name);
      const ids = [...new Set(bindings.filter(b => b.test === name).map(b => b.id))];
      if (ids.length) t.diagnostic(`verified ${ids.join(', ')}`);
    });
  };
  return Object.assign(register, nodeTest);
}
