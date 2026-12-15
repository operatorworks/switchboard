import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
const hook = registerHooks({ resolve(specifier, context, next) {
  assert(!specifier.startsWith('node:') || specifier === 'node:assert/strict', 'Voice runtime has no Node dependency.');
  assert(!/^@(?:ag-ui|earendil|openai|anthropic|cursor)/.test(specifier), 'Voice needs no optional provider/native/AGUI peer.');
  return next(specifier, context);
} });
const voice = await import('@operatorworks/switchboard/voice');
const deepgram = await import('@operatorworks/switchboard/voice/deepgram');
const realtime = await import('@operatorworks/switchboard/voice/openai-realtime');
const browser = await import('@operatorworks/switchboard/voice/browser');
hook.deregister();
assert.equal(typeof voice.createVoiceSession, 'function');
assert.equal(typeof deepgram.createDeepgramCascade, 'function');
assert.equal(typeof realtime.createRealtimeConnection, 'function');
assert.equal(typeof browser.createBrowserVoiceClient, 'function');
assert(browser.voiceWorkletUrl.pathname.endsWith('/worklet.js'));
console.log('PASS installed voice/provider/browser imports without optional peers');
