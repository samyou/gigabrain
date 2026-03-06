import { echoTool } from "./builtin/echo";
import { getTimeTool } from "./builtin/get-time";
import { webFetchTool } from "./builtin/web-fetch";
import type { Tool } from "./types";

export const builtinTools: Tool[] = [getTimeTool, echoTool, webFetchTool];

export function createToolRegistry(tools: Tool[] = builtinTools): Map<string, Tool> {
  return new Map(tools.map((tool) => [tool.name, tool]));
}
