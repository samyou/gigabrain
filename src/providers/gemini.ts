import { FunctionCallingConfigMode, GoogleGenAI } from "@google/genai";

import type { AgentMessage, AgentToolCall, ModelProvider, ProviderGenerateOptions, ProviderResult } from "../agent/types";
import { requireApiKey } from "../utils/env";
import { safeJsonParse } from "../utils/json";
import { isToolMessage, isUserMessage } from "./shared";

function toGeminiContents(messages: AgentMessage[]) {
  return messages.map((message) => {
    if (isUserMessage(message)) {
      return {
        role: "user",
        parts: [{ text: message.content }],
      };
    }

    if (isToolMessage(message)) {
      return {
        role: "user",
        parts: [
          {
            functionResponse: {
              id: message.toolCallId,
              name: message.toolName,
              response: {
                output: safeJsonParse(message.content) ?? message.content,
              },
            },
          },
        ],
      };
    }

    const parts: Array<Record<string, unknown>> = [];

    if (message.content) {
      parts.push({ text: message.content });
    }

    for (const toolCall of message.toolCalls ?? []) {
      parts.push({
        functionCall: {
          id: toolCall.id,
          name: toolCall.name,
          args: toolCall.args,
        },
      });
    }

    return {
      role: "model",
      parts,
    };
  });
}

function toGeminiTools(tools: ProviderGenerateOptions["tools"]) {
  return [
    {
      functionDeclarations: tools.map((tool) => ({
        name: tool.name,
        description: tool.description,
        parametersJsonSchema: tool.inputSchema,
      })),
    },
  ];
}

export class GeminiProvider implements ModelProvider {
  readonly name = "gemini" as const;
  private readonly client: GoogleGenAI;

  constructor() {
    this.client = new GoogleGenAI({
      apiKey: requireApiKey("gemini"),
    });
  }

  async generate(options: ProviderGenerateOptions): Promise<ProviderResult> {
    const stream = await this.client.models.generateContentStream({
      model: options.model,
      contents: toGeminiContents(options.messages),
      config: {
        systemInstruction: options.systemPrompt,
        temperature: options.temperature,
        maxOutputTokens: options.maxOutputTokens,
        tools: options.tools.length > 0 ? toGeminiTools(options.tools) : undefined,
        toolConfig:
          options.tools.length > 0
            ? {
                functionCallingConfig: {
                  mode: FunctionCallingConfigMode.AUTO,
                },
              }
            : undefined,
      },
    });

    const textChunks: string[] = [];
    let latestToolCalls: AgentToolCall[] = [];
    let usage: ProviderResult["usage"];
    let finalChunk: unknown;

    for await (const chunk of stream) {
      finalChunk = chunk;

      const textDelta = chunk.text ?? "";
      if (textDelta) {
        textChunks.push(textDelta);
        options.onTextDelta?.(textDelta);
      }

      latestToolCalls =
        chunk.functionCalls?.map((toolCall) => ({
          id: toolCall.id ?? crypto.randomUUID(),
          name: toolCall.name ?? "unknown_tool",
          args: (toolCall.args ?? {}) as Record<string, unknown>,
        })) ?? latestToolCalls;

      if (chunk.usageMetadata) {
        usage = {
          inputTokens: chunk.usageMetadata.promptTokenCount,
          outputTokens: chunk.usageMetadata.candidatesTokenCount,
          totalTokens: chunk.usageMetadata.totalTokenCount,
        };
      }
    }

    return {
      text: textChunks.join(""),
      toolCalls: latestToolCalls,
      usage,
      raw: finalChunk,
    };
  }
}
