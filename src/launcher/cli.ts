#!/usr/bin/env node
if (process.argv.includes('--version')) console.log(`agent-run v${LAUNCHER_VERSION}`);
else console.log('agent-run <task> --repo <path> --prompt-file <file> [options]');
