# tui-starter

A terminal AI agent built during Super30.

Started as a class assignment to build a CLI agent. The master version was ~120 lines with a single tool: `bash`.

Vibe branch version was done by repeatedly prompting this master agent and using its own outputs as a starting point for the next iteration.

The vibe branch version includes:

- TUI interface
- Multiple model providers
- Conversation history
- Tool calling
- Provider/model management


## Run

```bash
bun install
bun run start
```
