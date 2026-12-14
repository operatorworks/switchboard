import type { VoiceReadState } from '../contracts.js';
import type { VoiceInterruptPlan } from '../contracts.js';
import { identifier, integer } from '../validation.js';
/** One captured retirement set; only unheard provider tails become truncate targets. */
export function captureInterruptPlan(current: VoiceReadState, epoch: number, interruptionId: string): VoiceInterruptPlan {
  integer(epoch, 1); identifier(interruptionId);
  const generations = Object.values(current.generations).filter(g => g.retiredAt === null);
  const targets: { generationIds: string[]; item: string; contentIndex: number }[] = [];
  for (const g of generations) {
    if (g.providerItem === null || g.status === 'drained' || g.offset >= g.issued) continue;
    let target = targets.find(target => target.item === g.providerItem && target.contentIndex === g.contentIndex);
    if (!target) { target = { generationIds: [], item: g.providerItem, contentIndex: g.contentIndex }; targets.push(target); }
    target.generationIds.push(g.id);
  }
  return Object.freeze({ interruptionId, providerEpoch: epoch,
    retirementIds: Object.freeze(generations.map(g => g.id)),
    targets: Object.freeze(targets.map(target => Object.freeze({ ...target, generationIds: Object.freeze(target.generationIds) }))) });
}
