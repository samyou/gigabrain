import { createInterface } from "node:readline/promises";
import process from "node:process";

import { AgentSession } from "./agent/core";
import type { ProviderName } from "./agent/types";
import { builtinTools } from "./tools";
import { buildSessionConfig, getDefaultModel, listConfiguredProviders } from "./utils/env";
import { writeLine, writeStdout } from "./utils/stream";

interface CliArgs {
  provider?: ProviderName;
  model?: string;
  systemPrompt?: string;
}

function parseArgs(argv: string[]): CliArgs {
  const args: CliArgs = {};

  for (let index = 0; index < argv.length; index += 1) {
    const current = argv[index];
    const next = argv[index + 1];

    if ((current === "--provider" || current === "-p") && next) {
      if (next === "openai" || next === "gemini" || next === "claude") {
        args.provider = next;
      }
      index += 1;
      continue;
    }

    if ((current === "--model" || current === "-m") && next) {
      args.model = next;
      index += 1;
      continue;
    }

    if ((current === "--system" || current === "-s") && next) {
      args.systemPrompt = next;
      index += 1;
    }
  }

  return args;
}

function resolveInitialProvider(requestedProvider?: ProviderName): ProviderName {
  const configuredProviders = listConfiguredProviders();

  if (requestedProvider) {
    return requestedProvider;
  }

  if (configuredProviders.length > 0) {
    return configuredProviders[0] ?? "openai";
  }

  return "openai";
}

function printWelcome(session: AgentSession): void {
  const config = session.getConfig();
  const configuredProviders = listConfiguredProviders();

  writeLine("Gigabrain");
  writeLine(`provider: ${config.provider}`);
  writeLine(`model: ${config.model}`);
  writeLine(`configured providers: ${configuredProviders.join(", ") || "none"}`);
  writeLine(`tools: ${builtinTools.map((tool) => tool.name).join(", ")}`);
  writeLine("commands: :help, :provider <name>, :model <name>, :reset, :status, :exit");
  writeLine();
}

function printHelp(): void {
  writeLine("Commands:");
  writeLine(":help                  Show available commands");
  writeLine(":provider <name>       Switch provider to openai, gemini, or claude");
  writeLine(":model <name>          Switch the active model");
  writeLine(":reset                 Clear conversation history");
  writeLine(":status                Show current provider and model");
  writeLine(":exit                  Quit the CLI");
}

function printStatus(session: AgentSession): void {
  const config = session.getConfig();
  writeLine(`provider: ${config.provider}`);
  writeLine(`model: ${config.model}`);
  writeLine(`messages in memory: ${session.getMessages().length}`);
}

function normalizeProviderName(value: string): ProviderName | undefined {
  if (value === "openai" || value === "gemini" || value === "claude") {
    return value;
  }

  return undefined;
}

function formatToolCall(toolName: string, args: Record<string, unknown>): string {
  return `[tool] ${toolName} ${JSON.stringify(args)}`;
}

async function handleCommand(session: AgentSession, input: string): Promise<boolean> {
  const [command, ...rest] = input.slice(1).trim().split(/\s+/);

  switch (command) {
    case "help":
      printHelp();
      return true;
    case "exit":
    case "quit":
      return false;
    case "reset":
      session.reset();
      writeLine("conversation reset");
      return true;
    case "status":
      printStatus(session);
      return true;
    case "provider": {
      const nextProvider = normalizeProviderName(rest[0] ?? "");

      if (!nextProvider) {
        writeLine("usage: :provider <openai|gemini|claude>");
        return true;
      }

      const nextModel = rest[1] ?? getDefaultModel(nextProvider);
      try {
        session.setProvider(nextProvider, nextModel);
        writeLine(`provider switched to ${nextProvider} (${nextModel})`);
      } catch (error) {
        writeLine(error instanceof Error ? error.message : "Failed to switch provider");
      }
      return true;
    }
    case "model": {
      const nextModel = rest.join(" ").trim();

      if (!nextModel) {
        writeLine("usage: :model <model-name>");
        return true;
      }

      session.setModel(nextModel);
      writeLine(`model switched to ${nextModel}`);
      return true;
    }
    default:
      writeLine(`unknown command: ${input}`);
      return true;
  }
}

export async function main(): Promise<void> {
  const args = parseArgs(process.argv.slice(2));
  const configuredProviders = listConfiguredProviders();

  if (configuredProviders.length === 0) {
    throw new Error("No provider API keys found. Set OPENAI_API_KEY, GEMINI_API_KEY, or ANTHROPIC_API_KEY.");
  }

  const provider = resolveInitialProvider(args.provider);
  const session = new AgentSession(
    buildSessionConfig({
      provider,
      model: args.model ?? getDefaultModel(provider),
      systemPrompt: args.systemPrompt,
    }),
    builtinTools,
  );

  printWelcome(session);

  const readline = createInterface({
    input: process.stdin,
    output: process.stdout,
  });

  try {
    while (true) {
      const input = (await readline.question("you> ")).trim();

      if (!input) {
        continue;
      }

      if (input.startsWith(":")) {
        const shouldContinue = await handleCommand(session, input);
        if (!shouldContinue) {
          break;
        }
        continue;
      }

      let needsAssistantPrefix = true;

      await session.run(input, {
        onTextDelta(text) {
          if (needsAssistantPrefix) {
            writeStdout("assistant> ");
            needsAssistantPrefix = false;
          }
          writeStdout(text);
        },
        onToolCall(toolCall) {
          if (!needsAssistantPrefix) {
            writeLine();
          }
          needsAssistantPrefix = true;
          writeLine(formatToolCall(toolCall.name, toolCall.args));
        },
      });

      if (!needsAssistantPrefix) {
        writeLine();
      }
    }
  } finally {
    readline.close();
  }
}
