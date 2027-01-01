import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

import { NonRetriableError, RetryAfterError } from "inngest";
import OpenAI from "openai";
import { afterEach, beforeEach, expect, test, vi } from "vitest";

import { runWorkflow } from "@/inngest/run-workflow";
import { parseAnswer } from "@/lib/ask-model";
import { exampleGraph } from "@/lib/graph";
import { createRun, listRuns, loadOwnRun, loadRun } from "@/lib/run-store";

const askModel = vi.hoisted(() => vi.fn());
vi.mock("@/lib/ask-model", async (original) => ({
  ...(await original<typeof import("@/lib/ask-model")>()),
  askModel,
}));

const visitor = { owner: "me", client: "address" };
let dir: string;

beforeEach(async () => {
  dir = await mkdtemp(path.join(tmpdir(), "runs-"));
  vi.stubEnv("RUNS_DIR", dir);
  vi.stubEnv("DATABASE_URL", "");
  askModel.mockReset();
});

afterEach(async () => {
  vi.unstubAllEnvs();
  await rm(dir, { recursive: true });
});

type Handler = (context: object) => Promise<{ result: string }>;

async function execute(runId: string, memory = new Map<string, unknown>()) {
  const step = {
    run: async (options: string | { id: string }, work: () => Promise<unknown>) => {
      const id = typeof options === "string" ? options : options.id;
      if (!memory.has(id)) memory.set(id, await work());
      return memory.get(id);
    },
  };
  const handler = (runWorkflow as unknown as { fn: Handler }).fn;
  return handler({ event: { data: { runId } }, step, attempt: 0 });
}

test.each([
  ["YES", "YES"],
  ["no", "NO"],
  [" Yes.\n", "YES"],
  ['"NO"', "NO"],
  ["**YES**", "YES"],
  ["", null],
  ["Yes, because it asks for help", null],
  ["YES NO", null],
  ["maybe", null],
])("reads %j as %s", (text, expected) => {
  expect(parseAnswer(text)).toBe(expected);
});

test.each([
  [["YES", "YES"], ["support", "urgent", "on-call"], "Support: on-call"],
  [["YES", "NO"], ["support", "urgent", "queue"], "Support: normal queue"],
  [["NO", "YES"], ["support", "buying", "sales"], "Sales"],
  [["NO", "NO"], ["support", "buying", "ignore"], "No action"],
])("answers %j visit %j", async (answers, visited, result) => {
  for (const answer of answers) askModel.mockResolvedValueOnce(answer);
  const { id } = await createRun(visitor, exampleGraph, "Hello", "support");
  await execute(id);
  const run = await loadRun(id);
  expect(run?.status).toBe("completed");
  expect(run?.result).toBe(result);
  expect(run?.steps.map((step) => step.nodeId)).toEqual(visited);
});

test("stops when the chosen path is not connected", async () => {
  askModel.mockResolvedValueOnce("NO");
  const graph = { ...exampleGraph, edges: exampleGraph.edges.filter((edge) => edge.target !== "buying") };
  const { id } = await createRun(visitor, graph, "Hello", "support");
  await execute(id);
  expect((await loadRun(id))?.result).toBe('Stopped: "Is a customer asking for help, reporting a problem or asking about their account?" has no NO path');
});

test("an answer that is not YES or NO is retried", async () => {
  askModel.mockResolvedValueOnce("Well, it depends").mockResolvedValueOnce("NO").mockResolvedValueOnce("NO");
  const { id } = await createRun(visitor, exampleGraph, "Hello", "support");
  const memory = new Map();
  await expect(execute(id, memory)).rejects.toBeInstanceOf(RetryAfterError);
  expect((await loadRun(id))?.steps[0]).toMatchObject({ status: "retrying", answer: null });
  await execute(id, memory);
  expect((await loadRun(id))?.steps[0]).toMatchObject({ status: "done", answer: "NO", error: null });
});

test("finished nodes are not asked again on a retry", async () => {
  askModel.mockResolvedValueOnce("YES").mockResolvedValueOnce("???").mockResolvedValueOnce("NO");
  const { id } = await createRun(visitor, exampleGraph, "Hello", "support");
  const memory = new Map();
  await expect(execute(id, memory)).rejects.toThrow("did not answer YES or NO");
  await execute(id, memory);
  expect(askModel).toHaveBeenCalledTimes(3);
});

test.each([
  [401, NonRetriableError],
  [404, NonRetriableError],
  [429, RetryAfterError],
  [500, RetryAfterError],
])("HTTP %i from the provider throws the right kind of error", async (status, kind) => {
  askModel.mockRejectedValueOnce(OpenAI.APIError.generate(status, {}, "SECRET", new Headers()));
  const { id } = await createRun(visitor, exampleGraph, "Hello", "support");
  await expect(execute(id)).rejects.toBeInstanceOf(kind);
  const run = await loadRun(id);
  expect(run?.steps[0].error).toBe(`The model provider returned HTTP ${status}`);
});

test("a run id cannot point outside the runs folder", async () => {
  expect(await loadRun("../../package")).toBeNull();
});

test("history lists the newest run first", async () => {
  const first = await createRun(visitor, exampleGraph, "First", "support");
  await new Promise((resolve) => setTimeout(resolve, 5));
  const second = await createRun(visitor, exampleGraph, "Second", "support");
  expect((await listRuns(visitor.owner)).map((run) => run.id)).toEqual([second.id, first.id]);
});

test("a run is only shown to the visitor who started it", async () => {
  const { id } = await createRun(visitor, exampleGraph, "Private", "support");
  expect(await loadOwnRun(id, "someone else")).toBeNull();
  expect(await listRuns("someone else")).toEqual([]);
  expect((await loadOwnRun(id, "me"))?.message).toBe("Private");
});
