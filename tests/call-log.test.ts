import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

import { afterEach, beforeEach, expect, test, vi } from "vitest";

import { askModel } from "@/lib/ask-model";

const fetch = vi.fn();
let dir: string;

beforeEach(async () => {
  dir = await mkdtemp(path.join(tmpdir(), "calls-"));
  vi.stubGlobal("fetch", fetch);
  vi.stubEnv("DATABASE_URL", "");
  vi.stubEnv("CALL_LOG", path.join(dir, "calls.jsonl"));
  vi.stubEnv("LLM_BASE_URL", "http://model.test/v1");
  vi.stubEnv("LLM_API_KEY", "SECRET");
  vi.stubEnv("LLM_MODEL", "test-model");
  vi.stubEnv("LLM_INPUT_PRICE", "");
  vi.stubEnv("LLM_OUTPUT_PRICE", "");
  fetch.mockImplementation(async () =>
    Response.json({
      choices: [{ message: { content: "YES" } }],
      usage: { prompt_tokens: 200, completion_tokens: 50, total_tokens: 250 },
    }),
  );
});

afterEach(async () => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  await rm(dir, { recursive: true });
});

async function readLog() {
  const text = await readFile(path.join(dir, "calls.jsonl"), "utf8");
  return { text, calls: text.trim().split("\n").map((line) => JSON.parse(line)) };
}

test("logs the tokens of each call, but not the message or the key", async () => {
  await askModel("Is it a question?", "PRIVATE");
  await askModel("Is it a question?", "PRIVATE");
  const { text, calls } = await readLog();
  expect(calls).toHaveLength(2);
  expect(calls[0]).toMatchObject({ task: "answer", model: "test-model", ok: true, inputTokens: 200, outputTokens: 50, cost: null });
  expect(text).not.toMatch(/PRIVATE|SECRET/);
});

test("works out the cost when prices are set", async () => {
  vi.stubEnv("LLM_INPUT_PRICE", "1");
  vi.stubEnv("LLM_OUTPUT_PRICE", "4");
  await askModel("Is it a question?", "Hello");
  expect((await readLog()).calls[0].cost).toBeCloseTo(0.0004);
});

test("logs a failed call and still reports the error", async () => {
  fetch.mockImplementation(async () => new Response("{}", { status: 500 }));
  await expect(askModel("Is it a question?", "Hello")).rejects.toThrow();
  expect((await readLog()).calls[0]).toMatchObject({ ok: false, inputTokens: null, outputTokens: null });
});

test("answers even when the log can't be written", async () => {
  const warning = vi.spyOn(console, "error").mockImplementation(() => {});
  vi.stubEnv("CALL_LOG", dir);
  expect(await askModel("Is it a question?", "Hello")).toBe("YES");
  expect(warning).toHaveBeenCalled();
});
