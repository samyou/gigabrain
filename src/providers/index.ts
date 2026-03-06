import type { ModelProvider, ProviderName } from "../agent/types";
import { ClaudeProvider } from "./claude";
import { GeminiProvider } from "./gemini";
import { OpenAIProvider } from "./openai";

export function createProvider(providerName: ProviderName): ModelProvider {
  switch (providerName) {
    case "openai":
      return new OpenAIProvider();
    case "gemini":
      return new GeminiProvider();
    case "claude":
      return new ClaudeProvider();
  }
}
