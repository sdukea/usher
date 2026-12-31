import { NextResponse } from "next/server";
import OpenAI from "openai";
import { z } from "zod";

import { askForFlow, type Drawing, parseDrawing } from "@/lib/draw-flow";
import { takeQuestion } from "@/lib/limits";
import { getVisitor } from "@/lib/visitor";

export const maxDuration = 120;

const ATTEMPTS = 2;
const requestSchema = z.object({ description: z.string().trim().min(1).max(1000) });

function fail(error: string, status: number) {
  return NextResponse.json({ error }, { status });
}

export async function POST(request: Request) {
  const body = requestSchema.safeParse(await request.json().catch(() => null));
  if (!body.success) return fail("Describe your messages in 1 to 1000 characters.", 400);

  const { client } = await getVisitor();
  for (let attempt = 1; attempt <= ATTEMPTS; attempt++) {
    const limitReached = await takeQuestion(client);
    if (limitReached) return fail(limitReached, 429);

    let reply: string;
    try {
      reply = await askForFlow(body.data.description);
    } catch (error) {
      if (error instanceof OpenAI.APIError && error.status === 400) continue;
      return fail("The AI could not be reached. Please try again in a moment.", 503);
    }

    let drawing: Drawing | null;
    try {
      drawing = parseDrawing(reply, body.data.description);
    } catch {
      continue;
    }
    if (drawing) return NextResponse.json(drawing);
    return fail("Say what messages you get and where each kind should go.", 422);
  }
  return fail("The AI could not turn that into a flow. Try describing it another way.", 502);
}
