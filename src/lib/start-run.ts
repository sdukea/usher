import { NextResponse } from "next/server";

import { inngest } from "@/inngest/client";
import { updateRun } from "@/lib/run-store";
import type { Run } from "@/lib/run-types";

export async function startRun(run: Run) {
  try {
    await inngest.send({ id: `run-${run.id}`, name: "workflow/run.requested", data: { runId: run.id } });
  } catch {
    const error = "Could not reach Inngest. Start it with: npm run inngest";
    await updateRun(run.id, (run) => {
      run.status = "failed";
      run.error = error;
      run.finishedAt = new Date().toISOString();
    });
    return NextResponse.json({ error }, { status: 503 });
  }
  return NextResponse.json(run, { status: 202 });
}
