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
import { Logo } from "@/components/logo";
import { RunPanel } from "@/components/run-panel";
import { Button } from "@/components/ui/button";
import { type FlowNode, isSameGraph, loadGraph, makeEdge, showRun, storeGraph, toFlow, toGraph } from "@/lib/flow";
import { type Answer, canReach, exampleGraph, findProblem, type Graph, graphSchema } from "@/lib/graph";
import { fromShareHash, isShareHash, toShareHash } from "@/lib/share";
import { templates } from "@/lib/templates";
import { isActive, type Run, type RunSummary } from "@/lib/run-types";

const POLL_MS = 400;
const nodeTypes = { question: FlowNodeView, outcome: FlowNodeView };

async function fetchJson<T>(url: string, options?: RequestInit): Promise<T> {
  const response = await fetch(url, options);
  const body = await response.json().catch(() => null);
  if (!response.ok) throw new Error(body?.error ?? `Request failed (HTTP ${response.status})`);
  return body as T;
}

function findTemplate(graph: Graph) {
  return templates.find((template) => isSameGraph(template.graph, graph));
}

function clearHash() {
  window.history.replaceState(null, "", window.location.pathname);
}

type Start = { sharedGraph: Graph | null; error: string | null };

function Editor({ hosted, sharedGraph, startError }: { hosted: boolean; sharedGraph: Graph | null; startError: string | null }) {
  const [startGraph] = useState(() => sharedGraph ?? loadGraph() ?? exampleGraph);
  const [start] = useState(() => toFlow(startGraph));
  const [shared, setShared] = useState(sharedGraph !== null);
  const [copied, setCopied] = useState(false);
  const [templateId, setTemplateId] = useState(() => findTemplate(startGraph)?.id ?? null);
  const [message, setMessage] = useState(() => findTemplate(startGraph)?.messages[0] ?? "");
  const [nodes, setNodes, onNodesChange] = useNodesState<FlowNode>(start.nodes);
  const [edges, setEdges, onEdgesChange] = useEdgesState<Edge>(start.edges);
  const [run, setRun] = useState<Run | null>(null);
  const [runs, setRuns] = useState<RunSummary[]>([]);
  const [error, setError] = useState<string | null>(startError);
  const [sending, setSending] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const { screenToFlowPosition, fitView } = useReactFlow();

  const graph = useMemo(() => toGraph(nodes, edges), [nodes, edges]);
  const active = run !== null && isActive(run);
  const busy = sending || active;
  const shownRun = run && isSameGraph(run.graph, graph) ? run : null;
  const shown = useMemo(() => showRun(nodes, edges, shownRun, active), [nodes, edges, shownRun, active]);

  useEffect(() => {
    if (!shared) storeGraph(graph);
  }, [graph, shared]);

  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 2000);
    return () => clearTimeout(timer);
  }, [copied]);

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

  function startRun() {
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
    const template = findTemplate(next);
    const isSample = templates.some((other) => other.messages.includes(message));
    if (template && (isSample || message.trim() === "")) setMessage(template.messages[0]);
    setTemplateId(template?.id ?? null);
    if (shared) clearHash();
    setShared(false);
    setNodes(flow.nodes);
    setEdges(flow.edges);
    setRun(null);
    setError(null);
    requestAnimationFrame(() => void fitView());
  }

  function chooseTemplate(id: string) {
    const template = templates.find((template) => template.id === id);
    if (!template || isSameGraph(template.graph, graph)) return;
    const saved = shared ? loadGraph() : graph;
    if (saved && !findTemplate(saved) && !window.confirm("Replace your own flow with this one?")) return;
    replaceGraph(template.graph);
  }

  function keepShared() {
    const saved = loadGraph();
    if (saved && !findTemplate(saved) && !window.confirm("Replace your own flow with this one?")) return;
    clearHash();
    setShared(false);
  }

  async function share() {
    const problem = findProblem(graph);
    if (problem) {
      setError(problem);
      return;
    }
    setError(null);
    const hash = await toShareHash(graph);
    if (!hash) {
      setError("This flow is too big for a link. Use Export and send the file instead.");
      return;
    }
    const link = `${window.location.origin}/${hash}`;
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
    } catch {
      window.prompt("Copy this link:", link);
    }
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
        <h1 className="mr-4">
          <Logo className="h-5 w-auto" />
        </h1>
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
        <Button variant="outline" size="sm" onClick={() => void share()}>
          <span aria-live="polite">{copied ? "Link copied" : "Share"}</span>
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
      {shared && (
        <div className="flex flex-wrap items-center gap-2 border-b bg-muted px-4 py-2 text-sm">
          <p className="mr-auto">Someone shared this flow with you. Your changes are not saved unless you keep it.</p>
          <Button variant="outline" size="sm" disabled={active} onClick={keepShared}>
            Keep this flow
          </Button>
          <Button variant="ghost" size="sm" disabled={active} onClick={() => replaceGraph(loadGraph() ?? exampleGraph)}>
            Close
          </Button>
        </div>
      )}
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
          message={message}
          templateId={templateId}
          run={run}
          runs={runs}
          error={error}
          busy={busy}
          onMessage={setMessage}
          onTemplate={chooseTemplate}
          onStart={startRun}
          onRetry={() => run && void send(() => fetchJson<Run>(`/api/runs/${run.id}/retry`, { method: "POST" }))}
          onOpen={(id) => void send(() => fetchJson<Run>(`/api/runs/${id}`))}
        />
      </div>
    </div>
  );
}

export default function FlowEditor({ hosted }: { hosted: boolean }) {
  const [start, setStart] = useState<Start | null>(() =>
    isShareHash(window.location.hash) ? null : { sharedGraph: null, error: null },
  );

  useEffect(() => {
    if (start) return;
    void fromShareHash(window.location.hash).then((sharedGraph) => {
      if (!sharedGraph) clearHash();
      setStart({ sharedGraph, error: sharedGraph ? null : "That link is broken or incomplete, so this is your own flow." });
    });
  }, [start]);

  useEffect(() => {
    const openLink = () => isShareHash(window.location.hash) && window.location.reload();
    window.addEventListener("hashchange", openLink);
    return () => window.removeEventListener("hashchange", openLink);
  }, []);

  if (!start) return null;
  return (
    <ReactFlowProvider>
      <Editor hosted={hosted} sharedGraph={start.sharedGraph} startError={start.error} />
    </ReactFlowProvider>
  );
}
