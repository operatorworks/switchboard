import { readRealtimeSnapshot } from './state.js';
import { addProviderDuration, durationMs } from '../clock.js';
import type { RealtimeState, RealtimeEvent, RealtimeEffect, RealtimeReduction, EffectId } from './state.js';
import type { DurableResult, AdapterWork, WriteRecord } from './engine-state.js';
import type { VoiceJson, VoiceReadState } from '../contracts.js';
import { realtimeEvent, hostContextItem } from './protocol.js';

export function reduceEngine(previous: RealtimeState, event: RealtimeEvent): RealtimeReduction | null {
  let state = previous; const effects: RealtimeEffect[] = [];
  const engine = (fields: Partial<RealtimeState['engine']>) => { state = { ...state, engine: { ...state.engine, ...fields } }; };
  const finish = () => ({ state, effects });
  const resolve = (id: string, value: VoiceJson = null, error?: string) => effects.push(error ? { kind: 'Reject', requestId: id, reason: error } : { kind: 'Resolve', requestId: id, value });
  const settle = (id: string, value: VoiceJson | undefined = undefined, error?: string) => {
    const r = state.engine.requests[id]; if (!r) return;
    const next = { ...r, count: r.count - 1, value: value === undefined ? r.value : value, error: r.tolerant ? null : error ?? r.error };
    const requests = { ...state.engine.requests };
    if (next.count === 0) { delete requests[id]; resolve(id, next.value, next.error ?? undefined); effects.push({ kind: 'CancelRequestTimer', requestId: id });
      state = { ...state, retainedBytes: state.retainedBytes - r.bytes, retainedCount: state.retainedCount - (r.bytes > 0 ? 1 : 0) }; }
    else requests[id] = next;
    engine({ requests });
  };
  const retain = (id: string) => { const r = state.engine.requests[id]; if (r) engine({ requests: { ...state.engine.requests, [id]: { ...r, count: r.count + 1 } } }); };
  const safety = () => {
    for (const media of state.engine.media) settle(media.requestId);
    const retained = state.engine.media.reduce((sum, m) => sum + (m.published ? 0 : m.bytes), 0);
    state = { ...state, safetyGeneration: state.safetyGeneration + 1, audioBytes: state.audioBytes - retained, engine: { ...state.engine, publisher: null, media: [] } }; effects.push({ kind: 'StopRenderer' });
  };
  const fault = (reason: string) => {
    if (!state.closed) { safety(); effects.push({ kind: 'Gap', reason }, { kind: 'Cleanup' }); }
    for (const [id, r] of Object.entries(state.engine.requests)) {
      resolve(id, null, r.tolerant || state.engine.writes.some(w => w.requestId === id && w.status === 'invoked') ? undefined : reason);
    }
    state = { ...state, closed: true, pending: null, backlog: [], capabilities: [], reconciliation: { kind: 'required', reason, responseRef: null, priorPhase: state.phase.kind }, audioBytes: 0, retainedBytes: 0, retainedCount: 0 };
    engine({ requests: {}, transaction: null, writes: [], writer: null, media: [], publisher: null, finishes: [], preparing: [], promotions: [], tools: 0 });
  };
  const nextWriter = () => {
    if (state.engine.writer) return;
    const w = state.engine.writes.find(w => w.status === 'waiting'); if (!w) return;
    engine({ writer: w.id }); effects.push({ kind: 'EnterWriter', id: w.id, frame: w.frame });
  };
  const nextPublication = () => {
    if (state.engine.publisher) return;
    const m = state.engine.media[0]; if (!m) return;
    engine({ publisher: m.id }); effects.push({ kind: 'PublishMedia', id: m.id, requestId: m.requestId, frame: m.frame });
  };
  const work = (requestId: string, item: AdapterWork, generation = state.safetyGeneration) => {
    retain(requestId);
    if (item.kind === 'Request') effects.push({ kind: 'RunWork', requestId, work: item, generation });
    else if (item.kind === 'Write') {
      const id = `write:${event.sequence}:${effects.length}`;
      const w: WriteRecord = { scope: item.scope ?? null, id, operation: item.id, frame: item.frame, requestId, generation, positive: item.positive, status: 'waiting', expiresAt: event.time.elapsed + 2000 };
      engine({ writes: [...state.engine.writes, w] }); effects.push({ kind: 'WriterTimer', id }); nextWriter();
    } else if (item.kind === 'Media') {
      const frame = realtimeEvent(item.frame);
      if (frame.type !== 'response.output_audio.delta' && frame.type !== 'response.output_audio_transcript.delta') { settle(requestId); return; } const bytes = frame.type === 'response.output_audio.delta' ? Buffer.byteLength(frame.delta, 'base64') : 0;
      if (generation !== state.safetyGeneration || state.engine.interruption || state.closed || state.reconciliation.kind === 'required') { settle(requestId); return; }
      if (state.audioBytes + bytes > 0 && state.audioBytes + bytes > (state as RealtimeState & { maxAudioBytes: number }).maxAudioBytes) { safety(); state = { ...state, reconciliation: { kind: 'required', reason: 'realtime-audio-overflow', responseRef: null, priorPhase: state.phase.kind } }; effects.push({ kind: 'Gap', reason: 'realtime-audio-overflow' }, { kind: 'RunWork', requestId, generation: state.safetyGeneration, work: { kind: 'Request', action: { kind: 'cancel', input: {} } } }); return; }
      state = { ...state, audioBytes: state.audioBytes + bytes };
      const id = `media:${event.sequence}:${effects.length}`;
      engine({ media: [...state.engine.media, { id, generation, responseId: frame.response_id, bytes, requestId, frame: item.frame, published: false }] }); nextPublication();
    } else if (item.kind === 'WaitFinish') { engine({ finishes: [...state.engine.finishes.filter(f => f.requestId !== requestId), { id: item.id, requestId }] }); effects.push({ kind: 'RequestTimer', requestId }); }
    else if (item.kind === 'FinishReady') { for (const f of state.engine.finishes) { effects.push({ kind: 'RunWork', requestId: f.requestId, generation, work: { kind: 'Request', action: { kind: 'finish', input: { id: f.id } } } }); } engine({ finishes: [] }); settle(requestId); }
    else if (item.kind === 'Fail') settle(requestId, undefined, item.reason);
    else if (item.kind === 'Fatal') { fault(item.reason); settle(requestId, undefined, item.reason); }
    else if (item.kind === 'Gap') { effects.push({ kind: 'Gap', reason: item.reason }); settle(requestId); }
    else {
      if (item.kind === 'Tool') engine({ tools: state.engine.tools + 1 });
      if (item.kind === 'Preparation') engine({ preparing: [...state.engine.preparing, { requestId, ref: item.response.ref, generation }] });
      effects.push({ kind: 'RunWork', requestId, work: item, generation });
    }
  };
  const owner = (current: VoiceReadState) => { const provider = current.providerState; return current.fence === state.fence && current.providerEpoch === state.epoch && !!provider && typeof provider === 'object' && !Array.isArray(provider) && 'incarnation' in provider && provider.incarnation === state.incarnation; };
  switch (event.kind) {
    case 'PreparationFinished': {
      const p = state.engine.preparing.find(p => p.requestId === event.requestId); if (!p) return finish();
      const entry = state.capabilities.find(c => c.object === event.scope);
      if (!event.success && state.pending) resolve(event.requestId, null, 'Response preparation deadline exceeded.');
      const success = event.success && !state.closed && (!event.scope || !!entry && event.time.elapsed < entry.expiresAt);
      if (success && entry) state = { ...state, preparedProofs: [...state.preparedProofs.filter(proof => proof.responseRef !== entry.responseRef), { responseRef: entry.responseRef, expiresAt: entry.expiresAt }] };
      state = { ...state, capabilities: state.capabilities.filter(c => c.object !== event.scope) };
      engine({ preparing: state.engine.preparing.filter(other => other !== p) }); effects.push({ kind: 'CancelPreparation', requestId: event.requestId });
      effects.push({ kind: 'RunWork', requestId: event.requestId, generation: state.safetyGeneration, work: { kind: 'Request', action: { kind: 'prepared', input: { ref: p.ref, success } } } }); return finish();
    }
    case 'CommitAdmissionRequested': {
      const current = event.current;
      effects.push({ kind: 'Decision', allowed: state.pending?.effectId === event.effectId && event.generation === state.safetyGeneration && (!state.closed || event.recovery) && current.fence === state.fence && current.providerEpoch === state.epoch }); return finish();
    }
    case 'ToolFinished': {
      engine({ tools: Math.max(0, state.engine.tools - 1) });
      if (event.failed) work(event.requestId, { kind: 'Request', action: { kind: 'no-execution', input: { callId: event.callId, reason: 'host-rejected' } } });
      settle(event.requestId);
      if (!state.engine.tools) { for (const promotion of state.engine.promotions) effects.push({ kind: 'RunWork', requestId: promotion.requestId, generation: state.safetyGeneration, work: { kind: 'Request', action: promotion.action } }); engine({ promotions: [] }); }
      return finish();
    }
    case 'ContextWriteRequested': {
      engine({ requests: { ...state.engine.requests, [event.requestId]: { tolerant: false, count: 1, value: null, error: null, bytes: 0 } } });
      effects.push({ kind: 'RequestTimer', requestId: event.requestId });
      work(event.requestId, { kind: 'Write', id: `context:${state.epoch}:${event.requestRef}`, positive: true, scope: event.scope, frame: hostContextItem(`grant-${event.requestRef}`, event.context) });
      settle(event.requestId); return finish();
    }
    case 'AdapterRequested': {
      const a = event.action;
      if (!state.engine.requests[event.requestId]) {
        const bytes = a.kind === 'provider' ? Buffer.byteLength(JSON.stringify(a.input)) : 0;
        if (bytes && (state.retainedCount >= 256 || state.retainedBytes + bytes > (state as RealtimeState & { maxAudioBytes: number }).maxAudioBytes + 256000)) {
          fault('provider-event-overflow-replace-epoch'); resolve(event.requestId, null, 'Realtime event queue full.'); return finish();
        }
        engine({ requests: { ...state.engine.requests, [event.requestId]: { tolerant: a.kind === 'finish' || a.kind === 'tick' || a.kind === 'provider' && (a.input as { frame: { type: string } }).frame.type === 'response.done', count: 1, value: null, error: null, bytes } } });
        state = { ...state, retainedBytes: state.retainedBytes + bytes, retainedCount: state.retainedCount + (bytes ? 1 : 0) };
        effects.push({ kind: 'RequestTimer', requestId: event.requestId });
      }
      if (state.closed && !['fault', 'invoked', 'write-failed', 'prepared'].includes(a.kind)) { settle(event.requestId, undefined, state.reconciliation.kind === 'required' ? state.reconciliation.reason : 'Realtime closed.'); return finish(); }
      if (a.kind === 'clear' || a.kind === 'cancel') {
        // Ingress only, never repeat safety advancement when draining the backlog.
        if (event.safetyGeneration === undefined) { safety(); if (a.kind === 'clear') {
          const id = (a.input as { id: string }).id;
          const preparation = state.phase.kind === 'preparing' ? state.phase.attempt : null;
          const response = state.engine.snapshot?.response ?? null;
          state = { ...state, phase: { kind: 'interrupting', interruption: { id: id as import('./state.js').InterruptionId, plan: { kind: 'pending' }, response, preparation, truncates: [], finishRequested: false } } };
          engine({ interruption: id });
        } }
      }
      if (a.kind === 'tick' && state.engine.snapshot?.providerDeadline !== null && state.engine.snapshot?.providerDeadline !== undefined && event.time.provider >= state.engine.snapshot.providerDeadline && state.reconciliation.kind === 'clear') {
        safety(); state = { ...state, reconciliation: { kind: 'required', reason: 'response-create-unknown', responseRef: state.engine.snapshot.response?.response.ref ?? null, priorPhase: state.phase.kind } };
      }
      if (a.kind === 'promote' && state.engine.tools > 0) { engine({ promotions: [...state.engine.promotions, event] }); return finish(); }
      if (state.pending) { state = { ...state, backlog: [...state.backlog, { ...event, safetyGeneration: event.safetyGeneration ?? state.safetyGeneration }] }; return finish(); }
      const effectId = `transaction:${event.sequence}` as EffectId;
      const request = { ...event, safetyGeneration: state.safetyGeneration };
      state = { ...state, pending: { effectId, safetyGeneration: state.safetyGeneration } }; engine({ transaction: request });
      effects.push({ kind: 'RequestTimer', requestId: event.requestId });
      effects.push({ kind: 'Persist', authority: null, effectId, safetyGeneration: state.safetyGeneration, event: request }); return finish();
    }
    case 'JournalCommitted': case 'JournalFailed': {
      if (!state.engine.transaction || state.pending?.effectId !== event.effectId) return null;
      const request = state.engine.transaction;
      effects.push({ kind: 'CancelRequestTimer', requestId: request.requestId });
      state = { ...state, pending: null }; engine({ transaction: null });
      if (event.kind === 'JournalFailed') {
        if (event.reason === 'stale-admission') { state = { ...state, backlog: [...state.backlog, { ...request, safetyGeneration: state.safetyGeneration }] }; return finish(); }
        if (event.reason === 'admission-refused') { settle(request.requestId, undefined, event.error instanceof Error ? event.error.message : 'Admission refused.'); return finish(); }
        fault(event.error instanceof Error ? event.error.message : `journal-${event.reason}-requires-reconciliation`);
        if (request.action.kind !== 'initialize' && request.action.kind !== 'fault') { effects.push({ kind: 'Gap', reason: 'response-create-unknown' }, { kind: 'RunWork', requestId: 'fault-report', generation: state.safetyGeneration, work: { kind: 'Request', action: { kind: 'fault', input: {} } } }); }
        effects.push({ kind: 'Gap', reason: `journal-${event.reason === 'lease-lost' ? 'lease-lost' : 'storage'}-requires-reconciliation` });
        for (const id of Object.keys(state.engine.requests)) { resolve(id, null, event.error instanceof Error ? event.error.message : 'Journal requires reconciliation.'); effects.push({ kind: 'CancelRequestTimer', requestId: id }); }
        engine({ requests: {}, writes: [], preparing: [], finishes: [] }); state = { ...state, backlog: [], retainedBytes: 0, retainedCount: 0 }; return finish();
      }
      const r = event.value as unknown as DurableResult;
      engine({ initialized: true, snapshot: r.snapshot, sessionId: event.current.descriptor.sessionId });
      if (state.closed) { settle(request.requestId); return finish(); }
      const same = event.safetyGeneration === state.safetyGeneration;
      if (same) {
        if (r.snapshot.reconciliation.kind === 'required') state = { ...state, reconciliation: r.snapshot.reconciliation };
        else if (request.action.kind === 'finish' && r.snapshot.interruptPlan === null || request.action.kind === 'reconcile' || request.action.kind === 'prepared' && !(request.action.input as { success: boolean }).success || r.snapshot.phase === 'active') state = { ...state, reconciliation: { kind: 'clear' } };
        if (request.action.kind === 'finish' && r.snapshot.interruptPlan === null) engine({ interruption: null });
        const ref = r.snapshot.response;
        if (state.phase.kind === 'interrupting' && r.snapshot.interruptPlan?.interruptionId === state.phase.interruption.id) state = { ...state, phase: { kind: 'interrupting', interruption: { ...state.phase.interruption, plan: { kind: 'confirmed', value: r.snapshot.interruptPlan } } } };
        if (!state.engine.interruption && r.snapshot.phase === 'creating' && ref) state = { ...state, phase: { kind: 'creating', response: ref.response, effectId: event.effectId, ...(r.snapshot.providerDeadline === null ? { admission: 'not-admitted', deadline: null } : { admission: 'admitted', deadline: r.snapshot.providerDeadline }) } };
        if (!state.engine.interruption && r.snapshot.phase === 'active' && ref?.responseId) state = { ...state, phase: { kind: 'active', response: ref.response, responseId: ref.responseId } };
        else if (!state.engine.interruption && r.snapshot.phase === 'idle') state = { ...state, phase: { kind: 'idle', waiting: r.snapshot.waiting } };
      }
      for (const item of r.work) {
        if (!same && ['Preparation', 'Media', 'Tool'].includes(item.kind)) continue;
        if (!same && item.kind === 'Write' && item.positive) continue;
        work(request.requestId, item, event.safetyGeneration);
      }
      settle(request.requestId, r.value === null ? undefined : r.value); return finish();
    }
    case 'AdapterSettled': settle(event.requestId, event.value, event.error); return finish();
    case 'AdapterWork': work(event.requestId, event.work); return finish();
    case 'WriterEntryRequested': {
      const w = state.engine.writes.find(w => w.id === event.id);
      let committed = !w?.operation;
      if (w?.operation) {
        const receipt = event.current.operations[w.operation]; committed = !!receipt && receipt.status !== 'rejected' && receipt.effect !== 'none';
        if ((w.frame as { type: string }).type === 'response.create' && owner(event.current)) {
          const snapshot = readRealtimeSnapshot(event.current.providerState, state.epoch);
          committed &&= snapshot.phase === 'creating' && !snapshot.protocol.cancelRequested && snapshot.reconciliation.kind === 'clear' && !!snapshot.response && w.operation === `response:${state.epoch}:${snapshot.response.response.ref}` && !snapshot.response.invoked;
        }
      }
      const allowed = !!w && committed && w.status === 'waiting' && owner(event.current) && !state.closed && event.time.elapsed < w.expiresAt
        && (!w.operation || !!event.current.operations[w.operation]) && (!w.scope || state.capabilities.some(c => c.object === w.scope && c.status === 'live' && event.time.elapsed < c.expiresAt)) && (!w.positive || w.generation === state.safetyGeneration && !state.engine.interruption && state.reconciliation.kind === 'clear');
      if (allowed) engine({ writes: state.engine.writes.map(v => v === w ? { ...v, status: 'permitted' } : v) });
      effects.push({ kind: 'Decision', allowed }); return finish();
    }
    case 'WriterInvoking': {
      const w = state.engine.writes.find(w => w.id === event.id); const allowed = !!w && w.status === 'permitted';
      if (allowed) {
        engine({ writes: state.engine.writes.map(v => v === w ? { ...v, status: 'invoked' } : v) });
        if ((w.frame as { type: string }).type === 'response.create') {
          if (state.phase.kind === 'creating') state = { ...state, phase: { ...state.phase, admission: 'admitted', deadline: addProviderDuration(event.time.provider, durationMs(2000)) } };
          retain(w.requestId); effects.push({ kind: 'RunWork', requestId: w.requestId, generation: w.generation, work: { kind: 'Request', action: { kind: 'invoked', input: { id: w.operation, admittedAt: event.time.provider } } } }); }
      }
      effects.push({ kind: 'Decision', allowed }); return finish();
    }
    case 'WriterAdvanced': if (state.engine.writer === event.id) engine({ writer: null }); nextWriter(); return finish();
    case 'WriterSettled': {
      const w = state.engine.writes.find(w => w.id === event.id); if (!w) return finish();
      engine({ writes: state.engine.writes.filter(v => v !== w), ...(state.engine.writer === w.id ? { writer: null } : {}) });
      if (event.outcome !== 'completed') {
        const refused = w.status !== 'invoked'; retain(w.requestId);
        effects.push({ kind: 'RunWork', requestId: w.requestId, generation: state.safetyGeneration, work: { kind: 'Request', action: { kind: 'write-failed', input: { id: w.operation, refused } } } });
        settle(w.requestId, undefined, refused && state.engine.interruption ? undefined : event.reason ?? 'Response requires host reconciliation.');
      } else settle(w.requestId);
      nextWriter(); return finish();
    }
    case 'PublishAdmission': {
      const media = state.engine.media.find(m => m.id === event.id);
      const allowed = !!media && !media.published && media.generation === state.safetyGeneration && !state.closed && !state.engine.interruption && owner(event.current);
      if (allowed) engine({ media: state.engine.media.map(m => m === media ? { ...m, published: true } : m) });
      effects.push({ kind: 'Decision', allowed }); return finish();
    }
    case 'PublishCompleted': { const m = state.engine.media.find(m => m.id === event.id); if (!m) return finish();
      if (!m.published) state = { ...state, audioBytes: state.audioBytes - m.bytes };
      engine({ publisher: null, media: state.engine.media.filter(other => other !== m) }); settle(event.requestId); nextPublication(); return finish(); }
    case 'Drained':
      if (!Number.isSafeInteger(event.bytes) || event.bytes < 0 || event.bytes > state.audioBytes) { effects.push({ kind: 'Reject', requestId: 'drained', reason: 'Invalid drain.' }); return finish(); }
      state = { ...state, audioBytes: state.audioBytes - event.bytes }; return finish();
    case 'RequestExpired': {
      if (!state.engine.requests[event.requestId]) return finish();
      safety(); state = { ...state, reconciliation: { kind: 'required', reason: 'request-timeout', responseRef: null, priorPhase: state.phase.kind } };
      resolve(event.requestId, null, state.engine.requests[event.requestId]!.tolerant && !state.engine.finishes.some(f => f.requestId === event.requestId) ? undefined : 'Realtime request deadline exceeded.');
      const requests = { ...state.engine.requests }; const r = requests[event.requestId]!; delete requests[event.requestId];
      engine({ requests, writes: state.engine.writes.filter(w => w.requestId !== event.requestId), writer: state.engine.writes.some(w => w.id === state.engine.writer && w.requestId === event.requestId) ? null : state.engine.writer, media: [], finishes: state.engine.finishes.filter(f => f.requestId !== event.requestId) });
      state = { ...state, retainedBytes: state.retainedBytes - r.bytes, retainedCount: state.retainedCount - (r.bytes ? 1 : 0) };
      effects.push({ kind: 'Gap', reason: 'response-create-unknown' }); nextWriter(); return finish();
    }
    case 'LocalClose':
      if (!state.closed) { safety(); effects.push({ kind: 'Cleanup' }); }
      state = { ...state, closed: true, pending: null, capabilities: [], audioBytes: 0, retainedBytes: 0, retainedCount: 0, backlog: [] };
      for (const id of Object.keys(state.engine.requests)) { resolve(id, null, 'Realtime closed.'); effects.push({ kind: 'CancelRequestTimer', requestId: id }); }
      engine({ requests: {}, transaction: null, writes: [], writer: null, media: [], publisher: null, preparing: [], finishes: [], tools: 0, promotions: [] }); resolve(event.requestId); return finish();
    case 'InvalidInput': return finish();
    default: return null;
  }
}
