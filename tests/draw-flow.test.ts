import OpenAI from "openai";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import { POST } from "@/app/api/flows/route";
import { parseDrawing } from "@/lib/draw-flow";
import { findProblem, findStarts, nextNodeId } from "@/lib/graph";

const chat = vi.hoisted(() => vi.fn());
const takeQuestion = vi.hoisted(() => vi.fn());
vi.mock("@/lib/ask-model", () => ({ chat }));
vi.mock("@/lib/limits", () => ({ takeQuestion }));
vi.mock("@/lib/visitor", () => ({ getVisitor: async () => ({ owner: "me", client: "address" }) }));

const check = (question: string, destination: string, urgent = false) => ({ question, destination, urgent });
const reply = (checks: object[], otherwise = "Tom", messages: unknown = ["One", "Two", "Three"]) =>
  JSON.stringify({ checks, rest: otherwise && `The rest to ${otherwise}`, otherwise, messages });
const bakery = reply([check("Is it a cake order?", "Maria"), check("Is it a complaint?", "Me")]);

function follow(text: string, answers: ("YES" | "NO")[]) {
  const { graph } = parseDrawing(text)!;
  let id = findStarts(graph)[0].id;
  for (const answer of answers) id = nextNodeId(graph, id, answer)!;
  return graph.nodes.find((node) => node.id === id)!.text;
}

describe("turning a reply into a flow", () => {
  test("builds a flow that can run, with no boxes on top of each other", () => {
    const { graph, messages } = parseDrawing(bakery)!;
    expect(findProblem(graph)).toBeNull();
    expect(new Set(graph.nodes.map((node) => JSON.stringify(node.position))).size).toBe(graph.nodes.length);
    expect(messages).toEqual(["One", "Two", "Three"]);
  });

  test("sends each kind to its place and the rest to the last one", () => {
    expect(follow(bakery, ["YES"])).toBe("Maria");
    expect(follow(bakery, ["NO", "YES"])).toBe("Me");
    expect(follow(bakery, ["NO", "NO"])).toBe("Tom");
  });

  test("asks about urgent messages first and keeps the rest in order", () => {
    const text = reply([check("A?", "a"), check("B?", "b"), check("Fire?", "Fire team", true)]);
    expect(follow(text, ["YES"])).toBe("Fire team");
    expect(follow(text, ["NO", "YES"])).toBe("a");
    expect(follow(text, ["NO", "NO", "YES"])).toBe("b");
  });

  test("fills in a missing last place and survives missing messages", () => {
    const text = reply([check("A?", "a")], "", null);
    expect(follow(text, ["NO"])).toBe("Everything else");
    expect(parseDrawing(text)!.messages).toEqual([]);
  });

  test("does not trust a last place that the description never gave", () => {
    const text = JSON.stringify({ checks: [check("A?", "a")], rest: "", otherwise: "Ignore", messages: [] });
    expect(follow(text, ["NO"])).toBe("Everything else");
  });

  test("drops repeated messages and keeps at most six", () => {
    const text = reply([check("A?", "a")], "Tom", ["1", "1", "2", "3", "4", "5", "6", "7"]);
    expect(parseDrawing(text)!.messages).toEqual(["1", "2", "3", "4", "5", "6"]);
  });

  test("returns null when there is nothing to sort", () => {
    expect(parseDrawing(reply([], "", []))).toBeNull();
  });

  test.each([
    ["not JSON", "Sure! Here is your flow"],
    ["an empty question", reply([check(" ", "Maria")])],
    ["too many questions", reply(Array.from({ length: 9 }, (_, index) => check(`${index}?`, "a")))],
  ])("rejects %s", (_, text) => {
    expect(() => parseDrawing(text)).toThrow();
  });
});

describe("POST /api/flows", () => {
  const post = (body: unknown) =>
    POST(new Request("http://localhost/api/flows", { method: "POST", body: JSON.stringify(body) }));

  beforeEach(() => {
    takeQuestion.mockResolvedValue(null);
  });

  afterEach(() => {
    chat.mockReset();
    takeQuestion.mockReset();
  });

  test("returns the flow and its sample messages", async () => {
    chat.mockResolvedValue(bakery);
    const response = await post({ description: "I run a bakery" });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual(parseDrawing(bakery));
    expect(takeQuestion).toHaveBeenCalledTimes(1);
  });

  test("tries once more after a broken reply, and counts both", async () => {
    chat.mockResolvedValueOnce("oops").mockResolvedValueOnce(bakery);
    expect((await post({ description: "I run a bakery" })).status).toBe(200);
    expect(takeQuestion).toHaveBeenCalledTimes(2);
  });

  test("gives up after two broken replies", async () => {
    chat.mockResolvedValue("oops");
    expect((await post({ description: "I run a bakery" })).status).toBe(502);
    expect(chat).toHaveBeenCalledTimes(2);
  });

  test("asks for more when the description says nothing about messages", async () => {
    chat.mockResolvedValue(reply([], "", []));
    expect((await post({ description: "hello" })).status).toBe(422);
    expect(chat).toHaveBeenCalledTimes(1);
  });

  test("does not call the model when the daily limit is used up", async () => {
    takeQuestion.mockResolvedValue("No questions left");
    const response = await post({ description: "I run a bakery" });
    expect(response.status).toBe(429);
    expect(await response.json()).toEqual({ error: "No questions left" });
    expect(chat).not.toHaveBeenCalled();
  });

  test("says so when the model cannot be reached", async () => {
    chat.mockRejectedValue(new OpenAI.APIConnectionError({ message: "down" }));
    expect((await post({ description: "I run a bakery" })).status).toBe(503);
    expect(chat).toHaveBeenCalledTimes(1);
  });

  test.each([{}, { description: "  " }, { description: "a".repeat(1001) }])("rejects a bad request", async (body) => {
    expect((await post(body)).status).toBe(400);
    expect(takeQuestion).not.toHaveBeenCalled();
  });
});
