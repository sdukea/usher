import { NextResponse } from "next/server";
import OpenAI from "openai";
import { z } from "zod";

import { askAboutAll, parseAnswers } from "@/lib/ask-model";
import { findProblem, graphSchema } from "@/lib/graph";
import { takeQuestion } from "@/lib/limits";
import { sortInbox } from "@/lib/sort-inbox";
import { getVisitor } from "@/lib/visitor";

export const maxDuration = 120;

const ATTEMPTS = 2;
const requestSchema = z.object({
  graph: graphSchema,
  messages: z.array(z.string().trim().min(1).max(500)).min(1).max(10),
});

class LimitReached extends Error {}

function fail(error: string, status: number) {
  return NextResponse.json({ error }, { status });
}

export async function POST(request: Request) {
  const body = requestSchema.safeParse(await request.json().catch(() => null));
  if (!body.success) return fail("Send a flow and 1 to 10 messages of up to 500 characters.", 400);
  const { graph, messages } = body.data;
  const problem = findProblem(graph);
  if (problem) return fail(problem, 400);

  const { client } = await getVisitor();
  let questionsUsed = 0;

  async function askAll(question: string, waiting: string[]) {
    for (let attempt = 1; attempt <= ATTEMPTS; attempt++) {
      const limitReached = await takeQuestion(client);
      if (limitReached) throw new LimitReached(limitReached);
      questionsUsed++;
      const reply = await askAboutAll(question, waiting).catch((error) => {
        if (error instanceof OpenAI.APIError && error.status === 400) return "";
        throw error;
      });
      const answers = parseAnswers(reply, waiting.length);
      if (answers) return answers;
    }
    throw new Error("The AI did not answer YES or NO");
  }

  try {
    return NextResponse.json({ messages: await sortInbox(graph, messages, askAll), questionsUsed });
  } catch (error) {
    if (error instanceof LimitReached) return fail(error.message, 429);
    return fail("The AI could not sort the inbox. Please try again in a moment.", 503);
  }
}
