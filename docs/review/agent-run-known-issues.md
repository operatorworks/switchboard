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
