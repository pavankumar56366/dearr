"use client";

import { useState, type FormEvent } from "react";

export default function ContactPage() {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = event.currentTarget;
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch("/api/contact", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify(Object.fromEntries(new FormData(form))),
      });
      const result = await response.json();
      if (!response.ok || !result.ok) throw new Error(result.error || "Please try again.");
      form.reset();
      setMessage("Your message has been sent to Dearr.");
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "Unable to send your message.");
    } finally {
      setBusy(false);
    }
  }
  const field = "mt-1 block w-full rounded-xl border border-neutral-300 bg-surface px-4 py-3 focus-visible:outline-2 focus-visible:outline-primary";
  return (
    <main className="mx-auto w-full max-w-2xl px-4 py-10 sm:px-8">
      <h1 className="font-display text-4xl text-neutral-900">Contact</h1>
      <form onSubmit={submit} className="mt-8 space-y-4">
        <label className="block">Name<input className={field} name="name" autoComplete="name" maxLength={100} /></label>
        <label className="block">Email *<input className={field} type="email" name="email" autoComplete="email" maxLength={254} required /></label>
        <label className="block">Phone number<input className={field} type="tel" name="phone" autoComplete="tel" maxLength={32} /></label>
        <label className="block">Comment *<textarea className={field} name="comment" rows={5} maxLength={3000} required /></label>
        <button className="btn-base btn-primary min-h-11 px-8" disabled={busy}>{busy ? "Sending…" : "Send"}</button>
        <p role="status">{message}</p>
      </form>
    </main>
  );
}
