import { echoTool } from "./builtin/echo";
import { getTimeTool } from "./builtin/get-time";
import type { Tool } from "./types";

export const builtinTools: Tool[] = [getTimeTool, echoTool];

export function createToolRegistry(tools: Tool[] = builtinTools): Map<string, Tool> {
  return new Map(tools.map((tool) => [tool.name, tool]));
}
