import { deflateRawSync } from "node:zlib";

import { describe, expect, test } from "vitest";

import { exampleGraph, findProblem, type Graph } from "@/lib/graph";
import { fromShareHash, toShareHash } from "@/lib/share";
import { templates } from "@/lib/templates";

function pack(value: unknown) {
  return `#flow=${deflateRawSync(JSON.stringify(value)).toString("base64url")}`;
}

function describePaths(graph: Graph) {
  const texts = new Map(graph.nodes.map((node) => [node.id, node.text]));
  return graph.edges.map((edge) => [texts.get(edge.source), edge.answer, texts.get(edge.target)]);
}

describe("share links", () => {
  test.each(templates)("$name survives the trip", async ({ graph }) => {
    const hash = await toShareHash(graph);
    expect(hash).toMatch(/^#flow=[\w-]+$/);
    const opened = await fromShareHash(hash!);
    expect(describePaths(opened!)).toEqual(describePaths(graph));
    expect(opened!.nodes.map((node) => node.position)).toEqual(graph.nodes.map((node) => node.position));
  });

  test("keeps emoji and other languages", async () => {
    const nodes = exampleGraph.nodes.map((node) => ({ ...node, text: `${node.text} मदद 🎟️` }));
    const opened = await fromShareHash((await toShareHash({ ...exampleGraph, nodes }))!);
    expect(opened!.nodes[0].text).toBe(nodes[0].text);
  });

  test("refuses a flow that is too big for a link", async () => {
    const nodes = Array.from({ length: 30 }, (_, index) => ({
      ...exampleGraph.nodes[0],
      id: String(index),
      text: Array.from({ length: 10 }, () => crypto.randomUUID()).join(" "),
    }));
    expect(await toShareHash({ nodes, edges: [] })).toBeNull();
  });

  test.each([
    ["nothing", "#flow="],
    ["not compressed", "#flow=hello"],
    ["not base64", "#flow=%%%"],
    ["another hash", "#top"],
    ["wrong shape", pack({ nodes: "x" })],
    ["a flow that breaks the rules", pack({ nodes: [], edges: [] })],
    ["a tiny link that unpacks into something huge", pack("a".repeat(1_000_000))],
  ])("ignores a bad link: %s", async (_, hash) => {
    expect(await fromShareHash(hash)).toBeNull();
  });

  test("ignores a link that was cut off", async () => {
    const hash = await toShareHash(exampleGraph);
    expect(await fromShareHash(hash!.slice(0, -40))).toBeNull();
  });
});

test.each(templates)("the $name flow is ready to run", ({ graph, messages }) => {
  expect(findProblem(graph)).toBeNull();
  expect(messages).toHaveLength(8);
});
