import type { AgentMessage, AssistantMessage, ToolMessage, UserMessage } from "../agent/types";

export function isUserMessage(message: AgentMessage): message is UserMessage {
  return message.role === "user";
}

export function isAssistantMessage(message: AgentMessage): message is AssistantMessage {
  return message.role === "assistant";
}

export function isToolMessage(message: AgentMessage): message is ToolMessage {
  return message.role === "tool";
}
