import { randomUUID } from "node:crypto";
import { mkdir, readdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";

import type { Graph } from "@/lib/graph";
import type { Run, RunStep, RunSummary } from "@/lib/run-types";

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

function runsDir() {
  return process.env.RUNS_DIR || path.join(process.cwd(), ".data", "runs");
}

export async function saveRun(run: Run) {
  await mkdir(runsDir(), { recursive: true });
  const file = path.join(runsDir(), `${run.id}.json`);
  const partial = `${file}.${randomUUID()}.part`;
  await writeFile(partial, JSON.stringify(run, null, 2));
  await rename(partial, file);
}

export async function loadRun(id: string): Promise<Run | null> {
  if (!UUID.test(id)) return null;
  try {
    return JSON.parse(await readFile(path.join(runsDir(), `${id}.json`), "utf8"));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw error;
  }
}

export async function listRuns(limit = 20): Promise<RunSummary[]> {
  await mkdir(runsDir(), { recursive: true });
  const files = (await readdir(/* turbopackIgnore: true */ runsDir())).filter((name) => name.endsWith(".json"));
  const runs = await Promise.all(files.map((name) => loadRun(name.slice(0, -".json".length))));
  return runs
    .filter((run) => run !== null)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, limit)
    .map(({ id, message, status, result, createdAt }) => ({ id, message, status, result, createdAt }));
}

export async function createRun(
  graph: Graph,
  message: string,
  startNodeId: string,
  steps: RunStep[] = [],
): Promise<Run> {
  const run: Run = {
    id: randomUUID(),
    message,
    graph,
    startNodeId,
    status: "queued",
    steps,
    result: null,
    error: null,
    createdAt: new Date().toISOString(),
    finishedAt: null,
  };
  await saveRun(run);
  return run;
}

export async function updateRun(id: string, change: (run: Run) => void): Promise<Run> {
  const run = await loadRun(id);
  if (!run) throw new Error(`Run ${id} not found`);
  change(run);
  await saveRun(run);
  return run;
}
