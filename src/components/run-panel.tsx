"use client";

import { useEffect, useRef, useState } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import type { Sort } from "@/lib/flow";
import { isActive, type Run, type RunSummary } from "@/lib/run-types";
import { templates } from "@/lib/templates";

const EXAMPLE = "I run a bakery. Send cake orders to Maria, complaints to me and everything else to Tom.";

type Props = {
  hosted: boolean;
  message: string;
  templateId: string | null;
  samples: string[];
  drawing: boolean;
  drawError: string | null;
  places: Map<string, string>;
  picked: string | null;
  sorting: boolean;
  sorted: Sort | null;
  sortError: string | null;
  run: Run | null;
  runs: RunSummary[];
  error: string | null;
  busy: boolean;
  onMessage: (message: string) => void;
  onTemplate: (id: string) => void;
  onDraw: (description: string) => void;
  onSort: () => void;
  onPick: (message: string) => void;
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
  samples,
  drawing,
  drawError,
  places,
  picked,
  sorting,
  sorted,
  sortError,
  run,
  runs,
  error,
  busy,
  onMessage,
  onTemplate,
  onDraw,
  onSort,
  onPick,
  onStart,
  onRetry,
  onOpen,
}: Props) {
  const log = useRef<HTMLElement>(null);
  const stepCount = run?.steps.length;
  useEffect(() => {
    if (run?.id) log.current?.scrollIntoView({ block: "nearest" });
  }, [run?.id, run?.status, stepCount]);

  const [description, setDescription] = useState("");

  return (
    <aside className="flex h-[62%] w-full shrink-0 flex-col gap-5 overflow-y-auto border-t p-4 md:h-auto md:w-80 md:border-t-0 md:border-l">
      <section className="space-y-3">
        <p className="text-sm">
          <strong className="font-medium">Sort messages with yes/no questions.</strong> AI answers each question, and
          the answers decide where the message goes.
        </p>
        <form
          className="space-y-2"
          onSubmit={(event) => {
            event.preventDefault();
            onDraw(description);
          }}
        >
          <div className="flex items-center justify-between">
            <Label htmlFor="description">1. Describe how you sort messages</Label>
            <button
              type="button"
              className="text-xs text-muted-foreground underline underline-offset-2 hover:text-foreground"
              onClick={() => setDescription(EXAMPLE)}
            >
              Example
            </button>
          </div>
          <Textarea
            id="description"
            rows={3}
            placeholder="What messages do you get, and where should each kind go?"
            maxLength={1000}
            required
            value={description}
            onChange={(event) => setDescription(event.target.value)}
          />
          <Button type="submit" className="w-full" disabled={busy}>
            {drawing ? "Drawing…" : "Draw my flow"}
          </Button>
          {drawError && (
            <p role="alert" className="text-sm text-destructive">
              {drawError}
            </p>
          )}
        </form>
        <h2 className="text-xs text-muted-foreground">Or start with a ready-made flow:</h2>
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
        <p className="text-xs text-muted-foreground">You can edit any box afterwards.</p>
      </section>

      {samples.length > 0 && (
        <section className="space-y-2">
          <h2 className="text-sm font-medium">2. Sort the inbox</h2>
          <Button className="w-full" disabled={busy} onClick={onSort}>
            {sorting ? "Sorting…" : `Sort all ${samples.length} messages`}
          </Button>
          {sortError && (
            <p role="alert" className="text-sm text-destructive">
              {sortError}
            </p>
          )}
          <ul className="space-y-1" aria-label="Inbox">
            {samples.map((sample) => (
              <li key={sample}>
                <button
                  type="button"
                  className="flex w-full items-center gap-2 rounded-md px-2 py-1 text-left text-xs text-muted-foreground hover:bg-muted aria-pressed:bg-muted aria-pressed:text-foreground"
                  aria-pressed={sample === (sorted ? picked : message)}
                  disabled={sorting}
                  onClick={() => onPick(sample)}
                >
                  <span className="min-w-0 flex-1 truncate">{sample}</span>
                  {places.has(sample) && (
                    <Badge variant="secondary" className="appear max-w-[45%] shrink-0">
                      <span className="truncate">{places.get(sample)}</span>
                    </Badge>
                  )}
                </button>
              </li>
            ))}
          </ul>
          {sorted && (
            <p className="text-xs text-muted-foreground" role="status">
              Click a message to see its path.{" "}
              {sorted.questionsUsed === 0
                ? "These are saved AI answers, so sorting was free."
                : hosted && `Sorting used ${sorted.questionsUsed} of your daily questions.`}
            </p>
          )}
        </section>
      )}

      <form
        className="space-y-2"
        onSubmit={(event) => {
          event.preventDefault();
          onStart();
        }}
      >
        <Label htmlFor="message">{samples.length > 0 ? "3. Try your own message" : "2. Write a message"}</Label>
        <Textarea
          id="message"
          rows={3}
          placeholder="Paste a message to check"
          maxLength={2000}
          required
          value={message}
          onChange={(event) => onMessage(event.target.value)}
        />
        <Button type="submit" variant={samples.length > 0 ? "outline" : "default"} className="w-full" disabled={busy}>
          {busy && !drawing && !sorting ? "Running…" : "Run flow"}
        </Button>
        {hosted && (
          <p className="text-xs text-muted-foreground">
            Free demo with a daily limit. What you write goes to an AI provider, and runs are deleted here after 7 days,
            so leave out anything private.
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
