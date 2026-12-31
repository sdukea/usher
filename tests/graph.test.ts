import { expect, test } from "vitest";

import { exampleGraph, findProblem, findStarts, type Graph, nextNodeId } from "@/lib/graph";

const position = { x: 0, y: 0 };
const question = (id: string, text = id) => ({ id, type: "question" as const, text, position });
const outcome = (id: string) => ({ id, type: "outcome" as const, text: id, position });

test("the example flow is valid and starts at the support question", () => {
  expect(findProblem(exampleGraph)).toBeNull();
  expect(findStarts(exampleGraph).map((node) => node.id)).toEqual(["support"]);
});

test("the answer picks the path", () => {
  expect(nextNodeId(exampleGraph, "support", "YES")).toBe("urgent");
  expect(nextNodeId(exampleGraph, "support", "NO")).toBe("buying");
  expect(nextNodeId(exampleGraph, "sales", "YES")).toBeNull();
});

const broken: [string, Graph, string][] = [
  ["no nodes", { nodes: [], edges: [] }, "Add at least one"],
  ["blank text", { nodes: [question("a", "  ")], edges: [] }, "needs some text"],
  ["same id twice", { nodes: [question("a"), question("a")], edges: [] }, "same id"],
  ["two starts", { nodes: [question("a"), question("b")], edges: [] }, "Only one node"],
  ["starts with an outcome", { nodes: [outcome("a")], edges: [] }, "start with a question"],
  [
    "unknown target",
    { nodes: [question("a")], edges: [{ source: "a", target: "x", answer: "YES" }] },
    "does not exist",
  ],
  [
    "outcome with a next node",
    { nodes: [outcome("a"), question("b")], edges: [{ source: "a", target: "b", answer: "YES" }] },
    "nothing can follow",
  ],
  [
    "two YES paths",
    {
      nodes: [question("a"), outcome("b"), outcome("c")],
      edges: [
        { source: "a", target: "b", answer: "YES" },
        { source: "a", target: "c", answer: "YES" },
      ],
    },
    "two YES paths",
  ],
  [
    "loop after the start",
    {
      nodes: [question("a"), question("b"), question("c")],
      edges: [
        { source: "a", target: "b", answer: "YES" },
        { source: "b", target: "c", answer: "YES" },
        { source: "c", target: "b", answer: "NO" },
      ],
    },
    "loops back",
  ],
];

test.each(broken)("rejects a flow with %s", (_name, graph, problem) => {
  expect(findProblem(graph)).toContain(problem);
});
