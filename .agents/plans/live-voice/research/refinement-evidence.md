Improve this selected implementation design while preserving the user's outcome and constraints. Trace it as a coding agent would. Identify concrete corrections to ownership, interfaces, sequencing, compatibility, error/recovery, observability, verification. Prefer smaller coherent correction; another architecture only if evidence shows hard constraint failure. Do not implement, use tools, delegate, invoke skills or edit files. All evidence embedded; identify gaps rather than inventing facts. Map every explicit requirement to plan location and acceptance criterion, then give findings: priority (blocking/improvement), location, supporting evidence/gap, implementing-agent failure mode, proposed correction. Omit style-only preferences. If none, say No material findings. External handoffs: check ownership, demonstrated/prospective consumers, pin/adoption gates and consistent blocking. No external request filed/accepted.

## Verbatim request
Run the $implementation-plan skill (installed in ~/.agents/skills/implementation-plan) for adding live voice chat support to this repo (switchboard).

Inputs (read first, all uncommitted reference files, do NOT commit them): .agents/research/live-voice.md (research doc, also its Sources section) and .agents/research/landr-live-voice-notes.md (reference design from the sibling Landr app).

Plan prerequisites, already answered by the owner (do not ask again): has_active_users=false, backward_compatibility_required=false, no feature flags. Breaking changes are fine. We own every consumer repo (operatorworks/openpane which pins switchboard adapter tarballs, operatorworks/crew, any others under operatorworks), so the plan must include named follow-up stacked work for the consumer updates in each of those repos rather than designing around compatibility. If any IaC were involved it must support both Terraform and Pulumi Go (likely not applicable).

The plan must cover: one provider-neutral VoiceSession interface supporting BOTH a cascaded pipeline (Deepgram STT + Aura TTS + any switchboard agent as the LLM) and speech-to-speech (OpenAI Realtime, gpt-realtime-2.1 family; GPT-Live evaluated as a later strategy); streaming TTS from partial LLM output; auto-reconnect/resume; echo and barge-in as a deliberate policy; played-audio acks so transcripts reflect what was heard; tool calls bridged to switchboard agents; AG-UI event mapping for openpane and crew; qualification/tests (deterministic synthetic-audio fixtures; no live credit-spending runs without explicit authorization); the owner open questions from the research doc turned into explicit assumptions or decision points.

Output: write the plan files under .agents/plans/live-voice/ only, per the skill's layout. You are on branch feat/live-voice (off origin/main). Commit ONLY .agents/plans/live-voice/ (never .agents/research/) with author and committer Matt Spurlin <mattsp1290@gmail.com> (use git -c user.name='Matt Spurlin' -c user.email=mattsp1290@gmail.com commit), then git push -u origin feat/live-voice. Do NOT open a PR. Do not implement anything and do not touch source code. Do not use fable or astra models. Never print secrets. Do not run model inference locally.

# Live voice planning evidence

Request: produce a repository-grounded numbered implementation plan for switchboard live voice. Required: one provider-neutral VoiceSession for Deepgram STT + Aura + any Switchboard text agent AND OpenAI Realtime gpt-realtime-2.1 family, with GPT-Live evaluated later; partial-output TTS; automatic reconnect/resume; deliberate echo/barge-in policy; played-audio ACKs and heard transcripts; tool-to-agent bridge; AG-UI mapping for OpenPane and Crew; deterministic synthetic-audio tests without live credits. Turn all research owner questions into explicit assumptions or decisions. Include named dependent consumer stacks for operatorworks/openpane and operatorworks/crew and inventory any others, no compatibility shims.

Owner-confirmed application context: has_active_users=false; backward_compatibility_required=false; feature_flags=not-appropriate (no flags). Breaking changes accepted, all consumers owned. No IaC expected; if introduced it must support Terraform AND Pulumi Go.

Planning only: write only .agents/plans/live-voice/. Do not implement, edit source or references, open PRs, run local model inference, spend live provider credits, print secrets, use fable/astra, or authorize changes in consumer repositories. Owner authorized committing this plan only as Matt Spurlin <mattsp1290@gmail.com> and pushing feat/live-voice.

Repository HEAD: 55e04a1d255ce4d5acf6302a900f57e0bb718b70, branch feat/live-voice off origin/main. Initial tracked worktree clean; only the following untracked reference inputs. No applicable ancestor/repository AGENTS.md or contributor guidance found. No local issue tracker configuration found; use repository tracker discovery at execution rather than inventing IDs.

## Dirty inventory
- `.agents/research/live-voice.md` SHA-256 `f60fc48bea6162adc163518eaab8256b60c0d41c9462de7eaa1ca56a1236926a` (untracked reference, excluded from commit)
- `.agents/research/landr-live-voice-notes.md` SHA-256 `5131549c3e2c696c1119464c058635a849938aaaada23a5a32bd3f81d7ea6a2e` (untracked reference, excluded from commit)

## Repository map and verified facts

Private ESM TypeScript library. Root has no mandatory runtime dependencies. Node >=24.22.3 <25, npm 11.19.1. Optional exact peers and separate compiled adapter entries. Host owns auth, persistence, replay, redaction, native execution authorization and cancellation policy. src/core provides contracts/events/dispatch/interaction/session; src/agui projection; src/baseline per-native-segment observations; src/testkit controlled qualification. adapters/{claude,codex,cursor,pi}/src implement text runtimes; src/adapters/{codex,opencode} and adapters/pi-host/src implement HostAdapter. Claude host is discovery only.

Native observations distinguish snapshot/delta. Pi-host awaits the entire injected model stream today. HostAdapter serializes segments, with pending continuation batches and uncertain effects/delivery. Event streams are count-bounded FIFO without durability or audio-byte bounds. Existing AG-UI supports custom/state/messages snapshots; append-only baseline rejects shrinking snapshots.

Verification commands present in package.json: npm run check; npm run build; npm run lint; npm test (native SDK tripwire); npm run verify:package (installed artifacts and controlled fixtures); npm run verify:agui. Native-isolated/live-baseline/codex-guarded qualification can invoke native engines: never run these during planning or without explicit authorization. Planned voice tests should use fake transports, synthetic PCM and fake clocks, not an actual recognizer or locally run model.

## External verification 2026-12-11

Opened official Realtime quickstart, gpt-realtime-2.1 model page, Realtime conversations, GPT-Live overview, Aura streaming guide and Flush guide. These confirm separate Realtime and GPT-Live architectures and Aura streaming controls. Detailed provider schema/limits remain an implementation-time source-verification gate, not measured qualification. Read the Sources section of the supplied research below; prices are observations, not promises.

Connected GitHub org:operatorworks switchboard search reproduced consumer evidence at openpane 739814af7147e6fb303003a593d72eecf0982fab and crew 9d6aea13f42ec101a850b5037344e893c977b6c0. OpenPane owns Node-only packages/host, separate vendor/switchboard.json, switchboard-pi.json alias and switchboard-claude.json. Crew scripts/vendor-switchboard-observability.mjs requires a clean upstream checkout and exact Node 24.22.3. No additional consumer found by this query; private/unindexed/aliased consumers remain an evidence gap. Consumer file paths in research are handoff seams, not claims of existing voice code. OpenPane deployment guidance forbids adding pairing/attestation to its private-overlay deployment. Do not file external requests now; local proposed handoffs will name repository owners and exact response gates.

## 11. Questions for the owner

1. Is the first live surface OpenPane web talking to a local agent, OpenPane talking through Crew, or both? Which agent/model should set the first latency acceptance target?
2. Does “transcript reflects what was heard” require exact words, or are conservative completed chunks plus a visibly uncertain partial acceptable? Exact word alignment and native WebRTC playback evidence affect transport choice and scope.
3. Should spoken barge-in cancel only speech, cancel replaceable agent generation, or request cancellation of an entire task? Which effectful tools may continue after the user interrupts or disconnects?
4. Is strict heard-only **model context** required as well as a heard transcript, despite native agent history retaining generated text? If yes, which adapters must support history reconstruction first?
5. Which languages, accents, microphones/devices and accessibility cases must qualify at first delivery? Is an explicit half-duplex fallback acceptable when AEC cannot be qualified?
6. Should GPT-Live client delegation be evaluated immediately alongside the required Realtime backend, given it now fits a separate coding agent frontend? Which cost/latency/quality threshold determines the preferred default?
7. Should an agent's full code answer remain visible but only a short spoken summary be read, or must speech reproduce selected text verbatim? Who selects the spoken content and disclosure policy?
8. What are the desired idle/session limits, reconnect grace period, retention policy for raw audio and transcript evidence, and per-session budget? What should the UI do with an uncertain final playback ACK?
9. Is telephony/SIP part of initial delivery or later? Which renderer provides the authoritative playback acknowledgement in each supported client?
10. Are there owned consumers beyond OpenPane and Crew, including unpublished aliases/tarballs or native apps, that dependency search will miss? Confirm names for the stacked rollout inventory.


### src/core/host-adapter.ts
```text
123: export type HostWriteStatus =
124:   | { readonly kind: 'not-attempted' }
125:   | { readonly kind: 'not-dispatched'; readonly reason: 'native-refused' }
126:   | Extract<DispatchObservation<never>, { readonly kind: 'not-dispatched' | 'outcome-unknown' | 'accepted' }>;
127: 
128: /**
129:  * `history-mismatch`: resume refused a different native history.
130:  * `pending-limit`: one assistant message produced more calls and approvals than `maxPendingPerMessage`.
131:  * `unavailable`: a denial first seen at this operation, including a host launcher that refused to start.
132:  */
133: export type HostAdapterError = AdapterError
134:   | { readonly code: 'history-mismatch'; readonly message: string }
135:   | { readonly code: 'pending-limit'; readonly message: string }
136:   | { readonly code: 'unavailable'; readonly feature: string; readonly message: string };
137: 
138: export type HostSegmentResult =
139:   | { readonly kind: 'complete'; readonly session: SessionReference; readonly text: string; readonly usage: HostUsage }
140:   | {
141:       readonly kind: 'pending';
142:       readonly session: SessionReference;
143:       readonly calls: readonly HostToolCall[];
144:       readonly approvals: readonly PendingApproval[];
145:       readonly usage: HostUsage;
146:     }
147:   | {
148:       readonly kind: 'failed';
149:       readonly nativeError?: HostNativeError;
150:       readonly error: Exclude<HostAdapterError, { readonly code: 'pending-limit' }>;
175: export type HostInterruptResult =
176:   | { readonly kind: 'terminal-observed' }
177:   | { readonly kind: 'interrupted'; readonly evidence: NativeExtension }
178:   | { readonly kind: 'unconfirmed-within-bound'; readonly evidence?: NativeExtension };
179: 
180: /** Reads unanswered calls and approvals from native state without a model call. */
181: export interface HostInspectApi {
202: /** One segment at a time. The adapter keeps no store, retries nothing and decides no approval; passes a host-selected native approval policy through. */
203: export interface HostAdapter<Engine extends string = string> extends AdapterInstance<Engine> {
204:   readonly capabilities: HostAdapterCapabilities;
205:   readonly events: EventObserver<HostAdapterEvent>;
206:   readonly run: (input: HostRunInput) => Promise<HostSegmentResult>;
207:   readonly continue: (input: HostContinueInput) => Promise<HostSegmentResult>;
208:   readonly interrupt: (options: { readonly timeoutMs: number }) => Promise<HostInterruptResult>;
209: }
210: 
211: export interface HostAdapterRegistration<Options = HostOpenOptions, Engine extends string = string> {
212:   readonly identity: AdapterIdentity<Engine>;
213:   readonly open: (options: Options, signal: AbortSignal) => Promise<Outcome<HostAdapter<Engine>, HostAdapterError>>;
214: }
```

### adapters/pi-host/src/runtime.ts
```text
154: function collectEvents(events: readonly PiHostModelEvent[], names: ReadonlySet<string>, answered: (id: string) => boolean): Collected {
155:   let text = '';
156:   let usage: Collected['usage'];
157:   const calls: Collected['calls'][number][] = [];
158:   const ids = new Set<string>();
159:   for (const event of events) {
160:     if (event.kind === 'text') text += event.text;
161:     else if (event.kind === 'usage') usage = { input: event.input, output: event.output };
162:     else {
163:       const argumentsValue = jsonObject(event.arguments);
164:       if (argumentsValue === undefined || !identifier(event.id, 1024) || !identifier(event.name, 256)) {
165:         return { text, calls: [], usage, failure: 'arguments' };
166:       }
167:       if (ids.has(event.id) || answered(event.id)) return { text, calls: [], usage, failure: 'duplicate' };
168:       ids.add(event.id);
169:       calls.push({ id: event.id, name: event.name, arguments: argumentsValue });
170:     }
171:   }
172:   if (calls.length > piHostLimits.maxPendingPerMessage) return { text, calls: [], usage, failure: 'limit' };
173:   if (calls.some((call) => !names.has(call.name))) return { text, calls: [], usage, failure: 'mixed' };
174:   return { text, calls, usage };
226:     const deliver = (messages: readonly Message[], signal: AbortSignal | undefined) => {
227:     const stream = new AssistantMessageEventStream();
228:     const sink = makeSink();
229:     void (async () => {
230:       const requestSignal = signal ?? new AbortController().signal;
231:       try {
232:         const body: PiHostRouteBody = { model: modelId, protocol: 'switchboard-host', instructions,
233:           turns: turnsFrom(messages, segment()), tools: structuredClone(tools) };
234:         const loaded = await load(body, requestSignal);
235:         if (requestSignal.aborted) {
236:           const aborted: AssistantMessage = { ...modelMessage(), stopReason: 'aborted', errorMessage: 'aborted' };
237:           stream.push({ type: 'error', reason: 'aborted', error: aborted });
238:           return;
239:         }
240:         let collected = collectEvents(loaded, names, answered);
241:         if (collected.failure === undefined) {
242:           try {
243:             for (const call of collected.calls) {
244:               const definition = definitions.find(tool => tool.name === call.name);
245:               if (!definition) throw new Error('undeclared tool');
246:               validateToolArguments(definition, { type: 'toolCall', ...call });
247:             }
248:           } catch { collected = { ...collected, calls: [], failure: 'arguments' }; }
249:         }
250:         note.failure = collected.failure;
251:         emitAssistant(stream, collected, sink);
278: async function eventsFromStream(stream: PiHostModelStream, body: PiHostRouteBody, signal: AbortSignal): Promise<readonly PiHostModelEvent[]> {
279:   const events: PiHostModelEvent[] = [];
280:   for await (const event of stream({ instructions: body.instructions, turns: body.turns, tools: body.tools, signal })) {
281:     if (signal.aborted) break;
282:     events.push(event);
283:   }
284:   return events;
285: }
```

### src/baseline/index.ts
```text
240:   const message = (kind: 'text' | 'reasoning', id: string, mode: 'snapshot' | 'delta', text: string) => {
241:     const key = `${kind}:${id}`;
242:     const current = messages.get(key);
243:     let suffix: string;
244:     if (mode === 'delta') suffix = text;
245:     else {
246:       const previous = current?.text ?? '';
247:       if (!text.startsWith(previous)) {
248:         note('snapshot-not-extension');
249:         return;
250:       }
251:       suffix = text.slice(previous.length);
252:     }
253:     if (suffix === '') return;
254:     const target = ref(kind === 'text' ? textScope : reasoningScope, id);
255:     if (!current) {
256:       const started = kind === 'text'
257:         ? project({ kind: 'text-started', message: target, role: 'assistant' })
258:         : project({ kind: 'reasoning-message-started', message: target, role: 'reasoning' });
259:       if (!started) return;
260:       messages.set(key, { kind, open: true, text: '' });
261:       opened.push({ kind, id: key });
262:     }
263:     const state = messages.get(key)!;
264:     const sent = kind === 'text'
265:       ? project({ kind: 'text-content', message: target, delta: suffix })
266:       : project({ kind: 'reasoning-message-content', message: target, delta: suffix });
```

### src/agui/index.ts
```text
18: export function createAguiProjection(options: ProjectionOptions) {
19:   return createProjection<ProjectionFact>(options, (fact: Json, scope: ProjectionOptions) => {
20:     const kind = fact && typeof fact === 'object' && !Array.isArray(fact) && 'kind' in fact ? fact.kind : undefined;
21:     switch (kind) {
22:       case 'subagent-started': case 'subagent-finished': case 'subagent-failed': return encodeSubagents(fact, scope);
23:       case 'run-finished': case 'run-failed': return encodeTerminals(fact, scope);
24:       case 'reasoning-started': case 'reasoning-ended': case 'reasoning-message-started':
25:       case 'reasoning-message-content': case 'reasoning-message-ended': case 'reasoning-message-complete':
26:       case 'reasoning-encrypted-value': return encodeReasoning(fact, scope);
27:       case 'messages-snapshot': return encodeMessages(fact, scope);
28:       case 'state-snapshot': case 'state-delta': case 'activity-snapshot': case 'activity-delta':
29:       case 'raw': case 'custom': case 'not-observable':
30:         return encodeAdvanced(fact, scope);
31:       default:
32:         return encodeBasic(fact, scope);
33:     }
34:   });
35: }
36: export type { SubagentFact, SubagentFailure } from './subagents.js';
```

### tsconfig.json
```text
1: {
2:   "compilerOptions": {
3:     "target": "ES2022",
4:     "module": "NodeNext",
5:     "moduleResolution": "NodeNext",
6:     "rootDir": "src",
7:     "outDir": "dist",
8:     "declaration": true,
9:     "strict": true,
10:     "noUncheckedIndexedAccess": true,
11:     "exactOptionalPropertyTypes": true,
12:     "verbatimModuleSyntax": true,
13:     "skipLibCheck": false,
14:     "noEmitOnError": true,
15:     "forceConsistentCasingInFileNames": true,
16:     "lib": [
17:       "ES2022"
18:     ],
19:     "types": [
20:       "node"
21:     ]
22:   },
23:   "include": [
24:     "src/**/*.ts"
25:   ]
26: }
```
## Selected rationale
One host-owned neutral session minimizes duplicate state. Agent normalization, provider protocols and voice projection preserve native certainty. Controlled WS initially gives sample evidence; WebRTC also delivered with weaker evidence and strict-profile relay selection. Vendor orchestration and WebRTC-first rejected as initial default due arbitrary-agent and playout/reattach gaps. No upstream dependency/new repo.
