# Gigabrain

Minimal multi-LLM agent built with Bun and TypeScript.

It supports:

- OpenAI
- Gemini
- Claude
- an OpenTUI terminal interface
- simple in-memory conversation history
- a small tool loop that is easy to extend

## Setup

Install dependencies:

```bash
bun install
```

Add at least one API key:

```bash
cp .env.example .env
```

Then fill in one or more of:

```bash
OPENAI_API_KEY=...
GEMINI_API_KEY=...
ANTHROPIC_API_KEY=...
```

## Run

Start the interactive TUI:

```bash
bun run start
```

You can also choose a provider or model up front:

```bash
bun run start --provider gemini
bun run start --provider claude --model claude-sonnet-4-5-20250929
bun run start --provider openai --model gpt-5.2
```

Typecheck the project:

```bash
bun run typecheck
```

## TUI Commands

Inside the TUI:

- `:help` shows available commands
- `:provider <openai|gemini|claude>` switches providers
- `:model <model-name>` switches models
- `:reset` clears the current session history
- `:status` shows the active provider and model
- `:exit` quits the app
- `Enter` sends the current prompt
- `Esc` clears the current input
- `Ctrl+C` quits the app cleanly

## Project Structure

```text
src/
  agent/
    core.ts
    types.ts
  providers/
    claude.ts
    gemini.ts
    index.ts
    openai.ts
  tools/
    builtin/
    index.ts
    types.ts
  utils/
    env.ts
    json.ts
    stream.ts
```

## How It Works

1. The OpenTUI app reads your input and passes it to `AgentSession`.
2. `AgentSession` sends the conversation history plus available tool definitions to the active provider adapter.
3. The provider adapter streams text back to the terminal.
4. If the model requests a tool, the session executes it locally and appends the tool result to history.
5. The loop repeats until the model returns a final answer with no more tool calls.

## Built-In Tools

The starter agent includes a few small tools for validating the loop:

- `getTime`
- `echo`
- `webFetch`

`webFetch` fetches `http` and `https` URLs, follows redirects, applies a timeout, limits response size, and returns cleaned text for HTML, plain text, JSON, and XML responses.

## Extending The Agent

### Add a new tool

Create a new file in `src/tools/builtin/` that exports a `Tool`:

```ts
import type { Tool } from "../types";

export const myTool: Tool = {
  name: "myTool",
  description: "Describe what the tool does.",
  inputSchema: {
    type: "object",
    properties: {
      value: {
        type: "string",
      },
    },
    required: ["value"],
    additionalProperties: false,
  },
  async execute(input) {
    return {
      value: input.value,
    };
  },
};
```

Then register it in `src/tools/index.ts`.

### Add a new provider

1. Create a new adapter in `src/providers/`.
2. Implement the shared `ModelProvider` interface from `src/agent/types.ts`.
3. Register it in `src/providers/index.ts`.

## Notes

- Session memory is in-process only for v1.
- The tool system is local-function based.
- The core session loop is reusable, so an HTTP API or web UI can be added later.
