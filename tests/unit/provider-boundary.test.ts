import { afterEach, expect, it, vi } from "vitest";
import { runGrokBuild } from "../../lib/server/grok-build";

const { send, create } = vi.hoisted(() => ({ send: vi.fn(), create: vi.fn() }));

vi.mock("@cursor/sdk", () => ({
  Agent: { create },
}));

afterEach(() => vi.unstubAllEnvs());

it("sends a closed-vocabulary brief and allows only one SDK run per process", async () => {
  vi.stubEnv("GROK_BUILD_API_KEY", "fake-test-key");
  vi.stubEnv("GROK_BUILD_MODEL", "grok-4.7");
  vi.stubEnv("AMTLY_ENABLE_PRIVATE_GROK", "1");
  const input = {
    sender: "health insurer", intent: "document request", documents: ["form"],
    deadline: "stated date", verifySender: true,
  } as const;
  const categories = { ...input, documents: [...input.documents] };
  const signal = new AbortController().signal;
  await expect(runGrokBuild({ ...categories, excerpt: "private-name@example.invalid" } as typeof categories, signal)).rejects.toThrow();
  expect(create).not.toHaveBeenCalled();

  create.mockResolvedValue({ send, [Symbol.asyncDispose]: vi.fn() });
  send.mockResolvedValue({
    wait: async () => ({ status: "finished", structuredOutput: { summary: "Verify the sender.", warnings: [], missingFacts: [] } }),
    cancel: vi.fn(),
  });
  const result = await runGrokBuild(categories, signal);
  expect(result).toMatchObject({ mode: "live", summary: "Verify the sender.", quotes: [], sourceIds: [] });
  expect(send).toHaveBeenCalledTimes(1);
  const [message, options] = send.mock.calls[0];
  expect(Object.keys(message)).toEqual(["text"]);
  expect(message.text).toContain("health insurer");
  expect(message.text).not.toContain("private-name@example.invalid");
  expect(options.limits).toEqual({ maxSteps: 1, maxOutputTokens: 700 });
  expect(create.mock.calls[0][0].tools).toEqual([]);
  await expect(runGrokBuild(categories, signal)).rejects.toMatchObject({ code: "budget" });
  expect(send).toHaveBeenCalledTimes(1);
});
