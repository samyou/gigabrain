import type { ProviderName, SessionConfig } from "../agent/types";

export const DEFAULT_SYSTEM_PROMPT = [
  "You are a minimal but capable AI agent.",
  "Be concise, accurate, and explicit about tool usage.",
  "Use tools when they materially improve the answer.",
  "If a tool fails, explain the issue and continue when possible.",
].join(" ");

export const DEFAULT_MODELS: Record<ProviderName, string> = {
  openai: "gpt-5.2",
  gemini: "gemini-2.5-flash",
  claude: "claude-sonnet-4-5-20250929",
};

export function getApiKeyEnvName(provider: ProviderName): string {
  switch (provider) {
    case "openai":
      return "OPENAI_API_KEY";
    case "gemini":
      return "GEMINI_API_KEY";
    case "claude":
      return "ANTHROPIC_API_KEY";
  }
}

export function getApiKey(provider: ProviderName): string | undefined {
  return process.env[getApiKeyEnvName(provider)];
}

export function requireApiKey(provider: ProviderName): string {
  const apiKey = getApiKey(provider);

  if (!apiKey) {
    throw new Error(`Missing ${getApiKeyEnvName(provider)} in the environment.`);
  }

  return apiKey;
}

export function getDefaultModel(provider: ProviderName): string {
  return DEFAULT_MODELS[provider];
}

export function buildSessionConfig(input: Partial<SessionConfig> = {}): SessionConfig {
  const provider = input.provider ?? "openai";

  return {
    provider,
    model: input.model ?? getDefaultModel(provider),
    systemPrompt: input.systemPrompt ?? DEFAULT_SYSTEM_PROMPT,
    temperature: input.temperature,
    maxOutputTokens: input.maxOutputTokens ?? 1024,
  };
}

export function listConfiguredProviders(): ProviderName[] {
  return (["openai", "gemini", "claude"] as ProviderName[]).filter((provider) => Boolean(getApiKey(provider)));
}
