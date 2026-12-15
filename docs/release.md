# Launcher releases

The private package version owns the standalone launcher release. The first implementation candidate is0.1.0; no tag or release is created by implementing it. Keep private:true and never publish npm. A launcher version does not qualify adapters or change the existing observability instrumentation scope version0.0.0.

After publication, download install.sh from the operatorworks/switchboard GitHub Releases origin, inspect it, then run it with `sh install.sh`. Set `INSTALL_VERSION=v0.1.0` for a pin; empty/latest uses latest/download. `--dry-run` creates nothing, downloads nothing and does not need Node. The installer requires Node >=24.22.3 <25, curl, awk and sha256sum, shasum or openssl. Source linking is `sh distribution/install.sh --from-checkout "$PWD"` after build.

BASE_URL defaults to https://github.com/operatorworks/switchboard/releases. HTTPS redirects stay HTTPS; explicit file:// origins support offline fixtures only. AGENT_RUN_NODE selects a runtime, INSTALL_DIR selects the bin directory, and AGENT_RUN_INSTALL_DATA_DIR selects the owned release root (default XDG_DATA_HOME-or-runtime-home .local/share/agent-run/releases). The runtime-generated entry records the verified absolute Node path and honors an explicit AGENT_RUN_NODE at execution, so a noninteractive PATH need not contain node. Config/profile/shim destinations and preservation rules are in [launcher.md](launcher.md).

The three assets are agent-run.mjs, agent-run-manifest.json and install.sh. JavaScript embeds routing, helpers, profiles, shims, parser license, version and deterministic input fingerprint. It imports only Node builtins and needs no checkout/node_modules. Linux x86_64/aarch64 are initial smoke targets; other systems remain unqualified.

Manifest schema1 uses JSON.stringify(value,null,2) plus one LF, in the exact order schema, version, tag, assets, sha256; assets/sha256 each have one node key. Asset URL is BASE_URL/download/tag/agent-run.mjs and digest is64 lowercase hex characters. The POSIX installer checks the entire fixed shape, duplicates, exact same-origin URL, schema/version/tag/pin and SHA256 before executing downloaded code. Integrity against corruption is not authenticity against a compromised common origin; there are no signature claims.

Installation stages on the same filesystem, verifies checksum and bounded Node version/help smoke, materializes assets, and renames to an immutable owned version before linking helpers. Activation atomically changes an owned bin symlink only after required helper actions succeed. Existing caller-owned configs are successfully preserved. A partial helper failure retains the verified version so published helper links remain valid, and keeps the prior bin selected. Same-version reinstall compares immutable bytes and refuses mismatches. Foreign files/links are preserved. Replacing a source link requires `--replace-source-link <canonical-checkout-root>` and authorizes exactly that wrapper. Remove links to the source checkout’s routing, profiles and shim before switching so the release can install its copies. --set-codex-default remains explicit and backed up. Release installs serialize activation under the release root. SIGKILL can leave an activation lock or a recorded staging directory for manual owner inspection; no broad cleanup is performed.

The release workflow serializes tag releases with cancel-in-progress=false. It uses immutable action revisions and pinned Node/npm. Jobs validate an annotated tag, candidate/main ancestry, package/lock/version equality, increasing stable version and no existing nondraft release; call the exact candidate CI via workflow_call; build and verify public bundles; package exactly three assets; attach a complete draft asset set before publishing a prerelease with latest=false; smoke pinned installs on both Linux architectures; then recheck stable ordering and promote with prerelease=false/latest=true. Read-only permissions are global; only publish/promote have contents:write. All installer-executing jobs isolate HOME/XDG/CODEX/bin/state destinations.

Validate also requires the [live proof](review/agent-run-launcher-live.md) to have all four PASS statuses, normalized tool versions, matching package version/input fingerprint and exact artifact digest. `scripts/launcher-inputs.mjs` hashes sorted launcher sources/assets/bin/build/live/fingerprint/distribution/tests/package/lock/CI/release inputs. Proof metadata itself is excluded. Fixes after a proof invalidate it. Missing, stale or partial proof fails before publication. Owner approval separately binds the final merged SHA and version.

Manual workflow_dispatch is dry-run only; its version must match package.json. It runs candidate CI/build/package and both architecture smoke jobs through a local file:// release tree. It skips validate/publication/promotion and cannot prove token permissions, public asset propagation or live models. Check arm64 runner availability in that dry run before tagging. Release smoke runs only owned stubs, never models.

Local preparation:

```sh
npm ci
npm run verify
node scripts/build-launcher.mjs --standalone
node distribution/manifest.mjs
```

After merge, two gauntlet passes, the four live proofs, Linux qualification and a successful main release dry-run, obtain owner approval of the concrete version and merged SHA. Only then:

```sh
git tag -a v0.1.0 "$APPROVED_RELEASE_SHA" -m "agent-run v0.1.0"
git push origin refs/tags/v0.1.0
```

Those commands are documentation, not executed by this implementation. No automatic release or updater exists.

Before promotion a failed smoke leaves the prerelease unselected. If the latest-route probe fails after promotion, the workflow reports the previous stable tag and requests owner-approved recovery; it never silently rolls latest back. Reinstall a pinned known-good version or atomically restore its owned bin symlink for local rollback. Preserve state/history/config/profiles/worktrees. Never move or delete a pushed tag; fix main, bump a patch, obtain approval and publish a new tag.
