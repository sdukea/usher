import { type Edge, MarkerType, type Node } from "@xyflow/react";

import { type Answer, type Graph, graphSchema } from "@/lib/graph";
import type { Run, RunStep } from "@/lib/run-types";

export type FlowNodeData = { text: string; step?: RunStep; order?: number; locked?: boolean };
export type FlowNode = Node<FlowNodeData, "question" | "outcome">;

const STORAGE_KEY = "usher";
const COLORS: Record<Answer, string> = { YES: "#15803d", NO: "#b91c1c" };

export function makeEdge(source: string, target: string, answer: Answer): Edge {
  return {
    id: `${source}-${answer}`,
    source,
    target,
    sourceHandle: answer,
    label: answer,
    style: { stroke: COLORS[answer] },
    labelStyle: { fill: COLORS[answer], fontWeight: 600 },
    markerEnd: { type: MarkerType.ArrowClosed, color: COLORS[answer] },
  };
}

export function toFlow(graph: Graph): { nodes: FlowNode[]; edges: Edge[] } {
  return {
    nodes: graph.nodes.map(({ id, type, position, text }) => ({ id, type, position, data: { text } })),
    edges: graph.edges.map((edge) => makeEdge(edge.source, edge.target, edge.answer)),
  };
}

export function withEntrance(flow: { nodes: FlowNode[]; edges: Edge[] }) {
  const delay = new Map(flow.nodes.map((node, index) => [node.id, `${index * 140}ms`]));
  return {
    nodes: flow.nodes.map((node) => ({ ...node, className: "appear", style: { animationDelay: delay.get(node.id) } })),
    edges: flow.edges.map((edge) => ({
      ...edge,
      className: "appear",
      style: { ...edge.style, animationDelay: delay.get(edge.target) },
    })),
  };
}

export function toGraph(nodes: FlowNode[], edges: Edge[]): Graph {
  return {
    nodes: nodes.map((node) => ({
      id: node.id,
      type: node.type ?? "question",
      text: node.data.text,
      position: node.position,
    })),
    edges: edges.map((edge) => ({
      source: edge.source,
      target: edge.target,
      answer: edge.sourceHandle === "YES" ? "YES" : "NO",
    })),
  };
}

export function isSameGraph(a: Graph, b: Graph): boolean {
  const describe = (graph: Graph) =>
    JSON.stringify([
      graph.nodes.map((node) => [node.id, node.type, node.text]).sort(),
      graph.edges.map((edge) => [edge.source, edge.answer, edge.target]).sort(),
    ]);
  return describe(a) === describe(b);
}

export function showRun(nodes: FlowNode[], edges: Edge[], run: Run | null, locked: boolean) {
  const steps = new Map(run?.steps.map((step, index) => [step.nodeId, { step, order: index + 1 }]));
  return {
    nodes: nodes.map((node) => ({ ...node, data: { ...node.data, ...steps.get(node.id), locked } })),
    edges: edges.map((edge) => {
      const taken = steps.get(edge.source)?.step.answer === edge.sourceHandle && steps.has(edge.target);
      const target = steps.get(edge.target)?.step.status;
      return {
        ...edge,
        animated: taken && (target === "running" || target === "retrying"),
        style: { ...edge.style, strokeWidth: taken ? 3 : 1.5, opacity: run && !taken ? 0.35 : 1 },
      };
    }),
  };
}

export function loadGraph(): Graph | null {
  try {
    return graphSchema.parse(JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "null"));
  } catch {
    return null;
  }
}

export function storeGraph(graph: Graph) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(graph));
}
