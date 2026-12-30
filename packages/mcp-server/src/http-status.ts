import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";

// Keep the page or error in the first block. Some clients only show the tool's
// content to the model, so mirror the MCP verdict alongside the HTTP code.
export function withHttpStatus(status: number | undefined, result: CallToolResult): CallToolResult {
  if (status === undefined || !Number.isInteger(status) || status < 100 || status > 599) return result;
  const isError = result.isError ?? false;
  return {
    ...result,
    isError,
    structuredContent: { ...result.structuredContent, httpStatus: status, isError },
    content: [
      ...result.content,
      { type: "text", text: `HTTP status: ${status}` },
      { type: "text", text: `MCP isError: ${isError}` },
    ],
  };
}
