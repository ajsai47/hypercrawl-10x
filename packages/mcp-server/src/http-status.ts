import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";

// Preserve the first content block for existing consumers. Text-only clients
// also need the status outside MCP's structuredContent.
export function withHttpStatus(status: number | undefined, result: CallToolResult): CallToolResult {
  if (status === undefined || !Number.isInteger(status) || status < 100 || status > 599) return result;
  return {
    ...result,
    structuredContent: { ...result.structuredContent, httpStatus: status },
    content: [...result.content, { type: "text", text: `HTTP status: ${status}` }],
  };
}
