import { NextResponse } from "next/server";

import { loadOwnRun, toPublicRun } from "@/lib/run-store";
import { getVisitor } from "@/lib/visitor";

export async function GET(_request: Request, { params }: RouteContext<"/api/runs/[id]">) {
  const run = await loadOwnRun((await params).id, (await getVisitor()).owner);
  if (!run) return NextResponse.json({ error: "Run not found" }, { status: 404 });
  return NextResponse.json(toPublicRun(run));
}
