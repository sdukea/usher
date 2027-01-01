import { NextResponse } from "next/server";

import { findLimit } from "@/lib/limits";
import { createRun, loadOwnRun } from "@/lib/run-store";
import { startRun } from "@/lib/start-run";
import { getVisitor } from "@/lib/visitor";

export async function POST(_request: Request, { params }: RouteContext<"/api/runs/[id]/retry">) {
  const visitor = await getVisitor();
  const run = await loadOwnRun((await params).id, visitor.owner);
  if (!run) return NextResponse.json({ error: "Run not found" }, { status: 404 });
  if (run.status !== "failed") {
    return NextResponse.json({ error: "Only a failed run can be retried" }, { status: 409 });
  }
  const limitReached = await findLimit(visitor.client);
  if (limitReached) return NextResponse.json({ error: limitReached }, { status: 429 });
  const failed = run.steps.find((step) => step.status === "failed");
  const finished = run.steps.filter((step) => step.status === "done");
  const { result, sender, connectionId } = run;
  const start = failed?.nodeId ?? run.startNodeId;
  return startRun(
    await createRun(visitor, run.graph, run.message, start, { steps: finished, result, sender, connectionId }),
  );
}
