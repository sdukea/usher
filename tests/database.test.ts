import { beforeEach, describe, expect, test, vi } from "vitest";

import { logCall } from "@/lib/call-log";
import { findConnection, loadConnection, removeConnection, saveConnection } from "@/lib/connection-store";
import { query } from "@/lib/db";
import { exampleGraph } from "@/lib/graph";
import { deleteOldData, findLimit, takeMessage, takeQuestion } from "@/lib/limits";
import { createRun, listRuns, loadOwnRun, loadRun, toPublicRun, updateRun } from "@/lib/run-store";

const url = process.env.TEST_DATABASE_URL;
const me = { owner: "me", client: "my-address" };

describe.skipIf(!url)("with a database", () => {
  beforeEach(async () => {
    vi.stubEnv("DATABASE_URL", url);
    vi.stubEnv("VISITOR_DAILY_QUESTIONS", "3");
    vi.stubEnv("TOTAL_DAILY_QUESTIONS", "5");
    vi.stubEnv("FORM_DAILY_MESSAGES", "2");
    await query("TRUNCATE runs, usage, connections, llm_calls");
  });

  test("saves, updates and loads a run", async () => {
    const run = await createRun(me, exampleGraph, "Hello", "support");
    await updateRun(run.id, (current) => {
      current.status = "completed";
    });
    expect(await loadRun(run.id)).toEqual({ ...run, status: "completed" });
  });

  test("keeps each visitor's runs private", async () => {
    const mine = await createRun(me, exampleGraph, "Mine", "support");
    await createRun({ owner: "other", client: "other" }, exampleGraph, "Theirs", "support");
    expect((await listRuns("me")).map((run) => run.message)).toEqual(["Mine"]);
    expect(await loadOwnRun(mine.id, "other")).toBeNull();
    expect(toPublicRun(mine)).not.toHaveProperty("owner");
    expect(toPublicRun(mine)).not.toHaveProperty("client");
  });

  test("stops one visitor at their limit, even at the same moment", async () => {
    const answers = await Promise.all(Array.from({ length: 8 }, () => takeQuestion("a")));
    expect(answers.filter((answer) => answer === null)).toHaveLength(3);
    expect(await findLimit("a")).toMatch("your questions");
    expect(await findLimit("b")).toBeNull();
  });

  test("stops everyone at the shared limit", async () => {
    for (const client of ["a", "a", "b", "b", "c"]) expect(await takeQuestion(client)).toBeNull();
    expect(await takeQuestion("d")).toMatch("This demo");
    expect(await findLimit("e")).toMatch("This demo");
  });

  test("keeps one connection for each visitor, with a steady address", async () => {
    const first = await saveConnection("me", exampleGraph, "one");
    await saveConnection("other", exampleGraph, "theirs");
    const second = await saveConnection("me", exampleGraph, "two");
    expect(second.id).toBe(first.id);
    expect(await loadConnection(first.id)).toEqual(second);
    await removeConnection("me");
    expect(await findConnection("me")).toBeNull();
    expect((await findConnection("other"))?.slackUrl).toBe("theirs");
  });

  test("stops one form at its daily messages", async () => {
    const taken = await Promise.all(Array.from({ length: 5 }, () => takeMessage("a")));
    expect(taken.filter(Boolean)).toHaveLength(2);
    expect(await takeMessage("b")).toBe(true);
  });

  test("counts a form's messages and questions separately", async () => {
    expect(await takeMessage("a")).toBe(true);
    for (let i = 0; i < 3; i++) expect(await takeQuestion("form:a")).toBeNull();
    expect(await takeMessage("a")).toBe(true);
  });

  test("logs what an AI call used and cost", async () => {
    vi.stubEnv("LLM_INPUT_PRICE", "0.5");
    vi.stubEnv("LLM_OUTPUT_PRICE", "2");
    await logCall({ task: "answer", model: "m", ok: true, inputTokens: 1000, outputTokens: 10, ms: 5 });
    expect(await query("SELECT task, model, ok, input_tokens, output_tokens, cost::float8, ms FROM llm_calls")).toEqual([
      { task: "answer", model: "m", ok: true, input_tokens: 1000, output_tokens: 10, cost: 0.00052, ms: 5 },
    ]);
  });

  test("deletes runs older than 7 days", async () => {
    const old = await createRun(me, exampleGraph, "Old", "support");
    const recent = await createRun(me, exampleGraph, "Recent", "support");
    await query("UPDATE runs SET created_at = now() - interval '8 days' WHERE id = $1", [old.id]);
    await deleteOldData();
    expect(await loadRun(old.id)).toBeNull();
    expect(await loadRun(recent.id)).not.toBeNull();
  });
});
