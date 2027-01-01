import { NextResponse } from "next/server";
import { z } from "zod";

import { findConnection, removeConnection, saveConnection, toPublicConnection } from "@/lib/connection-store";
import { findProblem, graphSchema } from "@/lib/graph";
import { postToSlack, SLACK_URL, SlackError } from "@/lib/slack";
import { getVisitor } from "@/lib/visitor";

const requestSchema = z.object({ graph: graphSchema, slackUrl: z.string().trim().max(300).optional() });

function fail(error: string, status = 400) {
  return NextResponse.json({ error }, { status });
}

export async function GET() {
  const connection = await findConnection((await getVisitor()).owner);
  return NextResponse.json(connection && toPublicConnection(connection));
}

export async function PUT(request: Request) {
  const body = requestSchema.safeParse(await request.json().catch(() => null));
  if (!body.success) return fail("Send a flow and a Slack webhook address.");
  const { graph, slackUrl } = body.data;
  const problem = findProblem(graph);
  if (problem) return fail(problem);

  const { owner } = await getVisitor();
  if (slackUrl === undefined) {
    const current = await findConnection(owner);
    if (!current) return fail("Connect Slack first.", 404);
    return NextResponse.json(toPublicConnection(await saveConnection(owner, graph, current.slackUrl)));
  }
  if (!SLACK_URL.test(slackUrl)) {
    return fail("That is not a Slack webhook address. It starts with https://hooks.slack.com/services/");
  }
  try {
    await postToSlack(slackUrl, { text: "Usher is connected. Sorted messages will arrive here." });
  } catch (error) {
    if (error instanceof SlackError) return fail(error.message, error.canRetry ? 503 : 400);
    throw error;
  }
  return NextResponse.json(toPublicConnection(await saveConnection(owner, graph, slackUrl)));
}

export async function DELETE() {
  await removeConnection((await getVisitor()).owner);
  return new Response(null, { status: 204 });
}
