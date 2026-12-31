import { NextResponse } from "next/server";

import { createRun, loadRun } from "@/lib/run-store";
import { startRun } from "@/lib/start-run";

export async function POST(_request: Request, { params }: RouteContext<"/api/runs/[id]/retry">) {
  const run = await loadRun((await params).id);
  if (!run) return NextResponse.json({ error: "Run not found" }, { status: 404 });
  if (run.status !== "failed") {
    return NextResponse.json({ error: "Only a failed run can be retried" }, { status: 409 });
  }
  const failed = run.steps.find((step) => step.status === "failed");
  const finished = run.steps.filter((step) => step.status === "done");
  return startRun(await createRun(run.graph, run.message, failed?.nodeId ?? run.startNodeId, finished));
}
