# superbot-connector

A Claude Code plugin for the [superbot.gg](https://superbot.gg/docs) API. Two parts, both opt-in:

| Part | What it does | Changes your normal Claude Code? |
|---|---|---|
| Connector (`superbot-api` tools) | Lets Claude call a model on superbot when you ask: `superbot_chat`, `superbot_models` | No |
| Launcher (`bin/claude-superbot`) | Runs one Claude Code session through superbot instead of Anthropic | No. Only the session you start with it |

## Install

1. Put your key in your shell profile (`~/.zshrc` or `~/.bashrc`), then open a new terminal:

```bash
export SUPERBOT_API_KEY=sbc_YOUR_KEY
```

2. In Claude Code:

```
/plugin marketplace add zmisys/zmisys
/plugin install superbot-connector --marketplace Zmisys/Zmisys
```

3. Ask Claude: "list the superbot models".

## Run a whole session through superbot (optional)

```bash
/path/to/superbot-connector/bin/claude-superbot
```

It sets these four variables for that one process only and prints a notice first:

```
OPENAI_BASE_URL=https://api.superbot.gg/v1
OPENAI_API_KEY=$SUPERBOT_API_KEY
ANTHROPIC_BASE_URL=https://api.superbot.gg/v1
ANTHROPIC_API_KEY=$SUPERBOT_API_KEY
```

In that session, every prompt and all code Claude reads goes to superbot.gg. If requests fail with a 404, Claude Code may be adding its own `/v1` to the address; try `SUPERBOT_ANTHROPIC_BASE_URL=https://api.superbot.gg`.

## Why it is isolated

- The plugin reads only `SUPERBOT_API_KEY` and `SUPERBOT_BASE_URL`. It never reads or sets your global `OPENAI_*` or `ANTHROPIC_*` variables.
- It writes no settings file, no shell profile and nothing outside its own folder.
- The key lives in your shell, never in this repository.

## Undo

| To undo | Do this |
|---|---|
| The launcher | Close that session and run plain `claude` |
| The connector | `/plugin uninstall superbot-connector` |
| The marketplace entry | `/plugin marketplace remove zmisys` |
| The key | Delete the `export SUPERBOT_API_KEY=...` line from your shell profile; revoke the key at superbot.gg |

## Test

```bash
node superbot-connector/test/smoke.mjs
```

Runs the connector against a fake local API. No key or network needed.
