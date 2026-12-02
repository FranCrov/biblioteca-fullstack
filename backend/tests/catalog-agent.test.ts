import { describe, expect, it, vi } from "vitest";
import { createCatalogAgent, createCatalogTools } from "../src/lib/catalog-agent.js";
import { createCatalogQuota } from "../src/lib/catalog-quota.js";

describe("catalog agent tools", () => {
  it("only exposes a bounded read-only lookup", async () => {
    const lookup = vi.fn().mockResolvedValue([{ title: "Ficciones" }]);
    const tools = createCatalogTools(lookup);
    expect(Object.keys(tools)).toEqual(["searchBooks"]);
    const { inputSchema } = tools.searchBooks;
    expect(inputSchema.safeParse({ query: " ".repeat(3) }).success).toBe(false);
    expect(inputSchema.safeParse({ query: "a".repeat(121) }).success).toBe(false);
    const input = inputSchema.parse({ query: " Ficciones " });
    await expect(tools.searchBooks.execute(input, { messages: [], toolCallId: "search" })).resolves.toEqual([{ title: "Ficciones" }]);
    expect(lookup).toHaveBeenCalledWith("Ficciones");
  });
});

it("reserves a tool-free answer after three searches", async () => {
  let step = 0;
  vi.stubGlobal("fetch", vi.fn(async (_url: string, init: RequestInit) => {
    const last = ++step === 4;
    if (last) expect(JSON.parse(String(init.body)).tools ?? []).toEqual([]);
    return Response.json({
      id: "fixture", created: 1735689600, model: "openai/gpt-oss-120b",
      choices: [{ index: 0, finish_reason: last ? "stop" : "tool_calls", message: {
        role: "assistant", ...(last ? { content: "Tenemos Ficciones." } : { tool_calls: [{
          id: `call_${step}`, type: "function", function: { name: "searchBooks", arguments: '{"query":"Ficciones"}' },
        }] }),
      } }], usage: { prompt_tokens: 10, completion_tokens: 10, total_tokens: 20 },
    });
  }));
  try {
    const lookup = vi.fn(async () => []);
    const result = await createCatalogAgent("fixture-only", lookup).generate({ prompt: "¿Tienen Ficciones?" });
    expect(result.text).toBe("Tenemos Ficciones.");
    expect(lookup).toHaveBeenCalledTimes(3);
  } finally {
    vi.unstubAllGlobals();
  }
});

it("caps per-user and shared generation without blocking the next minute", async () => {
  let clock = 0;
  const quota = createCatalogQuota(() => clock);
  const generate = vi.fn(async () => "ok");
  for (let call = 0; call < 3; call++) await quota("user", generate);
  await expect(quota("user", generate)).rejects.toMatchObject({ status: 429 });
  for (let call = 0; call < 5; call++) await quota(`other-${call}`, generate);
  await expect(quota("new-user", generate)).rejects.toMatchObject({ status: 429 });
  expect(generate).toHaveBeenCalledTimes(8);
  clock += 60_000;
  await expect(quota("user", generate)).resolves.toBe("ok");
});
