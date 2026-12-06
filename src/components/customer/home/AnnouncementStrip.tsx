"use client";

import { useEffect, useState } from "react";

export function AnnouncementStrip() {
  const [messages, setMessages] = useState<string[]>([]);
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/settings", { signal: controller.signal, cache: "no-store" })
      .then((response) => (response.ok ? response.json() : null))
      .then((data) => {
        if (Array.isArray(data?.settings?.announcements))
          setMessages(data.settings.announcements);
      })
      .catch(() => {});
    return () => controller.abort();
  }, []);

  useEffect(() => {
    if (messages.length < 2 || paused) return;
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    const timer = window.setInterval(() => {
      if (!motion.matches && !document.hidden)
        setIndex((previous) => (previous + 1) % messages.length);
    }, 5500);
    return () => window.clearInterval(timer);
  }, [messages.length, paused]);

  if (!messages.length) return null;
  return (
    <aside
      aria-label="Store announcements"
      className="flex items-center justify-center gap-2 bg-[#eaf0e2] px-4 text-center text-xs font-medium text-[#33452e]"
    >
      <span key={index} className="announcement-message py-1.5 break-words">
        {messages[index]}
      </span>
      {messages.length > 1 && (
        <div className="flex shrink-0">
          <button
            type="button"
            className="px-2 py-1.5"
            aria-label={paused ? "Resume announcements" : "Pause announcements"}
            onClick={() => setPaused(!paused)}
          >
            <svg aria-hidden="true" width="11" height="11" viewBox="0 0 12 12" fill="currentColor">
              <path d={paused ? "M3 1.5 10 6l-7 4.5z" : "M2.5 2h2v8h-2zM7.5 2h2v8h-2z"} />
            </svg>
          </button>
          <button
            type="button"
            className="px-2 py-1.5"
            aria-label="Next announcement"
            onClick={() => setIndex((index + 1) % messages.length)}
          >
            ›
          </button>
        </div>
      )}
    </aside>
  );
}
