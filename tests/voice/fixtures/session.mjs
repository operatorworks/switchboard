export function makeSessionFixture(api, kit, extra = {}) {
  let time = 1000; let writes = 0; let stopped = 0; let connections = 0;
  const descriptor = { sessionId: 'synthetic-session', conversationId: 'conversation', principal: 'principal', scope: 'scope', authorityRepo: 'host', ownerInstance: 'owner' };
  const store = kit.createVoiceTestJournal(api.initialVoiceState(descriptor, 1, time));
  const cap = { available: true, evidence: 'fixture-qualified' }; const truncations = [];
  const provider = { capabilities: { commitInput: cap, cancel: cap, clear: cap, truncate: cap, reattach: cap, playback: 'sample-rendered' },
    attach: async () => {}, capture: async () => { writes++; await extra.capture?.(); }, commitInput: async () => { writes++; }, cancel: async () => {}, clear: async () => { writes++; },
    truncate: async (...args) => { truncations.push(args); }, close: async () => {} };
  const session = api.createVoiceSession({ descriptor, fence: 1, journal: store.journal, strategy: { kind: 'cascade', model: 'synthetic', voice: 'synthetic', connect: async () => { connections++; await extra.connect?.(); return provider; } },
    captureRate: 16000, budgets: { currency: 1, usage: 1000, journalBytes: 1000000, retentionMs: 60000, captureMs: 500, clientAudioMs: 2000, hostAudioMs: 30000, textBytes: 100000, ...extra.budgets },
    clock: extra.clock ?? { now: () => time, utc: () => time, schedule: extra.schedule }, aecQualified: extra.aecQualified ?? false,
    stopRenderer: () => { stopped++; }, reconcile: async () => true });
  return { store, session, provider, truncations, advance: n => { time += n; }, writes: () => writes, stopped: () => stopped, connections: () => connections };
}
