import process from "node:process";

import { createCliRenderer } from "@opentui/core";
import { createRoot } from "@opentui/react";
import { createElement } from "react";

import { AgentSession } from "./agent/core";
import type { ProviderName } from "./agent/types";
import { builtinTools } from "./tools";
import { GigabrainApp } from "./tui";
import { buildSessionConfig, getDefaultModel, listConfiguredProviders } from "./utils/env";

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

  const renderer = await createCliRenderer({
    exitOnCtrlC: true,
    useMouse: false,
  });

  createRoot(renderer).render(createElement(GigabrainApp, { session, configuredProviders }));
}
