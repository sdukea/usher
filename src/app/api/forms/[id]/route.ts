import { NextResponse } from "next/server";
import { z } from "zod";

import { loadConnection } from "@/lib/connection-store";
import { findStarts } from "@/lib/graph";
import { deleteOldData, takeMessage } from "@/lib/limits";
import { createRun } from "@/lib/run-store";
import { sendRun } from "@/lib/start-run";

const MAX_BYTES = 20_000;
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST",
  "Access-Control-Allow-Headers": "Content-Type",
};

const requestSchema = z.object({
  message: z.string().trim().min(1).max(2000),
  name: z.string().trim().max(100).default(""),
  email: z.string().trim().max(200).default(""),
});

function reply(body: object, status: number) {
  return NextResponse.json(body, { status, headers: CORS });
}

async function readBody(request: Request, isJson: boolean): Promise<unknown> {
  const bytes = await request.arrayBuffer();
  if (bytes.byteLength > MAX_BYTES) return null;
  const copy = new Response(bytes, { headers: { "Content-Type": request.headers.get("content-type") ?? "" } });
  return isJson ? copy.json() : Object.fromEntries(await copy.formData());
}

export function OPTIONS() {
  return new Response(null, { status: 204, headers: CORS });
}

export async function POST(request: Request, { params }: RouteContext<"/api/forms/[id]">) {
  const connection = await loadConnection((await params).id);
  if (!connection) return reply({ error: "This form is not connected any more." }, 404);

  const isJson = request.headers.get("content-type")?.includes("application/json") ?? false;
  const body = requestSchema.safeParse(await readBody(request, isJson).catch(() => null));
  if (!body.success) return reply({ error: "Write a message of up to 2000 characters." }, 400);
  if (!(await takeMessage(connection.id))) {
    return reply({ error: "This form can't take more messages today. Please try again tomorrow." }, 429);
  }

  const { message, name, email } = body.data;
  await deleteOldData();
  const error = await sendRun(
    await createRun(
      { owner: connection.owner, client: `form:${connection.id}` },
      connection.graph,
      message,
      findStarts(connection.graph)[0].id,
      { connectionId: connection.id, sender: [name, email].filter(Boolean).join(", ") || undefined },
    ),
  );
  if (error) return reply({ error: "Your message could not be sent. Please try again." }, 503);
  if (isJson) return reply({ received: true }, 202);
  return NextResponse.redirect(new URL(`/form/${connection.id}?sent=1`, request.url), 303);
}
