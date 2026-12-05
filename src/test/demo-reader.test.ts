import { afterEach, describe, expect, it, vi } from "vitest";

const { savedResult, agentDatabase } = vi.hoisted(() => ({
  savedResult: vi.fn(),
  agentDatabase: vi.fn(),
}));
vi.mock("@/lib/agents/database.server", () => ({ agentDatabase }));
import { readReceipt } from "@/lib/agents/reader.server";

const receipt = {
  supplier_name: "Dedeman (fictiv)", supplier_cui: "RO20000001", buyer_cui: "RO10000001",
  receipt_number: "1001", receipt_date: "2026-12-01", is_fiscal_receipt: true,
  lines: [{ line_no: 1, description: "Materiale", qty: 1, unit_price: 320, vat_rate: 21, line_total: 320 }],
  total: 320,
};
const input = { document_id: "a242056d-8e2a-4fff-98eb-0b3367422c04", image_url: "https://example.com/receipt.png", demo_key: "R01", demo_mode: true };

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  vi.clearAllMocks();
});

function setup() {
  vi.stubEnv("GROQ_API_KEY", "test-key");
  vi.spyOn(console, "error").mockImplementation(() => {});
  savedResult.mockResolvedValue({ data: { result: receipt }, error: null });
  agentDatabase.mockResolvedValue({ from: () => ({ select: () => ({ eq: () => ({ maybeSingle: savedResult }) }) }) });
}

describe("demo reader fallback", () => {
  it("uses saved extraction immediately on 429 without sleeping or retrying", async () => {
    setup();
    const fetchMock = vi.fn().mockResolvedValue(new Response("Quota reached", { status: 429, headers: { "retry-after": "180" } }));
    vi.stubGlobal("fetch", fetchMock);
    const result = await readReceipt(input);
    expect(result).toEqual({ output: receipt, fallback: true });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(savedResult).toHaveBeenCalledTimes(1);
  });

  it("aborts a stalled demo vision request after 12 seconds and uses saved data", async () => {
    setup();
    vi.useFakeTimers();
    vi.spyOn(AbortSignal, "timeout").mockImplementation((ms) => {
      const controller = new AbortController();
      setTimeout(() => controller.abort(new DOMException("Timed out", "TimeoutError")), ms);
      return controller.signal;
    });
    vi.stubGlobal("fetch", vi.fn((_url: string, init: RequestInit) => new Promise((_resolve, reject) => {
      init.signal?.addEventListener("abort", () => reject(init.signal?.reason), { once: true });
    })));
    const pending = readReceipt(input);
    await vi.advanceTimersByTimeAsync(11_999);
    expect(savedResult).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(await pending).toEqual({ output: receipt, fallback: true });
  });

  it("still uses real vision extraction when it succeeds", async () => {
    setup();
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({ choices: [{ message: { content: JSON.stringify(receipt) } }] })));
    expect(await readReceipt(input)).toEqual({ output: receipt, fallback: false });
    expect(agentDatabase).not.toHaveBeenCalled();
  });

  it("does not substitute demo data for a real photo when vision fails", async () => {
    setup();
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("Unavailable", { status: 503 })));
    await expect(readReceipt({ ...input, demo_mode: false })).rejects.toThrow("503");
    expect(savedResult).not.toHaveBeenCalled();
  });
});