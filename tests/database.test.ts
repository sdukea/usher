import { beforeEach, describe, expect, test, vi } from "vitest";

import { query } from "@/lib/db";
import { exampleGraph } from "@/lib/graph";
import { deleteOldData, findLimit, takeQuestion } from "@/lib/limits";
import { createRun, listRuns, loadOwnRun, loadRun, toPublicRun, updateRun } from "@/lib/run-store";

const url = process.env.TEST_DATABASE_URL;
const me = { owner: "me", client: "my-address" };

describe.skipIf(!url)("with a database", () => {
  beforeEach(async () => {
    vi.stubEnv("DATABASE_URL", url);
    vi.stubEnv("VISITOR_DAILY_QUESTIONS", "3");
    vi.stubEnv("TOTAL_DAILY_QUESTIONS", "5");
    await query("TRUNCATE runs, usage");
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

  test("deletes runs older than 7 days", async () => {
    const old = await createRun(me, exampleGraph, "Old", "support");
    const recent = await createRun(me, exampleGraph, "Recent", "support");
    await query("UPDATE runs SET created_at = now() - interval '8 days' WHERE id = $1", [old.id]);
    await deleteOldData();
    expect(await loadRun(old.id)).toBeNull();
    expect(await loadRun(recent.id)).not.toBeNull();
  });
});
