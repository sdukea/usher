"use client";

import "@xyflow/react/dist/style.css";

import {
  Background,
  type Connection,
  Controls,
  type Edge,
  ReactFlow,
  ReactFlowProvider,
  useEdgesState,
  useNodesState,
  useReactFlow,
} from "@xyflow/react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { FlowNodeView } from "@/components/flow-node";
import { RunPanel } from "@/components/run-panel";
import { Button } from "@/components/ui/button";
import { type FlowNode, isSameGraph, loadGraph, makeEdge, showRun, storeGraph, toFlow, toGraph } from "@/lib/flow";
import { type Answer, canReach, exampleGraph, findProblem, type Graph, graphSchema } from "@/lib/graph";
import { isActive, type Run, type RunSummary } from "@/lib/run-types";

const POLL_MS = 400;
const nodeTypes = { question: FlowNodeView, outcome: FlowNodeView };

async function fetchJson<T>(url: string, options?: RequestInit): Promise<T> {
  const response = await fetch(url, options);
  const body = await response.json().catch(() => null);
  if (!response.ok) throw new Error(body?.error ?? `Request failed (HTTP ${response.status})`);
  return body as T;
}

function Editor({ hosted }: { hosted: boolean }) {
  const [start] = useState(() => toFlow(loadGraph() ?? exampleGraph));
  const [nodes, setNodes, onNodesChange] = useNodesState<FlowNode>(start.nodes);
  const [edges, setEdges, onEdgesChange] = useEdgesState<Edge>(start.edges);
  const [run, setRun] = useState<Run | null>(null);
  const [runs, setRuns] = useState<RunSummary[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const { screenToFlowPosition, fitView } = useReactFlow();

  const graph = useMemo(() => toGraph(nodes, edges), [nodes, edges]);
  const active = run !== null && isActive(run);
  const busy = sending || active;
  const shownRun = run && isSameGraph(run.graph, graph) ? run : null;
  const shown = useMemo(() => showRun(nodes, edges, shownRun, active), [nodes, edges, shownRun, active]);

  useEffect(() => storeGraph(graph), [graph]);

  const activeRunId = active ? run.id : null;
  useEffect(() => {
    if (activeRunId) return;
    let ignore = false;
    fetchJson<RunSummary[]>("/api/runs")
      .then((list) => !ignore && setRuns(list))
      .catch(() => {});
    return () => {
      ignore = true;
    };
  }, [activeRunId]);

  useEffect(() => {
    if (!activeRunId) return;
    let ignore = false;
    const timer = setInterval(() => {
      fetchJson<Run>(`/api/runs/${activeRunId}`)
        .then((next) => !ignore && setRun(next))
        .catch(() => {});
    }, POLL_MS);
    return () => {
      ignore = true;
      clearInterval(timer);
    };
  }, [activeRunId]);

  async function send(action: () => Promise<Run>) {
    setError(null);
    setSending(true);
    try {
      setRun(await action());
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Something went wrong");
    } finally {
      setSending(false);
    }
  }

  function startRun(message: string) {
    const problem = findProblem(graph);
    if (problem) {
      setError(problem);
      return;
    }
    void send(() =>
      fetchJson<Run>("/api/runs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ graph, message }),
      }),
    );
  }

  const onConnect = useCallback(
    ({ source, target, sourceHandle }: Connection) => {
      const edge = makeEdge(source, target, sourceHandle as Answer);
      setEdges((current) => [...current.filter((other) => other.id !== edge.id), edge]);
    },
    [setEdges],
  );

  const isValidConnection = useCallback(
    ({ source, target }: Connection | Edge) => !canReach(edges, target, source),
    [edges],
  );

  function addNode(type: "question" | "outcome") {
    const center = screenToFlowPosition({ x: window.innerWidth / 2 - 160, y: window.innerHeight / 2 });
    const offset = (nodes.length % 5) * 24;
    setNodes((current) => [
      ...current,
      { id: crypto.randomUUID(), type, position: { x: center.x + offset, y: center.y + offset }, data: { text: "" } },
    ]);
  }

  function replaceGraph(next: Graph) {
    const flow = toFlow(next);
    setNodes(flow.nodes);
    setEdges(flow.edges);
    setRun(null);
    setError(null);
    requestAnimationFrame(() => void fitView());
  }

  function exportGraph() {
    const url = URL.createObjectURL(new Blob([JSON.stringify(graph, null, 2)], { type: "application/json" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = "flow.json";
    link.click();
    URL.revokeObjectURL(url);
  }

  async function importGraph(file: File) {
    try {
      const next = graphSchema.parse(JSON.parse(await file.text()));
      const problem = findProblem(next);
      if (problem) setError(`Could not import: ${problem}`);
      else replaceGraph(next);
    } catch {
      setError("That file is not an exported flow.");
    }
  }

  return (
    <div className="flex h-dvh flex-col">
      <header className="flex flex-wrap items-center gap-2 border-b px-4 py-2">
        <h1 className="mr-4 font-medium">usher</h1>
        <Button variant="outline" size="sm" disabled={active} onClick={() => addNode("question")}>
          Add question
        </Button>
        <Button variant="outline" size="sm" disabled={active} onClick={() => addNode("outcome")}>
          Add outcome
        </Button>
        <span className="ml-auto" />
        <Button variant="ghost" size="sm" disabled={active} onClick={() => fileInput.current?.click()}>
          Import
        </Button>
        <Button variant="ghost" size="sm" onClick={exportGraph}>
          Export
        </Button>
        <Button
          variant="ghost"
          size="sm"
          disabled={active}
          onClick={() => {
            if (window.confirm("Replace your flow with the example?")) replaceGraph(exampleGraph);
          }}
        >
          Load example
        </Button>
        <input
          ref={fileInput}
          type="file"
          accept="application/json"
          className="hidden"
          aria-label="Import a flow"
          onChange={(event) => {
            const file = event.target.files?.[0];
            if (file) void importGraph(file);
            event.target.value = "";
          }}
        />
      </header>
      <div className="flex min-h-0 flex-1 flex-col md:flex-row">
        <main className="min-h-0 min-w-0 flex-1">
          <ReactFlow
            nodes={shown.nodes}
            edges={shown.edges}
            nodeTypes={nodeTypes}
            onNodesChange={onNodesChange}
            onEdgesChange={onEdgesChange}
            onConnect={onConnect}
            isValidConnection={isValidConnection}
            nodesConnectable={!active}
            deleteKeyCode={active ? null : ["Backspace", "Delete"]}
            forceColorMode="light"
            minZoom={0.3}
            fitView
          >
            <Background />
            <Controls showInteractive={false} />
          </ReactFlow>
        </main>
        <RunPanel
          hosted={hosted}
          run={run}
          runs={runs}
          error={error}
          busy={busy}
          onStart={startRun}
          onRetry={() => run && void send(() => fetchJson<Run>(`/api/runs/${run.id}/retry`, { method: "POST" }))}
          onOpen={(id) => void send(() => fetchJson<Run>(`/api/runs/${id}`))}
        />
      </div>
    </div>
  );
}

export default function FlowEditor({ hosted }: { hosted: boolean }) {
  return (
    <ReactFlowProvider>
      <Editor hosted={hosted} />
    </ReactFlowProvider>
  );
}
