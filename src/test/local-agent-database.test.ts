import { afterEach, describe, expect, it, vi } from "vitest";

const { createClient } = vi.hoisted(() => ({ createClient: vi.fn(() => ({ local: true })) }));
vi.mock("@supabase/supabase-js", () => ({ createClient }));
import { agentDatabase } from "@/lib/agents/database.server";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe("local demo data access", () => {
  it("uses the public key and anonymous policies without needing a service key", async () => {
    vi.stubEnv("SUPABASE_URL", "https://demo.example");
    vi.stubEnv("SUPABASE_PUBLISHABLE_KEY", "sb_publishable_test");
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "");
    await agentDatabase(true);
    expect(createClient).toHaveBeenCalledWith("https://demo.example", "sb_publishable_test", expect.objectContaining({
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    }));
  });
  it("sends opaque public keys as apikey, not invalid JWT bearer tokens", async () => {
    vi.stubEnv("SUPABASE_URL", "https://demo.example");
    vi.stubEnv("SUPABASE_PUBLISHABLE_KEY", "sb_publishable_test");
    const fetchMock = vi.fn().mockResolvedValue(new Response("{}"));
    vi.stubGlobal("fetch", fetchMock);
    await agentDatabase(true);
    const call = vi.mocked(createClient).mock.calls[0] as unknown as [string, string, { global: { fetch: typeof fetch } }] | undefined;
    if (!call) throw new Error("Client was not created");
    await call[2].global.fetch("https://demo.example/rest/v1/documents", {
      headers: { authorization: "Bearer sb_publishable_test" },
    });
    const sent = fetchMock.mock.calls[0] as [string, RequestInit] | undefined;
    if (!sent) throw new Error("Request was not sent");
    const headers = new Headers(sent[1].headers);
    expect(headers.get("apikey")).toBe("sb_publishable_test");
    expect(headers.has("authorization")).toBe(false);
  });
});