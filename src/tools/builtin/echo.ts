import type { Tool } from "../types";

export const echoTool: Tool = {
  name: "echo",
  description: "Echo text back to confirm tool execution.",
  inputSchema: {
    type: "object",
    properties: {
      text: {
        type: "string",
        description: "The text to echo back.",
      },
    },
    required: ["text"],
    additionalProperties: false,
  },
  execute(input) {
    return {
      echoed: typeof input.text === "string" ? input.text : "",
    };
  },
};
