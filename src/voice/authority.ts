import { VoiceAdmissionError } from './validation.js';
import type { VoiceReadState } from './contracts.js';
import type { VoiceCallAdmission, VoiceCallFields, VoiceDelegationFields } from './records.js';
import type { VoiceJournal } from './contracts.js';
/** Private routing symbols. Possession of a copied route is never live authority. */
export const preparationAuthority = Symbol('voice preparation');
export const toolAuthority = Symbol('voice tool eligibility');
declare const opaqueTool: unique symbol;
export interface VoiceToolEligibility { readonly [opaqueTool]: true; }
export interface VoiceAuthorityBinding {
  readonly journal: VoiceJournal; readonly fence: number; readonly epoch: number;
  readonly sessionId: string; readonly incarnation: string; readonly id: string;
}
export interface VoiceGrantInput { requestRef: string; turn: string; responseRef: string; epoch: number; targets: string[]; }
export interface PreparationRoute {
  readonly binding: VoiceAuthorityBinding;
  grant(object: object, binding: { journal: VoiceJournal; fence: number }, input: VoiceGrantInput): Promise<void>;
}
export interface ToolRoute {
  readonly binding: VoiceAuthorityBinding;
  claim(object: object, binding: { journal: VoiceJournal; fence: number }, call: VoiceCallFields, args: VoiceDelegationFields): Promise<VoiceCallAdmission>;
  enter(object: object, current: VoiceReadState, taskId: string): void;
}
export function preparationRoute(object: object): PreparationRoute | undefined {
  return (object as { [preparationAuthority]?: PreparationRoute })[preparationAuthority];
}
export function eligibilityRoute(object: object): ToolRoute | undefined {
  return (object as { [toolAuthority]?: ToolRoute })[toolAuthority];
}

/** Compare before any transaction, including distinct wrappers around the same store. */
export function assertAuthorityBinding(route: PreparationRoute | ToolRoute, journal: VoiceJournal, fence: number): void {
  if (route.binding.journal !== journal || route.binding.fence !== fence) throw new Error('Voice capability journal/fence binding mismatch.');
}

/** Internal proof that an authority boundary refused before physical invocation. */
export class VoiceAuthorityRefusedError extends VoiceAdmissionError {}
