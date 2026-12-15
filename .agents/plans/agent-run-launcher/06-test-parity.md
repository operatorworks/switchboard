# 84-test parity ledger

Each row is one top-level node:test test, with the exact fully qualified name below. Preserve every assertion and subcase, not merely its test name. Shared fixture helper is new `tests/launcher/support/sandbox.mjs`; new parent `tests/launcher/` sits under existing `tests/`. The Python file is authoritative; older prose is not.

| Python class.test name | Proposed TypeScript file / node:test name |
| --- | --- |
| `RoutingFile.test_shipped_routing_obeys_the_hard_rules` | `tests/launcher/routing.test.mjs` / `RoutingFile.test_shipped_routing_obeys_the_hard_rules` |
| `RoutingFile.test_model_through_the_wrong_cli_is_rejected` | `tests/launcher/routing.test.mjs` / `RoutingFile.test_model_through_the_wrong_cli_is_rejected` |
| `RoutingFile.test_repo_override_cannot_smuggle_a_forbidden_alias` | `tests/launcher/routing.test.mjs` / `RoutingFile.test_repo_override_cannot_smuggle_a_forbidden_alias` |
| `Commands.test_each_cli_gets_its_own_models_and_flag_order` | `tests/launcher/commands.test.mjs` / `Commands.test_each_cli_gets_its_own_models_and_flag_order` |
| `Commands.test_research_astra_uses_live_web_search_and_claude_is_read_only` | `tests/launcher/commands.test.mjs` / `Commands.test_research_astra_uses_live_web_search_and_claude_is_read_only` |
| `Commands.test_repo_override_wins_per_field_and_privacy_filters` | `tests/launcher/commands.test.mjs` / `Commands.test_repo_override_wins_per_field_and_privacy_filters` |
| `Commands.test_cross_review_skips_the_writers_cli` | `tests/launcher/commands.test.mjs` / `Commands.test_cross_review_skips_the_writers_cli` |
| `Commands.test_every_run_has_a_timeout_and_a_stall_limit` | `tests/launcher/commands.test.mjs` / `Commands.test_every_run_has_a_timeout_and_a_stall_limit` |
| `Rotation.test_implement_alternates_codex_and_agy_and_logs_every_attempt` | `tests/launcher/rotation.test.mjs` / `Rotation.test_implement_alternates_codex_and_agy_and_logs_every_attempt` |
| `Rotation.test_fix_rotates_independently_of_implement` | `tests/launcher/rotation.test.mjs` / `Rotation.test_fix_rotates_independently_of_implement` |
| `Failover.test_limit_hit_fails_over_logs_and_sets_cooldown` | `tests/launcher/failover.test.mjs` / `Failover.test_limit_hit_fails_over_logs_and_sets_cooldown` |
| `Failover.test_cooldown_keeps_later_runs_off_the_exhausted_cli` | `tests/launcher/failover.test.mjs` / `Failover.test_cooldown_keeps_later_runs_off_the_exhausted_cli` |
| `Failover.test_limit_without_a_reset_time_guesses_and_says_so` | `tests/launcher/failover.test.mjs` / `Failover.test_limit_without_a_reset_time_guesses_and_says_so` |
| `Failover.test_agy_limit_takes_its_reset_from_agy_usage` | `tests/launcher/failover.test.mjs` / `Failover.test_agy_limit_takes_its_reset_from_agy_usage` |
| `Failover.test_non_limit_failure_stops_without_failover` | `tests/launcher/failover.test.mjs` / `Failover.test_non_limit_failure_stops_without_failover` |
| `Failover.test_missing_cli_fails_over` | `tests/launcher/failover.test.mjs` / `Failover.test_missing_cli_fails_over` |
| `Failover.test_review_seat_never_falls_back_to_another_family` | `tests/launcher/failover.test.mjs` / `Failover.test_review_seat_never_falls_back_to_another_family` |
| `Failover.test_pinned_model_does_not_fail_over` | `tests/launcher/failover.test.mjs` / `Failover.test_pinned_model_does_not_fail_over` |
| `Failover.test_every_cli_in_cooldown_blocks_with_the_reset_time` | `tests/launcher/failover.test.mjs` / `Failover.test_every_cli_in_cooldown_blocks_with_the_reset_time` |
| `Failover.test_wait_flag_sleeps_until_the_reset_then_runs` | `tests/launcher/failover.test.mjs` / `Failover.test_wait_flag_sleeps_until_the_reset_then_runs` |
| `Watchdogs.test_timeout_kills_the_whole_process_group` | `tests/launcher/watchdogs.test.mjs` / `Watchdogs.test_timeout_kills_the_whole_process_group` |
| `Watchdogs.test_stall_kills_and_fails_over_without_a_limit_record` | `tests/launcher/watchdogs.test.mjs` / `Watchdogs.test_stall_kills_and_fails_over_without_a_limit_record` |
| `Watchdogs.test_git_activity_counts_as_progress` | `tests/launcher/watchdogs.test.mjs` / `Watchdogs.test_git_activity_counts_as_progress` |
| `Watchdogs.test_test_shim_limits_test_commands_only` | `tests/launcher/watchdogs.test.mjs` / `Watchdogs.test_test_shim_limits_test_commands_only` |
| `Watchdogs.test_agents_get_the_shim_dir_first_on_path_and_a_timeout_rule_in_the_prompt` | `tests/launcher/watchdogs.test.mjs` / `Watchdogs.test_agents_get_the_shim_dir_first_on_path_and_a_timeout_rule_in_the_prompt` |
| `Environment.test_markers_scrub_and_apm_flag` | `tests/launcher/environment.test.mjs` / `Environment.test_markers_scrub_and_apm_flag` |
| `Environment.test_default_expected_seconds_matches_the_tasks_timeout` | `tests/launcher/environment.test.mjs` / `Environment.test_default_expected_seconds_matches_the_tasks_timeout` |
| `Environment.test_prompt_reaches_claude_and_codex_on_stdin_and_agy_by_path` | `tests/launcher/environment.test.mjs` / `Environment.test_prompt_reaches_claude_and_codex_on_stdin_and_agy_by_path` |
| `Environment.test_worktree_runs_in_a_fresh_checkout` | `tests/launcher/environment.test.mjs` / `Environment.test_worktree_runs_in_a_fresh_checkout` |
| `Tmux.test_tmux_session_is_named_with_the_agentrun_prefix` | `tests/launcher/tmux.test.mjs` / `Tmux.test_tmux_session_is_named_with_the_agentrun_prefix` |
| `Tmux.test_the_inner_run_inside_tmux_exports_the_same_run_id` | `tests/launcher/tmux.test.mjs` / `Tmux.test_the_inner_run_inside_tmux_exports_the_same_run_id` |
| `Parsing.test_real_claude_message` | `tests/launcher/parsing.test.mjs` / `Parsing.test_real_claude_message` |
| `Parsing.test_year_wraps_and_zones` | `tests/launcher/parsing.test.mjs` / `Parsing.test_year_wraps_and_zones` |
| `Parsing.test_other_shapes` | `tests/launcher/parsing.test.mjs` / `Parsing.test_other_shapes` |
| `Parsing.test_agy_usage_picks_the_exhausted_window` | `tests/launcher/parsing.test.mjs` / `Parsing.test_agy_usage_picks_the_exhausted_window` |
| `Teardown.test_descendants_that_ignore_sigterm_are_killed_before_the_run_ends` | `tests/launcher/teardown.test.mjs` / `Teardown.test_descendants_that_ignore_sigterm_are_killed_before_the_run_ends` |
| `Teardown.test_shimmed_test_commands_stay_in_the_agents_group_and_die_with_it` | `tests/launcher/teardown.test.mjs` / `Teardown.test_shimmed_test_commands_stay_in_the_agents_group_and_die_with_it` |
| `Teardown.test_sigterm_while_waiting_for_a_reset_still_writes_end` | `tests/launcher/teardown.test.mjs` / `Teardown.test_sigterm_while_waiting_for_a_reset_still_writes_end` |
| `Teardown.test_sighup_kills_the_child_and_writes_end` | `tests/launcher/teardown.test.mjs` / `Teardown.test_sighup_kills_the_child_and_writes_end` |
| `Teardown.test_an_old_end_file_does_not_survive_into_a_new_run` | `tests/launcher/teardown.test.mjs` / `Teardown.test_an_old_end_file_does_not_survive_into_a_new_run` |
| `Teardown.test_a_signal_death_is_reported_as_128_plus_the_signal` | `tests/launcher/teardown.test.mjs` / `Teardown.test_a_signal_death_is_reported_as_128_plus_the_signal` |
| `Progress.test_silent_edits_to_an_already_dirty_file_count_as_progress` | `tests/launcher/progress.test.mjs` / `Progress.test_silent_edits_to_an_already_dirty_file_count_as_progress` |
| `Progress.test_cpu_work_counts_as_progress` | `tests/launcher/progress.test.mjs` / `Progress.test_cpu_work_counts_as_progress` |
| `Progress.test_every_candidate_stalling_is_stop_not_blocked` | `tests/launcher/progress.test.mjs` / `Progress.test_every_candidate_stalling_is_stop_not_blocked` |
| `Progress.test_claude_streams_events_and_the_final_answer_lands_in_last_md` | `tests/launcher/progress.test.mjs` / `Progress.test_claude_streams_events_and_the_final_answer_lands_in_last_md` |
| `LimitDetection.test_a_status_code_in_ordinary_output_is_not_a_usage_limit` | `tests/launcher/limits.test.mjs` / `LimitDetection.test_a_status_code_in_ordinary_output_is_not_a_usage_limit` |
| `LimitDetection.test_a_pinned_run_that_hits_a_limit_reports_the_reset_in_end` | `tests/launcher/limits.test.mjs` / `LimitDetection.test_a_pinned_run_that_hits_a_limit_reports_the_reset_in_end` |
| `LimitDetection.test_cooldown_never_shortens_an_active_one` | `tests/launcher/limits.test.mjs` / `LimitDetection.test_cooldown_never_shortens_an_active_one` |
| `LimitDetection.test_reset_parsing_edge_cases` | `tests/launcher/limits.test.mjs` / `LimitDetection.test_reset_parsing_edge_cases` |
| `LimitDetection.test_agy_usage_is_asked_when_the_limit_message_has_only_a_past_timestamp` | `tests/launcher/limits.test.mjs` / `LimitDetection.test_agy_usage_is_asked_when_the_limit_message_has_only_a_past_timestamp` |
| `Guards.test_a_repo_subdirectory_still_picks_up_the_repos_privacy_override` | `tests/launcher/guards.test.mjs` / `Guards.test_a_repo_subdirectory_still_picks_up_the_repos_privacy_override` |
| `Guards.test_review_seats_cannot_be_pinned_or_remapped_to_another_family` | `tests/launcher/guards.test.mjs` / `Guards.test_review_seats_cannot_be_pinned_or_remapped_to_another_family` |
| `Guards.test_shim_names_are_validated_and_real_files_are_never_replaced` | `tests/launcher/guards.test.mjs` / `Guards.test_shim_names_are_validated_and_real_files_are_never_replaced` |
| `Guards.test_test_timeout_must_be_positive` | `tests/launcher/guards.test.mjs` / `Guards.test_test_timeout_must_be_positive` |
| `Guards.test_shim_covers_global_options_custom_commands_and_npm_run_test` | `tests/launcher/guards.test.mjs` / `Guards.test_shim_covers_global_options_custom_commands_and_npm_run_test` |
| `Guards.test_rejected_and_pinned_runs_do_not_use_up_a_rotation_slot` | `tests/launcher/guards.test.mjs` / `Guards.test_rejected_and_pinned_runs_do_not_use_up_a_rotation_slot` |
| `Guards.test_nested_override_tables_merge_per_key` | `tests/launcher/guards.test.mjs` / `Guards.test_nested_override_tables_merge_per_key` |
| `Guards.test_cli_environment_overrides_are_scrubbed_per_cli` | `tests/launcher/guards.test.mjs` / `Guards.test_cli_environment_overrides_are_scrubbed_per_cli` |
| `Guards.test_tmux_checks_arguments_first_and_passes_resolved_dirs` | `tests/launcher/guards.test.mjs` / `Guards.test_tmux_checks_arguments_first_and_passes_resolved_dirs` |
| `PassTwo.test_a_misspelled_key_is_an_error_not_a_silent_no_op` | `tests/launcher/regressions.test.mjs` / `PassTwo.test_a_misspelled_key_is_an_error_not_a_silent_no_op` |
| `PassTwo.test_broken_toml_names_the_file_instead_of_a_traceback` | `tests/launcher/regressions.test.mjs` / `PassTwo.test_broken_toml_names_the_file_instead_of_a_traceback` |
| `PassTwo.test_bad_values_fail_validation_before_anything_starts` | `tests/launcher/regressions.test.mjs` / `PassTwo.test_bad_values_fail_validation_before_anything_starts` |
| `PassTwo.test_a_subdirectory_override_can_narrow_but_never_widen_the_roots_privacy_rule` | `tests/launcher/regressions.test.mjs` / `PassTwo.test_a_subdirectory_override_can_narrow_but_never_widen_the_roots_privacy_rule` |
| `PassTwo.test_the_stall_digest_sees_edits_from_a_subdirectory_and_inside_a_worktree_out_dir` | `tests/launcher/regressions.test.mjs` / `PassTwo.test_the_stall_digest_sees_edits_from_a_subdirectory_and_inside_a_worktree_out_dir` |
| `PassTwo.test_background_children_of_a_cli_that_exits_normally_are_reaped` | `tests/launcher/regressions.test.mjs` / `PassTwo.test_background_children_of_a_cli_that_exits_normally_are_reaped` |
| `PassTwo.test_a_second_sigterm_during_teardown_does_not_skip_the_sigkill` | `tests/launcher/regressions.test.mjs` / `PassTwo.test_a_second_sigterm_during_teardown_does_not_skip_the_sigkill` |
| `PassTwo.test_tmux_clears_a_stale_end_and_hands_over_an_absolute_routing_path` | `tests/launcher/regressions.test.mjs` / `PassTwo.test_tmux_clears_a_stale_end_and_hands_over_an_absolute_routing_path` |
| `PassTwo.test_a_bad_argument_with_an_explicit_out_still_leaves_an_end_file` | `tests/launcher/regressions.test.mjs` / `PassTwo.test_a_bad_argument_with_an_explicit_out_still_leaves_an_end_file` |
| `PassTwo.test_a_reused_out_dir_shows_only_this_runs_artifacts` | `tests/launcher/regressions.test.mjs` / `PassTwo.test_a_reused_out_dir_shows_only_this_runs_artifacts` |
| `PassTwo.test_a_cli_failing_with_one_of_our_own_exit_codes_is_reported_as_stop` | `tests/launcher/regressions.test.mjs` / `PassTwo.test_a_cli_failing_with_one_of_our_own_exit_codes_is_reported_as_stop` |
| `PassTwo.test_flag_filters_that_empty_the_list_are_usage_errors_not_privacy_blocks` | `tests/launcher/regressions.test.mjs` / `PassTwo.test_flag_filters_that_empty_the_list_are_usage_errors_not_privacy_blocks` |
| `PassTwo.test_a_limit_message_before_a_long_stderr_is_still_found` | `tests/launcher/regressions.test.mjs` / `PassTwo.test_a_limit_message_before_a_long_stderr_is_still_found` |
| `PassTwo.test_the_shim_script_path_is_never_overwritten_in_a_reused_out_dir` | `tests/launcher/regressions.test.mjs` / `PassTwo.test_the_shim_script_path_is_never_overwritten_in_a_reused_out_dir` |
| `PassTwo.test_a_seat_must_run_its_own_model_even_inside_its_own_cli` | `tests/launcher/regressions.test.mjs` / `PassTwo.test_a_seat_must_run_its_own_model_even_inside_its_own_cli` |
| `PassTwo.test_an_override_that_changes_order_must_say_what_to_do_about_rotate` | `tests/launcher/regressions.test.mjs` / `PassTwo.test_an_override_that_changes_order_must_say_what_to_do_about_rotate` |
| `Installer.test_dry_run_changes_nothing_and_install_is_idempotent` | `tests/launcher/installer.test.mjs` / `Installer.test_dry_run_changes_nothing_and_install_is_idempotent` |
| `Installer.test_codex_default_is_only_touched_on_request_and_only_the_stale_line` | `tests/launcher/installer.test.mjs` / `Installer.test_codex_default_is_only_touched_on_request_and_only_the_stale_line` |
| `Installer.test_a_multiline_value_that_looks_like_the_model_line_is_preserved` | `tests/launcher/installer.test.mjs` / `Installer.test_a_multiline_value_that_looks_like_the_model_line_is_preserved` |
| `Installer.test_a_symlink_that_only_starts_with_the_checkout_path_but_resolves_elsewhere_is_left_alone` | `tests/launcher/installer.test.mjs` / `Installer.test_a_symlink_that_only_starts_with_the_checkout_path_but_resolves_elsewhere_is_left_alone` |
| `Installer.test_a_symlink_pointing_elsewhere_and_an_indented_table_are_left_alone` | `tests/launcher/installer.test.mjs` / `Installer.test_a_symlink_pointing_elsewhere_and_an_indented_table_are_left_alone` |
| `Installer.test_existing_real_files_are_not_overwritten` | `tests/launcher/installer.test.mjs` / `Installer.test_existing_real_files_are_not_overwritten` |
| `AgyShim.test_bare_agy_gets_neon_first_so_p_is_never_first` | `tests/launcher/agyshim.test.mjs` / `AgyShim.test_bare_agy_gets_neon_first_so_p_is_never_first` |
| `AgyShim.test_a_named_model_and_subcommands_pass_through` | `tests/launcher/agyshim.test.mjs` / `AgyShim.test_a_named_model_and_subcommands_pass_through` |
| `AgyShim.test_default_can_be_overridden` | `tests/launcher/agyshim.test.mjs` / `AgyShim.test_default_can_be_overridden` |

Counts by file: routing=3, commands=5, rotation=2, failover=10, watchdogs=5, environment=4, tmux=2, parsing=4, teardown=6, progress=4, limits=5, guards=9, regressions=16, installer=6, agyshim=3. Total: 84.

## Fixture and execution design

Goal: a complete behavioral port behind the existing native-SDK tripwire. Depends incrementally on01–05; write types/validation tests first, then state and lifecycle cases alongside each unit. Python's Sandbox/STUB/TMUX_STUB are the behavioral fixture reference. Each test uses unique mkdtemp scratch home/repo/bin/state/out, a minimal environment, git fixture commit identity, PATH containing only owned stubs plus system tools and a recorded process cleanup list. No fixture invokes a real provider CLI or reads credentials. Preserve every original assertion and subcase, adapting Python import helpers to private TS test entrypoints rather than exporting every internal helper as public API.

Each `.test.mjs` imports a new support/build.mjs helper that builds launcher entries into that suite's private temporary directory using the pinned bundler. Source installer tests also build a private fake checkout with wrapper/assets/private CLI bundle; their minimal /usr/bin:/bin PATH need not contain Node because source linking is POSIX. Real installed bin execution is checked sequentially by verify-launcher after build. Do not import dist during npm test: tests/package.test.mjs concurrently rebuilds and deletes dist. No suite may clean or write another suite's output. A separate noEmit check validates TypeScript; execution bundles are not a substitute for typing. Generated stub Node scripts use process.execPath rather than assuming node on isolated PATH. Shell stub modes preserve ok,limit,error,noise,kill,stream,stall,slow,exit2,longlimit,hang, and agy usage. Never use a shared CLI directory. Scope cleanup to recorded children/groups and temp paths; no pkill, killall or pattern-based killing. Bound each subprocess and test with generous outer deadlines beyond TERM/KILL grace; preserve the original Python timing bounds as acceptance assertions and add no tighter wall-clock thresholds. Fixture run env sets DD_INSTRUMENT_SERVICE_WITH_APM=false and removes inherited injection NODE_OPTIONS where necessary; preserve the native-SDK tripwire explicitly in every launcher Node child through --import.

Linux executes all84 tests. On a POSIX platform lacking /proc, only the original CPU-specific case may skip with an explicit reason; Windows execution is outside launcher v1. The existing test command already discovers nested tests/**/*.test.mjs, so no separate test matrix or SDK exception is needed. Keep package line83's preload and glob; add only --test-concurrency=1 to bound file workers. New tests use top-level test with assertion subcases, not hidden dynamic skips or names-only placeholders.

## Explicit new TypeScript checks and accounting

These are18 additional top-level tests, each with the exact name below. Existing mapped tests may gain assertion subcases without increasing the top-level count. Ordinary default suite adds102 launcher tests =84 parity+18 additions; the integration driver08 has four gated cases outside the default glob and is reported separately, not counted as passed by npm test.

| New file | Exact test name | Acceptance |
| --- | --- | --- |
| tests/launcher/ts-specific.test.mjs | TS.forbidden_cli_config_refusal | explicit grok/opencode aliases and limits in base/overrides refuse before any spawn |
| tests/launcher/ts-specific.test.mjs | TS.codex_oauth_scrub | Codex child cannot read inherited CLAUDE_CODE_OAUTH_TOKEN; claude still scrubbed; parent env unchanged |
| tests/launcher/ts-specific.test.mjs | TS.toml_conformance | basic/literal/multiline strings, inline tables, dotted keys, comments, duplicate keys, hostile property names and bad syntax; normal objects cannot prototype-pollute |
| tests/launcher/ts-specific.test.mjs | TS.regex_contract | shipped patterns match Python corpus; malformed/unsupported JS regex is config2, no dispatch |
| tests/launcher/ts-specific.test.mjs | TS.portable_executables_and_xdg | routing/env/PATH precedence; runtime homedir/XDG fallback; unknown keys reject; no machine literal required |
| tests/launcher/ts-specific.test.mjs | TS.concurrent_rotation | four processes produce unique task slots without lost updates; pinned/rejected still consume none |
| tests/launcher/ts-specific.test.mjs | TS.concurrent_cooldown | competing earlier/later reset writes persist maximum; cancelled lock waiter cannot corrupt state |
| tests/launcher/ts-specific.test.mjs | TS.concurrent_jsonl_and_owner_recovery | whole parseable records under contention, crashed lock owner recoverable, live owner never age-reaped; reused-out active owner refused |
| tests/launcher/ts-specific.test.mjs | TS.sigint_and_exit_collisions | SIGINT produces143/.end after group death; ordinary exits2,75,78,124,143 all return1; child SIGTERM collision and SIGKILL137 distinguished |
| tests/launcher/api.test.mjs | TS.api_abort_and_observer_isolation | AbortSignal drains children, returns typed143, no process-global listener additions; callback throws/rejected promises cannot break finalization; async observer backlog is bounded; synchronous blocking is explicitly outside the guarantee |
| tests/launcher/api.test.mjs | TS.root_and_launcher_import_isolation | root loads no launcher; launcher loads no root/adapters/SDKs/telemetry/parser package from consumer node_modules; public declarations SDK-free |
| tests/launcher/distribution.test.mjs | TS.bundle_smoke | external temp cwd, no node_modules or checkout assets: version/help/dry-run/stub failover pass using single artifact |
| tests/launcher/distribution.test.mjs | TS.manifest_format_and_version | exact bytes/schema1/key order/newline/digest, annotated/lightweight tag fixture and version/main ancestry checks |
| tests/launcher/distribution.test.mjs | TS.installer_checksum_origin_and_pin | bad checksum, URL replacement and wrong pinned version refuse before execution; prior installed executable remains intact |
| tests/launcher/distribution.test.mjs | TS.installer_runtime_and_rollback | unsupported Node refuses, same-filesystem atomic activation, source symlink transition explicit, foreign file untouched, pinned reinstall works |
| tests/launcher/distribution.test.mjs | TS.release_install_dry_run | dry-run creates nothing, no curl/model subprocess; verified release helper preserves routing/profiles/agy ownership |
| tests/launcher/ts-specific.test.mjs | TS.live_gate_never_runs_in_ci | absent gate and CI=true prevent all real calls even with opt-in; only safe skip output |
| tests/launcher/ts-specific.test.mjs | TS.secret_canary_and_safe_prompts | sentinel env values never appear in public diagnostics, dry-run, matched_text/JSONL/status/end; every generated prompt forbids pkill/killall and restricts killing to recorded owned PIDs |

Bundle smoke tests inspect esbuild metafile inputs/outputs: parser code is bundled, only node: builtins remain external, no adapter/core/SDK graph is pulled in. Package verification separately installs a private npm tarball without optional SDK peers and checks both bin and ./launcher declarations. Do not weaken tests/support/native-sdk-tripwire.mjs. New launcher process tests intentionally use owned stub subprocesses, so do not place them under the Codex guard that forbids all spawns.

Commands (on authorized build machine; max4 jobs):

```sh
npm run lint && npm run check && npm test
node --import ./tests/support/native-sdk-tripwire.mjs --test --test-concurrency=1 'tests/launcher/**/*.test.mjs'
npm ci && npm run verify
```

The targeted glob must match the new tests; use Node's own supported glob expansion rather than shell ** assumptions. Full verify is the integration gate. Docker-backed native/Codex qualification is unchanged and unnecessary unless implementation improperly expands into those out-of-scope areas. Preserve parity ledger completeness with an AST-derived checked-in inventory or count assertion in test support; fail if any of the84 source names disappears or a new mapping is duplicated. Frozen source inventory hashes live in research/source-inventory.json; if the external Python spec moves, require the exact input revision/content rather than inventing missing cases.

Final scheduler: default and targeted suite use --test-concurrency=1. Cases within a file remain serial except the explicitly bounded4-process contention operation. This avoids multiplying native/package build children across file workers and respects the user's four-job maximum without editing shared CI. All102 top-level registrations remain. Required new subcases include busy supervisor excluded from CPU progress, server-only tmux secret, stale built artifact/proof, dead parent/live group lease, rendered bot/path secret, API sibling re-entry, helper partial-link failure and dry-run arm64 smoke. No extra top-level test is hidden in this accounting.
