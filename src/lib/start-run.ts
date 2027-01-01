import { NextResponse } from "next/server";

import { inngest } from "@/inngest/client";
import { hasDatabase } from "@/lib/db";
import { toPublicRun, updateRun } from "@/lib/run-store";
import type { StoredRun } from "@/lib/run-types";

export async function sendRun(run: StoredRun): Promise<string | null> {
  try {
    await inngest.send({ id: `run-${run.id}`, name: "workflow/run.requested", data: { runId: run.id } });
    return null;
  } catch {
    const error = hasDatabase()
      ? "Could not start the run. Please try again."
      : "Could not reach Inngest. Start it with: npm run inngest";
    await updateRun(run.id, (run) => {
      run.status = "failed";
      run.error = error;
      run.finishedAt = new Date().toISOString();
    });
    return error;
  }
}

export async function startRun(run: StoredRun) {
  const error = await sendRun(run);
  return error ? NextResponse.json({ error }, { status: 503 }) : NextResponse.json(toPublicRun(run), { status: 202 });
}
