import { z } from "zod";

export type Answer = "YES" | "NO";

const nodeSchema = z.object({
  id: z.string().min(1).max(100),
  type: z.enum(["question", "outcome"]),
  text: z.string().max(500),
  position: z.object({ x: z.number(), y: z.number() }),
});

const edgeSchema = z.object({
  source: z.string(),
  target: z.string(),
  answer: z.enum(["YES", "NO"]),
});

export const graphSchema = z.object({
  nodes: z.array(nodeSchema).max(30),
  edges: z.array(edgeSchema).max(60),
});

export type GraphNode = z.infer<typeof nodeSchema>;
export type GraphEdge = z.infer<typeof edgeSchema>;
export type Graph = z.infer<typeof graphSchema>;

export function findStarts(graph: Graph): GraphNode[] {
  const targets = new Set(graph.edges.map((edge) => edge.target));
  return graph.nodes.filter((node) => !targets.has(node.id));
}

export function nextNodeId(graph: Graph, nodeId: string, answer: Answer): string | null {
  const edge = graph.edges.find((edge) => edge.source === nodeId && edge.answer === answer);
  return edge?.target ?? null;
}

export function canReach(edges: { source: string; target: string }[], from: string, to: string): boolean {
  const seen = new Set<string>();
  const queue = [from];
  while (queue.length > 0) {
    const id = queue.pop()!;
    if (id === to) return true;
    if (seen.has(id)) continue;
    seen.add(id);
    for (const edge of edges) {
      if (edge.source === id) queue.push(edge.target);
    }
  }
  return false;
}

export function findProblem(graph: Graph): string | null {
  if (graph.nodes.length === 0) return "Add at least one question.";

  const nodes = new Map(graph.nodes.map((node) => [node.id, node]));
  if (nodes.size !== graph.nodes.length) return "Two nodes have the same id.";
  if (graph.nodes.some((node) => node.text.trim() === "")) return "Every node needs some text.";

  const usedPaths = new Set<string>();
  for (const edge of graph.edges) {
    const source = nodes.get(edge.source);
    if (!source || !nodes.has(edge.target)) return "A connection points to a node that does not exist.";
    if (source.type === "outcome") return `"${source.text}" is an outcome, so nothing can follow it.`;
    const path = `${edge.source}:${edge.answer}`;
    if (usedPaths.has(path)) return `"${source.text}" has two ${edge.answer} paths.`;
    usedPaths.add(path);
  }

  if (graph.edges.some((edge) => canReach(graph.edges, edge.target, edge.source))) {
    return "The flow loops back on itself.";
  }

  const starts = findStarts(graph);
  if (starts.length > 1) {
    const names = starts.map((node) => `"${node.text}"`).join(", ");
    return `Only one node can be the start. These have nothing leading to them: ${names}.`;
  }
  if (starts[0].type !== "question") return "The flow must start with a question.";
  return null;
}

export const exampleGraph: Graph = {
  nodes: [
    { id: "support", type: "question", text: "Is a customer asking for help, reporting a problem or asking about their account?", position: { x: 260, y: 0 } },
    { id: "urgent", type: "question", text: "Does the customer say they cannot get their work done?", position: { x: 40, y: 230 } },
    { id: "buying", type: "question", text: "Does the sender want to buy something?", position: { x: 500, y: 230 } },
    { id: "on-call", type: "outcome", text: "Support: on-call", position: { x: -60, y: 470 } },
    { id: "queue", type: "outcome", text: "Support: normal queue", position: { x: 190, y: 470 } },
    { id: "sales", type: "outcome", text: "Sales", position: { x: 450, y: 470 } },
    { id: "ignore", type: "outcome", text: "No action", position: { x: 690, y: 470 } },
  ],
  edges: [
    { source: "support", target: "urgent", answer: "YES" },
    { source: "support", target: "buying", answer: "NO" },
    { source: "urgent", target: "on-call", answer: "YES" },
    { source: "urgent", target: "queue", answer: "NO" },
    { source: "buying", target: "sales", answer: "YES" },
    { source: "buying", target: "ignore", answer: "NO" },
  ],
};
