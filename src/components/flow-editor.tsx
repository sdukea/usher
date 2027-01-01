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

import { ConnectDialog } from "@/components/connect-dialog";
import { FlowEdgeView } from "@/components/flow-edge";
import { FlowNodeView } from "@/components/flow-node";
import { Logo } from "@/components/logo";
import { RunPanel } from "@/components/run-panel";
import { Button } from "@/components/ui/button";
import {
  type FlowNode,
  hasArrived,
  isSameGraph,
  loadGraph,
  loadMessages,
  makeEdge,
  showRun,
  showSort,
  type Sort,
  sortDuration,
  storeGraph,
  storeMessages,
  toFlow,
  toGraph,
  toSteps,
  withEntrance,
} from "@/lib/flow";
import type { PublicConnection } from "@/lib/connection-store";
import { fetchJson, sendJson } from "@/lib/fetch-json";
import { type Answer, canReach, exampleGraph, findProblem, type Graph, graphSchema } from "@/lib/graph";
import { fromShareHash, isShareHash, toShareHash } from "@/lib/share";
import { templates } from "@/lib/templates";
import type { Drawing } from "@/lib/draw-flow";
import { isActive, type Run, type RunSummary } from "@/lib/run-types";

const POLL_MS = 400;
const HISTORY_MS = 5000;
const TICK_MS = 100;
const edgeTypes = { default: FlowEdgeView };
const nodeTypes = { question: FlowNodeView, outcome: FlowNodeView };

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
  const [samples, setSamples] = useState(
    () => findTemplate(startGraph)?.messages ?? (sharedGraph === null ? loadMessages() : []),
  );
  const [message, setMessage] = useState(samples[0] ?? "");
  const [sort, setSort] = useState<Sort | null>(null);
  const [sorting, setSorting] = useState(false);
  const [sortError, setSortError] = useState<string | null>(null);
  const [elapsed, setElapsed] = useState(0);
  const [picked, setPicked] = useState<string | null>(null);
  const [nodes, setNodes, onNodesChange] = useNodesState<FlowNode>(start.nodes);
  const [edges, setEdges, onEdgesChange] = useEdgesState<Edge>(start.edges);
  const [run, setRun] = useState<Run | null>(null);
  const [runs, setRuns] = useState<RunSummary[]>([]);
  const [error, setError] = useState<string | null>(startError);
  const [sending, setSending] = useState(false);
  const [drawing, setDrawing] = useState(false);
  const [drawn, setDrawn] = useState<Drawing | null>(null);
  const [drawError, setDrawError] = useState<string | null>(null);
  const [connection, setConnection] = useState<PublicConnection | null>(null);
  const [connecting, setConnecting] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const { screenToFlowPosition, fitView } = useReactFlow();

  const graph = useMemo(() => toGraph(nodes, edges), [nodes, edges]);
  const active = run !== null && isActive(run);
  const shownSort = sort && isSameGraph(sort.graph, graph) ? sort : null;
  const moving = shownSort !== null && elapsed < sortDuration(shownSort.messages);
  const locked = active || drawing || sorting || moving;
  const busy = sending || locked;
  const shownRun = run && isSameGraph(run.graph, graph) ? run : null;
  const pickedMessage = shownSort?.messages.find((item) => item.message === picked);
  const shown = useMemo(() => {
    if (shownRun) return showRun(nodes, edges, shownRun.steps, locked);
    if (shownSort && pickedMessage) return showRun(nodes, edges, toSteps(shownSort.graph, pickedMessage), locked);
    if (shownSort) return showSort(nodes, edges, shownSort, elapsed, locked);
    return showRun(nodes, edges, null, locked);
  }, [nodes, edges, shownRun, shownSort, pickedMessage, elapsed, locked]);
  const places = new Map(
    shownSort?.messages
      .filter((_, index) => hasArrived(shownSort.messages, index, elapsed))
      .map((item) => [item.message, item.outcome ?? "No path"]),
  );

  useEffect(() => {
    if (!shared) storeGraph(graph);
  }, [graph, shared]);

  useEffect(() => {
    if (!shared) storeMessages(samples);
  }, [samples, shared]);

  const sortId = sort?.id;
  useEffect(() => {
    if (!moving) return;
    const start = performance.now();
    const timer = setInterval(() => setElapsed(performance.now() - start), TICK_MS);
    return () => clearInterval(timer);
  }, [sortId, moving]);

  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 2000);
    return () => clearTimeout(timer);
  }, [copied]);

  const activeRunId = active ? run.id : null;
  const connected = connection !== null;
  useEffect(() => {
    if (activeRunId) return;
    let ignore = false;
    const refresh = () =>
      fetchJson<RunSummary[]>("/api/runs")
        .then((list) => !ignore && setRuns(list))
        .catch(() => {});
    void refresh();
    const timer = connected ? setInterval(() => !document.hidden && void refresh(), HISTORY_MS) : undefined;
    return () => {
      ignore = true;
      clearInterval(timer);
    };
  }, [activeRunId, connected]);

  useEffect(() => {
    let ignore = false;
    fetchJson<PublicConnection | null>("/api/connection")
      .then((saved) => !ignore && setConnection(saved))
      .catch(() => {});
    return () => {
      ignore = true;
    };
  }, []);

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
      sendJson<Run>("POST", "/api/runs", { graph, message }),
    );
  }

  async function sortAll() {
    const problem = findProblem(graph);
    if (problem) {
      setSortError(problem);
      return;
    }
    setSortError(null);
    setSorting(true);
    setSort(null);
    setRun(null);
    setPicked(null);
    try {
      const result = await sendJson<Omit<Sort, "id" | "graph">>("POST", "/api/inbox", { graph, messages: samples });
      const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      setElapsed(still ? sortDuration(result.messages) : 0);
      setSort({ ...result, id: Date.now(), graph });
    } catch (cause) {
      setSortError(cause instanceof Error ? cause.message : "Something went wrong");
    } finally {
      setSorting(false);
    }
  }

  function pick(sample: string) {
    setMessage(sample);
    if (!shownSort) return;
    setRun(null);
    setPicked(!shownRun && picked === sample ? null : sample);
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

  function replaceGraph(next: Graph, drawing: Drawing | null = null, messages: string[] = []) {
    const flow = drawing ? withEntrance(toFlow(next)) : toFlow(next);
    const template = findTemplate(next);
    const nextSamples = template?.messages ?? drawing?.messages ?? messages;
    const isSample = samples.includes(message) || templates.some((other) => other.messages.includes(message));
    if (nextSamples.length > 0 && (isSample || message.trim() === "")) setMessage(nextSamples[0]);
    setSamples(nextSamples);
    setSort(null);
    setSortError(null);
    setTemplateId(template?.id ?? null);
    setDrawn(drawing);
    setDrawError(null);
    if (shared) clearHash();
    setShared(false);
    setNodes(flow.nodes);
    setEdges(flow.edges);
    setRun(null);
    setError(null);
    requestAnimationFrame(() => void fitView());
  }

  function mayReplace() {
    const saved = shared ? loadGraph() : graph;
    if (!saved || findTemplate(saved) || (drawn && isSameGraph(saved, drawn.graph))) return true;
    return window.confirm("Replace your own flow with this one?");
  }

  function chooseTemplate(id: string) {
    const template = templates.find((template) => template.id === id);
    if (!template || isSameGraph(template.graph, graph) || !mayReplace()) return;
    replaceGraph(template.graph);
  }

  async function draw(description: string) {
    if (!mayReplace()) return;
    setDrawError(null);
    setDrawing(true);
    try {
      const next = await sendJson<Drawing>("POST", "/api/flows", { description });
      replaceGraph(next.graph, next);
    } catch (cause) {
      setDrawError(cause instanceof Error ? cause.message : "Something went wrong");
    } finally {
      setDrawing(false);
    }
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
        <Button variant="outline" size="sm" disabled={locked} onClick={() => addNode("question")}>
          Add question
        </Button>
        <Button variant="outline" size="sm" disabled={locked} onClick={() => addNode("outcome")}>
          Add outcome
        </Button>
        <span className="ml-auto" />
        <Button variant="ghost" size="sm" disabled={locked} onClick={() => fileInput.current?.click()}>
          Import
        </Button>
        <Button variant="ghost" size="sm" onClick={exportGraph}>
          Export
        </Button>
        <Button variant="outline" size="sm" onClick={() => void share()}>
          <span aria-live="polite">{copied ? "Link copied" : "Share"}</span>
        </Button>
        <Button variant={connected ? "outline" : "default"} size="sm" onClick={() => setConnecting(true)}>
          {connected ? "Connected" : "Connect"}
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
      {connecting && (
        <ConnectDialog
          graph={graph}
          connection={connection}
          onChange={setConnection}
          onClose={() => setConnecting(false)}
        />
      )}
      {shared && (
        <div className="flex flex-wrap items-center gap-2 border-b bg-muted px-4 py-2 text-sm">
          <p className="mr-auto">Someone shared this flow with you. Your changes are not saved unless you keep it.</p>
          <Button variant="outline" size="sm" disabled={locked} onClick={keepShared}>
            Keep this flow
          </Button>
          <Button variant="ghost" size="sm" disabled={locked} onClick={() => replaceGraph(loadGraph() ?? exampleGraph, null, loadMessages())}>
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
            edgeTypes={edgeTypes}
            onNodesChange={onNodesChange}
            onEdgesChange={onEdgesChange}
            onConnect={onConnect}
            isValidConnection={isValidConnection}
            nodesConnectable={!locked}
            deleteKeyCode={locked ? null : ["Backspace", "Delete"]}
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
          samples={samples}
          drawing={drawing}
          drawError={drawError}
          places={places}
          picked={shownRun ? null : picked}
          sorting={sorting || moving}
          sorted={shownSort && !moving ? shownSort : null}
          sortError={sortError}
          run={run}
          runs={runs}
          error={error}
          busy={busy}
          onMessage={setMessage}
          onSort={() => void sortAll()}
          onPick={pick}
          onTemplate={chooseTemplate}
          onDraw={(description) => void draw(description)}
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
