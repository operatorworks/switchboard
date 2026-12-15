# Agent-run known issues after correctness round three

The final correctness round deferred the minor findings below. Each entry includes the affected path and the reason for deferral.

- **C3-24** · `src/launcher/run.ts` · Lease replacement can leave stale artifact references. Limited to ownership replacement during final release. The false evidence flag is available to callers.
- **C3-25** · `src/launcher/limits.ts` · Very long relative cooldowns can exceed year 9999. Requires an extreme provider reset interval.
- **C3-26** · `src/launcher/routing.ts` · An empty seats table hides a valid task order. Omitting the empty table preserves the configured order.
- **C3-28** · `src/launcher/run.ts` · Preflight failure can expose prior output as current artifacts. Limited to reused output and failed preflight. A fresh output avoids stale references.
- **C3-29** · `src/launcher/run.ts` · Permanent journal failure skips numbered attempt archives. Current private logs remain until output reuse. The journal needs owner repair.
- **C3-30** · `src/launcher/shims.ts` · Narrowing shim configuration retains old links. A fresh output directory picks up the narrower configuration.
- **C3-31** · `src/launcher/cli.ts` · Two-token option values beginning with a dash can be rejected. The equals spelling passes a dash-prefixed value explicitly.
- **C3-32** · `distribution/install.sh` · Checksum validation can fail on a backslash in the install path. Requires an unusual destination spelling with a literal backslash.
- **C3-33** · `src/launcher/assets/local-install.sh` · Codex default edit misses CRLF assignments. Applies only to the opt-in default edit on CRLF configuration.
- **C3-34** · `src/launcher/assets/local-install.sh` · Interrupted default edit can leave an unused backup. Confined to interruption during the optional configuration edit.
- **C3-35** · `.github/workflows/release.yml` · A third tag run can displace a pending release. Applies when multiple releases overlap before publication.
- **C3-36** · `.gitignore` · Standalone release output appears untracked. Generated artifacts can be removed after the smoke, as in this round.
- **C3-37** · `distribution/install.sh` · Same-version reinstall accepts a non-executable wrapper. Requires a prior local mode change to the installed wrapper.
- **C3-38** · `docs/release.md` · Bin-only rollback retains newer helper links. The documented pinned reinstall provides a complete rollback path.
- **C3-39** · `src/launcher/assets/local-install.sh` · Read-only Codex config can prevent a no-op default edit. Requires a read-only configuration and explicit default-edit request.
- **C3-40** · `distribution/manifest.mjs` · Malformed origins can produce unusable asset URLs. Confined to manually supplied malformed origins.

## Pending review seats

U3 agy produced malformed JSON in both attempts in round three. Its advisory leads were triaged individually. The U3 agy seat also remained incomplete after two malformed attempts in round one.

## Maintainability pass

### Deferred important items

- **M1-13** · `src/launcher/config.ts` · Ancestor privacy ceilings rely on routing-object identity and configuration layers repeat validation.
- **M1-14** · `src/launcher/run.ts` · Cancellation, timeout and storage-error mappings repeat across terminal paths.
- **M1-15** · `src/launcher/process.ts` · Normal and exceptional supervisor drains repeat waiting and confirmation logic.
- **M1-16** · `src/launcher/artifacts.ts` · Terminal and public result types allow inconsistent combinations of fields.
- **M1-17** · `src/launcher/run.ts` · runPrepared mutates the prepared order and directory and spreads ownership state across closures.
- **M1-18** · `src/launcher/artifacts.ts` · Managed attempt filenames repeat across validation, writing, cleanup and archives.
- **M1-19** · `distribution/install.sh` · The installer and helper repeat ownership checks and infer checkout mode from environment variables.
- **M1-20** · `.github/workflows/release.yml` · Release policy runs inline in YAML and its tests depend on shell line layout.

### Accepted minor items

- **M1-21** · `src/launcher/run.ts` · Attempt kinds and their history use unrestricted strings.
- **M1-22** · `src/launcher/routing.ts` · Rotation eligibility is repeated in candidate selection and counter handling.
- **M1-23** · `src/launcher/supervisor.ts` · Unused release and spawn IPC messages complicate tracing the drain protocol.
- **M1-24** · `src/launcher/process.ts` · Entrypoint selection and preload forwarding know private test filenames.
- **M1-25** · `src/launcher/config.ts` · Executable names and override precedence repeat in planning, execution and tmux forwarding.
- **M1-26** · `src/launcher/state.ts` · Process identity and liveness parsing repeat across state, activity and supervision.
- **M1-27** · `src/launcher/activity.ts` · Repository containment checks have separate implementations.
- **M1-28** · `src/launcher/routing.ts` · The publicPath redaction wrapper has no callers.
- **M1-29** · `src/launcher/index.ts` · Public forwarding wrappers and error re-exports duplicate signatures and import paths.
- **M1-30** · `src/launcher/state.ts` · Active and reserved lease rows share fields and liveness checks.
- **M1-31** · `src/launcher/state.ts` · Unretried failed releases can retain pending tokens for the host lifetime.
- **M1-32** · `src/launcher/state.ts` · Positional optional arguments obscure lease transaction and release modes.
- **M1-33** · `src/launcher/routing.ts` · The started timestamp duplicates the second-precision ISO formatter.
- **M1-34** · `src/launcher/state.ts` · A stale outer lease handle retains mutation methods after reservation handoff.
- **M1-35** · `scripts/build-launcher.mjs` · Standalone emission rebuilds the package CLI and the bundle smoke uses a renamed fixture.
- **M1-36** · `distribution/manifest.mjs` · Release scripts use working-directory-sensitive entrypoint guards.
- **M1-37** · `scripts/verify-launcher.mjs` · Launcher consumer type checks duplicate compiler options and omit two shared settings.
- **M1-38** · `scripts/launcher-inputs.mjs` · The proof fingerprint skips missing listed inputs and uses a hand-maintained inventory.
- **M1-39** · `.github/workflows/release.yml` · Supported Node and npm versions are pinned in several release and build surfaces.

### Rejected findings

- **M1-40** · `src/launcher/config.ts` · Plan 02 explicitly requires raw-token intersection followed by ancestor alias/model binding. The reported empty selection and excluded rebound alias implement that contract.
- **M1-41** · `src/launcher/run.ts` · Plan 02 explicitly requires bare CLI labels for default dry-run argv. Explicit overrides are already reflected and sanitized.
