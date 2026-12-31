import OpenAI from "openai";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import { POST } from "@/app/api/inbox/route";
import { parseAnswers } from "@/lib/ask-model";
import { showSort, sortDuration, toFlow } from "@/lib/flow";
import { exampleGraph, type Graph } from "@/lib/graph";
import { sortInbox } from "@/lib/sort-inbox";
import { templates } from "@/lib/templates";

const askAboutAll = vi.hoisted(() => vi.fn());
const takeQuestion = vi.hoisted(() => vi.fn());
vi.mock("@/lib/ask-model", async (original) => ({
  ...(await original<typeof import("@/lib/ask-model")>()),
  askAboutAll,
}));
vi.mock("@/lib/limits", () => ({ takeQuestion }));
vi.mock("@/lib/visitor", () => ({ getVisitor: async () => ({ owner: "me", client: "address" }) }));

const position = { x: 0, y: 0 };
const graph: Graph = {
  nodes: [
    { id: "cake", type: "question", text: "Cake?", position },
    { id: "angry", type: "question", text: "Angry?", position },
    { id: "maria", type: "outcome", text: "Maria", position },
    { id: "me", type: "outcome", text: "Me", position },
  ],
  edges: [
    { source: "cake", target: "maria", answer: "YES" },
    { source: "cake", target: "angry", answer: "NO" },
    { source: "angry", target: "me", answer: "YES" },
  ],
};
const inbox = ["cake please", "this is awful", "hello"];
const answer = async (question: string, messages: string[]) =>
  messages.map((message) => {
    const word = question === "Cake?" ? "cake" : "awful";
    return message.includes(word) ? ("YES" as const) : ("NO" as const);
  });

describe("reading a list of answers", () => {
  test("puts the answers in message order", () => {
    expect(parseAnswers('{"2": "no", "1": "YES."}', 2)).toEqual(["YES", "NO"]);
  });

  test.each(["", "null", "[]", '{"1": "YES"}', '{"1": "YES", "2": "maybe"}'])("rejects %s", (text) => {
    expect(parseAnswers(text, 2)).toBeNull();
  });
});

describe("sorting", () => {
  test("asks each question once, only about the messages that reach it", async () => {
    const ask = vi.fn(answer);
    const sorted = await sortInbox(graph, inbox, ask);
    expect(sorted.map((item) => item.outcome)).toEqual(["Maria", "Me", null]);
    expect(ask.mock.calls).toEqual([
      ["Cake?", inbox],
      ["Angry?", ["this is awful", "hello"]],
    ]);
  });

  test("asks only the question that changed in a ready-made flow", async () => {
    const { messages } = templates[0];
    const ask = vi.fn(async (_: string, waiting: string[]) => waiting.map(() => "NO" as const));
    const nodes = exampleGraph.nodes.map((node) => (node.id === "buying" ? { ...node, text: "New question?" } : node));
    await sortInbox({ ...exampleGraph, nodes }, messages, ask);
    expect(ask).toHaveBeenCalledTimes(1);
    expect(ask.mock.calls[0][0]).toBe("New question?");
  });

  test("counts every message at its last box when the movement ends", async () => {
    const messages = await sortInbox(graph, inbox, answer);
    const { nodes, edges } = toFlow(graph);
    const sort = { id: 1, graph, messages, questionsUsed: 2 };
    const counts = (elapsed: number) =>
      Object.fromEntries(showSort(nodes, edges, sort, elapsed, false).nodes.map((node) => [node.id, node.data.count]));
    expect(counts(-1)).toEqual({ cake: 0, angry: 0, maria: 0, me: 0 });
    expect(counts(sortDuration(messages))).toEqual({ cake: 3, angry: 2, maria: 1, me: 1 });
  });
});

describe("POST /api/inbox", () => {
  const post = (body: unknown) =>
    POST(new Request("http://localhost/api/inbox", { method: "POST", body: JSON.stringify(body) }));

  beforeEach(() => {
    takeQuestion.mockResolvedValue(null);
  });

  afterEach(() => {
    askAboutAll.mockReset();
    takeQuestion.mockReset();
  });

  test("sorts a sample inbox without the model or the daily limit", async () => {
    const response = await post(templates[0]);
    expect(response.status).toBe(200);
    expect((await response.json()).questionsUsed).toBe(0);
    expect(askAboutAll).not.toHaveBeenCalled();
    expect(takeQuestion).not.toHaveBeenCalled();
  });

  test("tries once more after an unclear reply, and counts both", async () => {
    askAboutAll.mockResolvedValueOnce("maybe").mockResolvedValue('{"1": "YES"}');
    const body = await (await post({ graph, messages: ["cake please"] })).json();
    expect(body.messages[0].outcome).toBe("Maria");
    expect(body.questionsUsed).toBe(2);
  });

  test("stops when the daily limit is used up", async () => {
    takeQuestion.mockResolvedValue("No questions left");
    const response = await post({ graph, messages: inbox });
    expect(response.status).toBe(429);
    expect(await response.json()).toEqual({ error: "No questions left" });
    expect(askAboutAll).not.toHaveBeenCalled();
  });

  test.each([["unclear answers", () => Promise.resolve("maybe")], ["no connection", () => Promise.reject(new OpenAI.APIConnectionError({ message: "down" }))]])(
    "reports %s",
    async (_, reply) => {
      askAboutAll.mockImplementation(reply);
      expect((await post({ graph, messages: inbox })).status).toBe(503);
    },
  );

  test.each([
    { graph, messages: [] },
    { graph, messages: Array(11).fill("hi") },
    { graph: { nodes: [], edges: [] }, messages: inbox },
  ])("rejects a bad request", async (body) => {
    expect((await post(body)).status).toBe(400);
    expect(takeQuestion).not.toHaveBeenCalled();
  });
});
