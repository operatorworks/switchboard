import { clientEventId } from './durable.js';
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
  const interrupted = () => state.phase.kind === 'interrupting';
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
  const armRequest = (requestId: string, delay = 2000) => {
    const r = state.engine.requests[requestId]; if (!r) return;
    const token = `timer:${event.sequence}:${effects.length}`;
    engine({ requests: { ...state.engine.requests, [requestId]: { ...r, timerToken: token } } }); effects.push({ kind: 'RequestTimer', requestId, token, delay });
  };
  const safety = () => {
    for (const media of state.engine.media) settle(media.requestId);
    state = { ...state, safetyGeneration: state.safetyGeneration + 1, audioBytes: 0, engine: { ...state.engine, publisher: null, media: [] } }; effects.push({ kind: 'StopRenderer' });
  };
  const fault = (reason: string) => {
    if (!state.closed) { safety(); effects.push({ kind: 'Gap', reason }, { kind: 'Cleanup' }); }
    if (state.pending && !state.engine.transaction) resolve(state.pending.effectId, null, reason);
    for (const queued of state.backlog) if ('requestId' in queued && !state.engine.requests[queued.requestId]) resolve(queued.requestId, null, reason);
    for (const [id, r] of Object.entries(state.engine.requests)) {
      resolve(id, null, r.tolerant || state.engine.writes.some(w => w.requestId === id && w.status === 'invoked') ? undefined : reason);
    }
    state = { ...state, closed: true, pending: null, backlog: [], capabilities: [], preparedProofs: [], reconciliation: { kind: 'required', reason, responseRef: null, priorPhase: state.phase.kind }, audioBytes: 0, retainedBytes: 0, retainedCount: 0 };
    engine({ requests: {}, transaction: null, snapshot: null, writes: [], writer: null, media: [], publisher: null, finishes: [], preparing: [], promotions: [], providerTimer: null, tools: 0, toolLaunches: [], policies: [] });
  };
  const nextWriter = () => {
    if (state.engine.writer) return;
    const w = state.engine.writes.find(w => w.status === 'waiting' && !(w.scope && interrupted())); if (!w) return;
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
      const w: WriteRecord = { scope: item.scope ?? null, captureRef: item.captureRef ?? null, id, operation: item.id, frame: { ...(item.frame as object), event_id: (item.frame as { event_id?: string }).event_id ?? clientEventId(item.id ?? id) }, requestId, generation, positive: item.positive, status: 'waiting', expiresAt: item.scope ? state.capabilities.find(c => c.object === item.scope)?.expiresAt ?? event.time.elapsed : event.time.elapsed + 2000 };
      engine({ writes: [...state.engine.writes, w] }); effects.push({ kind: 'WriterTimer', id, stage: 'entry', delay: Math.max(0, w.expiresAt - event.time.elapsed) }); nextWriter();
    } else if (item.kind === 'Media') {
      const frame = realtimeEvent(item.frame);
      if (frame.type !== 'response.output_audio.delta' && frame.type !== 'response.output_audio_transcript.delta') { settle(requestId); return; } const bytes = frame.type === 'response.output_audio.delta' ? Buffer.byteLength(frame.delta, 'base64') : 0;
      if (generation !== state.safetyGeneration || interrupted() || state.closed || state.reconciliation.kind === 'required') { settle(requestId); return; }
      if (state.audioBytes + bytes > 0 && state.audioBytes + bytes > state.maxAudioBytes) { safety(); state = { ...state, reconciliation: { kind: 'required', reason: 'realtime-audio-overflow', responseRef: null, priorPhase: state.phase.kind } }; effects.push({ kind: 'Gap', reason: 'realtime-audio-overflow' }, { kind: 'RunWork', requestId, generation: state.safetyGeneration, work: { kind: 'Request', action: { kind: 'overflow', input: { responseId: frame.response_id } } } }); return; }
      state = { ...state, audioBytes: state.audioBytes + bytes };
      const id = `media:${event.sequence}:${effects.length}`;
      engine({ media: [...state.engine.media, { id, generation, responseId: frame.response_id, bytes, requestId, frame: item.frame, published: false }] }); nextPublication();
    } else if (item.kind === 'WaitFinish') { engine({ finishes: [...state.engine.finishes.filter(f => f.requestId !== requestId), { id: item.id, requestId }] }); armRequest(requestId); }
    else if (item.kind === 'FinishReady') { for (const f of state.engine.finishes) { effects.push({ kind: 'RunWork', requestId: f.requestId, generation, work: { kind: 'Request', action: { kind: 'finish', input: { id: f.id } } } }); } engine({ finishes: [] }); settle(requestId); }
    else if (item.kind === 'Fail') settle(requestId, undefined, item.reason);
    else if (item.kind === 'Fatal') { fault(item.reason); settle(requestId, undefined, item.reason); }
    else if (item.kind === 'Gap') { effects.push({ kind: 'Gap', reason: item.reason }); settle(requestId); }
    else {
      if (item.kind === 'Policy') engine({ policies: [...state.engine.policies, { requestId, item: item.item }] });
      if (item.kind === 'Tool') engine({ tools: state.engine.tools + 1, toolLaunches: [...state.engine.toolLaunches, { requestId, callId: item.call.callId, generation, launched: false }] });
      if (item.kind === 'Preparation') engine({ preparing: [...state.engine.preparing, { requestId, ref: item.response.ref, generation, launched: false }] });
      effects.push({ kind: 'RunWork', requestId, work: item, generation });
    }
  };
  const nextPolicy = () => {
    const head = state.engine.policies[0]; if (!head?.decision || head.launched) return;
    engine({ policies: state.engine.policies.map(p => p === head ? { ...p, launched: true } : p) });
    effects.push({ kind: 'RunWork', requestId: head.requestId, generation: state.safetyGeneration, work: { kind: 'Request', action: { kind: 'policy', input: { item: head.item, decision: head.decision } } } });
  };
  const owner = (current: VoiceReadState) => { const provider = current.providerState; return current.fence === state.fence && current.providerEpoch === state.epoch && !!provider && typeof provider === 'object' && !Array.isArray(provider) && 'incarnation' in provider && provider.incarnation === state.incarnation; };
  switch (event.kind) {
    case 'ProviderExpired': {
      const timer = state.engine.providerTimer;
      if (!timer || timer.token !== event.token || event.time.provider < timer.deadline || state.closed) return finish();
      engine({ providerTimer: null }); safety();
      state = { ...state, reconciliation: { kind: 'required', reason: 'response-create-unknown', responseRef: state.engine.snapshot?.response?.response.ref ?? null, priorPhase: state.phase.kind } };
      effects.push({ kind: 'RunWork', requestId: `expiry:${event.token}`, generation: state.safetyGeneration, work: { kind: 'Request', action: { kind: 'tick', input: {} } } }); return finish();
    }
    case 'PolicyFinished': {
      const p = state.engine.policies.find(p => p.requestId === event.requestId && p.item === event.item); if (!p) return finish();
      engine({ policies: state.engine.policies.map(other => other === p ? { ...other, decision: event.decision } : other) });
      effects.push({ kind: 'CancelPolicy', requestId: event.requestId, item: event.item });
      nextPolicy();
      return finish();
    }
    case 'WorkAdmissionRequested': {
      let allowed = event.generation === state.safetyGeneration && !state.closed && !interrupted() && state.reconciliation.kind === 'clear';
      if (event.work.kind === 'Policy') {
        const policy = event.work; allowed = !state.closed && state.engine.policies.some(p => p.requestId === event.requestId && p.item === policy.item);
      } else if (event.work.kind === 'Preparation') {
        const p = state.engine.preparing.find(p => p.requestId === event.requestId && p.ref === (event.work as Extract<AdapterWork, { kind: 'Preparation' }>).response.ref);
        allowed = !state.closed && !!p && !p.launched && state.reconciliation.kind === 'clear';
        if (allowed) engine({ preparing: state.engine.preparing.map(other => other === p ? { ...other, launched: true } : other) });
      } else if (event.work.kind === 'Tool') {
        const tool = event.work;
        const p = state.engine.toolLaunches.find(p => p.requestId === event.requestId && p.callId === tool.call.callId);
        allowed &&= !!p && !p.launched && p.generation === event.generation;
        if (allowed) engine({ toolLaunches: state.engine.toolLaunches.map(other => other === p ? { ...other, launched: true } : other) });
      } else allowed = false;
      effects.push({ kind: 'Decision', allowed }); return finish();
    }
    case 'PreparationFinished': {
      const p = state.engine.preparing.find(p => p.requestId === event.requestId); if (!p) return finish();
      const entry = state.capabilities.find(c => c.object === event.scope);
      if (!event.success && state.pending) resolve(event.requestId, null, 'Response preparation deadline exceeded.');
      const success = event.success && p.launched && !state.closed && (!event.scope || !!entry && event.time.elapsed < entry.expiresAt);
      if (success && entry) state = { ...state, preparedProofs: [...state.preparedProofs.filter(proof => proof.responseRef !== entry.responseRef).slice(-31), { responseRef: entry.responseRef }] };
      for (const w of [...state.engine.writes]) if (w.scope === event.scope && w.scope && w.status !== 'invoked') {
        const refused = reduceEngine(state, { ...event, kind: 'WriterSettled', id: w.id, outcome: 'refused', reason: 'Preparation context expired before invocation.' })!;
        state = refused.state; effects.push(...refused.effects);
      }
      state = { ...state, capabilities: state.capabilities.filter(c => c.object !== event.scope) };
      engine({ preparing: state.engine.preparing.filter(other => other !== p) }); effects.push({ kind: 'CancelPreparation', requestId: event.requestId });
      effects.push({ kind: 'RunWork', requestId: event.requestId, generation: state.safetyGeneration, work: { kind: 'Request', action: { kind: 'prepared', input: { ref: p.ref, success } } } }); return finish();
    }
    case 'CommitAdmissionRequested': {
      const current = event.current;
      effects.push({ kind: 'Decision', allowed: state.pending?.effectId === event.effectId && !!state.engine.requests[state.engine.transaction?.requestId ?? ''] && event.generation === state.safetyGeneration && (!state.closed || event.recovery) && current.fence === state.fence && current.providerEpoch === state.epoch && (state.engine.transaction?.action.kind === 'initialize' || owner(current)) }); return finish();
    }
    case 'ToolFinished': {
      const launch = state.engine.toolLaunches.find(p => p.requestId === event.requestId && p.callId === event.callId); if (!launch) return finish();
      effects.push({ kind: 'CancelTool', requestId: event.requestId, callId: event.callId });
      state = { ...state, capabilities: state.capabilities.filter(c => c.kind !== 'tool' || c.callId !== event.callId) };
      engine({ tools: Math.max(0, state.engine.tools - 1), toolLaunches: state.engine.toolLaunches.filter(p => p !== launch) });
      if (event.failed) work(event.requestId, { kind: 'Request', action: { kind: 'no-execution', input: { callId: event.callId, reason: 'host-rejected' } } });
      settle(event.requestId);
      if (!state.engine.tools) { for (const promotion of state.engine.promotions) effects.push({ kind: 'RunWork', requestId: promotion.requestId, generation: state.safetyGeneration, work: { kind: 'Request', action: promotion.action } }); engine({ promotions: [] }); }
      return finish();
    }
    case 'ContextWriteRequested': {
      engine({ requests: { ...state.engine.requests, [event.requestId]: { timerToken: null, tolerant: false, count: 1, value: null, error: null, bytes: 0 } } });
      armRequest(event.requestId, Math.max(0, (state.capabilities.find(c => c.object === event.scope)?.expiresAt ?? event.time.elapsed) - event.time.elapsed));
      work(event.requestId, { kind: 'Write', id: `context:${state.epoch}:${event.requestRef}`, positive: true, scope: event.scope, frame: { ...hostContextItem(`grant-${event.requestRef}`, event.context) as object, event_id: event.requestId } }, event.safetyGeneration);
      settle(event.requestId); return finish();
    }
    case 'AdapterRequested': {
      const a = event.action; let replay = false;
      if (state.closed && a.kind !== 'fault') { resolve(event.requestId, null, state.reconciliation.kind === 'required' ? state.reconciliation.reason : 'Realtime closed.'); return finish(); }
      if (!state.engine.requests[event.requestId]) {
        if (!['provider', 'clear', 'cancel', 'finish', 'fault', 'tick'].includes(a.kind) && Object.values(state.engine.requests).filter(r => !r.bytes).length >= 64) { resolve(event.requestId, null, 'Realtime request queue full.'); return finish(); }
        const bytes = a.kind === 'provider' ? Buffer.byteLength(JSON.stringify(a.input)) : 0;
        if (bytes && (state.retainedCount >= 256 || state.retainedBytes + bytes > state.maxAudioBytes + 256000)) {
          fault('provider-event-overflow-replace-epoch'); resolve(event.requestId, null, 'Realtime event queue full.'); return finish();
        }
        engine({ requests: { ...state.engine.requests, [event.requestId]: { timerToken: null, tolerant: a.kind === 'promote' || a.kind === 'tick' || a.kind === 'provider' && (a.input as { frame: { type: string } }).frame.type === 'response.done', count: 1, value: null, error: null, bytes } } });
        state = { ...state, retainedBytes: state.retainedBytes + bytes, retainedCount: state.retainedCount + (bytes ? 1 : 0) };
        armRequest(event.requestId);
      }
      if (a.kind === 'clear' && !state.engine.snapshot && state.pending) { state = { ...state, backlog: [...state.backlog, event] }; return finish(); }
      if (a.kind === 'clear' && state.engine.snapshot) {
        const id = (a.input as { id: string }).id;
        // Confirmed replay is a lookup only; never fence a later generation.
        if (state.engine.interruptIds.includes(id)) {
          if (state.phase.kind === 'interrupting' && state.phase.interruption.id === id && state.phase.interruption.plan.kind === 'confirmed') {
            settle(event.requestId, state.phase.interruption.plan.value as unknown as VoiceJson); return finish();
          }
          // The durable ledger returns the original plan for superseded/completed IDs.
          replay = true;
        }
      }
      if (a.kind === 'clear' || a.kind === 'cancel') {
        // Ingress only, never repeat safety advancement when draining the backlog.
        if (event.safetyGeneration === undefined && !replay) { safety(); if (a.kind === 'clear') {
          const id = (a.input as { id: string }).id;
          const preparation = state.phase.kind === 'preparing' ? state.phase.attempt : state.phase.kind === 'interrupting' ? state.phase.interruption.preparation : null;
          const observed = state.engine.snapshot?.response ?? null;
          const response = observed ? { ...observed, invoked: observed.invoked || state.phase.kind === 'interrupting' && !!state.phase.interruption.response?.invoked || state.phase.kind === 'creating' && state.phase.admission === 'admitted' || state.engine.writes.some(w => (w.frame as { type: string }).type === 'response.create' && w.status === 'invoked') } : null;
          state = { ...state, phase: { kind: 'interrupting', interruption: { id: id as import('./state.js').InterruptionId, plan: { kind: 'pending' }, response, preparation, truncates: [], finishRequested: false } } };
        } }
      }
      if (a.kind === 'tick' && state.engine.snapshot?.providerDeadline !== null && state.engine.snapshot?.providerDeadline !== undefined && event.time.provider >= state.engine.snapshot.providerDeadline && state.reconciliation.kind === 'clear') {
        safety(); state = { ...state, reconciliation: { kind: 'required', reason: 'response-create-unknown', responseRef: state.engine.snapshot.response?.response.ref ?? null, priorPhase: state.phase.kind } };
      }
      if (a.kind === 'promote' && state.engine.tools > 0) { engine({ promotions: [...state.engine.promotions, event] }); return finish(); }
      const action = a.kind === 'clear' && !('observedInvocation' in (a.input as object)) && state.phase.kind === 'interrupting' ? { ...a, input: { ...(a.input as object), invocationRef: state.phase.interruption.response?.response.ref ?? null, observedInvocation: state.phase.interruption.response?.invoked ?? false } } : a;
      if (state.pending) { state = { ...state, backlog: [...state.backlog, { ...event, action, safetyGeneration: event.safetyGeneration ?? state.safetyGeneration }] }; return finish(); }
      const effectId = `transaction:${event.sequence}` as EffectId;
      // Preserve ingress authority; Persist uses the current generation only for journal admission.
      const request = { ...event, action, safetyGeneration: event.safetyGeneration ?? state.safetyGeneration, ...(state.engine.snapshot ? { expectedRevision: state.engine.snapshot.revision } : {}) };
      state = { ...state, pending: { effectId, safetyGeneration: state.safetyGeneration } }; engine({ transaction: request });
      armRequest(event.requestId);
      effects.push({ kind: 'Persist', authority: null, effectId, safetyGeneration: state.safetyGeneration, event: request }); return finish();
    }
    case 'JournalCommitted': case 'JournalFailed': {
      if (!state.engine.transaction || state.pending?.effectId !== event.effectId) return null;
      const request = state.engine.transaction;
      const timed = state.engine.requests[request.requestId];
      if (timed) engine({ requests: { ...state.engine.requests, [request.requestId]: { ...timed, timerToken: null } } });
      effects.push({ kind: 'CancelRequestTimer', requestId: request.requestId });
      state = { ...state, pending: null }; engine({ transaction: null });
      if (event.kind === 'JournalFailed') {
        if (event.reason === 'stale-admission' && timed) { state = { ...state, backlog: [request, ...state.backlog] }; return finish(); }
        if (event.reason === 'admission-refused' || event.reason === 'stale-admission') {
          if (request.action.kind === 'clear' && state.phase.kind === 'interrupting' && state.phase.interruption.id === (request.action.input as { id: string }).id) {
            const snapshot = state.engine.snapshot; const ref = snapshot?.response;
            if (snapshot?.interruptPlan) state = { ...state, phase: { kind: 'interrupting', interruption: { ...state.phase.interruption, id: snapshot.interruptPlan.interruptionId as import('./state.js').InterruptionId, plan: { kind: 'confirmed', value: snapshot.interruptPlan } } } };
            else if (snapshot?.protocol.preparationPending && state.phase.interruption.preparation) state = { ...state, phase: { kind: 'preparing', attempt: state.phase.interruption.preparation } };
            else if (ref?.responseId) state = { ...state, phase: { kind: 'active', response: ref.response, responseId: ref.responseId } };
            else if (ref) state = { ...state, phase: { kind: 'creating', response: ref.response, effectId: event.effectId, ...(ref.invoked ? { admission: 'admitted', deadline: snapshot!.providerDeadline ?? event.time.provider } : { admission: 'not-admitted', deadline: null }) } };
            else state = { ...state, phase: { kind: 'idle', waiting: snapshot?.waiting ?? null } };
          }
          if (request.action.kind === 'policy') { engine({ policies: state.engine.policies.filter(p => p.requestId !== request.requestId) }); nextPolicy(); }
          settle(request.requestId, undefined, event.error instanceof Error ? event.error.message : 'Admission refused.'); return finish();
        }
        fault(event.error instanceof Error ? event.error.message : `journal-${event.reason}-requires-reconciliation`);
        if (request.action.kind !== 'initialize' && request.action.kind !== 'fault') { effects.push({ kind: 'Gap', reason: 'response-create-unknown' }, { kind: 'RunWork', requestId: 'fault-report', generation: state.safetyGeneration, work: { kind: 'Request', action: { kind: 'fault', input: {} } } }); }
        effects.push({ kind: 'Gap', reason: `journal-${event.reason === 'lease-lost' ? 'lease-lost' : 'storage'}-requires-reconciliation` });
        for (const id of Object.keys(state.engine.requests)) { resolve(id, null, event.error instanceof Error ? event.error.message : 'Journal requires reconciliation.'); effects.push({ kind: 'CancelRequestTimer', requestId: id }); }
        engine({ requests: {}, writes: [], preparing: [], finishes: [] }); state = { ...state, backlog: [], retainedBytes: 0, retainedCount: 0 }; return finish();
      }
      const r = event.value as unknown as DurableResult;
      engine({ initialized: true, snapshot: r.snapshot, sessionId: event.current.descriptor.sessionId, interruptIds: Object.keys(event.current.operations).filter(id => id.startsWith(`interrupt:${state.epoch}:`)).map(id => id.slice(`interrupt:${state.epoch}:`.length)) });
      if (state.closed) { settle(request.requestId); return finish(); }
      if (request.action.kind === 'clear') for (const w of [...state.engine.writes]) {
        if (!w.positive || w.scope || w.status === 'invoked' || w.generation === state.safetyGeneration) continue;
        const refused = reduceEngine(state, { ...event, kind: 'WriterSettled', id: w.id, outcome: 'refused' })!;
        state = refused.state; effects.push(...refused.effects);
      }
      const deadline = r.snapshot.reconciliation.kind === 'clear' ? r.snapshot.providerDeadline : null;
      if (deadline === null) { engine({ providerTimer: null }); effects.push({ kind: 'CancelProviderTimer' }); }
      else if (state.engine.providerTimer?.deadline !== deadline) {
        const token = `provider:${event.effectId}:${deadline}`;
        engine({ providerTimer: { token, deadline } }); effects.push({ kind: 'ProviderTimer', token, delay: Math.max(0, deadline - event.time.provider) });
      }
      // Durable termination of a preparation also retires its volatile authority and
      // parked writers. A later finish must never revive the cancelled attempt.
      if (!r.snapshot.protocol.preparationPending && ['cancel', 'reconcile', 'prepared'].includes(request.action.kind)) {
        const scopes = state.capabilities.filter(c => c.kind === 'preparation');
        for (const p of state.engine.preparing) { effects.push({ kind: 'CancelPreparation', requestId: p.requestId }); settle(p.requestId); }
        engine({ preparing: [] });
        state = { ...state, capabilities: state.capabilities.filter(c => c.kind !== 'preparation'), preparedProofs: state.preparedProofs.filter(p => !scopes.some(c => c.responseRef === p.responseRef)) };
        if (state.phase.kind === 'interrupting') state = { ...state, phase: { kind: 'interrupting', interruption: { ...state.phase.interruption, preparation: null } } };
        for (const w of [...state.engine.writes]) if (w.scope && w.status !== 'invoked') {
          const refused = reduceEngine(state, { ...event, kind: 'WriterSettled', id: w.id, outcome: 'refused', reason: 'Preparation retired before invocation.' })!;
          state = refused.state; effects.push(...refused.effects);
        }
      }
      const same = request.safetyGeneration === state.safetyGeneration;
      const providerFrame = request.action.kind === 'provider' ? realtimeEvent((request.action.input as { frame: VoiceJson }).frame) : null;
      const terminalObserved = providerFrame?.type === 'response.done' && previous.engine.snapshot?.response?.responseId === providerFrame.response.id;
      const createObserved = providerFrame?.type === 'response.created' && previous.engine.snapshot?.response?.responseId === null && r.snapshot.response?.responseId === providerFrame.response.id;
      if (request.action.kind === 'initialize' && r.snapshot.interruptPlan) state = { ...state, phase: { kind: 'interrupting', interruption: { id: r.snapshot.interruptPlan.interruptionId as import('./state.js').InterruptionId, plan: { kind: 'confirmed', value: r.snapshot.interruptPlan }, response: r.snapshot.response, preparation: null, truncates: [], finishRequested: false } } };
      { // Committed facts survive a later safety ingress; only media is generation-bound.
        if (r.snapshot.reconciliation.kind === 'required') state = { ...state, reconciliation: r.snapshot.reconciliation };
        else if (request.action.kind === 'finish' && r.snapshot.interruptPlan === null || request.action.kind === 'reconcile' || request.action.kind === 'prepared' && !(request.action.input as { success: boolean }).success || terminalObserved || createObserved) state = { ...state, reconciliation: { kind: 'clear' } };
        if (state.phase.kind === 'interrupting' && (state.phase.interruption.plan.kind === 'confirmed' || request.action.kind === 'finish' && (request.action.input as { id: string }).id === state.phase.interruption.id) && r.snapshot.interruptPlan === null && (request.action.kind === 'finish' || request.action.kind === 'provider' || request.action.kind === 'prepared' || request.action.kind === 'reconcile')) {
          const attempt = state.phase.interruption.preparation;
          state = { ...state, reconciliation: r.snapshot.reconciliation, phase: attempt && r.snapshot.protocol.preparationPending && state.engine.preparing.length ? { kind: 'preparing', attempt } : { kind: 'idle', waiting: r.snapshot.waiting } };
          engine({ writes: state.engine.writes.map(w => w.scope ? { ...w, generation: state.safetyGeneration } : w) }); nextWriter();
        }
        const ref = r.snapshot.response;
        if (request.action.kind === 'clear') { const id = (request.action.input as { id: string }).id; engine({ interruptIds: [...new Set([...state.engine.interruptIds, id])] }); }
        if (state.phase.kind === 'interrupting' && r.snapshot.interruptPlan?.interruptionId === state.phase.interruption.id) state = { ...state, phase: { kind: 'interrupting', interruption: { ...state.phase.interruption, plan: { kind: 'confirmed', value: r.snapshot.interruptPlan } } } };
        if (!interrupted() && r.snapshot.phase === 'creating' && ref) state = { ...state, phase: { kind: 'creating', response: ref.response, effectId: event.effectId, ...(r.snapshot.providerDeadline === null && !(state.phase.kind === 'creating' && state.phase.response.ref === ref.response.ref && state.phase.admission === 'admitted') ? { admission: 'not-admitted', deadline: null } : { admission: 'admitted', deadline: r.snapshot.providerDeadline ?? (state.phase.kind === 'creating' && state.phase.admission === 'admitted' ? state.phase.deadline : event.time.provider) }) } };
        if (!interrupted() && r.snapshot.phase === 'active' && ref?.responseId) state = { ...state, phase: { kind: 'active', response: ref.response, responseId: ref.responseId } };
        else if (!interrupted() && r.snapshot.phase === 'idle') state = { ...state, phase: { kind: 'idle', waiting: r.snapshot.waiting } };
      }
      for (const item of r.work) {
        if (!same && item.kind === 'Media') continue;
        work(request.requestId, item, request.safetyGeneration);
      }
      if (request.action.kind === 'policy') { engine({ policies: state.engine.policies.filter(p => p.requestId !== request.requestId) }); nextPolicy(); }
      settle(request.requestId, r.value === null ? undefined : r.value); return finish();
    }
    case 'AdapterSettled': settle(event.requestId, event.value, event.error); return finish();
    case 'AdapterWork': if (!state.closed) work(event.requestId, event.work); return finish();
    case 'WriterEntryDeferred': {
      const w = state.engine.writes.find(w => w.id === event.id); if (w?.status === 'waiting') effects.push({ kind: 'EnterWriter', id: w.id, frame: w.frame }); return finish();
    }
    case 'PublicationDeferred': {
      const m = state.engine.media.find(m => m.id === event.id); if (!m) return finish();
      if (m.published) return reduceEngine(state, { ...event, kind: 'PublishCompleted' });
      effects.push({ kind: 'PublishMedia', id: m.id, requestId: m.requestId, frame: m.frame }); return finish();
    }
    case 'WriterParkRequested': {
      const w = state.engine.writes.find(w => w.id === event.id);
      const allowed = !!w?.scope && w.status === 'waiting' && interrupted() && event.time.elapsed < w.expiresAt && state.capabilities.some(c => c.object === w.scope);
      if (allowed) { engine({ writer: null }); nextWriter(); }
      effects.push({ kind: 'Decision', allowed }); return finish();
    }
    case 'WriterEntryRequested': {
      const w = state.engine.writes.find(w => w.id === event.id);
      let committed = !w?.operation;
      if (w?.operation) {
        const receipt = event.current.operations[w.operation]; committed = !!receipt && receipt.status !== 'rejected' && receipt.effect !== 'none';
        if ((w.frame as { type: string }).type === 'response.create' && owner(event.current)) {
          const snapshot = readRealtimeSnapshot(event.current.providerState, state.epoch);
          committed &&= snapshot.phase === 'creating' && !snapshot.protocol.cancelRequested && snapshot.reconciliation.kind === 'clear' && !!snapshot.response && w.operation === (event.current.operations[`response:${state.epoch}:${snapshot.response.response.ref}`]?.result as { createId?: string } | null)?.createId && !snapshot.response.invoked;
        }
      }
      const allowed = (!w?.captureRef || event.captureAllowed === true) && event.bufferedAmount <= 256000 && !!w && committed && w.status === 'waiting' && owner(event.current) && !state.closed && event.time.elapsed < w.expiresAt
        && (!w.operation || !!event.current.operations[w.operation]) && (!w.scope || state.capabilities.some(c => c.object === w.scope && c.status === 'live' && event.time.elapsed < c.expiresAt)) && (!w.positive || w.generation === state.safetyGeneration && !interrupted() && state.reconciliation.kind === 'clear');
      if (allowed) engine({ writes: state.engine.writes.map(v => v === w ? { ...v, status: 'permitted' } : v) });
      effects.push({ kind: 'Decision', allowed }); return finish();
    }
    case 'WriterInvoking': {
      const w = state.engine.writes.find(w => w.id === event.id); const allowed = !!w && w.status === 'permitted' && !state.closed && event.time.elapsed < w.expiresAt && (!w.positive || w.generation === state.safetyGeneration && !interrupted() && state.reconciliation.kind === 'clear');
      if (allowed) {
        engine({ writes: state.engine.writes.map(v => v === w ? { ...v, status: 'invoked' } : v) });
        effects.push({ kind: 'WriterTimer', id: w.id, stage: 'completion' });
        if ((w.frame as { type: string }).type === 'response.create') {
          const ref = state.engine.snapshot?.response?.response.ref; state = { ...state, preparedProofs: state.preparedProofs.filter(p => p.responseRef !== `response:${state.epoch}:${ref}`) };
          if (state.phase.kind === 'creating') state = { ...state, phase: { ...state.phase, admission: 'admitted', deadline: addProviderDuration(event.time.provider, durationMs(2000)) } };
          retain(w.requestId); effects.push({ kind: 'RunWork', requestId: w.requestId, generation: w.generation, work: { kind: 'Request', action: { kind: 'invoked', input: { id: w.operation, admittedAt: event.time.provider } } } }); }
      }
      effects.push({ kind: 'Decision', allowed }); return finish();
    }
    case 'WriterAdvanced': if (state.engine.writer === event.id) engine({ writer: null }); nextWriter(); return finish();
    case 'WriterExpired': {
      const w = state.engine.writes.find(w => w.id === event.id);
      if (!w || (event.stage === 'completion') !== (w.status === 'invoked')) return finish();
      return reduceEngine(state, { ...event, kind: 'WriterSettled', outcome: 'failed', reason: 'Writer deadline exceeded.' });
    }
    case 'WriterSettled': {
      const w = state.engine.writes.find(w => w.id === event.id); if (!w) return finish();
      effects.push({ kind: 'CancelWriter', id: w.id });
      const request = state.engine.requests[w.requestId];
      if (w.scope && request) { engine({ requests: { ...state.engine.requests, [w.requestId]: { ...request, timerToken: null } } }); effects.push({ kind: 'CancelRequestTimer', requestId: w.requestId }); }
      engine({ writes: state.engine.writes.filter(v => v !== w), ...(state.engine.writer === w.id ? { writer: null } : {}) });
      if (event.outcome !== 'completed') {
        const refused = w.status !== 'invoked'; retain(w.requestId);
        effects.push({ kind: 'RunWork', requestId: w.requestId, generation: state.safetyGeneration, work: { kind: 'Request', action: { kind: 'write-failed', input: { id: w.operation, refused } } } });
        settle(w.requestId, undefined, refused && interrupted() && (w.frame as { type: string }).type === 'response.create' ? undefined : event.reason ?? (refused && state.reconciliation.kind === 'clear' ? 'Provider write refused before invocation (backpressure/deadline); retry.' : 'Response requires host reconciliation.'));
      } else {
        if (w.operation?.startsWith(`completion-context:${state.epoch}:`)) {
          retain(w.requestId); effects.push({ kind: 'RunWork', requestId: w.requestId, generation: state.safetyGeneration, work: { kind: 'Request', action: { kind: 'write-completed', input: { id: w.operation } } } });
        }
        settle(w.requestId);
      }
      nextWriter(); return finish();
    }
    case 'PublishAdmission': {
      const media = state.engine.media.find(m => m.id === event.id);
      const allowed = !!media && !media.published && media.generation === state.safetyGeneration && !state.closed && !interrupted() && owner(event.current);
      if (allowed) engine({ media: state.engine.media.map(m => m === media ? { ...m, published: true } : m) });
      effects.push({ kind: 'Decision', allowed }); return finish();
    }
    case 'PublishCompleted': { const m = state.engine.media.find(m => m.id === event.id); if (!m) return finish();
      if (!m.published) state = { ...state, audioBytes: state.audioBytes - m.bytes };
      engine({ publisher: null, media: state.engine.media.filter(other => other !== m) }); settle(event.requestId); nextPublication(); return finish(); }
    case 'Drained':
      if (!Number.isSafeInteger(event.bytes) || event.bytes < 0 || event.bytes > state.audioBytes - state.engine.media.filter(m => !m.published).reduce((sum, m) => sum + m.bytes, 0)) { effects.push({ kind: 'Reject', requestId: 'drained', reason: 'Invalid drain.' }); return finish(); }
      state = { ...state, audioBytes: state.audioBytes - event.bytes }; return finish();
    case 'RequestExpired': {
      if (state.engine.requests[event.requestId]?.timerToken !== event.token) return finish();
      if (state.closed) { settle(event.requestId, undefined, 'Realtime recovery journal deadline exceeded.'); return finish(); }
      if (state.engine.preparing.some(p => p.requestId === event.requestId) || state.engine.toolLaunches.some(t => t.requestId === event.requestId) || state.engine.promotions.some(p => p.requestId === event.requestId)) return finish();
      const parked = state.engine.writes.find(w => w.requestId === event.requestId && w.scope && w.status !== 'invoked');
      if (parked) return reduceEngine(state, { ...event, kind: 'WriterSettled', id: parked.id, outcome: 'refused', reason: 'Preparation context expired before invocation.' });
      const finishing = state.engine.finishes.some(f => f.requestId === event.requestId);
      if (!finishing && state.engine.requests[event.requestId]?.tolerant && state.engine.transaction?.requestId !== event.requestId) return finish();
      if (!finishing) {
        fault('realtime-request-timeout-replace-epoch');
        effects.push({ kind: 'Gap', reason: 'response-create-unknown' }, { kind: 'RunWork', requestId: 'fault-report', generation: state.safetyGeneration, work: { kind: 'Request', action: { kind: 'fault', input: {} } } });
        return finish();
      }
      resolve(event.requestId, null, state.engine.requests[event.requestId]!.tolerant && !state.engine.finishes.some(f => f.requestId === event.requestId) ? undefined : finishing ? 'Interrupt evidence missing; recover with replaceRealtimeEpoch.' : 'Realtime request deadline exceeded.');
      const requests = { ...state.engine.requests }; const r = requests[event.requestId]!; delete requests[event.requestId];
      engine({ requests, writes: state.engine.writes.filter(w => w.requestId !== event.requestId), writer: state.engine.writes.some(w => w.id === state.engine.writer && w.requestId === event.requestId) ? null : state.engine.writer, media: [], finishes: state.engine.finishes.filter(f => f.requestId !== event.requestId) });
      state = { ...state, backlog: state.backlog.filter(e => !('requestId' in e) || e.requestId !== event.requestId), retainedBytes: state.retainedBytes - r.bytes, retainedCount: state.retainedCount - (r.bytes ? 1 : 0) };
      effects.push({ kind: 'Gap', reason: 'response-create-unknown' }); nextWriter(); return finish();
    }
    case 'LocalClose':
      if (state.pending && !state.engine.transaction) resolve(state.pending.effectId, null, 'Realtime closed.');
      for (const queued of state.backlog) if ('requestId' in queued) resolve(queued.requestId, null, 'Realtime closed.');
      if (!state.closed) { safety(); effects.push({ kind: 'Cleanup' }); }
      state = { ...state, closed: true, pending: null, capabilities: [], preparedProofs: [], audioBytes: 0, retainedBytes: 0, retainedCount: 0, backlog: [] };
      for (const id of Object.keys(state.engine.requests)) { resolve(id, null, 'Realtime closed.'); effects.push({ kind: 'CancelRequestTimer', requestId: id }); }
      engine({ requests: {}, transaction: null, snapshot: null, writes: [], writer: null, media: [], publisher: null, preparing: [], finishes: [], providerTimer: null, tools: 0, promotions: [], toolLaunches: [], policies: [] }); resolve(event.requestId); return finish();
    case 'InvalidInput': return finish();
    default: return null;
  }
}
