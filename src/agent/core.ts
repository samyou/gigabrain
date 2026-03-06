import type { AgentMessage, AgentToolCall, AssistantMessage, ModelProvider, SessionConfig } from "./types";
import { createProvider } from "../providers";
import type { Tool } from "../tools/types";
import { createToolRegistry } from "../tools";
import { stringifyForModel } from "../utils/json";

export interface AgentRunHooks {
  onTextDelta?: (text: string) => void;
  onToolCall?: (toolCall: AgentToolCall) => void;
  onToolResult?: (toolCall: AgentToolCall, result: string, isError: boolean) => void;
}

export interface AgentTurnResult {
  text: string;
  toolCalls: AgentToolCall[];
  iterations: number;
}

export class AgentSession {
  private provider: ModelProvider;
  private readonly toolRegistry: Map<string, Tool>;
  private readonly messages: AgentMessage[] = [];
  private config: SessionConfig;
  readonly sessionId = crypto.randomUUID();

  constructor(config: SessionConfig, tools: Tool[] = []) {
    this.config = config;
    this.provider = createProvider(config.provider);
    this.toolRegistry = createToolRegistry(tools);
  }

  getConfig(): SessionConfig {
    return { ...this.config };
  }

  getMessages(): AgentMessage[] {
    return [...this.messages];
  }

  reset(): void {
    this.messages.length = 0;
  }

  setProvider(provider: SessionConfig["provider"], model?: string): void {
    this.config = {
      ...this.config,
      provider,
      model: model ?? this.config.model,
    };
    this.provider = createProvider(provider);
  }

  setModel(model: string): void {
    this.config = {
      ...this.config,
      model,
    };
  }

  async run(input: string, hooks: AgentRunHooks = {}): Promise<AgentTurnResult> {
    this.messages.push({
      role: "user",
      content: input,
    });

    let iterations = 0;
    let lastText = "";
    let lastToolCalls: AgentToolCall[] = [];

    while (iterations < 8) {
      iterations += 1;

      const result = await this.provider.generate({
        model: this.config.model,
        systemPrompt: this.config.systemPrompt,
        messages: this.messages,
        tools: [...this.toolRegistry.values()].map(({ execute: _execute, ...definition }) => definition),
        temperature: this.config.temperature,
        maxOutputTokens: this.config.maxOutputTokens,
        onTextDelta: hooks.onTextDelta,
      });

      lastText = result.text;
      lastToolCalls = result.toolCalls;

      const assistantMessage: AssistantMessage = {
        role: "assistant",
        content: result.text,
        toolCalls: result.toolCalls.length > 0 ? result.toolCalls : undefined,
      };

      this.messages.push(assistantMessage);

      if (result.toolCalls.length === 0) {
        return {
          text: result.text,
          toolCalls: [],
          iterations,
        };
      }

      for (const toolCall of result.toolCalls) {
        hooks.onToolCall?.(toolCall);

        const tool = this.toolRegistry.get(toolCall.name);
        let output: string;
        let isError = false;

        if (!tool) {
          isError = true;
          output = stringifyForModel({
            error: `Unknown tool: ${toolCall.name}`,
          });
        } else {
          try {
            const result = await tool.execute(toolCall.args, {
              sessionId: this.sessionId,
            });
            output = stringifyForModel(result);
          } catch (error) {
            isError = true;
            output = stringifyForModel({
              error: error instanceof Error ? error.message : "Unknown tool error",
            });
          }
        }

        this.messages.push({
          role: "tool",
          toolCallId: toolCall.id,
          toolName: toolCall.name,
          content: output,
          isError,
        });

        hooks.onToolResult?.(toolCall, output, isError);
      }
    }

    return {
      text: lastText,
      toolCalls: lastToolCalls,
      iterations,
    };
  }
}
