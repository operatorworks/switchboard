import type { VoiceJournal, VoiceJson, VoiceOperation } from './contracts.js';
import { boundedJson, canonical, identifier, integer } from './validation.js';
export interface AgentDelegation { requestRef: string; agentId: string; request: string; operationRef?: string; }
export interface EligibleVoiceCall { epoch: number; responseId: string; callId: string; name: 'run_agent'; status: 'completed'; arguments: string; }
interface Grant { turn: string; responseRef: string; epoch: number; targets: string[]; operation: string | null; payload: string | null; revoked: boolean; }
/** Durable grants and operations live in the same host transaction domain as turn admission. */
export function createVoiceToolBridge(options: {
  journal: VoiceJournal; fence: number;
  authorize(agentId: string): boolean;
  execute(operationId: string, request: AgentDelegation): Promise<VoiceJson>;
  /** Injected bounded race: returns null when work is still pending (normally 1 s). */
  wait(work: Promise<VoiceJson>): Promise<VoiceJson | null>;
}) {
  const { journal, fence } = options;
  function op(id: string, payload: string, result: VoiceJson): VoiceOperation {
    return { id, payload, status: 'intent', effect: 'unknown', delivery: 'unknown', result };
  }
  return {
    async grant(input: { requestRef: string; turn: string; responseRef: string; epoch: number; targets: string[] }): Promise<void> {
      const g = boundedJson(input); identifier(g.requestRef); identifier(g.turn); identifier(g.responseRef); integer(g.epoch, 1);
      if (!g.targets.length || g.targets.length > 16 || g.targets.some(t => !options.authorize(identifier(t)))) throw new Error('Delegation target rejected.');
      await journal.transact(fence, s => {
        if (!Object.hasOwn(s.acceptedTurns, g.turn) || !s.operations[g.responseRef] || s.providerEpoch !== g.epoch) throw new Error('Delegation lacks accepted input.');
        const id = `grant:${g.requestRef}`; const payload = canonical(g);
        if (s.operations[id]) { if (s.operations[id]!.payload !== payload) throw new Error('Grant changed.'); return { state: s, events: [], value: null }; }
        if (Object.values(s.operations).some(o => o.id.startsWith('grant:') && (o.result as unknown as Grant)?.turn === g.turn)) throw new Error('Delegation limit for input.');
        const value: Grant = { turn: g.turn, responseRef: g.responseRef, epoch: g.epoch, targets: g.targets, operation: null, payload: null, revoked: false };
        s.operations[id] = { ...op(id, payload, value as unknown as VoiceJson), status: 'accepted', effect: 'none' }; s.version++;
        return { state: s, events: [{ kind: 'voice.delegation', data: { requestRef: g.requestRef, turn: g.turn } }], value: null };
      });
    },
    async invoke(raw: EligibleVoiceCall): Promise<VoiceOperation> {
      const call = boundedJson(raw, 20000); integer(call.epoch, 1); identifier(call.callId); identifier(call.responseId);
      if (call.status !== 'completed' || call.name !== 'run_agent' || typeof call.arguments !== 'string') throw new Error('Tool eligibility not established.');
      const args = boundedJson(JSON.parse(call.arguments) as AgentDelegation, 16000);
      if (!args || typeof args !== 'object' || Object.keys(args).some(k => !['requestRef', 'agentId', 'request', 'operationRef'].includes(k))) throw new Error('Invalid delegation schema.');
      identifier(args.requestRef); identifier(args.agentId);
      if (typeof args.request !== 'string' || !args.request.trim() || args.request.length > 12000 || !options.authorize(args.agentId)) throw new Error('Delegation target/request rejected.');
      const payload = canonical(args as unknown as VoiceJson);
      const admission = await journal.transact(fence, s => {
        if (s.providerEpoch !== call.epoch) throw new Error('Stale provider call.');
        const callKey = `call:${call.epoch}:${call.callId}`;
        const prior = s.operations[callKey];
        if (prior && prior.payload !== payload) throw new Error('Provider call arguments changed.');
        if (args.operationRef) {
          const existing = s.operations[identifier(args.operationRef)];
          const grant = s.operations[`grant:${args.requestRef}`]?.result as unknown as Grant | undefined;
          const { operationRef: _reference, ...original } = args;
          if (!existing || grant?.operation !== args.operationRef || !grant.targets.includes(args.agentId)
            || existing.payload !== canonical(original)) throw new Error('Unknown or changed operation reference.');
          return { state: s, events: [], value: { fresh: false, operation: existing } };
        }
        const grantOp = s.operations[`grant:${args.requestRef}`]; const grant = grantOp?.result as unknown as Grant | undefined;
        if (!grant || grant.revoked || grant.epoch !== call.epoch || (s.operations[grant.responseRef]?.result as { responseId?: string } | null)?.responseId !== call.responseId || !grant.targets.includes(args.agentId)) throw new Error('No eligible delegation grant.');
        if (grant.payload !== null && grant.payload !== payload) throw new Error('Delegation payload changed.');
        const id = grant.operation ?? `task:${args.requestRef}`;
        if (grant.operation) return { state: s, events: [], value: { fresh: false, operation: s.operations[id]! } };
        grant.operation = id; grant.payload = payload;
        const operation = op(id, payload, { taskRef: id, status: 'unknown' });
        s.operations[id] = operation; s.operations[callKey] = { ...op(callKey, payload, { taskRef: id }), effect: 'none' }; s.version++;
        return { state: s, events: [{ kind: 'voice.operation', data: { taskRef: id, status: 'intent' } }], value: { fresh: true, operation } };
      });
      if (!admission.fresh) return admission.operation;
      const id = admission.operation.id;
      const work = Promise.resolve().then(() => options.execute(id, args)).then(async result => {
        const copy = boundedJson(result, 16000);
        await journal.transact(fence, s => {
          const operation = s.operations[id]!; operation.status = 'accepted'; operation.effect = 'complete'; operation.result = copy;
          const outboxId = `completion:${id}:1`;
          s.operations[outboxId] ??= { ...op(outboxId, id, { taskRef: id, revision: 1, result: copy, narrated: false }), status: 'accepted', effect: 'none' };
          s.version++; return { state: s, events: [{ kind: 'voice.task', data: { taskRef: id, status: 'complete' } }], value: null };
        });
        return copy;
      }).catch(async () => {
        const committed = (await journal.read()).operations[id];
        if (committed?.effect === 'complete' && committed.status === 'accepted') return committed.result;
        await journal.transact(fence, s => { const operation = s.operations[id]!; if (operation.effect !== 'complete') operation.status = 'outcome-unknown'; s.version++;
          return { state: s, events: [{ kind: 'voice.operation', data: { taskRef: id, status: 'outcome-unknown' } }], value: null }; });
        return { taskRef: id, status: 'unknown' };
      });
      // A timeout completes the provider call once with a reference; work remains independently durable.
      void work.catch(() => {});
      await options.wait(work);
      return (await journal.read()).operations[id]!;
    },
    async markDelivered(operationId: string): Promise<void> {
      await journal.transact(fence, s => { const operation = s.operations[identifier(operationId)]; if (!operation) throw new Error('Unknown delivered operation.');
        operation.delivery = 'delivered'; s.version++; return { state: s, events: [{ kind: 'voice.operation', data: { id: operationId, delivery: 'delivered' } }], value: null }; });
    },
    async revokeUnused(epoch: number): Promise<void> {
      await journal.transact(fence, s => { for (const operation of Object.values(s.operations)) if (operation.id.startsWith('grant:')) {
        const grant = operation.result as unknown as Grant; if (grant.epoch === epoch && !grant.operation) grant.revoked = true;
      } s.version++; return { state: s, events: [{ kind: 'voice.delegation', data: { epoch, revoked: true } }], value: null }; });
    },
  };
}
