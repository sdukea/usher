"use client";

import { useEffect, useRef } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { isActive, type Run, type RunSummary } from "@/lib/run-types";
import { templates } from "@/lib/templates";

type Props = {
  hosted: boolean;
  message: string;
  templateId: string | null;
  run: Run | null;
  runs: RunSummary[];
  error: string | null;
  busy: boolean;
  onMessage: (message: string) => void;
  onTemplate: (id: string) => void;
  onStart: () => void;
  onRetry: () => void;
  onOpen: (id: string) => void;
};

function formatTime(iso: string) {
  return new Date(iso).toLocaleTimeString();
}

function RunLog({ run }: { run: Run }) {
  return (
    <ol className="space-y-2 text-sm" aria-label="Execution log">
      {run.steps.map((step, index) => (
        <li key={step.nodeId} className="border-l-2 pl-3">
          <div>
            {index + 1}. {step.text}
            {step.answer && <strong> → {step.answer}</strong>}
          </div>
          <div className="text-xs text-muted-foreground">
            {formatTime(step.startedAt)} · {step.status}
            {step.attempts > 1 && ` · attempt ${step.attempts}`}
          </div>
          {step.error && <div className="text-xs text-destructive">{step.error}</div>}
        </li>
      ))}
    </ol>
  );
}

export function RunPanel({
  hosted,
  message,
  templateId,
  run,
  runs,
  error,
  busy,
  onMessage,
  onTemplate,
  onStart,
  onRetry,
  onOpen,
}: Props) {
  const log = useRef<HTMLElement>(null);
  const stepCount = run?.steps.length;
  useEffect(() => {
    if (run?.id) log.current?.scrollIntoView({ block: "nearest" });
  }, [run?.id, run?.status, stepCount]);

  const template = templates.find((template) => template.id === templateId);

  return (
    <aside className="flex h-[62%] w-full shrink-0 flex-col gap-5 overflow-y-auto border-t p-4 md:h-auto md:w-80 md:border-t-0 md:border-l">
      <section className="space-y-3">
        <p className="text-sm">
          <strong className="font-medium">Sort messages with yes/no questions.</strong> AI answers each question, and
          the answers decide where the message goes.
        </p>
        <h2 className="text-sm font-medium">1. Choose a flow</h2>
        <div className="grid grid-cols-2 gap-1.5">
          {templates.map(({ id, name }) => (
            <Button
              key={id}
              variant={id === templateId ? "secondary" : "outline"}
              size="sm"
              className="aria-pressed:border-foreground"
              aria-pressed={id === templateId}
              disabled={busy}
              onClick={() => onTemplate(id)}
            >
              {name}
            </Button>
          ))}
        </div>
        <p className="text-xs text-muted-foreground">Or edit any box to make your own.</p>
      </section>

      <form
        className="space-y-2"
        onSubmit={(event) => {
          event.preventDefault();
          onStart();
        }}
      >
        <Label htmlFor="message">2. Choose or write a message</Label>
        {template && (
          <ul className="space-y-1" aria-label="Sample messages">
            {template.messages.map((sample) => (
              <li key={sample}>
                <button
                  type="button"
                  className="w-full truncate rounded-md px-2 py-1 text-left text-xs text-muted-foreground hover:bg-muted aria-pressed:bg-muted aria-pressed:text-foreground"
                  aria-pressed={sample === message}
                  onClick={() => onMessage(sample)}
                >
                  {sample}
                </button>
              </li>
            ))}
          </ul>
        )}
        <Textarea
          id="message"
          rows={3}
          placeholder="Paste a message to check"
          maxLength={2000}
          required
          value={message}
          onChange={(event) => onMessage(event.target.value)}
        />
        <Button type="submit" className="w-full" disabled={busy}>
          {busy ? "Running…" : "Run flow"}
        </Button>
        {hosted && (
          <p className="text-xs text-muted-foreground">
            Free demo with a daily limit. Messages go to an AI provider and are deleted here after 7 days, so leave out
            anything private.
          </p>
        )}
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
      </form>

      {run && (
        <section ref={log} className="scroll-m-4 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-medium">Execution log</h2>
            <Badge variant={run.status === "failed" ? "destructive" : "secondary"}>{run.status}</Badge>
          </div>
          <p className="text-xs text-muted-foreground line-clamp-3">{run.message}</p>
          <RunLog run={run} />
          {run.result && (
            <p className="text-sm">
              Result: <strong>{run.result}</strong>
            </p>
          )}
          {run.error && !run.steps.some((step) => step.error === run.error) && (
            <p className="text-sm text-destructive">{run.error}</p>
          )}
          {run.status === "failed" && (
            <Button variant="outline" size="sm" onClick={onRetry} disabled={busy}>
              Retry from the failed node
            </Button>
          )}
        </section>
      )}

      <section className="space-y-2">
        <h2 className="text-sm font-medium">History</h2>
        {runs.length === 0 && <p className="text-sm text-muted-foreground">No runs yet.</p>}
        <ul className="space-y-1">
          {runs.map((item) => (
            <li key={item.id}>
              <button
                type="button"
                className="w-full rounded-md px-2 py-1.5 text-left text-sm hover:bg-muted disabled:opacity-50 aria-current:bg-muted"
                aria-current={item.id === run?.id ? "true" : undefined}
                disabled={busy}
                onClick={() => onOpen(item.id)}
              >
                <span className="block truncate">{item.message}</span>
                <span className="text-xs text-muted-foreground">
                  {formatTime(item.createdAt)} · {item.result ?? (isActive(item) ? "running" : item.status)}
                </span>
              </button>
            </li>
          ))}
        </ul>
      </section>
    </aside>
  );
}
