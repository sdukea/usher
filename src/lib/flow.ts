import { type Edge, MarkerType, type Node } from "@xyflow/react";
import { z } from "zod";

import { type Answer, type Graph, graphSchema } from "@/lib/graph";
import type { RunStep } from "@/lib/run-types";
import type { SortedMessage } from "@/lib/sort-inbox";

export type FlowNodeData = { text: string; step?: RunStep; order?: number; count?: number; locked?: boolean };
export type FlowNode = Node<FlowNodeData, "question" | "outcome">;
export type FlowEdge = Edge<{ travellers?: { key: string; delay: number }[] }>;
export type Sort = { id: number; graph: Graph; messages: SortedMessage[]; questionsUsed: number };

const STORAGE_KEY = "usher";
const MESSAGES_KEY = "usher-messages";
const START_GAP_MS = 300;
export const TRAVEL_MS = 700;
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

export function showRun(nodes: FlowNode[], edges: Edge[], path: RunStep[] | null, locked: boolean) {
  const steps = new Map(path?.map((step, index) => [step.nodeId, { step, order: index + 1 }]));
  return {
    nodes: nodes.map((node) => ({ ...node, data: { ...node.data, ...steps.get(node.id), locked } })),
    edges: edges.map((edge) => {
      const taken = steps.get(edge.source)?.step.answer === edge.sourceHandle && steps.has(edge.target);
      const target = steps.get(edge.target)?.step.status;
      return {
        ...edge,
        animated: taken && (target === "running" || target === "retrying"),
        style: { ...edge.style, strokeWidth: taken ? 3 : 1.5, opacity: path && !taken ? 0.35 : 1 },
      };
    }),
  };
}

function arrival(index: number, step: number) {
  return index * START_GAP_MS + step * TRAVEL_MS;
}

export function sortDuration(messages: SortedMessage[]) {
  return Math.max(...messages.map(({ path }, index) => arrival(index, path.length - 1)));
}

export function hasArrived(messages: SortedMessage[], index: number, elapsed: number) {
  return arrival(index, messages[index].path.length - 1) <= elapsed;
}

export function toSteps(graph: Graph, { path }: SortedMessage): RunStep[] {
  return path.map(({ nodeId, answer }) => ({
    nodeId,
    text: graph.nodes.find((node) => node.id === nodeId)?.text ?? "",
    status: "done",
    attempts: 1,
    answer,
    error: null,
    startedAt: "",
    finishedAt: "",
  }));
}

export function showSort(nodes: FlowNode[], edges: Edge[], sort: Sort, elapsed: number, locked: boolean) {
  const counts = new Map<string, number>();
  const travellers = new Map<string, { key: string; delay: number }[]>();
  const passed = new Map<string, number>();
  sort.messages.forEach(({ path }, index) => {
    path.forEach(({ nodeId, answer }, step) => {
      if (arrival(index, step) <= elapsed) counts.set(nodeId, (counts.get(nodeId) ?? 0) + 1);
      if (!answer || step === path.length - 1) return;
      const edgeId = `${nodeId}-${answer}`;
      const delay = arrival(index, step);
      travellers.set(edgeId, [...(travellers.get(edgeId) ?? []), { key: `${sort.id}-${index}`, delay }]);
      if (delay <= elapsed) passed.set(edgeId, (passed.get(edgeId) ?? 0) + 1);
    });
  });
  return {
    nodes: nodes.map((node) => ({ ...node, data: { ...node.data, count: counts.get(node.id) ?? 0, locked } })),
    edges: edges.map((edge) => ({
      ...edge,
      data: { travellers: travellers.get(edge.id) },
      style: { ...edge.style, strokeWidth: 1.5 + (passed.get(edge.id) ?? 0) * 0.4 },
    })),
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

export function loadMessages(): string[] {
  try {
    return z.array(z.string()).parse(JSON.parse(localStorage.getItem(MESSAGES_KEY) ?? "[]"));
  } catch {
    return [];
  }
}

export function storeMessages(messages: string[]) {
  localStorage.setItem(MESSAGES_KEY, JSON.stringify(messages));
}
