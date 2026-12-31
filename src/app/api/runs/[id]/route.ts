import { NextResponse } from "next/server";

import { loadRun } from "@/lib/run-store";

export async function GET(_request: Request, { params }: RouteContext<"/api/runs/[id]">) {
  const run = await loadRun((await params).id);
  if (!run) return NextResponse.json({ error: "Run not found" }, { status: 404 });
  return NextResponse.json(run);
}
