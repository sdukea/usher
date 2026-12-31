import { NextResponse } from "next/server";
import { z } from "zod";

import { findProblem, findStarts, graphSchema } from "@/lib/graph";
import { deleteOldData, findLimit } from "@/lib/limits";
import { createRun, listRuns } from "@/lib/run-store";
import { startRun } from "@/lib/start-run";
import { getVisitor } from "@/lib/visitor";

const requestSchema = z.object({
  graph: graphSchema,
  message: z.string().trim().min(1).max(2000),
});

export async function GET() {
  return NextResponse.json(await listRuns((await getVisitor()).owner));
}

export async function POST(request: Request) {
  const body = requestSchema.safeParse(await request.json().catch(() => null));
  if (!body.success) {
    const issue = body.error.issues[0];
    return NextResponse.json({ error: `${issue.path.join(".") || "body"}: ${issue.message}` }, { status: 400 });
  }
  const { graph, message } = body.data;
  const problem = findProblem(graph);
  if (problem) return NextResponse.json({ error: problem }, { status: 400 });

  const visitor = await getVisitor();
  const limitReached = await findLimit(visitor.client);
  if (limitReached) return NextResponse.json({ error: limitReached }, { status: 429 });
  await deleteOldData();
  return startRun(await createRun(visitor, graph, message, findStarts(graph)[0].id));
}
