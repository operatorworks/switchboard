import type { VoiceJournal, VoiceJson, VoiceOperation, VoiceState } from './contracts.js';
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
  claim(object: object, binding: { journal: VoiceJournal; fence: number }, call: VoiceJson, args: VoiceJson): Promise<{ fresh: boolean; operation: VoiceOperation }>;
  enter(object: object, current: Readonly<VoiceState>, taskId: string): void;
}
export function preparationRoute(object: object): PreparationRoute | undefined {
  return (object as { [preparationAuthority]?: PreparationRoute })[preparationAuthority];
}
export function eligibilityRoute(object: object): ToolRoute | undefined {
  return (object as { [toolAuthority]?: ToolRoute })[toolAuthority];
}
