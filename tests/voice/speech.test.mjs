import './fixtures/source-loader.mjs';
import './fixtures/offline.mjs';
import assert from 'node:assert/strict';
import test from 'node:test';
const { createAgentDriver, createSpokenOutput, createSpeechParser } = await import('@operatorworks/switchboard/voice');
for (const engine of ['claude', 'codex', 'cursor', 'pi', 'opencode']) test(`${engine} driver normalizes snapshots once and keeps opaque work running`, async () => {
  let interrupted = 0; const text = [];
  const driver = createAgentDriver({ capabilities: { incrementalText: engine === 'cursor' ? 'message' : 'token', evidence: 'fixture-qualified', effectVisibility: 'opaque', speechInterruptSafety: 'unsafe', restore: false, hostInteractions: false },
    interrupt: async () => { interrupted++; }, execute: async (_input, observe) => {
      for (const value of ['a', 'ab', 'revision']) observe({ kind: 'text', messageId: 'assistant', mode: 'snapshot', text: value });
      return { kind: 'complete' };
    } });
  await driver.run({ operationId: 'op', text: 'hi', signal: new AbortController().signal, recordIntent: async () => {}, onObservation() {}, onText: e => text.push(e) });
  assert.deepEqual(text.map(e => e.delta), ['a', 'b', '']); assert.equal(text[2].revised, true);
  await driver.interruptSpeech(); assert.equal(interrupted, 0);
});
test('parser withholds code, JSON, links and unterminated fragments with source ranges', () => {
  const omissions = []; const parser = createSpeechParser('message', 0, r => omissions.push(r));
  assert.deepEqual(parser.push('Hello! '), [{ messageId: 'message', revision: 0, start: 0, end: 6, text: 'Hello!' }]);
  assert.deepEqual(parser.push('```js\nsecret()\n```\n[link](url)\n{"private":true}\n'), []);
  assert.equal(parser.push('Safe! ')[0].text, 'Safe!'); assert(omissions.length >= 4);
  const bounded = createSpeechParser('bounded', 0, r => omissions.push(r), 8); bounded.push('unterminated'); assert.deepEqual(bounded.finish(), []);
});
test('speech reaches fake sink while agent completion remains gated', async () => {
  let release; let first; const held = new Promise(r => { release = r; }); const rendered = new Promise(r => { first = r; });
  const spoken = []; const output = createSpokenOutput({ select: () => true, onOmission() {}, sink: {
    submitClause: async c => { spoken.push(c); first(); return 'accepted'; }, finish: async () => 'accepted', clear: async () => {} } });
  let completed = false;
  const work = (async () => { output.text({ messageId: 'assistant', delta: 'Early! ', revision: 0, revised: false }); await held; completed = true; await output.finish(); })();
  await rendered; assert.equal(completed, false); assert.equal(spoken[0].text, 'Early!'); release(); await work;
});
