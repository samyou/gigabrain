import OpenAI from "openai";
import type { ChatCompletionMessageParam } from "openai/resources/chat/completions";

import type {
  AgentMessage,
  AgentToolCall,
  ModelProvider,
  ProviderGenerateOptions,
  ProviderResult,
} from "../agent/types";
import { requireApiKey } from "../utils/env";
import { coerceToRecord, safeJsonParse } from "../utils/json";
import { isToolMessage, isUserMessage } from "./shared";

function toOpenAIMessages(systemPrompt: string, messages: AgentMessage[]) {
  return [
    { role: "system" as const, content: systemPrompt },
    ...messages.map((message) => {
      if (isUserMessage(message)) {
        return {
          role: "user" as const,
          content: message.content,
        };
      }

      if (isToolMessage(message)) {
        return {
          role: "tool" as const,
          content: message.content,
          tool_call_id: message.toolCallId,
        };
      }

      return {
        role: "assistant" as const,
        content: message.content || null,
        tool_calls: message.toolCalls?.map((toolCall) => ({
          id: toolCall.id,
          type: "function" as const,
          function: {
            name: toolCall.name,
            arguments: JSON.stringify(toolCall.args),
          },
        })),
      };
    }),
  ] satisfies ChatCompletionMessageParam[];
}

function toOpenAITools(tools: ProviderGenerateOptions["tools"]) {
  return tools.map((tool) => ({
    type: "function" as const,
    function: {
      name: tool.name,
      description: tool.description,
      parameters: tool.inputSchema as unknown as Record<string, unknown>,
    },
  }));
}

export class OpenAIProvider implements ModelProvider {
  readonly name = "openai" as const;
  private readonly client: OpenAI;

  constructor() {
    this.client = new OpenAI({
      apiKey: requireApiKey("openai"),
    });
  }

  async generate(options: ProviderGenerateOptions): Promise<ProviderResult> {
    const stream = await this.client.chat.completions.create({
      model: options.model,
      messages: toOpenAIMessages(options.systemPrompt, options.messages),
      tools: options.tools.length > 0 ? toOpenAITools(options.tools) : undefined,
      stream: true,
      stream_options: {
        include_usage: true,
      },
      temperature: options.temperature,
      max_completion_tokens: options.maxOutputTokens,
    });

    const textChunks: string[] = [];
    const toolCallBuilders = new Map<number, { id: string; name: string; argumentsText: string }>();
    let stopReason: string | undefined;
    let usage: ProviderResult["usage"];

    for await (const chunk of stream) {
      const choice = chunk.choices[0];
      const delta = choice?.delta;
      const textDelta = delta?.content ?? "";

      if (textDelta) {
        textChunks.push(textDelta);
        options.onTextDelta?.(textDelta);
      }

      for (const partialToolCall of delta?.tool_calls ?? []) {
        const index = partialToolCall.index ?? 0;
        const builder = toolCallBuilders.get(index) ?? {
          id: partialToolCall.id ?? crypto.randomUUID(),
          name: "",
          argumentsText: "",
        };

        if (partialToolCall.id) {
          builder.id = partialToolCall.id;
        }

        if (partialToolCall.function?.name) {
          builder.name = partialToolCall.function.name;
        }

        if (partialToolCall.function?.arguments) {
          builder.argumentsText += partialToolCall.function.arguments;
        }

        toolCallBuilders.set(index, builder);
      }

      stopReason = choice?.finish_reason ?? stopReason;

      if (chunk.usage) {
        usage = {
          inputTokens: chunk.usage.prompt_tokens,
          outputTokens: chunk.usage.completion_tokens,
          totalTokens: chunk.usage.total_tokens,
        };
      }
    }

    const toolCalls: AgentToolCall[] = [...toolCallBuilders.entries()]
      .sort(([leftIndex], [rightIndex]) => leftIndex - rightIndex)
      .map(([, toolCall]) => ({
        id: toolCall.id,
        name: toolCall.name,
        args: coerceToRecord(safeJsonParse(toolCall.argumentsText)),
      }));

    return {
      text: textChunks.join(""),
      toolCalls,
      stopReason,
      usage,
      raw: {
        provider: this.name,
      },
    };
  }
}
