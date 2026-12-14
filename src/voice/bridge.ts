import { assertAuthorityBinding, eligibilityRoute, preparationRoute, VoiceAuthorityRefusedError } from './authority.js';
import type { VoiceToolEligibility } from './authority.js';
import type { VoiceJournal, VoiceJson, VoiceOperation, VoicePreparationScope } from './contracts.js';
import { reduceVoiceGrant, reduceVoiceCall, revokeUnusedGrants } from './records.js';
import { boundedJson, canonical, identifier, integer } from './validation.js';
export interface AgentDelegation { requestRef: string; agentId: string; request: string; operationRef?: string; }
export interface EligibleVoiceCall { epoch: number; responseId: string; callId: string; name: 'run_agent'; status: 'completed'; arguments: string; eligibility?: VoiceToolEligibility; }

export type VoiceTaskOutcome = { status: 'completed'; effect: 'complete'; result: VoiceJson } | { status: 'pending' | 'failed'; effect: 'unknown' | 'none'; result: VoiceJson };
/** Durable grants and operations live in the same host transaction domain as turn admission. */
export function createVoiceToolBridge(options: {
  journal: VoiceJournal; fence: number;
  authorize(agentId: string): boolean;
  execute(operationId: string, request: AgentDelegation): Promise<VoiceTaskOutcome>;
  /** Injected bounded race: returns null when work is still pending (normally 1 s). */
  wait(work: Promise<VoiceJson>): Promise<VoiceJson | null>;
}) {
  const { journal, fence } = options;
  function op(id: string, payload: string, result: VoiceJson): VoiceOperation {
    return { id, payload, status: 'intent', effect: 'unknown', delivery: 'unknown', result };
  }
  async function settle(id: string, outcome: VoiceTaskOutcome): Promise<VoiceJson> {
    if (!outcome || !['completed', 'pending', 'failed'].includes(outcome.status) || (outcome.status === 'completed' ? outcome.effect !== 'complete' : !['none', 'unknown'].includes(outcome.effect))) throw new Error('Explicit task outcome required.');
        const copy = boundedJson(outcome.result, 16000);
        await journal.transact(fence, s => {
          const operation = s.operations[id]; if (!operation || !id.startsWith('task:')) throw new Error('Unknown task.');
          if (operation.effect === 'complete' || operation.status === 'rejected') { if (canonical(operation.result) !== canonical({ status: outcome.status, result: copy, taskRef: id })) throw new Error('Terminal task changed.'); return { state: s, events: [], value: null }; } operation.status = outcome.status === 'completed' || outcome.status === 'pending' ? 'accepted' : outcome.effect === 'none' ? 'rejected' : 'outcome-unknown'; operation.effect = outcome.effect; operation.result = { status: outcome.status, result: copy, taskRef: id };
          if (outcome.status !== 'pending' && outcome.effect !== 'unknown') s.pendingTasks = s.pendingTasks.filter(task => task !== id);
          s.backendWorking = s.pending.length > 0 || s.pendingTasks.length > 0;
          const outboxId = `completion:${id}:1`;
          if (outcome.status === 'completed') s.operations[outboxId] ??= { ...op(outboxId, id, { taskRef: id, revision: 1, result: copy, narrated: false }), status: 'accepted', effect: 'none' };
          s.version++; return { state: s, events: [{ kind: 'voice.task', data: { taskRef: id, status: outcome.status } }], value: null };
        });
        return copy;
  }
  return {
    settleTask: (taskRef: string, outcome: VoiceTaskOutcome) => settle(identifier(taskRef), outcome),
    async grant(input: { requestRef: string; turn: string; responseRef: string; epoch: number; targets: string[] }, scope?: VoicePreparationScope): Promise<void> {
      const g = boundedJson(input); identifier(g.requestRef); identifier(g.turn); identifier(g.responseRef); integer(g.epoch, 1);
      if (!g.targets.length || g.targets.length > 16 || g.targets.some(t => !options.authorize(identifier(t)))) throw new Error('Delegation target rejected.');
      if (scope) {
        const route = preparationRoute(scope);
        if (!route) throw new Error('Missing live preparation capability.');
        assertAuthorityBinding(route, journal, fence);
        if (scope.responseRef !== g.responseRef) throw new Error('Mismatched preparation scope.');
        await route.grant(scope, { journal, fence }, g); return;
      }
      await journal.transact(fence, s => reduceVoiceGrant(s, g, false));
    },
    async invoke(raw: EligibleVoiceCall): Promise<VoiceOperation> {
      // Live authority is deliberately excluded from bounded JSON and durable records.
      const eligibility = raw.eligibility;
      const call = boundedJson({ epoch: raw.epoch, responseId: raw.responseId, callId: raw.callId, name: raw.name, status: raw.status, arguments: raw.arguments }, 20000); integer(call.epoch, 1); identifier(call.callId); identifier(call.responseId);
      if (call.status !== 'completed' || call.name !== 'run_agent' || typeof call.arguments !== 'string') throw new Error('Tool eligibility not established.');
      const args = boundedJson(JSON.parse(call.arguments) as AgentDelegation, 16000);
      if (!args || typeof args !== 'object' || Object.keys(args).some(k => !['requestRef', 'agentId', 'request', 'operationRef'].includes(k))) throw new Error('Invalid delegation schema.');
      identifier(args.requestRef); identifier(args.agentId);
      if (typeof args.request !== 'string' || !args.request.trim() || args.request.length > 12000 || !options.authorize(args.agentId)) throw new Error('Delegation target/request rejected.');
      const route = eligibility && eligibilityRoute(eligibility);
      if (!args.operationRef && !route) throw new Error('Missing live tool eligibility capability.');
      if (route) assertAuthorityBinding(route, journal, fence);
      const admission = args.operationRef
        ? await journal.transact(fence, s => reduceVoiceCall(s, call, args))
        : await route!.claim(eligibility!, { journal, fence }, call, args);
      if (!admission.fresh) return admission.operation;
      const id = admission.operation.id;
      const work = journal.withFence(fence, current => {
        route!.enter(eligibility!, current, id);
        // Only enter() can prove that this physical invocation was refused.
        // Once execute is called, even a previously captured refusal error is an unknown native outcome.
        try {
          return Promise.resolve(options.execute(id, args)).catch(cause => { throw new Error('Native task outcome requires reconciliation.', { cause }); });
        } catch (cause) { throw new Error('Native task outcome requires reconciliation.', { cause }); }
      }).then(async outcome => {
        return settle(id, outcome);
      }).catch(async error => {
        const committed = (await journal.read()).operations[id];
        if (committed && committed.status !== 'intent') return committed.result;
        await journal.transact(fence, s => { const operation = s.operations[id]!; if (operation.effect !== 'complete') {
          operation.status = error instanceof VoiceAuthorityRefusedError ? 'rejected' : 'outcome-unknown';
          if (error instanceof VoiceAuthorityRefusedError) { operation.effect = 'none'; operation.result = { taskRef: id, status: 'not-executed' }; s.pendingTasks = s.pendingTasks.filter(task => task !== id); s.backendWorking = s.pending.length > 0 || s.pendingTasks.length > 0; }
        } s.version++;
          return { state: s, events: [{ kind: 'voice.operation', data: { taskRef: id, status: operation.status } }], value: null }; });
        return { taskRef: id, status: error instanceof VoiceAuthorityRefusedError ? 'not-executed' : 'unknown' };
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
      await journal.transact(fence, s => { revokeUnusedGrants(s, epoch); s.version++; return { state: s, events: [{ kind: 'voice.delegation', data: { epoch, revoked: true } }], value: null }; });
    },
  };
}
