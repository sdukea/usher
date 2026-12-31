"use client";

import { Handle, type NodeProps, Position, useReactFlow } from "@xyflow/react";

import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import type { FlowNode } from "@/lib/flow";
import type { RunStep } from "@/lib/run-types";
import { cn } from "@/lib/utils";

const BORDERS: Record<RunStep["status"], string> = {
  running: "border-blue-600 ring-2 ring-blue-600/30",
  retrying: "border-amber-600 ring-2 ring-amber-600/30",
  done: "border-green-700",
  failed: "border-red-700 ring-2 ring-red-700/30",
};

const LABELS: Record<RunStep["status"], string> = {
  running: "Running",
  retrying: "Retrying",
  done: "Done",
  failed: "Failed",
};

export function FlowNodeView({ id, type, data, selected }: NodeProps<FlowNode>) {
  const { updateNodeData } = useReactFlow<FlowNode>();
  const { step, order, count, locked, text } = data;
  const isQuestion = type === "question";

  return (
    <div
      className={cn(
        "w-56 rounded-lg border bg-card p-3 text-card-foreground shadow-sm",
        selected && "border-foreground",
        step && BORDERS[step.status],
        !isQuestion && Boolean(count) && BORDERS.done,
      )}
    >
      <Handle type="target" position={Position.Top} className="size-3!" />
      <div className="mb-2 flex h-5 items-center justify-between text-xs text-muted-foreground">
        <span>
          {order ? `${order}. ` : ""}
          {isQuestion ? "Question" : "Outcome"}
        </span>
        {step && <Badge variant="secondary">{step.answer ?? LABELS[step.status]}</Badge>}
        {!step && count !== undefined && <Badge variant="secondary">{count}</Badge>}
      </div>
      <Textarea
        aria-label={isQuestion ? "Question" : "Outcome"}
        className="nodrag nowheel min-h-0 resize-none px-2 py-1"
        rows={isQuestion ? 3 : 1}
        maxLength={500}
        value={text}
        disabled={locked}
        placeholder={isQuestion ? "Ask a yes/no question" : "Name the outcome"}
        onChange={(event) => updateNodeData(id, { text: event.target.value })}
      />
      {isQuestion && (
        <>
          <div className="mt-1 flex justify-between px-7 text-xs font-medium">
            <span className="text-green-700">YES</span>
            <span className="text-red-700">NO</span>
          </div>
          <Handle id="YES" type="source" position={Position.Bottom} style={{ left: "20%" }} className="size-3! bg-green-700!" />
          <Handle id="NO" type="source" position={Position.Bottom} style={{ left: "80%" }} className="size-3! bg-red-700!" />
        </>
      )}
    </div>
  );
}
