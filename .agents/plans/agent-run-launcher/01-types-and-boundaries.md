# 01 — Types, ownership and package boundary

Goal: establish an independently importable launcher contract before routing or process code. Prerequisite: verify the implementation starts from current main, compare this plan's f64caeb anchors, and preserve other contributors' edits. This document names proposed symbols, not existing APIs. Existing parents src/, tests/, scripts/, docs/, .github/workflows/ exist; launcher/, bin/ and distribution/ are new.

## Selected structure and API

Keep runtime code and embedded source templates in new src/launcher/. Proposed files: types.ts, index.ts, config.ts, routing.ts, commands.ts, environment.ts, state.ts, limits.ts, artifacts.ts, process.ts, supervisor.ts, activity.ts, run.ts, cli.ts, tmux.ts, shims.ts, install.ts, assets.d.ts and assets/{routing.toml,test-shim.sh,agy.sh,sol.config.toml,astra.config.toml,smol-toml-LICENSE.txt,local-install.sh}. Prefer these cohesive modules over a directory per helper. New bin/agent-run is a shebang ESM wrapper into dist/launcher/cli.js. New scripts/build-launcher.mjs and distribution/{manifest.mjs,install.sh} are build/install infrastructure, not adapter code.

Public subpath ./launcher points types to dist/launcher/index.d.ts and import to dist/launcher/index.js. Public API uses launcher-local readonly types and Node builtins only. Root src/index.ts and src/core/ must neither import nor re-export launcher. Launcher imports no root, core, adapter, SDK, AG-UI, baseline or telemetry modules. A public import starts no process, installs no signal handler and creates no directory. Expose only the following conceptual contract; keep test helpers private:

| Proposed type or function | Typed contract / ownership |
| --- | --- |
| LauncherCli | literal union claude,codex,agy |
| ReviewSeat | literal union opus,sol,agy |
| AliasSpec | readonly cli:LauncherCli, model:string |
| Routing / TaskRouting / LauncherDefaults | validated readonly alias/task/defaults/limits/shims/privacy/executables schema in02; no unknown/native SDK payload |
| PromptInput | discriminated union {kind:file,path:string} or {kind:inline,text:string}; CLI resolves file precedence before constructing it |
| RunTaskInput | task,repo,prompt plus optional routingPath,out,bot,seat,model,cli,writer,timeout,stall,wait,maxWait,worktree,runId (validated safe component); programmatic tmux is separate CLI concern |
| LauncherOptions | optional explicit environment snapshot and AbortSignal; an optional metadata-only onEvent callback; clock/process injection stays private to tests |
| LoadRoutingOptions | repo:string, routingPath?:string, environment?:Readonly<Record<string,string\|undefined>> |
| loadRouting(options:LoadRoutingOptions):Promise<Routing> | read/validate layers; returns typed config or throws LauncherConfigError with code invalid-config and redacted file/key diagnostic |
| planTask(input:RunTaskInput,options?:LauncherOptions):Promise<LaunchPlan> | dry-run shape02; no rotation advance, model child, output writes or tmux; Git root probe is permitted and bounded |
| runTask(input:RunTaskInput,options?:LauncherOptions):Promise<RunResult> | owns one run, returns only after owned groups drain and terminal artifact writes settle; never process.exit |
| LaunchPlan | task,repo,timeout_s,stall_s,failover,candidates[{alias,cli,model,argv,cooldown_until}]; argv is redacted before public formatting |
| AttemptResult | kind=ok\|limit\|stall\|timeout\|error\|missing, raw exit/signal (nullable only when unobserved under forced teardown04), duration and artifact refs; internal, not public raw output |
| RunResult | discriminated terminal outcome: marker DONE\|BLOCKED\|STOP, exitCode:number, runId/out optional on preflight failure, selected cli/model optional, reason typed timeout\|stall\|missing\|cli-error\|privacy\|cooldown\|cancelled\|config\|io\|internal\|cleanup-unconfirmed, optional cliExit/resetAt and evidence-write status, plus readonly artifacts paths with presence/write-status (prompt,status,end,stdout,stderr,last,attempts) |
| LauncherEvent | metadata-only starting,waiting,attempt-start,attempt-end,limit,finished facts; no prompt,env,raw native output or authentication material |

Expected run failures resolve RunResult, including usage/config2, privacy78, cooldown75 and cancellation143. loadRouting/planTask throw typed config errors before output exists; runTask catches them into STOP2 and writes explicit-out .end when possible. Unexpected programmer/I/O failures use a safe typed result after cleanup; never return DONE on failed completion evidence. CLI alone formats diagnostics/JSON, translates process signals into AbortSignal and sets process.exitCode. Keep numeric CLI exits distinct from native process signals and cleanup certainty. onEvent throws are caught; async listener results are not awaited and cannot accumulate an unbounded pending queue (drop events for an unsettled observer). A blocking synchronous callback can still block the Node event loop; document that host responsibility instead of claiming isolation from arbitrary code.

## Dependency/build decisions

Select exact dev pins esbuild0.28.2 and smol-toml1.9.1, confirmed with registry metadata during planning. Bundle parser into both ./launcher and CLI artifacts; no runtime dependencies or new peers. A handwritten subset parser risks rejecting valid routing strings/inline tables or accepting duplicate keys; a full handwritten parser plus oracle is more code to maintain than bundling one audited parser. Reject unsupported configuration values in the schema even when TOML can parse them. ECMAScript regex dialect is explicit02. Sources use the repository's normal .js relative specifiers; tsc emits declarations, and tests compile private temp entries rather than requiring a global compiler option change.

Build script runs after existing tsc/adapter builds, bundles index and cli from source, embeds text assets/version/license and cleans superseded unbundled launcher .js files that still reference dev imports. Keep only the public declaration closure (index.d.ts,types.d.ts, and any declaration actually referenced by them); remove unreferenced internal declarations and reject all dev-parser/asset imports in what remains. Both public bundles may import only node: builtins. Use .js ESM in dist (package type=module), .mjs for release07. scripts/verify-package.mjs currently requires only .js and .d.ts in dist, so do not emit .mjs/maps/TOML there. Use .sh/.toml/.txt extensions with explicit esbuild text loaders and local ambient declarations. Embedding source text via esbuild text loader avoids tsc asset-copy hooks; agy.sh and local-install.sh are mode0755; full parser license is inserted by the build script into an unstrippable banner and asserted in both bundles. assets.d.ts remains launcher-local and public declarations expose none of its imports. Tests use private temp bundle directories so existing package verification's dist cleanup cannot race them.

Core reuse was investigated: src/core/events.ts:63 createEventStream bounds observer queues, but launcher output belongs in files and the API has one optional metadata observer. Adding core imports offers no necessary behavior. src/core/diagnostics.ts:4–27 closes codes over adapter/auth errors and fixed messages; it cannot represent file/key config errors without coupling domains. Reuse neither. Do not manufacture model spans or expose an SDK adapter interface for CLI attempts.

Selected state lock: lazy node:sqlite DatabaseSync on a local coordination database, not a new npm dependency. A short BEGIN IMMEDIATE transaction serializes synchronous JSON read/atomic-write or whole-record append; busy retries yield between bounded attempts and honor cancellation. No transaction spans a model call, git subprocess, wait or cleanup. Database lock release on process crash replaces Python flock safely without a racy stale-file unlink protocol. Store no prompt/secret in coordination DB. Existing JSON/JSONL remain authoritative user-facing state. Run-output leases use an atomic transaction in an out-local coordination DB with {runToken,pid,processStartIdentity}; acquire before clearing artifacts, refuse a live owner, reclaim only a provably dead identity, and transfer a tmux reservation keyed to runToken without holding a DB transaction across launch. Unknown liveness refuses rather than stealing. Separate state directories during Python/TS evaluation; the coordination protocols do not interoperate. A disposable in-memory SQLite transaction probe on pinned Node passed during planning; multiprocess/crash tests remain implementation gates.

## Exact minimal shared edits (base f64caeb)

Line numbers identify old anchors; do not replace whole files. No source under existing core/adapters or frontend restore is changed. New directories above are additive.

| Existing file / base lines | Proposed edit only |
| --- | --- |
| package.json:3–4 | version0.0.0 becomes0.1.0 at first release preparation; private:true stays. No npm publishing. Version owns launcher release07. |
| package.json:9 | insert bin {agent-run:"./bin/agent-run"} after types |
| package.json:58–59 | append ./launcher types/import entry before exports closes; preserve all existing entries |
| package.json:66–73 | append files entries bin,docs/launcher.md,docs/release.md,docs/launcher-open-questions.md; dist/ and existing notices already ship |
| package.json:80 | append `&& npm run build:launcher` to existing build command |
| package.json:83 | add `--test-concurrency=1` between --test and existing glob; retain native-SDK preload |
| package.json:105–106 | append build:launcher=`node scripts/build-launcher.mjs` and test:launcher-live=`node scripts/launcher-live.mjs`; verify line84 remains unchanged |
| package.json:122–125 | insert exact esbuild0.28.2 and smol-toml1.9.1 dev entries in sorted order; no dependencies/peers added |
| package-lock.json:3,9,11–29 and new package entries | regenerate only corresponding version/root bin metadata/dev graph plus esbuild/smol-toml integrity/platform dev nodes with npm11.19.1; inspect for unrelated drift |
| tsconfig.json:1–26 | **zero edits**; src/**/*.ts already includes launcher and NodeNext strict settings suffice |
| scripts/verify-package.mjs:34–45 | keep dist extension rule; add new bin/docs to exact packed allowlist |
| scripts/verify-package.mjs:61–74 | add ./launcher export and exact bin assertion immediately after export map |
| scripts/verify-package.mjs:110,138–173,222–236 | extend directory/declaration and installed consumer checks for launcher isolation; add focused new helper scripts/verify-launcher.mjs imported here instead of expanding adapter-specific blocks; assert root JS/declarations contain no launcher dependency; run installed bin/API without peers or parser package |
| THIRD_PARTY_NOTICES.md:40 | append bundled smol-toml BSD-3-Clause copyright/license text; runtime bundle embeds the full notice so the single release artifact carries it |
| .github/workflows/ci.yml:7 | add workflow_call after workflow_dispatch; existing jobs/pins/triggers untouched |
| docs/architecture/boundaries.md:6–8 | add explicit separate ./launcher/bin scope after dependency statement |
| docs/architecture/boundaries.md:37–39 | append sentence: adapter host launcher ownership remains unchanged; standalone launcher owns only its own CLI groups |
| docs/architecture/boundaries.md:79 | append source ownership row for src/launcher; only self/node builtins after bundling, no inbound root/core/adapters imports |
| docs/architecture/host-adapter-contract.md:3,5 | scope 'contains no launcher' to HostAdapter; add cross-reference to separate ./launcher; host owns launcher supplied to adapters and denial contract stays unchanged |
| README.md:7,121 | replace hard-coded0.0.0 status with current private package/launcher-release distinction |
| README.md:56 | add /launcher row, no optional peer |
| README.md:61 | insert concise launcher section (bin install/example/separate API), before existing Quick start |
| README.md:126,157 | add launcher live gate distinction and launcher/release links; existing SDK examples/status remain |
| docs/reference.md:5–14 | mention separate launcher and remove hard-coded package version; keep root and adapters descriptions |
| docs/reference.md:313 | append launcher API/bin/dev/live pointers, detailed docs in08 |

A version detail discovered in source: src/observability/types.ts:106 embeds instrumentationScope.version='0.0.0'. Leave it unchanged as the existing observability instrument's version; launcher package release does not qualify or rev that instrument. Document this distinction in release notes; do not touch observability source merely to align a launcher tag. If maintainers later require package-version scope, that is a separate observability change, outside this plan.

Acceptance: strict public type fixture for ./launcher compiles in installed consumer, no native types leak, root imports neither launcher nor optional peers, bin/help work, parser is fully bundled, package dependencies stays absent/private:true. Verify with installed package gate and06 TS.root_and_launcher_import_isolation plus TS.bundle_smoke; compiler config diff is empty. No tag or release during this planning task.

## Coordination and self-entry details

State coordination file is `<state>/.agent-run-coordination.sqlite`; output lease file is `<canonical-out>/.agent-run-lease.sqlite`, both0600 with any SQLite journal/sidecar equally private and excluded from artifact cleanup. Open DatabaseSync with timeout:0, use bounded async jittered busy retries (at most50ms per sleep,10s total), and never synchronous sleep/Atomics.wait. State uses a short BEGIN IMMEDIATE transaction, callback, COMMIT/ROLLBACK; callback does only synchronous local file mutations. Out DB has one lease row keyed1: run_token,pid,start_identity,kind(active|reserved),unsettled_groups,expires_at for reservations. Active rows never expire by age; reclaim only provably dead/reused identity under transaction, unknown identity refuses. A60s tmux reservation may expire only while unclaimed. A short transaction atomically claims a matching reservation into an active owner.

Private `--reservation <opaque token>` transports tmux ownership; no token means normal acquisition, including direct --run-id usage. A mismatched/expired token refuses without modifying active artifacts. No token enters model child env or prompts. CLI maintains an explicit selfEntry `{nodePath:process.execPath,cliPath:realpath(running CLI module)}` for checkout dist, installed tarball, temp test bundle and standalone.mjs. Both tmux and private supervision re-enter this exact pair without PATH lookup. runTask uses the same runner with optional validated runId; no public reservation option is needed.

Add new build/release-only `scripts/launcher-inputs.mjs` for deterministic launcher input fingerprints and `distribution/release-check.mjs` for fixture-testable tag/version/main/proof admission. Their new parent directories are scripts/ and distribution/. At unit1, test the proposed parser types against TypeScript7.0.2 strict/noEmit/skipLibCheck:false in a disposable fixture; pin remains fixed unless concrete incompatibility is found. Generate negative consumer type fixtures in temporary directories; do not commit @ts-expect-error or relax compiler/lint settings.

## Final ownership clarification after focused review

When called through the installed API bundle, selfEntry.cliPath is the realpath of new URL('./cli.js',import.meta.url) in index.js, resolved only on dispatch; never process.argv[1] or the host application. CLI/standalone paths use their own module URL. Require a supported real Node host (process.release.name=node, no Electron/SEA); refuse unsupported embedding before spawning. Installed-consumer tests run a real stub task from an unrelated argv and prove the sibling entry was used.

Before native spawn, lease state records the anchor PID/start identity and unsettled group, then acknowledges its ready handshake. A dead caller PID does not by itself release ownership: retain the lease through cleanup-unconfirmed and refuse reuse until every recorded group is confirmed quiescent. Include lease DB/sidecars and prompt.in in managed-path symlink checks before opening any of them. Unknown liveness remains a refusal. This is an output-ownership record, not PID-age-based lock theft.
