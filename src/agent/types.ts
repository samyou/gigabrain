import type { ToolDefinition } from "../tools/types";

export type ProviderName = "openai" | "gemini" | "claude";

export interface UserMessage {
  role: "user";
  content: string;
}

export interface AgentToolCall {
  id: string;
  name: string;
  args: Record<string, unknown>;
}

export interface AssistantMessage {
  role: "assistant";
  content: string;
  toolCalls?: AgentToolCall[];
}

export interface ToolMessage {
  role: "tool";
  toolCallId: string;
  toolName: string;
  content: string;
  isError?: boolean;
}

export type AgentMessage = UserMessage | AssistantMessage | ToolMessage;

export interface TokenUsage {
  inputTokens?: number;
  outputTokens?: number;
  totalTokens?: number;
}

export interface ProviderGenerateOptions {
  model: string;
  systemPrompt: string;
  messages: AgentMessage[];
  tools: ToolDefinition[];
  temperature?: number;
  maxOutputTokens?: number;
  abortSignal?: AbortSignal;
  onTextDelta?: (text: string) => void;
}

export interface ProviderResult {
  text: string;
  toolCalls: AgentToolCall[];
  stopReason?: string;
  usage?: TokenUsage;
  raw?: unknown;
}

export interface ModelProvider {
  readonly name: ProviderName;
  generate: (options: ProviderGenerateOptions) => Promise<ProviderResult>;
}

export interface SessionConfig {
  provider: ProviderName;
  model: string;
  systemPrompt: string;
  temperature?: number;
  maxOutputTokens?: number;
}
