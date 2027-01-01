"use client";

import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { sendJson } from "@/lib/fetch-json";

export function ContactForm({ id, alreadySent }: { id: string; alreadySent: boolean }) {
  const [sent, setSent] = useState(alreadySent);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function send(form: HTMLFormElement) {
    setError(null);
    setSending(true);
    try {
      await sendJson("POST", `/api/forms/${id}`, Object.fromEntries(new FormData(form)));
      setSent(true);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Your message could not be sent. Please try again.");
    } finally {
      setSending(false);
    }
  }

  if (sent) {
    return (
      <div className="space-y-4" role="status">
        <h1 className="text-xl font-medium">Thank you. Your message is on its way.</h1>
        <Button variant="outline" onClick={() => setSent(false)}>
          Send another message
        </Button>
      </div>
    );
  }

  return (
    <form
      className="space-y-4"
      onSubmit={(event) => {
        event.preventDefault();
        void send(event.currentTarget);
      }}
    >
      <h1 className="text-xl font-medium">Send us a message</h1>
      <div className="space-y-1.5">
        <Label htmlFor="name">Name</Label>
        <Input id="name" name="name" autoComplete="name" maxLength={100} required />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="email">Email</Label>
        <Input id="email" name="email" type="email" autoComplete="email" maxLength={200} required />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="message">Message</Label>
        <Textarea id="message" name="message" rows={5} maxLength={2000} required />
      </div>
      <Button type="submit" className="w-full" disabled={sending}>
        {sending ? "Sending…" : "Send"}
      </Button>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <p className="text-xs text-muted-foreground">
        An AI provider reads your message to choose who should answer it. Leave out passwords and card numbers.
      </p>
    </form>
  );
}
