import { describe, expect, it } from "vitest";
import { isLocalAgentRequest, readerToken } from "@/lib/agents/local-config";

describe("local agent configuration", () => {
  it("allows localhost only in development", () => {
    expect(isLocalAgentRequest(true, "http://localhost:8080/api/public/reader-agent")).toBe(true);
    expect(isLocalAgentRequest(false, "http://localhost:8080/api/public/reader-agent")).toBe(false);
    expect(isLocalAgentRequest(true, "https://app.example/api/public/reader-agent")).toBe(false);
  });
  it("recognizes loopback addresses without matching lookalike domains", () => {
    expect(isLocalAgentRequest(true, "http://127.0.0.1:8080")).toBe(true);
    expect(isLocalAgentRequest(true, "http://[::1]:8080")).toBe(true);
    expect(isLocalAgentRequest(true, "http://localhost.example")).toBe(false);
  });
  it("requires an explicit local token rather than bypassing reader authorization", () => {
    expect(readerToken(true, "test-service", "test-local")).toBe("test-local");
    expect(readerToken(true, "test-service", undefined)).toBeUndefined();
    expect(readerToken(true, undefined, "")).toBeUndefined();
  });
  it("keeps hosted reader authorization tied to the service key", () => {
    expect(isLocalAgentRequest(true, "http://localhost:8080", true)).toBe(false);
    expect(readerToken(false, "test-service", "test-local")).toBe("test-service");
    expect(readerToken(false, undefined, "test-local")).toBeUndefined();
  });
});