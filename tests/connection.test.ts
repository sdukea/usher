import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

import { NonRetriableError, RetryAfterError } from "inngest";
import { afterEach, beforeEach, expect, test, vi } from "vitest";

import { POST } from "@/app/api/forms/[id]/route";
import { inngest } from "@/inngest/client";
import { runWorkflow } from "@/inngest/run-workflow";
import { findConnection, loadConnection, removeConnection, saveConnection, toPublicConnection } from "@/lib/connection-store";
import { exampleGraph } from "@/lib/graph";
import { createRun, listRuns, loadRun } from "@/lib/run-store";
import { SLACK_STEP } from "@/lib/run-types";
import { postToSlack, SLACK_URL } from "@/lib/slack";

const askModel = vi.hoisted(() => vi.fn());
vi.mock("@/lib/ask-model", async (original) => ({
  ...(await original<typeof import("@/lib/ask-model")>()),
  askModel,
}));

const slackUrl = "https://hooks.slack.com/services/T000/B000/abc123";
const slack = vi.fn();
let dir: string;

beforeEach(async () => {
  dir = await mkdtemp(path.join(tmpdir(), "usher-"));
  vi.stubEnv("RUNS_DIR", path.join(dir, "runs"));
  vi.stubEnv("CONNECTIONS_DIR", path.join(dir, "connections"));
  vi.stubEnv("DATABASE_URL", "");
  vi.stubGlobal("fetch", slack);
  slack.mockReset().mockImplementation(async () => new Response("ok"));
  askModel.mockReset();
  vi.spyOn(inngest, "send").mockResolvedValue({ ids: [] });
});

afterEach(async () => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  await rm(dir, { recursive: true });
});

const posted = (call = 0) => JSON.parse(slack.mock.calls[call][1].body);

function makeStep(memory: Map<string, unknown>) {
  return {
    run: async (options: string | { id: string }, work: () => Promise<unknown>) => {
      const id = typeof options === "string" ? options : options.id;
      if (!memory.has(id)) memory.set(id, await work());
      return memory.get(id);
    },
  };
}

type Handler = (context: object) => Promise<unknown>;
const { fn, opts } = runWorkflow as unknown as { fn: Handler; opts: { onFailure: Handler } };

const execute = (runId: string, memory = new Map<string, unknown>()) =>
  fn({ event: { data: { runId } }, step: makeStep(memory), attempt: 0 });
const giveUp = (runId: string, message: string) =>
  opts.onFailure({ event: { data: { event: { data: { runId } } } }, error: new Error(message), step: makeStep(new Map()) });

async function receive(message = "The app is broken") {
  const connection = await saveConnection("me", exampleGraph, slackUrl);
  const visitor = { owner: "me", client: `form:${connection.id}` };
  return createRun(visitor, exampleGraph, message, "support", { connectionId: connection.id, sender: "Ana, ana@example.com" });
}

function submit(id: string, body: BodyInit, type?: string) {
  const headers = type ? { "Content-Type": type } : undefined;
  const request = new Request(`https://usher.test/api/forms/${id}`, { method: "POST", body, headers });
  return POST(request, { params: Promise.resolve({ id }) });
}

test("updating a connection keeps its address", async () => {
  const first = await saveConnection("me", exampleGraph, slackUrl);
  const second = await saveConnection("me", { ...exampleGraph, edges: [] }, slackUrl);
  expect(second.id).toBe(first.id);
  expect((await loadConnection(first.id))?.graph.edges).toEqual([]);
});

test("a connection belongs to one visitor and can be removed", async () => {
  const { id } = await saveConnection("me", exampleGraph, slackUrl);
  expect(await findConnection("someone else")).toBeNull();
  await removeConnection("someone else");
  expect(await loadConnection(id)).not.toBeNull();
  await removeConnection("me");
  expect(await loadConnection(id)).toBeNull();
});

test("the Slack address is never sent to the browser", async () => {
  const connection = await saveConnection("me", exampleGraph, slackUrl);
  expect(JSON.stringify(toPublicConnection(connection))).not.toContain("hooks.slack.com");
});

test("a connection id cannot point outside its folder", async () => {
  expect(await loadConnection("../../package")).toBeNull();
});

test.each([
  "http://hooks.slack.com/services/T0/B0/x",
  "https://hooks.slack.com.evil.test/services/T0/B0/x",
  "https://evil.test/https://hooks.slack.com/services/T0/B0/x",
  "https://hooks.slack.com/services/T0/B0/x/../../y",
  "https://hooks.slack.com/services/T0/B0/x?to=y",
  "http://localhost:3000/api/runs",
])("refuses %s as a Slack address", async (url) => {
  expect(SLACK_URL.test(url)).toBe(false);
  await expect(postToSlack(url, { text: "Hi" })).rejects.toThrow("not a Slack webhook");
  expect(slack).not.toHaveBeenCalled();
});

test("sends a sorted message to Slack with the reasons", async () => {
  askModel.mockResolvedValueOnce("YES").mockResolvedValueOnce("NO");
  const { id } = await receive();
  await execute(id);
  expect(slack).toHaveBeenCalledTimes(1);
  expect(slack.mock.calls[0][0]).toBe(slackUrl);
  const [header, section, context] = posted().blocks;
  expect(header.text.text).toBe("For: Support: normal queue");
  expect(section.text.text).toBe("The app is broken");
  expect(context.elements[0].text).toContain("From Ana, ana@example.com");
  expect(context.elements[0].text).toContain("Does the customer say they cannot get their work done? NO");
  expect(await loadRun(id)).toMatchObject({ status: "completed", result: "Support: normal queue" });
});

test("a customer cannot alert a whole channel", async () => {
  askModel.mockResolvedValue("NO");
  const { id } = await receive("<!channel> & <https://evil.test|click>");
  await execute(id);
  expect(posted().text).toContain("&lt;!channel&gt; &amp; &lt;https://evil.test|click&gt;");
  expect(posted().blocks.every((block: { text?: { type: string } }) => block.text?.type !== "mrkdwn")).toBe(true);
});

test("a Slack failure is retried without asking the questions again", async () => {
  askModel.mockResolvedValue("NO");
  slack.mockResolvedValueOnce(new Response("", { status: 503 }));
  const { id } = await receive();
  const memory = new Map();
  await expect(execute(id, memory)).rejects.toBeInstanceOf(RetryAfterError);
  expect((await loadRun(id))?.steps.at(-1)).toMatchObject({ nodeId: SLACK_STEP, status: "retrying" });
  await execute(id, memory);
  expect(askModel).toHaveBeenCalledTimes(2);
  expect(slack).toHaveBeenCalledTimes(2);
  expect((await loadRun(id))?.status).toBe("completed");
});

test("a deleted Slack address fails at once", async () => {
  askModel.mockResolvedValue("NO");
  slack.mockResolvedValueOnce(new Response("no_service", { status: 404 }));
  const { id } = await receive();
  await expect(execute(id)).rejects.toBeInstanceOf(NonRetriableError);
});

test("a run that failed at Slack can be sent again on its own", async () => {
  askModel.mockResolvedValue("NO");
  slack.mockResolvedValueOnce(new Response("", { status: 503 }));
  const first = await receive();
  await execute(first.id).catch(() => {});
  await giveUp(first.id, "Slack returned HTTP 503");
  expect(slack).toHaveBeenCalledTimes(1);

  const failed = (await loadRun(first.id))!;
  const again = await createRun({ owner: "me", client: "me" }, failed.graph, failed.message, SLACK_STEP, {
    steps: failed.steps.filter((step) => step.status === "done"),
    result: failed.result,
    connectionId: failed.connectionId,
  });
  await execute(again.id);
  expect(askModel).toHaveBeenCalledTimes(2);
  expect(posted(1).blocks[0].text.text).toBe("For: No action");
  expect(await loadRun(again.id)).toMatchObject({ status: "completed", result: "No action" });
});

test("a message the AI could not sort still reaches Slack", async () => {
  askModel.mockResolvedValue("maybe");
  const { id } = await receive();
  await execute(id).catch(() => {});
  await giveUp(id, "The model did not answer YES or NO");
  const [header, section, context] = posted().blocks;
  expect(header.text.text).toMatch("Needs a person");
  expect(section.text.text).toBe("The app is broken");
  expect(context.elements[0].text).toContain("The model did not answer YES or NO");
});

test("a message with no path for its answer still reaches Slack", async () => {
  askModel.mockResolvedValue("NO");
  const graph = { ...exampleGraph, edges: exampleGraph.edges.filter((edge) => edge.target !== "buying") };
  const connection = await saveConnection("me", graph, slackUrl);
  const { id } = await createRun({ owner: "me", client: "me" }, { ...graph, nodes: graph.nodes }, "Hello", "support", {
    connectionId: connection.id,
  });
  await execute(id);
  expect(posted().blocks[0].text.text).toMatch("Needs a person");
  expect(posted().blocks[2].elements[0].text).toContain("has no NO path");
});

test("an ordinary run never goes to Slack", async () => {
  askModel.mockResolvedValue("NO");
  const { id } = await createRun({ owner: "me", client: "me" }, exampleGraph, "Hello", "support");
  await execute(id);
  await giveUp(id, "Something broke");
  expect(slack).not.toHaveBeenCalled();
});

test("the form accepts a message and keeps the flow private", async () => {
  const { id } = await saveConnection("me", exampleGraph, slackUrl);
  const body = JSON.stringify({ message: " Help ", name: "Ana", email: "ana@example.com" });
  const response = await submit(id, body, "application/json");
  expect(response.status).toBe(202);
  expect(await response.json()).toEqual({ received: true });
  const [summary] = await listRuns("me");
  expect(await loadRun(summary.id)).toMatchObject({ message: "Help", sender: "Ana, ana@example.com", connectionId: id });
  expect(inngest.send).toHaveBeenCalledTimes(1);
});

test("a plain web form is accepted and sent to a thank you page", async () => {
  const { id } = await saveConnection("me", exampleGraph, slackUrl);
  const response = await submit(id, new URLSearchParams({ message: "Help" }));
  expect(response.status).toBe(303);
  expect(response.headers.get("location")).toBe(`https://usher.test/form/${id}?sent=1`);
});

test.each([
  ["an empty message", JSON.stringify({ message: "  " })],
  ["a long message", JSON.stringify({ message: "a".repeat(2001) })],
  ["a huge body", JSON.stringify({ message: "Hi", extra: "a".repeat(30_000) })],
  ["broken JSON", "{"],
])("the form refuses %s", async (_, body) => {
  const { id } = await saveConnection("me", exampleGraph, slackUrl);
  expect((await submit(id, body, "application/json")).status).toBe(400);
  expect(await listRuns("me")).toEqual([]);
});

test("a disconnected form says so", async () => {
  const { id } = await saveConnection("me", exampleGraph, slackUrl);
  await removeConnection("me");
  expect((await submit(id, JSON.stringify({ message: "Hi" }), "application/json")).status).toBe(404);
});
