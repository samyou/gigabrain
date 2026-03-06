import Anthropic from "@anthropic-ai/sdk";

import type {
  AgentMessage,
  AgentToolCall,
  ModelProvider,
  ProviderGenerateOptions,
  ProviderResult,
} from "../agent/types";
import { requireApiKey } from "../utils/env";
import { isToolMessage, isUserMessage } from "./shared";

function toClaudeMessages(messages: AgentMessage[]) {
  return messages.map((message) => {
    if (isUserMessage(message)) {
      return {
        role: "user" as const,
        content: message.content,
      };
    }

    if (isToolMessage(message)) {
      return {
        role: "user" as const,
        content: [
          {
            type: "tool_result" as const,
            tool_use_id: message.toolCallId,
            content: message.content,
            is_error: message.isError ?? false,
          },
        ],
      };
    }

    const content = [];

    if (message.content) {
      content.push({
        type: "text" as const,
        text: message.content,
      });
    }

    for (const toolCall of message.toolCalls ?? []) {
      content.push({
        type: "tool_use" as const,
        id: toolCall.id,
        name: toolCall.name,
        input: toolCall.args,
      });
    }

    return {
      role: "assistant" as const,
      content: content.length === 1 && content[0]?.type === "text" ? message.content : content,
    };
  });
}

function toClaudeTools(tools: ProviderGenerateOptions["tools"]) {
  return tools.map((tool) => ({
    name: tool.name,
    description: tool.description,
    input_schema: tool.inputSchema as unknown as { type: "object"; [key: string]: unknown },
  }));
}

export class ClaudeProvider implements ModelProvider {
  readonly name = "claude" as const;
  private readonly client: Anthropic;

  constructor() {
    this.client = new Anthropic({
      apiKey: requireApiKey("claude"),
    });
  }

  async generate(options: ProviderGenerateOptions): Promise<ProviderResult> {
    const stream = this.client.messages
      .stream({
        model: options.model,
        system: options.systemPrompt,
        max_tokens: options.maxOutputTokens ?? 1024,
        temperature: options.temperature,
        messages: toClaudeMessages(options.messages),
        tools: options.tools.length > 0 ? toClaudeTools(options.tools) : undefined,
      })
      .on("text", (text) => {
        options.onTextDelta?.(text);
      });

    if (options.abortSignal) {
      const abortHandler = () => stream.controller.abort();
      options.abortSignal.addEventListener("abort", abortHandler, { once: true });
    }

    const finalMessage = await stream.finalMessage();
    const text = finalMessage.content
      .filter((block) => block.type === "text")
      .map((block) => block.text)
      .join("");

    const toolCalls: AgentToolCall[] = finalMessage.content
      .filter((block) => block.type === "tool_use")
      .map((block) => ({
        id: block.id,
        name: block.name,
        args: (block.input ?? {}) as Record<string, unknown>,
      }));

    return {
      text,
      toolCalls,
      stopReason: finalMessage.stop_reason ?? undefined,
      usage: {
        inputTokens: finalMessage.usage.input_tokens,
        outputTokens: finalMessage.usage.output_tokens,
      },
      raw: finalMessage,
    };
  }
}
