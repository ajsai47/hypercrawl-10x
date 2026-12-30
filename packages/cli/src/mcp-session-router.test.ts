import { describe, expect, it } from "vitest";
import { resolveReplicaTarget } from "./mcp-session-router.js";

describe("resolveReplicaTarget", () => {
  it("resolves normal relative MCP paths on the replica origin", () => {
    const u = resolveReplicaTarget("/mcp?session=1", "http://replica-2.internal:9967");
    expect(u?.toString()).toBe("http://replica-2.internal:9967/mcp?session=1");
  });

  it("defaults missing req.url to /mcp", () => {
    const u = resolveReplicaTarget(undefined, "https://replica-2.internal:9967");
    expect(u?.toString()).toBe("https://replica-2.internal:9967/mcp");
  });

  it("rejects protocol-relative, absolute, and backslash URLs that escape the replica origin", () => {
    expect(resolveReplicaTarget("//evil.example/mcp", "http://replica-2.internal:9967")).toBeNull();
    expect(resolveReplicaTarget("https://evil.example/mcp", "http://replica-2.internal:9967")).toBeNull();
    expect(resolveReplicaTarget("/\\evil.example/mcp", "http://replica-2.internal:9967")).toBeNull();
    expect(resolveReplicaTarget("/mcp", "file:///etc/passwd")).toBeNull();
  });
});
