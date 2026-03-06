import type { Tool } from "../types";

export const getTimeTool: Tool = {
  name: "getTime",
  description: "Get the current date and time in ISO format.",
  inputSchema: {
    type: "object",
    properties: {},
    additionalProperties: false,
  },
  execute() {
    return {
      now: new Date().toISOString(),
    };
  },
};
