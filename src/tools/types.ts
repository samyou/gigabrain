export type JsonSchemaProperty =
  | {
      type: "string" | "number" | "integer" | "boolean";
      description?: string;
      enum?: Array<string | number | boolean>;
    }
  | {
      type: "array";
      items?: JsonSchemaProperty;
      description?: string;
    }
  | {
      type: "object";
      properties?: Record<string, JsonSchemaProperty>;
      required?: string[];
      additionalProperties?: boolean;
      description?: string;
    };

export interface JsonSchema {
  type: "object";
  properties?: Record<string, JsonSchemaProperty>;
  required?: string[];
  additionalProperties?: boolean;
  description?: string;
}

export interface ToolDefinition {
  name: string;
  description: string;
  inputSchema: JsonSchema;
}

export interface ToolContext {
  sessionId: string;
}

export interface Tool extends ToolDefinition {
  execute: (input: Record<string, unknown>, context: ToolContext) => Promise<unknown> | unknown;
}
