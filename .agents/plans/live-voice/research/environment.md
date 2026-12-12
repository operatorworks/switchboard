# Panel environment

Initial doctor: Opus and Sol ready, Grok blocked because ~/.local/bin/cursor-agent and agent are symlinks to ~/.grok/bin/agent-host (Grok Build TUI). No inference was run through those aliases.

Recovery: use the already installed authentic Cursor executable by prepending `/home/punk1290/.local/share/cursor-agent/versions/2026.12.10-bbb5732` to PATH for this process only. No software installation, credential copying, login or persistent configuration changes occurred.

Second doctor: all seats ready. Claude subscription route claude.ai; Codex ChatGPT; Cursor access-token login. Defaults requested: opus (high), gpt-6.1-sol (high), grok-4.7-high. Model identity availability is established only by returned metadata, not doctor. No fable/astra/local inference.

Exact invocation prefix:
`PATH=/home/punk1290/.local/share/cursor-agent/versions/2026.12.10-bbb5732:$PATH python3 /home/punk1290/git/dotfiles/.agents/skills/implementation-plan/scripts/panel.py`

All seat generations use remote subscription CLIs with empty disposable working directories and curated packets. Do not confuse these planning calls with live Deepgram/OpenAI/native-agent qualification; none of those was run.
