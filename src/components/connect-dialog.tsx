"use client";

import { useEffect, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { PublicConnection } from "@/lib/connection-store";
import { sendJson } from "@/lib/fetch-json";
import { isSameGraph } from "@/lib/flow";
import { findProblem, type Graph } from "@/lib/graph";

const SLACK_HELP = "https://docs.slack.dev/messaging/sending-messages-using-incoming-webhooks";

type Props = {
  graph: Graph;
  connection: PublicConnection | null;
  onChange: (connection: PublicConnection | null) => void;
  onClose: () => void;
};

export function ConnectDialog({ graph, connection, onChange, onClose }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [slackUrl, setSlackUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    dialog.current?.showModal();
  }, []);

  async function act(action: () => Promise<PublicConnection | null>) {
    setError(null);
    setBusy(true);
    try {
      onChange(await action());
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Something went wrong");
    } finally {
      setBusy(false);
    }
  }

  function save(body: { slackUrl?: string }) {
    const problem = findProblem(graph);
    if (problem) setError(problem);
    else void act(() => sendJson<PublicConnection>("PUT", "/api/connection", { graph, ...body }));
  }

  function disconnect() {
    if (!window.confirm("Disconnect? Your contact form will stop working.")) return;
    void act(async () => {
      const response = await fetch("/api/connection", { method: "DELETE" });
      if (!response.ok) throw new Error("Could not disconnect. Please try again.");
      return null;
    });
  }

  const formLink = connection && `${window.location.origin}/form/${connection.id}`;
  const address = connection && `${window.location.origin}/api/forms/${connection.id}`;

  return (
    <dialog
      ref={dialog}
      aria-labelledby="connect-title"
      className="m-auto w-[min(28rem,calc(100%-2rem))] rounded-xl border bg-background p-5 text-foreground shadow-lg backdrop:bg-black/40"
      onClose={onClose}
    >
      <div className="space-y-4 text-sm">
        <div className="flex items-center justify-between">
          <h2 id="connect-title" className="text-base font-medium">
            {connection ? "Your flow is connected" : "Connect your flow"}
          </h2>
          <Button variant="ghost" size="sm" onClick={() => dialog.current?.close()}>
            Close
          </Button>
        </div>

        {!connection && (
          <form
            className="space-y-3"
            onSubmit={(event) => {
              event.preventDefault();
              save({ slackUrl });
            }}
          >
            <p>Get a contact form for your customers. Usher sorts each message and sends it to Slack.</p>
            <div className="space-y-1.5">
              <Label htmlFor="slack-url">Slack webhook address</Label>
              <Input
                id="slack-url"
                type="password"
                autoComplete="off"
                placeholder="https://hooks.slack.com/services/…"
                required
                value={slackUrl}
                onChange={(event) => setSlackUrl(event.target.value)}
              />
              <p className="text-xs text-muted-foreground">
                It lets Usher post in one Slack channel.{" "}
                <a className="underline underline-offset-2" href={SLACK_HELP} target="_blank" rel="noreferrer">
                  How to get one
                </a>
              </p>
            </div>
            <Button type="submit" className="w-full" disabled={busy}>
              {busy ? "Connecting…" : "Connect"}
            </Button>
          </form>
        )}

        {connection && formLink && address && (
          <>
            {!isSameGraph(connection.graph, graph) && (
              <div className="space-y-2 rounded-lg bg-muted p-3">
                <p>The form still uses the flow you connected, not the one on your screen.</p>
                <Button size="sm" disabled={busy} onClick={() => save({})}>
                  Use the flow on my screen
                </Button>
              </div>
            )}
            <div className="space-y-1.5">
              <Label htmlFor="form-link">Your contact form</Label>
              <div className="flex gap-2">
                <Input id="form-link" readOnly value={formLink} onFocus={(event) => event.target.select()} />
                <Button
                  variant="outline"
                  className="h-9"
                  onClick={() => void navigator.clipboard.writeText(formLink).then(() => setCopied(true), () => {})}
                >
                  <span aria-live="polite">{copied ? "Copied" : "Copy"}</span>
                </Button>
              </div>
              <a className="underline underline-offset-2" href={formLink} target="_blank" rel="noreferrer">
                Open it and send a test message
              </a>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="form-address">Already have a form? Send it here</Label>
              <Input id="form-address" readOnly value={address} onFocus={(event) => event.target.select()} />
              <p className="text-xs text-muted-foreground">
                Use this as the form&apos;s action, with fields called message, name and email.
              </p>
            </div>
            <Button variant="outline" size="sm" disabled={busy} onClick={disconnect}>
              Disconnect
            </Button>
          </>
        )}

        {error && (
          <p role="alert" className="text-destructive">
            {error}
          </p>
        )}
      </div>
    </dialog>
  );
}
