import { NextResponse } from "next/server";

import { inngest } from "@/inngest/client";
import { hasDatabase } from "@/lib/db";
import { toPublicRun, updateRun } from "@/lib/run-store";
import type { StoredRun } from "@/lib/run-types";

export async function startRun(run: StoredRun) {
  try {
    await inngest.send({ id: `run-${run.id}`, name: "workflow/run.requested", data: { runId: run.id } });
  } catch {
    const error = hasDatabase()
      ? "Could not start the run. Please try again."
      : "Could not reach Inngest. Start it with: npm run inngest";
    await updateRun(run.id, (run) => {
      run.status = "failed";
      run.error = error;
      run.finishedAt = new Date().toISOString();
    });
    return NextResponse.json({ error }, { status: 503 });
  }
  return NextResponse.json(toPublicRun(run), { status: 202 });
}
