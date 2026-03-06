# Gigabrain

Minimal LLM agent

It supports:

- OpenAI
- Gemini
- Claude
- an OpenTUI terminal interface
- simple in-memory conversation history
- streaming assistant output
- a small local tool loop that is easy to extend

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

If you do not pass a provider, Gigabrain picks the first configured provider it finds in your environment.

You can also choose a provider, model, or system prompt up front:

```bash
bun run start --provider gemini
bun run start --provider claude --model claude-sonnet-4-5-20250929
bun run start --provider openai --model gpt-5.2
bun run start --system "You are a terse research assistant."
```

Typecheck the project:

```bash
bun run typecheck
```

## TUI Commands

Inside the TUI:

- `:help` shows available commands
- `:provider <openai|gemini|claude> [model]` switches providers and can optionally set the model at the same time
- `:model <model-name>` switches models
- `:reset` clears the current session history
- `:status` shows the active provider and model
- `:exit` or `:quit` quits the app
- `Enter` sends the current prompt
- `Esc` clears the current input
- `Cmd+C` copies selected transcript text
- `Ctrl+C` quits the app cleanly

## How It Works

1. The OpenTUI app reads your input and passes it to `AgentSession`.
2. `AgentSession` sends the conversation history, system prompt, and available tool definitions to the active provider adapter.
3. The provider adapter streams text back to the terminal.
4. If the model requests a tool, the session executes it locally and appends the tool result to history.
5. The loop repeats until the model returns a final answer with no more tool calls, up to a small safety limit on tool iterations.

## Built-In Tools

The starter agent includes a few small tools for validating the loop:

- `getTime`
- `echo`
- `webFetch`

`webFetch` fetches `http` and `https` URLs, follows redirects, applies a timeout, limits response size, and returns cleaned text for HTML, plain text, JSON, JavaScript, XML, and form-encoded responses. It also returns metadata such as status, final URL, content type, optional page title, and whether the response was truncated.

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
