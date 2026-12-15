import type { VoiceInterruptPlan, VoiceJson, VoiceOperation, VoiceState } from '../contracts.js';
import { addProviderDuration, durationMs, latestHostTimestamp, hostTimestamp, providerReached } from '../clock.js';
import { canonical, VoiceAdmissionError } from '../validation.js';
import { retirePlayback } from '../playback.js';
import { callKey, deliveryKey, responseKey, setResponseStatus, grantOf } from '../records.js';
import { captureInterruptPlan } from './interrupt-plan.js';
import { freshRealtimeSnapshot, readRealtimeSnapshot } from './state.js';
import type { ProviderDeadlineUtc } from '../clock.js';
import type { ResponseRef } from './state.js';
/** A portable correlation label, never a security credential. Admission checks
 * collisions against the durable operation ledger before any physical write. */
export function clientEventId(id: string): string {
  const lanes = [0x811c9dc5, 0x9e3779b9, 0x85ebca6b, 0xc2b2ae35];
  for (let i = 0; i < id.length; i++) for (let lane = 0; lane < lanes.length; lane++) {
    lanes[lane] = Math.imul(lanes[lane]! ^ id.charCodeAt(i), 0x01000193 + lane * 2) >>> 0;
  }
  return `client-${lanes.map(value => value.toString(16).padStart(8, '0')).join('')}`;
}
interface ActionFields { invocationRef: string | null; observedInvocation: boolean; item: string; decision: string; ref: string; success: boolean; id: string; admittedAt: ProviderDeadlineUtc; refused: boolean; index: number; ms: number; callId: string; operationId: string; result: VoiceJson; reason: string; outcome: string; responseId: string; taskRef: string; revision: number; text: string; narrate: boolean; audio: string; frame: VoiceJson; }
interface PendingCall { event: { response_id: string; call_id: string; status: string; name: string; arguments: string }; expiresAt: ProviderDeadlineUtc; incarnation: string; }
import type { AdapterRequest, AdapterWork, DurableResult } from './engine-state.js';
import type { RealtimeEvent } from './state.js';
import { fromSnapshot, snapshotOf } from './lane.js';
import { hostContextItem, realtimeEvent } from './protocol.js';

/** Owned fields: providerState, exact adapter operation keys, acceptedTurns,
 * lastActivityAt/lastHostTime/version, and captured playback retirement. All are
 * computed from the latest journal candidate; host ACK/task/media maps survive. */
export function reduceDurable(current: VoiceState, event: RealtimeEvent & { kind: 'AdapterRequested' }, incarnation: string, mode: 'relay' | 'sideband') {
  const s = structuredClone(current);
  if (s.fence !== event.fence || s.providerEpoch !== event.epoch) throw new VoiceAdmissionError('Stale Realtime epoch/fence.');
  const snapshot = s.providerState === null ? freshRealtimeSnapshot(event.epoch, incarnation) : readRealtimeSnapshot(s.providerState, event.epoch);
  if (event.expectedRevision !== undefined && snapshot.revision !== event.expectedRevision) throw new VoiceAdmissionError('Realtime provider revision changed; reconciliation required.');
  const l = fromSnapshot(snapshot); const a = event.action; const x = a.input as unknown as ActionFields;
  const work: AdapterWork[] = []; let value: VoiceJson = null;
  const notices: { kind: string; data: VoiceJson }[] = [];
  const now = event.time.provider; const epoch = event.epoch;
  const op = (id: string, payload: VoiceJson): VoiceOperation => ({ id, payload: canonical(payload), status: 'intent', effect: 'unknown', delivery: 'unknown', result: null });
  const request = (kind: AdapterRequest['kind'], input: VoiceJson = {}) => work.push({ kind: 'Request', action: { kind, input } });
  const send = (id: string, payload: VoiceJson, frame: VoiceJson, positive = false) => {
    const prior = s.operations[id];
    if (prior) { if (prior.payload !== canonical(payload)) throw new VoiceAdmissionError('Provider operation changed.'); if (prior.status !== 'rejected' || prior.effect !== 'none') return; }
    const eventId = clientEventId(prior ? `${id}:retry:${snapshot.revision}` : id);
    if (Object.keys(s.operations).some(key => key !== id && (s.operations[key]!.providerEventId ?? clientEventId(key)) === eventId)) throw new VoiceAdmissionError('Client correlation identity collision; retire logical session.');
    s.operations[id] = { ...op(id, payload), providerEventId: eventId }; notices.push({ kind: 'voice.operation', data: { id, status: 'intent' } }); work.push({ kind: 'Write', id, frame: { ...(frame as object), event_id: eventId }, positive });
  };
  const ack = (id: string, result: VoiceJson) => { const p = s.operations[id]; if (p) { p.status = 'accepted'; p.effect = 'complete'; p.delivery = 'delivered'; p.result = result; notices.push({ kind: 'voice.operation', data: { id, status: 'observed' } }); } };
  const enqueue = (ref: { ref: string; origin: 'input' | 'tool-result' | 'completion' }) => {
    const id = responseKey(epoch, ref.ref); if (s.operations[id]) return;
    s.operations[id] = { ...op(id, ref), effect: 'none', result: { phase: 'queued', origin: ref.origin } }; l.waiting ??= ref;
  };
  const queuedResponse = () => Object.values(s.operations).find(p => p.id.startsWith(`response:${epoch}:`) && p.effect === 'none' && p.status === 'intent' && (p.result as { phase?: string } | null)?.phase === 'queued');
  const policyPending = () => Object.values(s.operations).some(p => p.id.startsWith(`input-policy:${epoch}:`) && p.effect === 'unknown');
  const createId = () => l.current ? (s.operations[responseKey(epoch, l.current.ref)]?.result as { createId?: string } | null)?.createId ?? null : null;
  const cancel = (id: string) => send(`cancel:${epoch}:${id}`, { id }, { type: 'response.cancel', response_id: id });
  const cancelling = () => { if (l.current) { l.cancelRequested = true; if (l.phase === 'unknown') return; l.phase = 'cancelling'; l.deadline = addProviderDuration(now, durationMs(2000)); setResponseStatus(s.operations[responseKey(epoch, l.current.ref)], 'cancelling'); } };
  const interruptKey = (id: string) => `interrupt:${epoch}:${id}`;
  type InterruptEvidence = { plan: VoiceInterruptPlan; finishRequested: boolean; completed: boolean; buffer: string | null };
  const evidence = () => l.interruptionId ? s.operations[interruptKey(l.interruptionId)]?.result as unknown as InterruptEvidence | undefined : undefined;
  const buffer = () => s.operations[`output-buffer:${epoch}`]?.result as { responseId: string; drained: boolean } | undefined;
  const bindBuffer = (responseId: string) => {
    if (mode !== 'sideband') return;
    const id = `output-buffer:${epoch}`;
    s.operations[id] = { ...op(id, {}), status: 'accepted', effect: 'complete', result: { responseId, drained: false } };
    if (l.interrupting && evidence()) {
      evidence()!.buffer = responseId;
      send(`buffer-clear:${epoch}:${responseId}`, { responseId }, { type: 'output_audio_buffer.clear' });
    }
  };
  const complete = () => !!l.plan && (mode !== 'relay' || l.plan.targets.every(t => s.operations[`truncate:${epoch}:${t.item}:${t.contentIndex}`]?.effect === 'complete'))
    && (!l.current || !l.invoked && !l.responseId && l.phase !== 'unknown')
    && (!evidence()?.buffer || s.operations[`buffer-clear:${epoch}:${evidence()!.buffer}`]?.effect === 'complete');
  const release = () => {
    if (!l.interrupting || !evidence()?.finishRequested || !complete()) return;
    const fact = evidence()!; fact.completed = true;
    retirePlayback(s, event.time.host, l.interruptedGenerations);
    l.interruptedGenerations = []; l.interrupting = false; l.plan = null;
    notices.push({ kind: 'voice.playback', data: { speaking: s.speaking, listening: s.listening } });
    work.push({ kind: 'FinishReady' }, { kind: 'Promotion' });
  };
  if (a.kind === 'initialize') {
    // This is historical completion evidence, never a resumable preparation proof.
    const suspended = l.waiting && (s.operations[responseKey(epoch, l.waiting.ref)]?.result as { preparationObserved?: boolean } | null)?.preparationObserved;
    const recovered = l.incarnation !== incarnation && (l.current !== null || suspended);
    if (recovered && !l.current && l.waiting) { l.current = l.waiting; l.waiting = null; }
    if (recovered) { l.phase = 'unknown'; l.deadline = null; work.push({ kind: 'Gap', reason: 'response-create-unknown' });
      const receipt = s.operations[responseKey(epoch, l.current!.ref)]; if (receipt && receipt.effect === 'unknown') receipt.status = 'outcome-unknown';
      for (const p of Object.values(s.operations)) if (p.id.startsWith('grant:')) { const g = grantOf(p); if (g?.epoch === epoch && g.operation === null) g.revoked = true; }
    }
    for (const p of Object.values(s.operations)) if (p.id.startsWith(`eligibility:${epoch}:`) && p.effect === 'unknown') {
      const c = p.result as unknown as PendingCall;
      if (c.incarnation !== incarnation) { ack(p.id, { callId: c.event.call_id, eligibility: 'unknown' }); request('no-execution', { callId: c.event.call_id, reason: 'eligibility-unknown' }); work.push({ kind: 'Gap', reason: 'tool-eligibility-unknown' }); }
    }
    l.incarnation = incarnation;
  } else {
    if (l.incarnation !== incarnation) throw new VoiceAdmissionError('Stale Realtime incarnation.');
    switch (a.kind) {
      case 'fault': if (l.current) l.phase = 'unknown'; break;
      case 'attach': work.push({ kind: 'SessionUpdate' }); break;
      case 'capture': work.push({ kind: 'Write', id: null, positive: true, captureRef: x.ref, frame: { type: 'input_audio_buffer.append', audio: x.audio } }); break;
      case 'policy': {
        const item = x.item as string;
        ack(`input-policy:${epoch}:${item}`, { item });
        if (Object.hasOwn(s.acceptedTurns, item)) break;
        const deletion = s.operations[`delete:${epoch}:${item}`];
        if (deletion && !(deletion.status === 'rejected' && deletion.effect === 'none')) break;
        // While policy blocks an idle lane, reserve its future active slot as well as one waiting slot.
        const full = l.waiting && (l.phase !== 'idle' || Object.values(s.operations).filter(p => p.id.startsWith(`response:${epoch}:`) && p.status === 'intent' && p.effect === 'none').length >= 2);
        if (deletion || x.decision !== 'accepted' || full) {
          if (Object.keys(l.deletions).length >= 16) throw new Error('Deletion barrier full; replace provider epoch.');
          delete l.asr[item];
          l.deletions[item] = addProviderDuration(now, durationMs(2000));
          send(`delete:${epoch}:${item}`, { item }, { type: 'conversation.item.delete', item_id: item });
          notices.push({ kind: 'voice.input.rejected', data: { item, reason: 'overflow' } });
        } else {
          s.acceptedTurns[item] = l.asr[item] ?? '[audio input: transcription pending]'; delete l.asr[item]; s.lastActivityAt = event.time.host;
          enqueue({ ref: item, origin: 'input' }); notices.push({ kind: 'voice.input', data: { item, transcription: 'pending' } });
        }
        request('promote'); break;
      }
      case 'promote': {
        if (l.phase !== 'idle' || l.interrupting || l.userSpeaking || l.inputPending || policyPending() || Object.keys(l.deletions).length) break;
        if (!l.waiting && queuedResponse()) l.waiting = JSON.parse(queuedResponse()!.payload) as ResponseRef;
        if (!l.waiting) { const pending = Object.values(s.operations).find(p => p.id.startsWith(`followup:${epoch}:`) && p.effect === 'none');
          if (pending) { pending.effect = 'complete'; enqueue(pending.result as unknown as ResponseRef); } }
        if (!l.waiting) break;
        const ref = l.waiting; const p = s.operations[responseKey(epoch, ref.ref)]; if (!p || p.effect !== 'none') throw new Error('Unknown response cannot be resent.');
        p.effect = 'unknown'; p.result = { phase: 'preparing', origin: ref.origin }; l.waiting = null; l.current = ref; l.responseId = null; l.invoked = false; l.cancelRequested = false; l.phase = 'preparing'; l.deadline = null;
        if (queuedResponse()) l.waiting = JSON.parse(queuedResponse()!.payload) as ResponseRef;
        work.push({ kind: 'Preparation', response: ref }); break;
      }
      case 'prepared': {
        if (l.current?.ref !== x.ref || l.phase !== 'preparing') break;
        if (!x.success) {
          const p = s.operations[responseKey(epoch, x.ref)]!; p.status = 'rejected'; p.effect = 'none'; p.result = { phase: 'preparation-failed', origin: l.current!.origin };
          for (const p of Object.values(s.operations)) if (p.id.startsWith('grant:')) { const g = grantOf(p)!; if (g.responseRef === responseKey(epoch, x.ref) && g.operation === null) g.revoked = true; }
          l.phase = 'idle'; l.current = null; l.deadline = null; work.push({ kind: 'Fail', reason: 'Response preparation failed before provider write.' }, { kind: 'Gap', reason: 'response-prepare-failed' }); request('promote'); break;
        }
        if (l.interrupting) { const p = s.operations[responseKey(epoch, x.ref)]!; p.effect = 'none'; p.result = { phase: 'queued', origin: l.current!.origin, preparationObserved: true }; l.waiting = l.current; l.current = null; l.phase = 'idle'; break; }
        l.phase = 'creating'; l.deadline = null;
        const id = `create-attempt:${epoch}:${x.ref}:${snapshot.revision}`;
        s.operations[id] = op(id, { ref: x.ref, origin: l.current.origin }); notices.push({ kind: 'voice.operation', data: { id, status: 'intent' } });
        s.operations[responseKey(epoch, x.ref)]!.result = { phase: 'creating', origin: l.current.origin, createId: id };
        work.push({ kind: 'Write', id, positive: true, frame: { event_id: clientEventId(id), type: 'response.create', response: { metadata: { input_ref: x.ref, origin: l.current.origin } } } }); break;
      }
      case 'invoked':
        if (l.current && x.id === createId() && !['idle', 'active'].includes(l.phase)) { l.invoked = true; l.deadline = addProviderDuration(x.admittedAt, durationMs(2000)); }
        break;
      case 'write-failed': {
        const matching = createId() !== null && x.id === createId();
        if (x.refused && x.id && s.operations[x.id]) { s.operations[x.id]!.status = 'rejected'; s.operations[x.id]!.effect = 'none'; }
        if (l.current && matching && l.phase !== 'active' && l.phase !== 'idle') {
          const p = s.operations[responseKey(epoch, l.current.ref)]!;
          if (x.refused) {
            p.effect = 'none'; p.result = { phase: l.interrupting ? 'queued' : 'preparation-failed', origin: l.current.origin, preparationObserved: true };
            if (l.interrupting) l.waiting = l.current; else p.status = 'rejected';
            l.current = null; l.phase = 'idle'; l.deadline = null; if (!l.interrupting) request('promote');
          } else { l.phase = 'unknown'; work.push({ kind: 'Gap', reason: 'response-create-unknown' }); }
        } else if (!x.refused && !x.id?.startsWith(`create-attempt:${epoch}:`)) work.push({ kind: 'Gap', reason: 'provider-operation-unknown' });
        break;
      }
      case 'overflow': if (l.current && l.responseId === x.responseId) { cancelling(); cancel(l.responseId!); l.phase = 'unknown'; } break;
      case 'cancel':
        if (l.phase === 'preparing' && l.current) {
          const ref = l.current.ref;
          const p = s.operations[responseKey(epoch, ref)]!; p.status = 'rejected'; p.effect = 'none'; p.result = { phase: 'cancelled', origin: l.current.origin };
          for (const p of Object.values(s.operations)) if (p.id.startsWith('grant:')) { const g = grantOf(p); if (g?.responseRef === responseKey(epoch, ref) && g.operation === null) g.revoked = true; }
          l.phase = 'idle'; l.current = null; l.deadline = null; request('promote');
        } else { cancelling(); if (l.responseId) cancel(l.responseId); }
        break;
      case 'clear': {
        const key = interruptKey(x.id); const prior = s.operations[key];
        if (prior) { value = (prior.result as unknown as InterruptEvidence).plan as unknown as VoiceJson; break; }
        if (Object.keys(s.operations).filter(id => id.startsWith('interrupt:')).length >= 256) throw new VoiceAdmissionError('Interrupt evidence budget exhausted; retire logical session.');
        if (l.current?.ref === x.invocationRef && x.observedInvocation) l.invoked = true;
        const captured = captureInterruptPlan(s, epoch, x.id); const previous = l.plan;
        const targets = [...(previous?.targets ?? [])].map(t => ({ ...t, generationIds: [...t.generationIds] }));
        for (const t of captured.targets) {
          const existing = targets.find(p => p.item === t.item && p.contentIndex === t.contentIndex);
          if (existing) existing.generationIds = [...new Set([...existing.generationIds, ...t.generationIds])];
          else targets.push({ ...t, generationIds: [...t.generationIds] });
        }
        l.plan = { ...captured, retirementIds: [...new Set([...(previous?.retirementIds ?? []), ...captured.retirementIds])], targets };
        const owner = evidence()?.buffer ?? (mode === 'sideband' && buffer() && !buffer()!.drained ? buffer()!.responseId : null);
        s.operations[key] = { ...op(key, { id: x.id }), status: 'accepted', effect: 'complete', result: { plan: l.plan, finishRequested: false, completed: false, buffer: owner } as unknown as VoiceJson };
        l.interruptionId = x.id; l.interrupting = true; l.interruptedGenerations = [...l.plan.retirementIds];
        if (l.phase !== 'preparing' && (l.invoked || l.responseId)) cancelling();
        if (l.responseId) cancel(l.responseId);
        if (owner) send(`buffer-clear:${epoch}:${owner}`, { responseId: owner }, { type: 'output_audio_buffer.clear' });
        value = l.plan as unknown as VoiceJson; break;
      }
      case 'truncate':
        if (mode !== 'relay') throw new VoiceAdmissionError('WebRTC has no exact sample cutoff.');
        if (!l.interrupting || !l.plan?.targets.some(t => t.item === x.item && t.contentIndex === x.index)) throw new VoiceAdmissionError('Truncate is outside the confirmed interrupt plan.');
        send(`truncate:${epoch}:${x.item}:${x.index}`, { item: x.item, contentIndex: x.index, milliseconds: x.ms }, { type: 'conversation.item.truncate', item_id: x.item, content_index: x.index, audio_end_ms: x.ms }); break;
      case 'finish':
        if (!l.interrupting || l.interruptionId !== x.id) {
          if (!(s.operations[interruptKey(x.id)]?.result as unknown as InterruptEvidence | undefined)?.completed) throw new VoiceAdmissionError('Interrupt is unknown or superseded before completion.');
          break;
        }
        if (evidence()) evidence()!.finishRequested = true;
        // Unconsumed create authority is positive evidence of no provider effect.
        if (l.current && l.phase !== 'preparing' && !l.invoked && !l.responseId && l.phase !== 'unknown') {
          const p = s.operations[responseKey(epoch, l.current.ref)]!;
          const attempt = createId();
          if (attempt && s.operations[attempt]) { s.operations[attempt]!.status = 'rejected'; s.operations[attempt]!.effect = 'none'; }
          p.effect = 'none'; p.result = { phase: 'queued', origin: l.current.origin, preparationObserved: true };
          l.waiting = l.current; l.current = null; l.phase = 'idle'; l.deadline = null;
        }
        release();
        if (l.interrupting) work.push({ kind: 'WaitFinish', id: x.id });
        break;
      case 'function-output': {
        const id = deliveryKey(epoch, x.callId); const prior = s.operations[id]; const payload = { operationId: x.operationId, result: x.result };
        send(id, payload, { type: 'conversation.item.create', item: { type: 'function_call_output', call_id: x.callId, output: JSON.stringify(x.result) } });
        if (!prior) s.operations[`followup:${epoch}:${x.callId}`] = { ...op(`followup:${epoch}:${x.callId}`, { operationId: x.operationId }), result: { ref: `tool-result-${x.callId}`, origin: 'tool-result' } }; break;
      }
      case 'no-execution': {
        const id = callKey(epoch, x.callId); if (s.operations[id] || s.operations[deliveryKey(epoch, x.callId)]) { work.push({ kind: 'Gap', reason: 'tool-delivery-unknown' }); break; }
        s.operations[id] = { ...op(id, { reason: x.reason }), effect: 'none', result: { disposition: 'no-execution', reason: x.reason } };
        send(deliveryKey(epoch, x.callId), { reason: x.reason }, { type: 'conversation.item.create', item: { type: 'function_call_output', call_id: x.callId, output: JSON.stringify({ status: 'not-executed', reason: x.reason }) } }); break;
      }
      case 'reconcile-output': ack(deliveryKey(epoch, x.callId), { callId: x.callId }); { const p = s.operations[`followup:${epoch}:${x.callId}`]; if (p && p.effect === 'unknown') p.effect = 'none'; } request('promote'); break;
      case 'reconcile': {
        if (!['not-created', 'active', 'settled'].includes(x.outcome)) throw new VoiceAdmissionError('Invalid reconciliation outcome.');
        if (l.current?.ref !== x.ref || !['unknown', 'preparing', 'creating', 'cancelling'].includes(l.phase)) throw new VoiceAdmissionError('No matching unknown response.');
        if (l.responseId && (x.outcome === 'not-created' || x.outcome === 'active' && x.responseId !== l.responseId)) throw new VoiceAdmissionError('Reconciliation conflicts with observed response identity.');
        const p = s.operations[responseKey(epoch, x.ref)]!;
        if (x.outcome === 'active') { l.responseId = x.responseId; l.phase = 'active'; l.deadline = null; p.status = 'accepted'; p.effect = 'complete'; p.result = { responseId: x.responseId, status: 'active', origin: l.current!.origin }; bindBuffer(x.responseId); if (l.interrupting || l.cancelRequested) { cancelling(); cancel(x.responseId); } }
        else { p.status = x.outcome === 'settled' ? 'accepted' : 'rejected'; p.effect = x.outcome === 'settled' ? 'complete' : 'none'; p.result = { responseId: l.responseId, status: x.outcome === 'settled' ? 'completed' : 'not-created', origin: l.current.origin }; l.cancelRequested = false; l.phase = 'idle'; l.current = null; l.responseId = null; l.deadline = null; }
        request('promote'); break;
      }
      case 'complete':
        value = false;
        if (l.phase !== 'idle' || l.interrupting || l.waiting || l.userSpeaking || l.inputPending || policyPending() || Object.keys(l.deletions).length || s.connection !== 'ready' || !s.media) break;
        send(`completion-context:${epoch}:${x.taskRef}:${x.revision}`, { text: x.text }, hostContextItem(`result-${x.taskRef}-${x.revision}`, x.text), true);
        if (work.some(w => w.kind === 'Write' && w.id === `completion-context:${epoch}:${x.taskRef}:${x.revision}`)) s.operations[`completion-context:${epoch}:${x.taskRef}:${x.revision}`]!.result = { narration: x.narrate ? `completion-${x.taskRef}-${x.revision}` : null };
        value = work.some(w => w.kind === 'Write') || s.operations[`completion-context:${epoch}:${x.taskRef}:${x.revision}`]?.effect === 'complete'; break;
      case 'write-completed': {
        const p = s.operations[x.id]; if (!p || p.effect === 'complete') break;
        if (p.status !== 'intent') { work.push({ kind: 'Fail', reason: 'Completion context requires reconciliation.' }); break; }
        const narration = (p.result as { narration?: string } | null)?.narration;
        ack(x.id, { sent: true });
        if (narration) { enqueue({ ref: narration, origin: 'completion' }); request('promote'); }
        break;
      }
      case 'tick':
        if (l.deadline !== null && providerReached(now, l.deadline) && ['preparing', 'creating', 'cancelling'].includes(l.phase)) { l.phase = 'unknown'; work.push({ kind: 'Gap', reason: 'response-create-unknown' }); }
        if (l.inputDeadline !== null && providerReached(now, l.inputDeadline)) work.push({ kind: 'Fatal', reason: 'input-commit-unconfirmed-replace-epoch' });
        if (Object.values(l.deletions).some(d => providerReached(now, d))) work.push({ kind: 'Fatal', reason: 'input-delete-unconfirmed-replace-epoch' });
        for (const p of Object.values(s.operations)) if (p.id.startsWith(`eligibility:${epoch}:`) && p.effect === 'unknown') { const c = p.result as unknown as PendingCall; if (providerReached(now, c.expiresAt)) { ack(p.id, { callId: c.event.call_id, eligibility: 'unknown' }); request('no-execution', { callId: c.event.call_id, reason: 'eligibility-unknown' }); work.push({ kind: 'Gap', reason: 'tool-eligibility-unknown' }); } }
        request('promote'); break;
      case 'provider': {
        const e = realtimeEvent(x.frame);
        switch (e.type) {
          case 'input_audio_buffer.speech_started': case 'input_audio_buffer.speech_stopped': l.userSpeaking = e.type.endsWith('started'); if (l.userSpeaking) { l.inputPending = true; l.inputItem = e.item_id ?? null; l.inputDeadline = null; } else if (l.inputPending) { l.inputItem = e.item_id ?? l.inputItem; l.inputDeadline = addProviderDuration(now, durationMs(2000)); } break;
          case 'input_audio_buffer.committed': if (l.inputItem === null || l.inputItem === e.item_id) { l.inputPending = false; l.inputItem = null; l.inputDeadline = null; } if (!s.operations[`input-policy:${epoch}:${e.item_id}`]) s.operations[`input-policy:${epoch}:${e.item_id}`] = op(`input-policy:${epoch}:${e.item_id}`, { item: e.item_id }); work.push({ kind: 'Policy', item: e.item_id }); break;
          case 'conversation.item.input_audio_transcription.completed': case 'conversation.item.input_audio_transcription.failed': {
            const item = e.item_id; const text = e.type === 'conversation.item.input_audio_transcription.completed' ? e.transcript : '[audio input: transcription failed]';
            if (s.operations[`delete:${epoch}:${item}`]) break;
            if (!Object.hasOwn(s.acceptedTurns, item)) { if (Object.keys(l.asr).length >= 16) throw new Error('Pending ASR full.'); l.asr[item] = text; }
            else { s.acceptedTurns[item] = text; notices.push({ kind: 'voice.transcript.revised', data: { item, text } }); } break;
          }
          case 'conversation.item.deleted': delete l.asr[e.item_id]; delete l.deletions[e.item_id]; ack(`delete:${epoch}:${e.item_id}`, { item: e.item_id }); request('promote'); break;
          case 'response.created': {
            const r = e.response;
            if (l.responseId === r.id) break;
            if (!l.current || r.metadata?.input_ref !== l.current.ref || !['creating', 'cancelling', 'unknown'].includes(l.phase)) { cancel(r.id); break; }
            bindBuffer(r.id);
            if (createId()) ack(createId()!, { responseId: r.id, status: 'created' });
            ack(responseKey(epoch, l.current.ref), { responseId: r.id, status: 'active', origin: l.current!.origin }); l.responseId = r.id; l.invoked = true;
            if (l.interrupting || l.cancelRequested) { l.phase = 'active'; cancelling(); cancel(r.id); } else { l.phase = 'active'; l.deadline = null; } break;
          }
          case 'response.output_audio.delta': case 'response.output_audio_transcript.delta':
            if (l.phase === 'active' && !l.interrupting && e.response_id === l.responseId) work.push({ kind: 'Media', frame: e }); break;
          case 'response.output_item.done': {
            if (e.item?.type !== 'function_call') break;
            const id = `eligibility:${epoch}:${e.item.call_id as string}`; const payload = { ...e.item, response_id: e.response_id }; const p = s.operations[id];
            if (p && p.payload !== canonical(payload)) throw new VoiceAdmissionError('Changed tool call.');
            if (!p) { if (Object.values(s.operations).filter(p => p.id.startsWith(`eligibility:${epoch}:`) && p.effect === 'unknown').length >= 16) throw new Error('Pending tool limit.'); s.operations[id] = { ...op(id, payload), result: { event: payload, expiresAt: addProviderDuration(now, durationMs(2000)), incarnation } }; } break;
          }
          case 'response.done': {
            const r = e.response; const active = l.phase === 'active' && l.responseId === r.id && !l.interrupting;
            if (l.responseId === r.id && l.current) ack(responseKey(epoch, l.current.ref), { responseId: r.id, status: r.status!, origin: l.current!.origin });
            for (const p of Object.values(s.operations)) if (p.id.startsWith(`eligibility:${epoch}:`) && p.effect === 'unknown') {
              const c = p.result as unknown as PendingCall; if (c.event.response_id !== r.id) continue;
              const eligible = active && c.incarnation === incarnation && !providerReached(now, c.expiresAt) && c.event.status === 'completed' && r.status === 'completed' && r.output?.some((i) => i.type === 'function_call' && i.call_id === c.event.call_id && i.status === 'completed' && i.name === c.event.name && i.arguments === c.event.arguments);
              ack(p.id, { callId: c.event.call_id, responseId: r.id, eligibility: eligible ? 'completed' : 'unknown', arguments: c.event.arguments, expiresAt: c.expiresAt, incarnation, terminal: r.status! });
              if (eligible && c.event.name === 'run_agent') work.push({ kind: 'Tool', call: { ...c.event, epoch, responseId: r.id, callId: c.event.call_id, name: 'run_agent', status: 'completed' }, responseRef: responseKey(epoch, l.current!.ref) });
              else { work.push({ kind: 'Gap', reason: 'tool-not-executed' }); request('no-execution', { callId: c.event.call_id, reason: c.incarnation !== incarnation || providerReached(now, c.expiresAt) ? 'eligibility-unknown' : 'ineligible-response' }); }
            }
            if (l.responseId === r.id && l.current) { l.phase = 'idle'; l.current = null; l.responseId = null; l.deadline = null; l.cancelRequested = false; } work.push({ kind: 'Promotion' }); break;
          }
          case 'conversation.item.created': case 'conversation.item.added': if (e.item?.type === 'function_call_output') request('reconcile-output', { callId: e.item.call_id as string }); break;
          case 'conversation.item.truncated': {
            const id = `truncate:${epoch}:${e.item_id}:${e.content_index}`; const p = s.operations[id];
            if (p && JSON.parse(p.payload).milliseconds === e.audio_end_ms) ack(id, { truncated: true }); break;
          }
          case 'output_audio_buffer.started': case 'output_audio_buffer.stopped': {
            if (e.response_id !== buffer()?.responseId && !(e.type.endsWith('started') && e.response_id === l.responseId)) break;
            const id = `output-buffer:${epoch}`;
            s.operations[id] = { ...op(id, {}), status: 'accepted', effect: 'complete', result: { responseId: e.response_id, drained: e.type.endsWith('stopped') } }; break;
          }
          case 'output_audio_buffer.cleared': ack(`buffer-clear:${epoch}:${e.response_id}`, { cleared: true }); break;
          case 'error': {
            if (e.error.code === 'input_audio_buffer_commit_empty') break;
            work.push({ kind: 'Gap', reason: 'provider-error' });
            const named = Object.values(s.operations).find(p => (p.providerEventId ?? clientEventId(p.id)) === e.error.event_id);
            if (!named || named.effect === 'complete') break;
            if (named.id.startsWith(`cancel:${epoch}:`) && Object.values(s.operations).some(p => p.id.startsWith(`response:${epoch}:`) && (p.result as { responseId?: string } | null)?.responseId === named.id.slice(`cancel:${epoch}:`.length) && ['completed', 'cancelled', 'failed', 'incomplete'].includes((p.result as { status: string }).status))) break;
            named.status = 'outcome-unknown'; named.effect = 'unknown';
            if (l.current && named.id === createId()) { const p = s.operations[responseKey(epoch, l.current.ref)]!; p.status = 'outcome-unknown'; p.effect = 'unknown'; }
            if (l.current && (named.id === createId() || named.id === responseKey(epoch, l.current.ref) || l.responseId !== null && named.id === `cancel:${epoch}:${l.responseId}`)) l.phase = 'unknown';
            work.push({ kind: 'Gap', reason: 'provider-operation-unknown' }); break;
          }
        }
        break;
      }
    }
  }
  release();
  s.lastHostTime = latestHostTimestamp(hostTimestamp(s.lastHostTime), event.time.host); s.version++; s.providerState = snapshotOf(l, s);
  const result: DurableResult = { snapshot: readRealtimeSnapshot(s.providerState, epoch), work, value };
  // One bounded read-back receipt per epoch. Media stays in the queued owned input.
  const receiptId = `realtime-receipt:${epoch}`;
  s.operations[receiptId] = { ...op(receiptId, { sequence: event.sequence, incarnation }), status: 'accepted', effect: 'complete',
    result: { transition: { ...result, work: work.filter(item => item.kind !== 'Media') }, acceptedMedia: work.some(item => item.kind === 'Media') } as unknown as VoiceJson };
  return { state: s, events: notices, value: result };
}
