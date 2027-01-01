import type { Answer, Graph } from "@/lib/graph";

export const SLACK_STEP = "usher:slack";

export type RunStep = {
  nodeId: string;
  text: string;
  status: "running" | "retrying" | "done" | "failed";
  attempts: number;
  answer: Answer | null;
  error: string | null;
  startedAt: string;
  finishedAt: string | null;
};

export type Visitor = { owner: string; client: string };

export type Run = {
  id: string;
  message: string;
  sender?: string;
  connectionId?: string;
  graph: Graph;
  startNodeId: string;
  status: "queued" | "running" | "completed" | "failed";
  steps: RunStep[];
  result: string | null;
  error: string | null;
  createdAt: string;
  finishedAt: string | null;
};

export type StoredRun = Run & Visitor;

export type RunSummary = Pick<Run, "id" | "message" | "status" | "result" | "createdAt">;

export function isActive(run: Pick<Run, "status">): boolean {
  return run.status === "queued" || run.status === "running";
}
