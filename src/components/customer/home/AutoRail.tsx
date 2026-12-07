"use client";

import { useEffect, useRef, type ReactNode, type RefObject } from "react";

export function useAutoRail(ref: RefObject<HTMLDivElement | null>, count: number) {
  useEffect(() => {
    const rail = ref.current;
    if (!rail || count < 2) return;
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    let resumeAt = 0;
    const pause = () => { resumeAt = Date.now() + 6500; };
    const timer = window.setInterval(() => {
      if (document.hidden || motion.matches || Date.now() < resumeAt ||
          rail.matches(":focus-within") ||
          (window.matchMedia("(hover: hover)").matches && rail.matches(":hover"))) return;
      const max = rail.scrollWidth - rail.clientWidth;
      const rect = rail.getBoundingClientRect();
      if (max < 2 || rect.bottom <= 0 || rect.top >= window.innerHeight) return;
      const first = rail.children[0].getBoundingClientRect();
      const second = rail.children[1].getBoundingClientRect();
      const step = second.left - first.left;
      rail.scrollTo({ left: rail.scrollLeft >= max - 2 ? 0 : Math.min(max, rail.scrollLeft + step), behavior: "smooth" });
    }, 5000);
    rail.addEventListener("pointerdown", pause);
    rail.addEventListener("wheel", pause, { passive: true });
    return () => {
      clearInterval(timer);
      rail.removeEventListener("pointerdown", pause);
      rail.removeEventListener("wheel", pause);
    };
  }, [ref, count]);
}

export function CategoryRail({ children, count }: { children: ReactNode; count: number }) {
  const ref = useRef<HTMLDivElement>(null);
  useAutoRail(ref, count);
  return <div ref={ref} className="grid auto-cols-[calc((100%_-_2rem)/5)] grid-flow-col gap-2 overflow-x-auto pb-1 sm:auto-cols-[6.5rem]">{children}</div>;
}
