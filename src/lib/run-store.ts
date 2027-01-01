import { randomUUID } from "node:crypto";
import { mkdir, readdir } from "node:fs/promises";
import path from "node:path";

import { hasDatabase, query } from "@/lib/db";
import { readJson, UUID, writeJson } from "@/lib/files";
import type { Graph } from "@/lib/graph";
import type { Run, RunSummary, StoredRun, Visitor } from "@/lib/run-types";

type Store = {
  save(run: StoredRun): Promise<void>;
  load(id: string): Promise<StoredRun | null>;
  list(owner: string, limit: number): Promise<StoredRun[]>;
};

function runsDir() {
  return process.env.RUNS_DIR || path.join(process.cwd(), ".data", "runs");
}

const fileStore: Store = {
  save: (run) => writeJson(path.join(runsDir(), `${run.id}.json`), run),
  load: (id) => readJson<StoredRun>(path.join(runsDir(), `${id}.json`)),
  async list(owner, limit) {
    await mkdir(runsDir(), { recursive: true });
    const files = (await readdir(/* turbopackIgnore: true */ runsDir())).filter((name) => name.endsWith(".json"));
    const runs = await Promise.all(files.map((name) => loadRun(name.slice(0, -".json".length))));
    return runs
      .filter((run) => run !== null)
      .filter((run) => run.owner === owner)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .slice(0, limit);
  },
};

const databaseStore: Store = {
  async save(run) {
    await query(
      `INSERT INTO runs (id, owner, data, created_at) VALUES ($1, $2, $3, $4)
       ON CONFLICT (id) DO UPDATE SET data = EXCLUDED.data`,
      [run.id, run.owner, JSON.stringify(run), run.createdAt],
    );
  },
  async load(id) {
    const rows = await query<{ data: StoredRun }>("SELECT data FROM runs WHERE id = $1", [id]);
    return rows[0]?.data ?? null;
  },
  async list(owner, limit) {
    const rows = await query<{ data: StoredRun }>(
      "SELECT data FROM runs WHERE owner = $1 ORDER BY created_at DESC LIMIT $2",
      [owner, limit],
    );
    return rows.map((row) => row.data);
  },
};

function store() {
  return hasDatabase() ? databaseStore : fileStore;
}

export async function loadRun(id: string): Promise<StoredRun | null> {
  return UUID.test(id) ? store().load(id) : null;
}

export async function loadOwnRun(id: string, owner: string): Promise<StoredRun | null> {
  const run = await loadRun(id);
  return run?.owner === owner ? run : null;
}

export async function listRuns(owner: string, limit = 20): Promise<RunSummary[]> {
  const runs = await store().list(owner, limit);
  return runs.map(({ id, message, status, result, createdAt }) => ({ id, message, status, result, createdAt }));
}

export async function createRun(
  visitor: Visitor,
  graph: Graph,
  message: string,
  startNodeId: string,
  earlier: Partial<Pick<StoredRun, "steps" | "result" | "sender" | "connectionId">> = {},
): Promise<StoredRun> {
  const run: StoredRun = {
    ...visitor,
    id: randomUUID(),
    message,
    graph,
    startNodeId,
    status: "queued",
    steps: [],
    result: null,
    error: null,
    createdAt: new Date().toISOString(),
    finishedAt: null,
    ...earlier,
  };
  await store().save(run);
  return run;
}

export async function updateRun(id: string, change: (run: StoredRun) => void): Promise<StoredRun> {
  const run = await loadRun(id);
  if (!run) throw new Error(`Run ${id} not found`);
  change(run);
  await store().save(run);
  return run;
}

export function toPublicRun(run: StoredRun): Run {
  const copy: Run & Partial<Visitor> = { ...run };
  delete copy.owner;
  delete copy.client;
  return copy;
}
