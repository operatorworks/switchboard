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

## Plan file 00-overview.md
# Live voice chat for Switchboard

Status: Draft — independent refinement pending. Implementation has not occurred. This is a breaking library addition plus owned-consumer integration plan, grounded at `55e04a1d255ce4d5acf6302a900f57e0bb718b70` on `feat/live-voice`. Only this plan directory is in scope for the current commit/push; no source, reference input, consumer repo or PR changes.

## Application context

```json
{
  "application_context": {
    "has_active_users": false,
    "backward_compatibility_required": false,
    "feature_flags": "not-appropriate",
    "confirmation_digest": "2a0e5f8c8f74d8a4bb57132241e521c2eb91daf54cf81cbe58e0fffd3633e019",
    "confirmed_at": "2026-12-11T23:58:50Z"
  }
}
```

The owner supplied these answers in the initiating request; confirmed_at records their capture in this planning run (first panel timestamp, UTC), not a new approval. No active users, no compatibility requirement, no feature flags. Update owned consumers directly. No IaC; any later IaC must deliver Terraform and Pulumi Go together.

## Outcome and selected design

One proposed `VoiceSession` coordinates both Deepgram STT → any Switchboard text agent → incremental Aura speech and OpenAI Realtime `gpt-realtime-2.1` family speech-to-speech with server-executed agent tools. Host owns admission, auth, durable journal, leases, budgets and tool authority; Switchboard owns reusable typed state machines, adapters, bounded scheduling and projection. Client renderer owns sample ACKs and immediate local stop.

Selected base: the host-owned session and minimal provider/agent boundaries. The [decision record](research/decision.md) scores proposals, distinguishes convergence from alternatives, and records adopted/rejected details. Transport alternatives include controlled relay and WebRTC/sideband. Prefer controlled WS relay initially for sample-rendered evidence, then deliver Realtime WebRTC with honest weaker evidence and retain relay for strict cutoff profiles. Native WebRTC is not falsely advertised as item-aligned playback.

```text
OpenPane capture/renderer ↔ host voice owner + journal + lease
                           ├─ Deepgram STT → AgentDriver → clauses → Aura
                           └─ Realtime speech ↔ run_agent → AgentDriver
                           ↓
                 voice facts + native segment facts
                           ↓
                   ordered durable AG-UI → UI

OpenPane via Crew: one selected durable voice owner; Crew owns backend tasks.
WebRTC: media directly to Realtime, server control/sideband retains tool authority.
```

## Findings and measurable completion

Pi-host currently buffers the injected model stream before public text delivery (`adapters/pi-host/src/runtime.ts`, eventsFromStream/load/collectEvents/emitAssistant). V3 removes this barrier without bypassing late tool validation. Existing text observations may be cumulative snapshots and Cursor is message-granular. A common driver cannot invent missing token delivery.

`src/core/events.ts` is ephemeral and count-bounded; voice needs byte/time queues and a host durable journal. `HostAdapter` serializes native segments and preserves uncertain dispatch/effect/delivery. `createRunBaseline` is per segment and rejects shrinking snapshots; voice revisions belong on a separate active orchestration projection using authoritative message snapshots.

Success means both strategies share control/media/evidence semantics; fake partial agent output reaches TTS/rendering before completion; old-epoch playback and blind effect redispatch are impossible under qualified host contracts; reconnect reconciles ACKs, operations and cursors; transcript distinguishes heard/unknown/generated; and OpenPane local plus OpenPane-through-Crew journeys pass. Production acoustic/provider claims have separate authorization/evidence gates. No local inference or live credits are authorized.

## Scope, assumptions and gates

Initial surface: English OpenPane web/local host, then Crew. Conservative heard spans plus uncertain partials are acceptable assumptions. Speech interruption is separate from task cancellation. Native model history may retain unheard generation; exact words and heard-only native context are deferred. All ten owner research questions have explicit assumptions/resolution points in [01](01-readiness-and-decisions.md). They are not additional owner confirmations.

Non-goals: telephony/SIP, native/mobile delivery, speculative gateways/platforms, remote MCP facade, universal agent tool parity, automatic summary inference, mandatory database, compatibility shims or flags. GPT-Live is a later measured strategy evaluation, not a replacement for required Realtime or Aura.

Risks: unqualified Aura partial-output buffering/alignment; acoustic echo and device switching; provider schema churn; native history divergence; unknown effects and lost final ACKs; package browser/Node separation. Implementation can proceed with deterministic contracts once planning is Ready. Live production claims require source/schema/account verification, finite host limits, actual durable store tests and separately authorized device/provider measurements. Failed qualification remains visible and blocks the relevant claim.

## Reading order and work map

- [01 readiness](01-readiness-and-decisions.md): V1 evidence, owner assumptions and production configuration gates.
- [02 session/media/recovery](02-session-media-and-recovery.md): V2 typed state, host transactions, ACK ledger, echo/interruption and automatic recovery.
- [03 agents and streaming](03-agent-streaming-and-spoken-text.md): V3 any-agent drivers, Pi-host streaming and safe incremental speech.
- [04 cascade](04-deepgram-cascade.md): V4 Flux/Nova confirmed turns and bounded Aura scheduling.
- [05 Realtime/tools/AG-UI](05-realtime-tools-and-agui.md): V5 WS and WebRTC, agent tool bridge and canonical projection.
- [06 qualification](06-qualification-and-packaging.md): V6 synthetic fixtures, installed artifacts, browser build and evidence limits.
- [07 consumer stacks](07-consumer-stacks.md): V7 OpenPane and V8 Crew/OpenPane extension named dependent work.
- [08 execution handoff](08-execution-handoff.md): dependency order, commands, integration gates, rollback and V9 later evaluation.

## External handoffs and review coverage

Canonical proposed OP-VOICE and CREW-VOICE handoffs live in [07](07-consumer-stacks.md), owned by each repository maintainer with Matt as product decision owner. Both are demonstrated consumers at the supplied source revisions. They are required downstream adoption gates; library implementation does not require a nonexistent upstream voice artifact. No external request filed or accepted. Additional consumers are prospective pending V1 inventory and each discovery gets a named stack before shared breaks land.

Opus/Claude, Sol/Codex and Grok/Cursor completed independent proposals through subscription CLIs; no native-subagent replacements. Requested models and actual/unknown identities are in per-seat metadata. Selected-plan refinement and final reviewed-packet SHA-256: pending. No implementation tests or live qualification have run during planning.

## Plan file 01-readiness-and-decisions.md
# 01 — Readiness, assumptions and provider evidence

Work package V1. Prerequisite: Ready planning status and unchanged confirmed application context. Implementation has not occurred. All defaults below are planning assumptions, not additional owner confirmations. Matt Spurlin is the product decision owner; the implementing maintainer owns technical source verification. An owner override before coding changes the contract and requires revisiting dependent work packages.

## Research owner questions resolved for this plan

| Research question | Explicit planning assumption / decision point | Resolution and acceptance |
| --- | --- | --- |
| Q1 first surface / latency agent | Deliver OpenPane web with a local agent first, then OpenPane through Crew in a dependent stack. Use a fake incremental agent for hard streaming assertions; choose a fast real agent/model only at authorized qualification. | V7 local journey and V8 Crew journey are separate gates. Do not impose a coding-agent 1.5 s SLO. |
| Q2 exact heard words | Conservative completed speech spans plus visibly uncertain partials are acceptable for initial delivery. Exact words are not inferred from durations. | V2/V4 prove last confirmed sample and unknown tail. Owner must approve an exact-word requirement before alignment work is added. |
| Q3 interruption effects | Stop speech immediately; request cancellation of replaceable generation. Effectful tasks continue to recorded receipts unless a separate explicit task-cancel command is authorized. | V2/V5 tests distinguish speech stopped, interrupt acknowledged, task stopped and outcome unknown. |
| Q4 model context | Heard transcript and native agent task history are separate. Strict heard-only native history is deferred. Pass a factual heard/unheard note on the next turn. | V3 does not invent a generic assistant-history edit API. Owner must select adapters and reconstruction rules if strict history becomes mandatory. |
| Q5 languages/devices/accessibility | English web/headset first; speakers, Bluetooth, output-device changes and mobile have named qualification cases. Half-duplex with a visible mic-gated state and Interrupt button is acceptable when AEC is unqualified. | V6/V7 keyboard start/mute/interrupt/finish, text alternative and screen-reader state; no universal full-duplex claim. Expand languages through explicit provider capability evidence. |
| Q6 GPT-Live timing / default | Evaluate after both required strategies; cascade is the first configured default, Realtime is an ordinary explicit strategy selection. | V9 compares task quality, time to first rendered sample, barge-in, resume integrity and total stage cost; no automatic default switch or flag. |
| Q7 spoken selection | Host selects user-facing prose for speech; code, reasoning, arguments and redacted material remain silent. Show full agent output separately. No automatic second summarizing model call. | V3 source-to-spoken ranges and disclosure tests; summaries must be explicitly authored/selected by host policy and labelled. |
| Q8 time / retention / budgets | Proposed defaults: 30 s reconnect grace, backoff 250 ms doubling to 5 s with jitter, 5 min idle close, 45 min logical voice session, 180 s utterance cap, 500 ms capture ring, 2 s output hard cap. Raw audio not persisted; journal/evidence retained with the host conversation and deleted with it. | Host must supply a finite currency/usage ceiling, journal byte cap and approved transcript retention policy before a production session opens. Reject missing limits. Last durable ACK is authoritative; missing final ACK displays uncertainty and never triggers automatic audio repeat. These are non-blocking implementation assumptions but production configuration gates. |
| Q9 endpoints / renderer | Initial web renderer is authoritative for sample-rendered ACKs. Telephony/SIP/native renderers are deferred. Headless Crew has no audible-output claim without an attached qualified sink. | V7 AudioWorklet receipt, V8 renderer lease propagation. Provider buffer-drained remains weaker evidence. |
| Q10 additional consumers | Only operatorworks/openpane and operatorworks/crew are demonstrated by current connected search. Search is not exhaustive. | V1 inventory all owned manifests, aliases, immutable tarballs and reducers; append each newly discovered repository as a named dependent stack in V8 before breaking shared contracts. |

All ten are non-blocking assumptions for coding the bounded design. New product requirements overriding them are decisions for Matt, not permission to silently enlarge implementation.

## Source and repository gates

Recheck HEAD, dirty references and relevant paths against [brief](research/brief.md) before implementing. Do not commit `.agents/research/`. Plan files are ignored by current `.gitignore`; intentional plan publication requires a path-specific force-add. Do not change ignore rules.

Provider source verification is a technical gate before implementing V4/V5. Capture retrieval date, exact event/schema generation, supported format, model/voice, quota and version in a proposed `docs/qualification/live-voice.md` under existing `docs/qualification/`. Use GA Realtime, explicitly the `gpt-realtime-2.1` family, never a GPT-Live event on the Realtime endpoint. Model availability must be checked for the target account without starting billable inference. Research list rates are not an execution budget.

Reviewed official sources: [Realtime quickstart](https://developers.openai.com/api/docs/guides/realtime), [Realtime 2.1](https://developers.openai.com/api/docs/models/gpt-realtime-2.1), [Realtime conversation lifecycle](https://developers.openai.com/api/docs/guides/realtime-conversations), [GPT-Live overview](https://developers.openai.com/api/docs/guides/live). These establish two separate voice APIs; GPT-Live does not replace the required Realtime deliverable.

For Aura, verify Text, Flush/Flushed and Clear/Cleared independently of browser playback. Initial scheduler constraints from supplied research: 2,000 characters per Text payload, 2,400 characters/minute, 20 Flush/60 s, active socket lifetime 60 min. Never inherit Landr's claimed five-second spacing without evidence. [Aura streaming](https://developers.deepgram.com/docs/streaming-text-to-speech), [Flush](https://developers.deepgram.com/docs/tts-ws-flush). Reverify counters and rolling-window rules at implementation; tests inject limits rather than hardcoding an unversioned assumption.

No provisioning or IaC is planned. If deployment work introduces IaC, split it into a separate owned work package delivering both Terraform and Pulumi Go before adoption. Do not add a gateway/TURN platform speculatively.

## Verification

Read-only source/consumer inventory, provider documentation retrieval and package-script review require no inference. Record exact discovered consumer revisions and canonical tracker conventions. Proposed provider protocol fixtures must carry source URLs/date and contain synthetic identifiers only. No live credit-spending or native-model qualification run is authorized by this plan. Missing provider access blocks live qualification, not deterministic implementation.

## Plan file 02-session-media-and-recovery.md
# 02 — Neutral session, media, playback and recovery

Work package V2. Prerequisites: V1 assumptions and inventory. This is the type/lifecycle foundation for V3–V8. All `Voice*`, `AgentDriver`, media and journal symbols below are proposed, not existing exports.

## Boundaries and change surface

Add proposed `src/voice/{contracts,session,media,playback,recovery,index}.ts` under existing `src/`. Expose `/voice` without provider SDKs, AG-UI, DOM or mandatory runtime dependencies. Existing `src/core/events.ts` remains ephemeral observation delivery; do not put PCM or replay storage into it. Reuse `src/core/dispatch.ts` uncertainty vocabulary and host boundaries from `src/core/host-adapter.ts`; voice persistence remains host-injected.

One `VoiceSession` owns orchestration for either strategy, independent of its provider sockets. It takes a discriminated strategy configuration (`cascade` with agent/STT/TTS; `speech-to-speech` with provider/tool bridge), explicit model/voice, media descriptor, interruption/content policy, finite budgets, clock/transport factories and journal hooks. Session opening validates them before creating provider connections. `/voice/deepgram` and `/voice/openai-realtime` provide implementations behind the same public session/control/observation contract. No generic plugin registry, mandatory database, server routes or compatibility layer.

Conceptual public operations: `open`, `attachMedia`, `command`, `observe`, `resume`, `close`. Commands cover mute, commit-input/end-turn, interrupt-speech, request-task-cancel, played ACK, tool outcome and finish. Each mutating command has host operation identity, current owner fence and expected state revision; returned receipt is accepted, rejected or outcome-unknown. Capability-based unsupported controls reject before effects. Repeat speech is an explicit new output operation over saved text and never reruns an agent/tool.

Capabilities describe actual and qualified behavior: transports/formats, turn control, partial/final transcript, incremental text granularity, tool bridge, playback evidence, context truncation/restore and connection reattachment. Each has availability and evidence/qualification origin. Configuration and capability declarations are not feature flags. A final-only target can answer but cannot advertise incremental speech.

## Identities, state and durable host port

Keep distinct: logical voice session, host conversation/principal/scope, owner lease fence, media epoch, provider epoch per connection, capture stream/sequence/absolute sample range, confirmed input turn, host operation, native session/segment/run, provider response/item/content index/call, and output generation. Provider identifiers are scoped to provider epochs. They are never authorization credentials.

Connection state: opening → ready → reconnecting → ready, plus closing/closed/failed. `listening`, `speaking` and `backendWorking` are independent facts. Ready means current media/provider state, journal cursor, last ACK and pending operation reconciliation are consistent. Native task settlement is independent of provider/voice-session settlement.

Proposed host `VoiceJournal` port exposes bounded snapshot/replay after sequence, operation lookup, and a transaction that compares owner fence/revision then appends records and advances ACK/operation state atomically. Persist effective schema/settings, stable message identities, accepted turns, generation/item mapping, played high-water, operation intent/effect/delivery receipts, gaps and pending reconciliation. A new lease increments the fence; transactions from an older lease reject. Host owns lease acquisition/renewal/expiry, crash durability, compaction, retention and authorization. Do not claim an append-only callback alone prevents concurrent hosts.

Use a single-writer reducer for local ordering plus host compare-and-set for multiple owners. Validate/deep-copy bounded inputs before journal writes. Journal failure blocks new dispatch and new speech admission; already-running task state becomes uncertain until reconciliation. ACK storage failure retains the prior durable high-water, surfaces uncertainty and stops claiming newer heard text. Stop client output when its lease/media attachment fails; an observer disconnect alone does not cancel accepted work.

Before native entry record intent through existing `createDispatchOperation` / `HostSegmentRequest.recordIntent` seams. Duplicate unchanged identity returns stored state; changed payload rejects. Intent-only or unknown outcomes require lookup/inspection or explicit human resolution; never automatically redispatch. No exactly-once external-effect guarantee is claimed. Exactly-once admission in a qualified host store and no blind resend are the enforceable invariants.

## Media and played evidence

Proposed browser-neutral media codec lives beneath `src/voice/`; proposed `/voice/browser` capture/renderer utilities have separate browser build configuration. Host adapts its own authenticated WS routes. Audio stays binary and off AG-UI. Versioned frame envelope includes direction/stream, owner/media fence, sequence, generation, rate, channel count, sample count and absolute capture range or output-item reference. Validate header length, PCM byte count, integer bounds and negotiated format before allocation. Define sequence wrap/reopen behavior; never let an old wrapped identifier collide with active state.

Cascade input: actual device rate resampled to mono PCM16 16 kHz, typically 20 ms capture frames aggregated for Flux's 80 ms write cadence. Output: mono PCM16 24 kHz. Realtime WS uses independently negotiated 24 kHz PCM or a verified alternative; native WebRTC uses SDP tracks without this PCM framing. Exact provider formats are verified in V1.

Use explicit byte AND duration bounds for capture ring (500 ms), server/provider sends, text waiting for synthesis, audio received, client network buffer and scheduled playout (target 200–500 ms, hard 2 s). Bounds cover aggregate buffered audio, not only each queue in isolation. Overload pauses admission/backpressures or emits a capture gap and discards an identified range; it never pretends dropped audio was recognized. Include socket `bufferedAmount` and reject queue growth when downstream cannot drain.

`PlayedAck` identifies renderer lease/media epoch, generation, provider item/content where available, highest contiguous rendered sample offset, actual render sample rate, playing/drained/stopped status and evidence quality. Generation-relative offsets are not socket bytes or wall time. Renderer emits roughly every 50–100 ms plus final stop/drain. Validate safe integers, nondecreasing offset, identity and offset ≤ issued samples. Duplicate ACK is idempotent. A lower offset never rolls back a high-water; conflicting status/identity rejects with diagnostics. Persist before projecting durable heard evidence.

Evidence kinds: sample-rendered, provider-buffer, estimated, unavailable. Sample-rendered means our sink consumed samples; it does not prove a human perceived sound, hardware was unmuted or a physical speaker was connected. Output resampling requires a monotonic mapping from renderer clock to source generation/item samples. Store that mapping; truncate in provider units, never by assuming the device is 24 kHz.

Keep generated text, eligible speech spans, TTS-submitted text, received audio, scheduled audio and rendered samples separately. Heard transcript includes confirmed final user input and fully attributable rendered assistant spans. Without qualified text↔audio alignment, a partially played span is unknown; if only whole-turn attribution is valid, show elapsed rendered audio and “exact words unconfirmed”, not a guessed prefix. Aura raw binary chunks are not word boundaries. Lost final ACK retains last durable offset and an uncertainty interval. Generated captions stay separately available.

## Echo and interruption policy

Request browser AEC/noise suppression/auto gain, inspect actual settings and qualify device profiles. Use one authoritative provider turn detector. Full-duplex speech-start interruption is enabled only for qualified capture/render profiles; do not use lexical similarity as a substitute for AEC or wait for a final utterance to stop audio. Unqualified profiles use visible half-duplex mic gating and an immediate Interrupt button. Do not copy Landr's fixed 400 ms discard tail. Button interruption unmutes/captures promptly and keeps a bounded first-syllable ring.

On speech-start or explicit interrupt: renderer stops and clears scheduled output immediately; host fences the generation; discard unsent clauses and queued audio; request provider cancellation/clear and await its bounded boundary. Delayed old frames are discarded. Stop does not wait on network round trip or task cancellation. Preserve final renderer ACK if available. Full-duplex capture continues; at most one next confirmed input turn waits while the prior native segment settles.

Ordinary barge-in requests cancellation only for replaceable generation. Any known effectful native operation continues to its receipt unless an explicit authorized task-cancel policy says otherwise. Native `interrupt`/abort acknowledgement is not proof a process/effect stopped. Keep listening, playback stopped, task cancelling/working and uncertain settlement separately visible. An acoustic event cannot grant native approval.

## Automatic recovery matrix

| Failure | Required behavior |
| --- | --- |
| Events only | Replay durable host cursor or snapshot if compacted; no provider/agent restart. |
| Media transport | Client stops output; owner increments media epoch. Retry with seeded jitterable 250 ms→5 s backoff within 30 s grace and 8 attempts. Reconcile cursor/lease/ACK/commands before ready; never replay unacknowledged output automatically. |
| STT socket | Replace STT epoch; preserve confirmed turns. Replay only bounded uncommitted tail with capture offsets and proven overlap dedup. Otherwise expose gap and ask repetition; text equality alone is not deduplication. |
| TTS socket | Preserve generated text/task; discard uncertain audio. Continue speech only under explicit repeat/remainder policy from a qualified boundary; no agent rerun. |
| Realtime sideband | Reattach same active call if supported; reconcile calls/results before tools resume. Media health does not prove control health. |
| Provider primary expired/lost | Replace provider epoch, reconstruct supported canonical heard history and factual pending-task summary. Provider item clocks reset; remap them. Do not blindly replay function calls/results as new work. |
| Host restart | Recover journal and ownership fence, inspect native work/checkpoints through supported adapter semantics. Pause unsupported/unknown restore safely. No fresh dispatch from an unresolved intent. |

Finish, revoked access, fatal auth/config errors or retry exhaustion stop retries. Display manual Resume after exhaustion. Refresh credentials without restarting accepted tasks; never put keys in resume handles, events or journal. Rotate provider sockets before verified lifetime at a quiet boundary; logical session limits and provider lifetime are separate. Close waits boundedly for receipts/cleanup and leaves uncertain effects durable. All timers/transport factories are injectable for tests.

## Acceptance and compatibility

V2 tests prove bounded queues, malformed envelopes/ACK rejection, renderer fence races, no stale playback, conservative heard snapshots, journal failure behavior, event-only recovery and unknown-operation lookup. V6 supplies exact integrated commands and installed consumers. New voice records are versioned; no existing voice schema requires migration. Breaking types may be replaced directly in owned consumers. Preserve existing non-voice dispatch/session certainty semantics and import isolation.

## Plan file 03-agent-streaming-and-spoken-text.md
# 03 — Any text agent, genuine streaming and spoken content

Work package V3. Prerequisite: V2 identities, bounded queues, journal/fence and content-policy contracts. Proposed new `src/voice/{agent-driver,speech}.ts` beneath `src/voice/` carries normalization/scheduling. Provider protocols remain V4/V5 concerns.

## Existing seams and driver contract

Existing text runtimes live at `adapters/{claude,codex,cursor,pi}/src/index.ts`; their start/prompt APIs differ. Existing host runtime contract is `HostAdapter` in `src/core/host-adapter.ts`; Codex/OpenCode live under `src/adapters/` and Pi-host under `adapters/pi-host/src/`. `adapters/claude-host/src/` is discovery only. Do not invent `/host/claude` execution or generic tool parity.

Proposed `AgentDriver` normalizes run input, host operation identity/intent callback, text observations with stable message IDs and snapshot/delta/revision/end modes, native segment settlement and best-effort interruption. Separate text-only result normalization from `HostSegmentResult` rather than requiring every SDK runtime to fabricate host tool continuation. Optional host-interaction capability carries pending calls/approvals and complete continuation batches only where actually supported. Preserve native error/effect/delivery certainty and session binding. Host chooses agent/model/account/scope explicitly.

Each driver declares `incrementalText: token | message | final`, support/evidence, interruption and restore capability. Keep voice-specific capability records with the driver; do not require every non-voice `HostAdapter` to grow voice fields. If a native streaming contract genuinely changes, update its owned callers directly and include the break in OP1/CR1. All text runtimes must be covered by a fake adapter driver test; OpenCode can supply text without host tool/resume claims. Pi/Claude text tool restrictions and Cursor message granularity remain explicit.

Extending snapshots become suffixes once, keyed by message ID, then fan out to synthesis and caption projection. Do not concatenate accumulated snapshots or normalize twice downstream. Non-extending snapshots produce a revision/fence for already-submitted spans; do not feed shrinking text to append-only baseline. Preserve full task output and conservative heard transcript independently.

## Pi-host streaming prerequisite

Existing `adapters/pi-host/src/runtime.ts`: `eventsFromStream` collects the entire async iterable; `hostProvider.deliver` awaits `load`, validates `collectEvents`, then `emitAssistant` emits collected text. Replace this collection barrier for the injected stream path. Inspect existing `adapters/pi-host/src/` declarations and runtime callers before changing signatures; the route path can remain final-array delivery with truthful final granularity.

Publish validated text progressively as model text events arrive; bound retained text/event/tool bytes and yield to cancellation. Retain tool declarations, argument schema, duplicate-ID, already-answered and pending-count checks from `collectEvents`. Incomplete/invalid tools do not dispatch; do not execute tool calls before the stream's required validation boundary. Preserve usage scope (most recent provider request) and one observed model boundary per actual request. A late bad event produces failure after partial text, closes opened streams, fences pending speech and keeps evidence of already rendered content. It cannot retroactively retract audio or claim successful settlement.

Acceptance: a gated injected iterable yields text while held open; Pi-host public observation and normalized driver both emit before the completion gate opens. Late malformed/duplicate tool events fail without executing tools, usage/model boundary counts stay truthful, interruption releases the iterable and retained memory remains bounded. Route/final-only paths stay usable without pretending they meet the streaming acceptance gate.

## Stable spoken text and scheduler

Host content policy selects eligible user-facing prose before synthesis. Proposed bounded incremental parser holds incomplete Markdown/fences/links, code, tables, raw tool JSON, reasoning, secrets/redacted ranges and ambiguous numeric/abbreviation boundaries. No automatic inference or summarizing model runs. Host may supply an explicit short spoken summary, separately labelled and source-associated; otherwise speak selected prose verbatim after deterministic formatting normalization. Do not invent success narration before a tool effect is confirmed.

Map eligible spoken spans back to original message/source ranges and revision. Commit safe clauses at punctuation or a qualified stable boundary; an injectable 150–250 ms timer is a tuning target, not proof of stability. Cap unterminated spans and parser state. When exhausted, emit a visible speech-omission/throttling reason and keep text; do not accumulate an unbounded answer or speak unsafe fragments. Short answer completion flushes the remaining safe span.

Feed Text incrementally to Aura while the agent is still running. Text writes and Flush are different operations. Enforce verified per-payload/rolling-character limits and rolling Flush budget in V4. No full-answer wait, socket churn to evade limits or fake streaming by splitting a finished response. Failure to synthesize a short clause before agent completion is a failed streaming qualification, not a reason to weaken the requirement.

Queued generation text, provider audio and client scheduled output all honor V2 fencing. Non-extending source revision stops the affected speech generation, reconciles heard uncertainty and selects the next safe generation; do not silently speak two contradictory versions. TTS failure leaves text and native task settlement intact, offers explicit repeat, and never resubmits agent input.

## Tests, risks and compatibility

Use synthetic driver snapshots/deltas for all text runtime shapes, incomplete Markdown and code boundary fixtures, safe prose followed by revision/failure, final-only output and slow consumer cases. Prove first eligible TTS submission and fake rendered output occur while agent completion remains blocked. V6 defines installed artifact and regression gates. Real token cadence is provider-specific and must be qualified per adapter; the driver cannot manufacture it. Native history may retain unheard generated output; next-turn context reports that distinction without falsely asserting native history was edited. No feature flags or compatibility adapters.

## Plan file 04-deepgram-cascade.md
# 04 — Deepgram STT → Switchboard agent → Aura

Work package V4. Prerequisites: V2 lifecycle/ACKs and V3 driver/scheduler; V1 source gate for protocol details. Proposed new `src/voice/deepgram/{index,stt,aura,cascade}.ts` under proposed `src/voice/`, exported only through `/voice/deepgram`. Host supplies credential/transport factories; no server routes or credential storage in Switchboard. Prefer injected transports so account keys never reach the browser and provider SDKs do not become mandatory dependencies. Do not assume Node global WebSocket supports arbitrary Authorization headers; validate transport needs before choosing an exact optional peer.

## STT and confirmed turns

Default conversational detector: explicitly configured Flux, confirmed `EndOfTurn` only; no eager dispatch. Correlate TurnInfo sequence/turn/audio windows to absolute capture samples across STT epochs. `Update` replaces interim draft state. `StartOfTurn` can request speech interruption under V2 policy without creating a final user turn. Aggregate capture frames for the documented model cadence, separately from renderer clocks.

Provide explicit Nova-3 mode for configured transcription/language needs within the same STT port: accumulate `is_final` segments; commit on verified `speech_final`/configured utterance boundary, not every final segment. Keep provider-specific detector events inside the adapter. Manual finalize waits boundedly; timeout surfaces confirmed text and finalization uncertainty, with explicit host/user confirmation before uncertain input dispatch. Flux/Nova boundary duplicates converge on one durable input-turn identity.

Transient STT failure reconnects automatically using V2 rules. Preserve confirmed turns and only a bounded uncommitted tail. Prove overlap dedup by capture windows or emit a gap; do not dedup legitimate repeated words merely because strings match. Rotate sockets at a quiet boundary according to verified lifetime. No multi-minute audio replay after reconnect.

## Aura incremental synthesis

Use explicit Aura model/voice and verified raw PCM16 24 kHz output on `/v1/speak`. Send stable clauses as Text before agent completion. Track character budgets by provider-documented units, per-payload and rolling-window limits. Split only at safe text boundaries. Text admission pauses with visible pressure when budget exhausted; pending spoken text has a hard byte/age ceiling and may become explicitly omitted rather than silently delaying minutes of speech.

Track Flush tokens over the verified rolling window, reserve turn-completion capacity and coalesce short clauses. A budgeted early Flush may start the first short clause; continuous Text writes need not each Flush. When no completion slot is available, delay new turn synthesis within bounded policy or return throttled speech status; never exceed the provider limit or open extra sockets to evade it. Default source constraints are in V1; no invented minimum five-second spacing. Preserve `Flushed` sequence correlation as provider processing evidence only.

On interrupt send Clear, discard local queues and await Cleared within a bound. Block new Text until the boundary is safe. Because Aura binary audio may not label every generation, bind it to the current TTS epoch and outstanding synthesis boundary; ambiguity/timeout replaces the connection before new speech. Do not relabel late bytes as a new generation or Flush text selected for discard. Reconnect does not rerun the agent.

## Attributing audio to heard text

Do not assume a Text write or network binary chunk defines an aligned speech span. Start with conservative provider-processing boundaries and a FIFO submitted-span ledger; only promote span attribution after fixture protocol invariants and later live qualification establish it. Serial Flush-delimited groups may provide coarser alignment within the rate budget; record group mapping only when verified. Otherwise the canonical transcript says rendered duration/unknown exact words, while generated captions stay visible. A sample ACK without text alignment still proves audio offset, not exact words.

## Acceptance and tests

Script fake Flux/Nova events to exercise interim replacement, confirmed-turn dedup, endpoint/finalize race, dropped-tail gaps and first-word preservation. Script Aura Text/audio/Flushed/Cleared and delayed binary events; fake clock exercises sustained short turns, limit exhaustion, malformed frames, provider errors, idle rotation and cancellation timeout. Gate the agent stream after its first clause and prove audio reaches a fake renderer and ACKs before run completion.

V6 commands prove deterministic scheduling and import isolation. Explicitly authorized later real-Aura qualification must prove useful partial-output first audio at sustainable limits. If it fails, keep the required Aura implementation and record the blocked live capability; evaluate Flux TTS/other TTS only as separately approved scope. Do not silently substitute another backend for the required Aura strategy. Report stage-specific costs/usage separately from text-agent tokens. Raw provider content/credentials are absent from default telemetry.

## Plan file 05-realtime-tools-and-agui.md
# 05 — Realtime speech, agent tools and AG-UI

Work package V5. Prerequisites: V2 session/lease/ACK/recovery contracts and V3 agent driver. Cascade and Realtime provider protocol work can proceed independently after those contracts; shared state has one owner. Proposed new `src/voice/openai-realtime/{index,protocol,session}.ts` and `src/voice/bridge.ts`. Proposed new `src/agui/voice.ts`, exported through existing `src/agui/index.ts` as `createVoiceProjection`. Keep `/voice` independent of the AG-UI peer.

## Realtime contract and transport

Use GA `/v1/realtime` with explicit `gpt-realtime-2.1` or `gpt-realtime-2.1-mini` configuration, current nested audio schema and source-verified tool/transcription/cancel events. No retired beta header, deprecated model alias or GPT-Live protocol. Pin tested model/schema evidence in V6 qualification docs; account availability is a production readiness gate, never inferred from the planning CLI login.

Initial release path is authenticated host WS relay with controlled browser renderer, giving both strategies the same sample ACK contract. Host supplies server-held provider credentials and custom-header-capable transport. WS requires base64 protocol audio, separately bounded decoded media. Relay cost/latency is a deliberate tradeoff for initial playback correctness.

Also implement the provider adapter's browser WebRTC + server-side control/sideband attachment path after the relay contract tests, without making exact playout a prerequisite for this transport. Host exchanges SDP or brokers ephemeral client secrets; account keys stay server-side. Media tracks/data channel retain their native representation. Server-owned tools, authority and canonical journal do not move to the browser. Secrets can permit more than one connection/settings override; they are not single-use host authorization tokens. Reattach sideband only through documented call/session semantics; unsupported reattachment replaces the provider epoch with explicit gap/context restoration.

WebRTC initially advertises provider-buffer/estimated evidence, not sample-rendered. Observe provider-managed interruption/truncation and serialize explicit manual cancel/clear; do not issue competing truncations. Qualify any receiver-worklet item↔sample mapping before upgrading evidence. Product profiles that require authoritative per-item sample cutoffs choose WS relay until that gate passes. Both transports implement the same VoiceSession commands and uncertainty vocabulary. Do not invent a WebRTC gateway for cascades.

One authoritative detector is configured per connection. Realtime server/semantic VAD and manual response controls are independent settings and must be tested in their actual GA schema. Input transcription is separate ASR evidence; reconcile by item/content/predecessor IDs, not arrival time. Output audio transcript is generated caption evidence, not heard text. Response/audio completion does not drain the browser speaker.

WS interrupt: stop/fence renderer first, cancel active response once, compute provider `audio_end_ms` from the mapped last durable rendered samples for the specific item/content, then send one serialized `conversation.item.truncate`. Provider acknowledgement and absent/late final ACK remain independent. Native truncation does not return an exact heard-word transcript. Replace an unrecoverable provider session with supported heard-history items plus factual pending-task summary; IDs/clocks restart under a new epoch.

## Narrow tool-to-agent bridge

Register an application function such as proposed `run_agent({agentId, request, taskId?})` with fixed host allowlisted targets. It lives outside the target agent, so every text runtime can serve as a delegated worker without claiming native application-tool support. Validate complete bounded JSON arguments, schema, authorized scope, current provider response/call status and host task identity before intent recording. Argument-done/output-item-done from a cancelled/incomplete response alone is insufficient execution authority. If protocol timing does not yet establish eligibility, hold the call until verified status or host policy permits it; cancelled/ambiguous calls fail closed to new dispatch.

Correlate provider epoch/call ID → host operation → task/native session/segments → AG-UI run. Journal requested → intent-recorded → dispatched → accepted/unknown → result-recorded → delivered/unknown, preserving independent native effect/delivery certainty. Duplicate unchanged requests return prior receipt/result or inspect pending work; changed arguments reject. New provider epoch/call ID cannot authorize rerunning an unknown operation. Host must match task identity and payload or require an explicit new request.

Drive V3 agent driver, record native intent before entry, serialize segments on each native session and preserve complete pending continuation batches. Native host tools remain available only where implemented; Claude/Pi text restrictions and OpenCode host tool/resume gaps stay truthful. Native approvals/frontend tools keep their exact private targets and host policy. Barge-in is not approval and provider tool cancellation does not undo an effect.

Return bounded factual result/error through `function_call_output`, then request provider response continuation when required. Store result delivery uncertainty separately; reconnect can redeliver recorded output after reconciling provider state without rerunning the agent. A result too large for speech returns a summary/reference selected by host policy and keeps complete task output in the host store; never expose private tool payloads as automatic narration. Long work emits factual progress while task completion remains independent of speech. No remote MCP facade is required.

## Voice-level AG-UI projection

Existing `createAguiProjection` accepts `AdvancedFact` custom/state and `MessagesFact` snapshots. Existing `createRunBaseline` handles real native segments and append-only text. Keep `RunObservation` unchanged; voice orchestration has a distinct source namespace/run and host correlation. Host serializes all sources into one durable sequence for replay. Never create a duplicate assistant message by projecting the same normalized text through two owners.

Proposed namespace `operatorworks.voice`, schema `1`. Stable voice message/turn/generation IDs appear in public metadata; provider credentials/session handles do not. Projection validates bounded JSON and source identity. An orchestration projection can outlive multiple native segments but closes all opened text/tool streams before its own terminal. Later resume creates a fresh active projection with stable message IDs and an authoritative snapshot; never append to a terminal source.

| Voice fact | AG-UI / consumer acceptance |
| --- | --- |
| Session/media/task state | CUSTOM `voice.session`, `voice.media`, `voice.task`; state snapshot/delta carries independent listening/speaking/working/reconnecting. Recoverable socket drop does not fabricate native RUN_ERROR. |
| Interim STT | CUSTOM `voice.transcript.partial` with replaceable revision/capture range. No durable user message or agent input yet. |
| Accepted final user turn | One stable user message via MESSAGES_SNAPSHOT on orchestration source, associated with exactly one dispatch intent. |
| Actual native segment | Existing baseline RUN_STARTED/TEXT/TOOL/RUN_FINISHED or RUN_ERROR with correlated parent IDs. Pending calls do not mean the whole voice task finished. |
| Generated speech caption | TEXT_MESSAGE_START/CONTENT/END on its designated owner plus speech metadata. Extending snapshots normalized once; generated caption view labelled separately from heard. |
| Playback / drain | CUSTOM `voice.playback` with generation/item/sample/evidence and throttled state; speaking derives from actual playout, not run completion. |
| Interruption / heard revision | CUSTOM `voice.interrupted`, `voice.transcript.revised`, then full MESSAGES_SNAPSHOT replacing canonical heard content while preserving other conversation messages. Never append a shrinking prefix as TEXT content. |
| Provider agent invocation | TOOL_CALL_START/ARGS/END then observed TOOL_CALL_RESULT correlated to a distinct target native run. Argument completion is not effect completion. |
| Pending native approval/frontend call | Existing interaction/continuation identities and host UI policies. If current projection cannot represent the required native interaction, add a deliberate projection/consumer fixture within V5; do not silently mark it approved. |
| Gap / resume / uncertainty | CUSTOM `voice.gap`, `voice.resumed`, `voice.operation`; UI exposes missing ranges, task status and safe choices. |
| Stage usage | CUSTOM `voice.usage` with unit/scope/finality; actual token counts use canonical usage only when reported. Replace cumulative rows; do not sum STT seconds into tokens. |

Because MESSAGES_SNAPSHOT is authoritative for the whole projected conversation, host supplies/materializes the complete current message set, including non-voice messages. A projector cannot overwrite unrelated messages with a voice-only array. Keep generated captions/task output in a separately identified view or explicitly distinct message identities; a later heard snapshot must not erase full task output. Reuse stable sourceKey identity mapping across revisions/replay. Consumer reducers verify matching replacement semantics.

## Tests and acceptance

Script WS and WebRTC control/sideband event fixtures independently; no real peer or provider needed for schema/order tests. Cover cancelled/incomplete function calls, interleaved calls, partial args, changed duplicate payload, lost function result delivery, stale provider epoch, auth revocation and same-call sideband reattach versus replacement. Fixture 36,000 mapped 24 kHz item samples yields one 1,500 ms WS truncate, with no guessed word prefix. WebRTC test cannot claim exact offsets from media statistics.

AG-UI golden replay fixtures compare OpenPane-like and Crew-like reducers: same final state after duplicates/resume, only one durable user turn, no duplicate task text, partial STT omitted from history, interrupted heard content replaced after native terminal on orchestration source, stream closure before terminal, and pending approval certainty preserved. Validate through pinned `@ag-ui/core@1.0.4` and existing protocol matrix, not custom JSON alone. V6 supplies package/regression commands; real WebRTC acoustic/playout mapping remains a separately authorized qualification gate.

## Plan file 06-qualification-and-packaging.md
# 06 — Deterministic qualification, packaging and measured claims

Work package V6. Prerequisites: V2 contract/fake host, then V3–V5 as each component is introduced. Add tests with each behavior; this file defines the integrated gate. No tests, providers or native engines have been run as part of planning.

## Exact change surfaces

Proposed new `src/testkit/voice.ts` and voice fixture types beneath existing `src/testkit/`; export controlled scenarios from existing `src/testkit/index.ts` without loading providers/AG-UI. Proposed `tests/voice/*.test.mjs`, typed compile consumers in existing test directories, proposed `tests/qualification/voice.consumer.mjs` and synthetic fixtures under proposed `tests/voice/fixtures/`. Extend existing `scripts/verify-package.mjs` to copy/run installed voice consumers and root/browser import probes. Extend existing `tests/baseline/mapping.test.mjs` and AG-UI tests where correlation changes; retain non-voice behavior. Update `package.json`, existing `tsconfig.json`, adapter configs only where required, README/reference/boundaries and proposed `docs/qualification/live-voice.md`. Mark provider capabilities unqualified until evidence exists.

The current root tsconfig includes Node types and only ES2022 lib. Add a proposed separate browser configuration anchored at root `tsconfig.json`, DOM/AudioWorklet declarations and build output without Node/native imports. Browser runtime import isolation and browser-target type checking are separate requirements; Node-compiled declarations alone are insufficient. Prefer injected raw provider WebSocket transports to mandatory SDK dependencies. If an SDK proves necessary, exact-pin it as an optional peer behind its provider export and test missing-peer imports. Do not pull provider/AG-UI/browser modules into `src/index.ts` transitively.

## Fixtures and behavioral matrix

Generate deterministic mono PCM16 silence, impulse, ramp and two-tone signals with fixed sample rates/lengths and SHA-256 manifests. Add echo-shaped mixtures and timestamps to exercise routing/scheduling. They are synthetic signal fixtures, not speech recognized by an actual model. Pair them with scripted STT/TTS/Realtime frames and fixed text captions. Use fake monotonic time, seeded jitter and explicit callback release gates instead of wall-clock sleeps. Retain no real user audio or provider payloads.

| Case | Observable oracle |
| --- | --- |
| Partial generation | Agent fixture emits safe clause, then waits on a gate; fake Aura returns PCM and renderer ACKs before agent completion is released. Final-only drivers report final-only capability. |
| Text safety/revision | Snapshot `a`→`ab` contributes only suffix; non-extension triggers revision/fence. Incomplete Markdown/code/arguments/reasoning/redacted ranges never reach synthesis. Late model validation failure leaves already-played prose marked provisional/failed, never retroactively unplayed. |
| Provider pacing | Fake rolling windows enforce configured Text/character/Flush limits, including many short replies; reserve end-turn flush capacity, bound waiting text and expose throttling. Clear does not consume a completion Flush. |
| Turn acceptance | Multiple final segments, duplicate confirmed boundary, manual finalization and timeout produce at most one durable input-turn intent; interim/eager text causes zero dispatch. |
| Playback ledger | Duplicate/out-of-order/over-issued/negative/fractional ACKs reject or deduplicate as specified; cumulative sample offset advances only within the issued generation. Scheduled/received/drained-at-provider audio never becomes sample-rendered evidence. |
| Interruption | Local sink stops immediately; stale audio after fencing is discarded; ambiguous Aura Clear forces new socket. Realtime truncation is based on the acknowledged offset/item, not total generated duration. |
| Heard transcript | Completed attributable spans appear once; unaligned/partial spans remain visibly uncertain; lost final ACK never expands the heard prefix or silently replays output. Generated output remains independently visible. |
| Audio bounds | Every queue, transport buffer and scheduled render queue stays within byte/duration limits under stalled consumer; overload emits a gap or stops admission rather than silently dropping speech. |
| Recovery | Event-only drop creates no provider/agent restart; media/provider drop changes appropriate epoch and reconciles before ready. Grace/attempt exhaustion terminates automatic retry. Explicit finish/revocation cancels pending retry timers. |
| Ownership/races | Two tabs, two hosts or reconnect callbacks contend on compare-and-set lease; only current fence dispatches or plays. Serialized host reconstruction after interruption does not redispatch unknown work. |
| Tool bridge | Partial/malformed arguments, cancelled response, unauthorized target and changed payload cause no dispatch. Lost result delivery retries delivery only; unchanged operation identity returns stored receipt/result. Native approvals retain exact pending targets and batch consumption. |
| AG-UI | Lifecycle closes streams before terminals, revisions use snapshots after segment settlement on an active orchestration source, replay yields identical reducer state, and STT seconds/TTS characters never become token usage. |
| Isolation | Packed root/testkit work without provider/AG-UI peers; browser entry loads without Node/native SDK; provider-specific import failure does not break unrelated entries. |

Add negative fixtures that treat transport send as hearing, resend unknown effects or relabel old-epoch audio. Each must fail the corresponding scenario, proving the assertions catch unsafe implementations. Host fixtures need serializable state and atomic-store fault injection. Fake reconstruction proves contract behavior; consumer database crash/transaction correctness requires target-specific tests in OP2/CR2.

## Verification commands for future implementation

Run with Node `>=24.22.3 <25` and npm 11.19.1, after installing the existing lockfile dependencies in the implementation environment:

```sh
npm run check
npm run build
npm run lint
npm test
npm run verify:package
npm run verify:agui
```

These are current package scripts. Wire new voice tests into their controlled paths; do not claim a command covers voice before the new tests are discovered by it. Existing `npm test` uses the native SDK tripwire. Keep provider/network fakes hermetic and reject accidental network access. Run a proposed dedicated controlled browser test command added in OP3 from that repository's actual framework; its name is not yet established. Do not run `test:native-isolated`, `test:live-baseline`, `test:codex-guarded`, or live voice probes without explicit authorization. Do not run any local model inference.

## Qualification and telemetry gates

Synthetic tests qualify ordering, limits, schemas and recovery logic. They cannot prove Aura's real first-audio buffering, acoustic AEC, exact word alignment, account model availability or physical human hearing. Production capability records distinguish documented, fixture-qualified, device-qualified and live-provider-qualified evidence.

Future live runs require explicit authorization naming provider/model, workload, budget and maximum duration. Before such a run, verify source schema/limits and stop controls, record authorization provenance, and isolate secrets from logs. No live run is implicitly approved by this plan or by a remote planning-panel subscription call.

Record monotonic spans: capture speech end, detector boundary, transcript final, intent/acceptance, first text, stable clause, TTS submit/first byte, first rendered sample, final played ACK. Report p50/p95 by strategy/model/agent/device/network, split startup from subsequent turns and provider work from delegated tasks. Count false interruptions, clipped first syllables, explicit gaps, repeated speech, retry exhaustion, queue pressure, uncertain effects and stage cost. Use metadata-only telemetry by default; retain STT seconds, TTS submitted characters and voice duration with their own unit/scope/finality. Never sum repeated cumulative usage snapshots.

Hard acceptance: no duplicate effect, no old-generation playback, bounded memory, deterministic recovery, and actual partial-output speech path. Proposed device qualification target: p95 local interrupt-to-silence below 150 ms. Proposed fast-agent end-of-speech→first-render target around 1.5 s is aspirational until measured, never a guarantee for coding agents. A failed live Aura streaming gate blocks a live-qualified cascade claim; do not hide it by slicing a completed answer or silently replacing Aura.

## Plan file 07-consumer-stacks.md
# 07 — Named owned-consumer stacks

Work packages V7 (OpenPane local) and V8 (Crew and OpenPane Crew extension). Consumer work is required for end-to-end delivery. It is downstream of Switchboard library acceptance, so it does not block coding V1–V6 or constitute an unavailable upstream dependency. This planning session does not authorize external issues, PRs, consumer edits or publication of package artifacts.

## Proposed request map

Canonical handoff specifications are the anchors in this file until the target repository's current tracker is discovered. No external request has been filed or accepted. Requested by Matt Spurlin, planning date 2026-12-11 UTC. Decision owner: Matt Spurlin; execution owner: assigned maintainer of each named repository. Priority: required dependent delivery stack. No new repository is proposed.

| Handoff | Owner / demonstrated consumer | Affected work | Blocking status and exact unblock evidence |
| --- | --- | --- | --- |
| [OP-VOICE](#op-voice--operatorworksopenpane) | operatorworks/openpane maintainer; demonstrated immutable Switchboard core/Pi/Claude pins | V7, V8 consuming extension | Downstream integration gate. Exact Switchboard source commit and tarball SHA-256 for every installed alias; passing installed-package and browser voice journey results; linked consumer commit. |
| [CREW-VOICE](#crew-voice--operatorworkscrew) | operatorworks/crew maintainer; demonstrated namespace imports/vendoring and native agent use | V8 | Downstream integration gate. Verified pin, durable receipt/restart tests and client schema commit; linked OpenPane extension integration result. |
| DISCOVERED-CONSUMERS | Matt / implementing maintainer; additional consumers prospective until inventory proves use | V1 inventory, V8 follow-ups | Gate before shared breaking contract lands. Search owned manifests/lockfiles/aliases/tarballs and AG-UI reducers; record named repositories or an explicit bounded negative result. Add one named handoff per discovery with actual change points and acceptance. |

Read current instructions and tracker in each target before creating requests. Link target issue IDs back here at execution. Owner acceptance and implementation completion are distinct. No usable future voice artifact pin exists yet; create it from a tested clean implementation revision, not this plan commit.

## OP-VOICE — operatorworks/openpane

Observed source: `739814af7147e6fb303003a593d72eecf0982fab`. Demonstrated seams: [host integration](https://github.com/operatorworks/openpane/blob/739814af7147e6fb303003a593d72eecf0982fab/docs/architecture/switchboard-integration.md), [Pi alias](https://github.com/operatorworks/openpane/blob/739814af7147e6fb303003a593d72eecf0982fab/docs/integration/switchboard/pi.md), [Claude pin](https://github.com/operatorworks/openpane/blob/739814af7147e6fb303003a593d72eecf0982fab/docs/integration/switchboard/claude.md). Current source inspection is required before selecting new route/reducer filenames; these documents do not prove voice already exists.

Stack OP1 after V2/V6 contract artifact: repin `vendor/switchboard.json`, `vendor/switchboard-pi.json`, `vendor/switchboard-claude.json`, every other installed Switchboard adapter alias and lockfile together. Preserve exact source/artifact digests and Node-only `packages/host` boundary. Update host wrappers for intentional breaking changes. Do not publish compatibility adapters or dual protocol surfaces. Use the repository's actual vendoring/package verification commands after reading its package scripts; record those exact commands in the target implementation task before editing.

Stack OP2 after V4/V5 provider implementations: add proposed host voice owner/routes under existing `packages/host` and the existing server route insertion points discovered during OP1. Host owns auth, provider keys/client-secret brokerage, finite admission/budget checks, journal transactions, ACK high-water storage, renderer lease, media/event attachment and selected-agent configuration. Existing private-overlay auth remains the deployment boundary; no device pairing or attestation. Persist schema version on new voice records. No old voice data migration is needed; incompatible experimental records may be explicitly reset after pending effects are reconciled.

Stack OP3 after OP2: extend current conversation contracts/reducers and `@openpane/host/agui` export seam with versioned voice state, generated captions, heard transcript snapshots, uncertainty, task receipts and ordered resume cursor. Deduplicate by host sequence; a later snapshot supersedes the heard view without erasing full generated task output. Add proposed web capture/AudioWorklet renderer at current UI entry points, with mic permission, Start/Mute/Interrupt/Finish, keyboard/text alternative, actual resampling, played ACKs and visible reconnect/half-duplex state. A failed mic permission leaves text chat usable and does not create a billable provider session. Stop local playback immediately on interrupt or disconnect.

OP acceptance: fake-provider browser journey confirms first audio before agent completion, 2 s queue ceiling, 500 ms capture ring, no old-epoch playback, exact renderer sample receipts, missing-ACK uncertainty, rejected stale-tab ownership, and automatic reconnect without duplicate agent dispatch. Reducers pass duplicate/out-of-order event and post-run transcript-revision fixtures. Real device/AEC journeys require separately authorized qualification and cannot be marked passed by fake PCM tests. Native/mobile entries remain unqualified until they supply a genuine sink/clock and pass the same evidence tests.

## CREW-VOICE — operatorworks/crew

Observed source: `9d6aea13f42ec101a850b5037344e893c977b6c0`. Demonstrated [vendoring script](https://github.com/operatorworks/crew/blob/9d6aea13f42ec101a850b5037344e893c977b6c0/scripts/vendor-switchboard-observability.mjs) and supplied research seams `src/service/codex.ts`, `src/service/pi-launch.ts`, `packages/client`, `docs/frontend-tools.md`. Reinspect implementation before relying on documented future frontend-tool behavior.

Stack CR1 after V6 and OP1 schema alignment: extend current vendoring/package inputs and repin `vendor/switchboard` artifacts/lockfiles from a clean tested upstream commit. The observed vendoring script requires exact Node 24.22.3 and a clean tracked upstream tree; use a separate clean checkout to pack rather than including uncommitted research. Replace obsolete host calls directly and compile all consumers.

Stack CR2 after CR1: integrate the proposed voice owner at existing service boundaries. Store voice-session/task/operation/provider-call correlation and independent effect/delivery receipts durably. Preserve current member authorization and worker isolation. Serialize native adapter segments, recover unknown operations by inspection, and publish streamed user-facing text without waiting for complete tasks. A media reconnect must neither launch a second worker nor replay a pending approval. Implement the same lease/epoch and journal compare-and-set rules as OpenPane, with one authority selected per session; do not let OpenPane and Crew each dispatch the same turn.

Stack CR3 after CR2: extend `packages/client` contracts and OpenPane's consuming Crew extension with voice projection/session/playback/task events, replay cursor and renderer lease. OpenPane owns capture/playout; Crew owns its authorized backend task execution and receipts. Route ACKs to the single durable voice owner and never claim a headless process heard sound. Reusing text-only agents through the provider tool bridge does not grant those agents native tool support.

Crew acceptance: process-restart fixture proves stored intent blocks redispatch, accepted work is reconciled, duplicate call IDs/changed arguments are rejected, undelivered results can be redelivered without rerunning effects, and task completion survives speech interruption/disconnect. Combined OpenPane→Crew fake-audio journey reproduces the local transcript and reconnect invariants and preserves pending native approval targets. Record actual target repo check/build/test commands from current manifests before implementation; do not run guessed or live engine scripts.

## Stack order, rollout and rollback

Order: V1 inventory → Switchboard V2–V6 contracts/providers/qualification → immutable implementation artifacts → OP1 and CR1 pin updates → OP2/OP3 local journey → CR2/CR3 and OpenPane Crew extension → combined acceptance. Contract-only artifacts may unblock consumer scaffolding earlier, but final adoption pins the tested integrated revision. Each newly discovered owner gets a named dependent stack before the breaking contract merges.

No feature flags. Configure one explicit strategy per session and terminate/reopen to change provider/model/voice. With no active users, deployment may stop sessions, reconcile pending effects, then move the owned pins together. Roll back source and all affected pins to a coherent prior artifact set; preserve operation receipts and uncertain outcomes. Never replay tasks or resurrect unacknowledged audio to make rollback appear seamless. Do not delete receipt data with a reset of experimental voice UI state.

## Plan file 08-execution-handoff.md
# 08 — Execution handoff

Implementation is not authorized by this planning commit. Begin implementation in a separately scoped session after overview status is Ready. Keep the untracked `.agents/research/` inputs out of all commits. Recheck source/provider evidence and current consumer instructions before relying on this snapshot.

## Dependency order

| Work | Paths/interfaces changed | Prerequisite / verification |
| --- | --- | --- |
| V1 | Evidence record and consumer inventory; provider schema/model/limits | [01](01-readiness-and-decisions.md). Read-only inventory before breaking contracts. Append named handoffs for actual discoveries. |
| V2 | Proposed src/voice contracts/session/media/playback/recovery; host journal/lease port; initial testkit | [02](02-session-media-and-recovery.md). Typed neutral strategy contract first, then fault-injected fake host tests for admission/ACK/fencing/recovery. |
| V3 | Proposed driver/speech modules; existing adapters/pi-host/src/runtime.ts incremental stream path | After V2. [03](03-agent-streaming-and-spoken-text.md). Gated first-text-before-completion test plus late invalid tool/usage/cancellation tests. |
| V4 | Proposed src/voice/deepgram STT/Aura/cascade | After V2/V3 and source verification. [04](04-deepgram-cascade.md). Fake rolling-limit/finalization/Clear and partial-playout gates. |
| V5 | Proposed src/voice/openai-realtime, bridge; src/agui/voice.ts and existing index export | After V2/V3. [05](05-realtime-tools-and-agui.md). Relay first, then WebRTC/sideband; unknown-tool delivery and projection replay fixtures. |
| V6 | Proposed tests/voice, src/testkit/voice; package/build/browser configs; scripts/verify-package.mjs; qualification docs | Starts with V2 and gates V3–V5 as added. [06](06-qualification-and-packaging.md). Full controlled/installed-package suite. |
| V7 | operatorworks/openpane OP1→OP2→OP3 named stack | Tested immutable Switchboard contract/provider artifacts. [07 OP-VOICE](07-consumer-stacks.md#op-voice--operatorworksopenpane). Local-host/browser acceptance first. |
| V8 | operatorworks/crew CR1→CR2→CR3 and OpenPane Crew extension; all discovered consumers | V6 and shared schema with V7. [07 CREW-VOICE](07-consumer-stacks.md#crew-voice--operatorworkscrew). Combined restart/reconnect/ACK/approval journey. |
| V9 later | GPT-Live strategy evaluation record, no initial implementation requirement | Both required strategies pass. See below; explicit budget authorization before live comparison. |

V4 and V5 provider protocol modules can be implemented independently once V2/V3 boundaries settle. Shared lifecycle/driver/AG-UI changes must remain coherent; do not concurrently mutate the same reducer. Consumer scaffolding may use contract artifacts; final adoption must repin the tested integrated source revision. No flags or compatibility branches. Separate cohesive implementation PRs may be stacked later; no PR is opened by this planning task.

## Exact Switchboard integration gate

Use evidenced existing scripts with required Node/npm versions:

```sh
npm run check
npm run build
npm run lint
npm test
npm run verify:package
npm run verify:agui
```

These are proposed implementation checks, not planning results. Wire all new fixtures into controlled runners and preserve native SDK tripwires/network denial. Do not execute native/live qualification scripts without explicit authorization. Consumer commands must be read from current target package manifests and recorded in their execution tasks before edits; this plan does not invent commands for unseen consumers.

Definition of done: V1–V6 produce a typed and packed isolated VoiceSession API with both required strategies; partial-output Aura path is demonstrated with deterministic gates; playback/transcript/recovery/unknown-tool invariants pass fault injection; generated/task output stays separate from heard text; Realtime WS and WebRTC evidence levels are truthful; current non-voice regressions pass. V7/V8 then produce verified pinned consumer commits and local/via-Crew journey results for every inventoried owned consumer. Library fixture acceptance and consumer adoption are reported separately. Live-qualified latency/AEC/alignment is never inferred from fixtures.

Rollback: stop session admission, stop/fence playout, reconcile pending effects, then revert implementation and all affected owned artifact pins coherently. Retain operation receipts and last durable heard evidence. New experimental voice state may be reset explicitly without deleting unknown effects. No existing production voice data migration is expected. Version any new stored voice schema and avoid automatically reopening incompatible unfinished records.

## V9 — GPT-Live later evaluation

Use official GPT-Live client-delegation/session/caption/history documentation as a separate protocol. Build backend context from canonical transcript/task state; a delegation-created event may not contain a task utterance. Approximate timed captions, lack of Realtime final-turn/per-response audio-done semantics and short sideband replay must fit honest VoiceSession capabilities, not fabricated Realtime turns. Do not assume only a model string changes.

Compare the same synthetic task recordings and, only with explicit authorization, real providers on first-rendered latency, continued conversation during long tasks, interruption/resume correctness, task success and total voice+agent+transport cost. Matt selects cost/latency/quality thresholds before any preferred-default decision; no numeric superiority claim is justified yet. Adopt only if it preserves authority, evidence and recovery without complicating the required interfaces; otherwise document the limitation and keep it deferred. Flux TTS, Deepgram Voice Agent, WebRTC cascade gateways, telephony, native renderers and strict history rebuild are separate possible work, not silent additions to V1–V8.

## First implementation action

Execute V1's bounded consumer/schema recheck, then write V2 contract types and a serialized fake journal/renderer test fixture before provider-specific code. Stop if application context changed, a blocking owner override appears, or required current protocol cannot be verified. Preserve an explicit blocked claim rather than weakening partial-output or heard-evidence acceptance.
