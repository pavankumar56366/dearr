"use client";

import React, { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { CheckIcon, CloseIcon, ShareIcon } from "@/components/customer/Icons";
import { buildProductShareDescription, getCanonicalProductUrl } from "@/lib/site";

export interface ShareProductButtonProps {
  productName: string;
  productSlug: string;
  description?: string | null;
  variant?: "card-icon" | "inline-icon" | "action";
  className?: string;
}

interface MenuCoords {
  top: number;
  left: number;
  isMobileSheet: boolean;
}

async function copyTextToClipboard(text: string): Promise<boolean> {
  if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fallback below
    }
  }

  if (typeof document !== "undefined") {
    try {
      const textarea = document.createElement("textarea");
      textarea.value = text;
      textarea.setAttribute("readonly", "");
      textarea.style.position = "fixed";
      textarea.style.top = "-9999px";
      textarea.style.left = "-9999px";
      document.body.appendChild(textarea);
      textarea.select();
      const copied = document.execCommand("copy");
      document.body.removeChild(textarea);
      return copied;
    } catch {
      return false;
    }
  }
  return false;
}

/**
 * Minimalist, accessible Share Product trigger supporting native Web Share API
 * on capable devices and a crisp portal fallback menu (WhatsApp, Telegram, Facebook, Copy Link).
 */
export default function ShareProductButton({
  productName,
  productSlug,
  description,
  variant = "card-icon",
  className = "",
}: ShareProductButtonProps) {
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const menuId = useId();
  const [menuOpen, setMenuOpen] = useState(false);
  const [menuCoords, setMenuCoords] = useState<MenuCoords>({
    top: 0,
    left: 0,
    isMobileSheet: false,
  });
  const [copiedToast, setCopiedToast] = useState(false);
  const toastTimerRef = useRef<number | null>(null);

  const canonicalUrl = getCanonicalProductUrl(productSlug);
  const shareTitle = `${productName} — Dearr`;
  const shareText = buildProductShareDescription(description, 140);

  const stopLinkEvent = (e: React.SyntheticEvent) => {
    e.preventDefault();
    e.stopPropagation();
  };

  const computeCoordsForElement = (triggerEl: HTMLButtonElement | null): MenuCoords => {
    if (typeof window === "undefined") {
      return { top: 0, left: 0, isMobileSheet: false };
    }
    const isMobileSheet = window.innerWidth < 640;
    if (isMobileSheet || !triggerEl) {
      return { top: 0, left: 0, isMobileSheet: true };
    }

    const rect = triggerEl.getBoundingClientRect();
    const menuWidth = 216;
    const menuHeight = 236;
    const margin = 12;

    let left = rect.right - menuWidth;
    if (left < margin) {
      left = Math.min(rect.left, window.innerWidth - menuWidth - margin);
    }
    if (left + menuWidth > window.innerWidth - margin) {
      left = window.innerWidth - menuWidth - margin;
    }

    let top = rect.bottom + 8;
    if (top + menuHeight > window.innerHeight - margin) {
      top = Math.max(margin, rect.top - menuHeight - 8);
    }

    return { top, left, isMobileSheet: false };
  };

  const computeAndOpenMenu = () => {
    if (typeof window === "undefined") return;
    setMenuCoords(computeCoordsForElement(triggerRef.current));
    setMenuOpen(true);
  };

  useEffect(() => {
    if (!menuOpen) return;

    const handleOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (triggerRef.current?.contains(target) || menuRef.current?.contains(target)) {
        return;
      }
      setMenuOpen(false);
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setMenuOpen(false);
        triggerRef.current?.focus();
      }
    };

    const handleViewportChange = () => {
      if (!triggerRef.current || typeof window === "undefined") return;
      const rect = triggerRef.current.getBoundingClientRect();
      if (window.innerWidth >= 640 && (rect.bottom < 0 || rect.top > window.innerHeight)) {
        setMenuOpen(false);
        return;
      }
      setMenuCoords(computeCoordsForElement(triggerRef.current));
    };

    document.addEventListener("mousedown", handleOutside);
    document.addEventListener("keydown", handleKeyDown);
    window.addEventListener("scroll", handleViewportChange, { passive: true });
    window.addEventListener("resize", handleViewportChange);

    return () => {
      document.removeEventListener("mousedown", handleOutside);
      document.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("scroll", handleViewportChange);
      window.removeEventListener("resize", handleViewportChange);
    };
  }, [menuOpen]);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  const triggerCopiedToast = () => {
    setCopiedToast(true);
    if (toastTimerRef.current) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setCopiedToast(false);
    }, 2800);
  };

  const handleShareClick = async (e: React.MouseEvent<HTMLButtonElement>) => {
    stopLinkEvent(e);

    if (menuOpen) {
      setMenuOpen(false);
      return;
    }

    const sharePayload = {
      title: shareTitle,
      text: shareText,
      url: canonicalUrl,
    };

    if (typeof navigator !== "undefined" && typeof navigator.share === "function") {
      try {
        if (!navigator.canShare || navigator.canShare(sharePayload)) {
          await navigator.share(sharePayload);
          return;
        }
      } catch (err: unknown) {
        if (err instanceof Error && err.name === "AbortError") {
          return;
        }
        // Native share unavailable/blocked on this context: fall back seamlessly to Share Menu
      }
    }

    computeAndOpenMenu();
  };

  const handleCopyLink = async (e: React.MouseEvent<HTMLButtonElement>) => {
    stopLinkEvent(e);
    const copied = await copyTextToClipboard(canonicalUrl);
    setMenuOpen(false);
    if (copied) {
      triggerCopiedToast();
    }
  };

  const encodedUrl = encodeURIComponent(canonicalUrl);
  const encodedWhatsappText = encodeURIComponent(`${shareTitle} — ${shareText}\n${canonicalUrl}`);
  const encodedTelegramText = encodeURIComponent(`${shareTitle} — ${shareText}`);

  const buttonClasses =
    variant === "action"
      ? "w-12 h-12 rounded-xl flex items-center justify-center shrink-0 transition-all duration-200 hover:scale-105 active:scale-95 focus:outline-none focus:ring-2 focus:ring-primary cursor-pointer"
      : variant === "inline-icon"
      ? "w-8 h-8 rounded-full flex items-center justify-center shrink-0 transition-all duration-200 hover:scale-110 active:scale-95 focus:outline-none focus:ring-2 focus:ring-primary cursor-pointer"
      : "w-8 h-8 rounded-full flex items-center justify-center transition-all duration-200 hover:scale-110 active:scale-95 focus:outline-none focus:ring-2 focus:ring-primary shadow-sm cursor-pointer";

  const buttonStyle: React.CSSProperties =
    variant === "action"
      ? {
          background: "var(--color-surface)",
          border: "1px solid var(--color-neutral-300)",
          color: "var(--color-neutral-700)",
        }
      : variant === "inline-icon"
      ? {
          background: "var(--color-surface)",
          border: "1px solid var(--color-neutral-200)",
          color: "var(--color-neutral-600)",
        }
      : {
          background: "rgba(255,255,255,0.92)",
          backdropFilter: "blur(4px)",
          color: "var(--color-neutral-600)",
        };

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        onClick={handleShareClick}
        onMouseDown={(e) => e.stopPropagation()}
        onPointerDown={(e) => e.stopPropagation()}
        aria-label={`Share ${productName}`}
        aria-expanded={menuOpen}
        aria-controls={menuOpen ? menuId : undefined}
        aria-haspopup="menu"
        title={`Share ${productName}`}
        className={`${buttonClasses} ${className}`.trim()}
        style={buttonStyle}
        data-share-product={productSlug}
      >
        <ShareIcon size={variant === "action" ? 19 : 15} />
      </button>

      {menuOpen &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            onClick={(e) => {
              stopLinkEvent(e);
              setMenuOpen(false);
            }}
            onMouseDown={(e) => e.stopPropagation()}
            className="fixed inset-0 z-[90]"
          >
            {menuCoords.isMobileSheet && (
              <div
                className="fixed inset-0 bg-neutral-900/35 backdrop-blur-[1px]"
                onClick={() => setMenuOpen(false)}
                aria-hidden="true"
              />
            )}

            <div
              ref={menuRef}
              id={menuId}
              role="menu"
              aria-label={`Share ${productName}`}
              onClick={stopLinkEvent}
              className={
                menuCoords.isMobileSheet
                  ? "fixed inset-x-3 bottom-[calc(5.25rem+env(safe-area-inset-bottom,0px))] rounded-2xl border border-neutral-200 bg-surface p-3 shadow-modal animate-in fade-in slide-in-from-bottom-3 duration-150"
                  : "fixed w-[216px] rounded-2xl border border-neutral-200 bg-surface p-2 shadow-modal animate-in fade-in duration-150"
              }
              style={
                menuCoords.isMobileSheet
                  ? undefined
                  : { top: `${menuCoords.top}px`, left: `${menuCoords.left}px` }
              }
            >
              <div className="flex items-center justify-between px-2.5 py-1.5 border-b border-neutral-100 mb-1">
                <span className="text-[11px] font-bold uppercase tracking-wider text-neutral-500 truncate">
                  Share Product
                </span>
                <button
                  type="button"
                  onClick={(e) => {
                    stopLinkEvent(e);
                    setMenuOpen(false);
                  }}
                  aria-label="Close share menu"
                  className="p-1 rounded-full text-neutral-400 hover:text-neutral-700 hover:bg-neutral-100 cursor-pointer"
                >
                  <CloseIcon size={13} />
                </button>
              </div>

              <div className="flex flex-col gap-0.5">
                <a
                  role="menuitem"
                  href={`https://wa.me/?text=${encodedWhatsappText}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={(e) => {
                    e.stopPropagation();
                    setMenuOpen(false);
                  }}
                  className="flex min-h-[40px] items-center gap-2.5 rounded-xl px-2.5 py-2 text-xs font-semibold text-neutral-800 hover:bg-neutral-100 transition-colors"
                >
                  <span className="w-6 h-6 rounded-full bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0">
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <path d="M3 21l1.65-3.8a9 9 0 1 1 3.4 2.9L3 21" />
                    </svg>
                  </span>
                  <span>WhatsApp</span>
                </a>

                <a
                  role="menuitem"
                  href={`https://t.me/share/url?url=${encodedUrl}&text=${encodedTelegramText}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={(e) => {
                    e.stopPropagation();
                    setMenuOpen(false);
                  }}
                  className="flex min-h-[40px] items-center gap-2.5 rounded-xl px-2.5 py-2 text-xs font-semibold text-neutral-800 hover:bg-neutral-100 transition-colors"
                >
                  <span className="w-6 h-6 rounded-full bg-sky-50 text-sky-700 flex items-center justify-center shrink-0">
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <path d="m22 2-7 20-4-9-9-4Z" />
                      <path d="M22 2 11 13" />
                    </svg>
                  </span>
                  <span>Telegram</span>
                </a>

                <a
                  role="menuitem"
                  href={`https://www.facebook.com/sharer/sharer.php?u=${encodedUrl}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={(e) => {
                    e.stopPropagation();
                    setMenuOpen(false);
                  }}
                  className="flex min-h-[40px] items-center gap-2.5 rounded-xl px-2.5 py-2 text-xs font-semibold text-neutral-800 hover:bg-neutral-100 transition-colors"
                >
                  <span className="w-6 h-6 rounded-full bg-blue-50 text-blue-700 flex items-center justify-center shrink-0">
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <path d="M18 2h-3a5 5 0 0 0-5 5v3H7v4h3v8h4v-8h3l1-4h-4V7a1 1 0 0 1 1-1h3z" />
                    </svg>
                  </span>
                  <span>Facebook</span>
                </a>

                <button
                  role="menuitem"
                  type="button"
                  onClick={handleCopyLink}
                  className="flex min-h-[40px] w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-xs font-semibold text-neutral-800 hover:bg-neutral-100 transition-colors text-left cursor-pointer"
                >
                  <span className="w-6 h-6 rounded-full bg-neutral-100 text-neutral-700 flex items-center justify-center shrink-0">
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <rect width="14" height="14" x="8" y="8" rx="2" ry="2" />
                      <path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2" />
                    </svg>
                  </span>
                  <span>Copy Link</span>
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}

      {copiedToast &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            role="status"
            aria-live="polite"
            className="fixed bottom-[calc(6rem+env(safe-area-inset-bottom,0px))] left-1/2 -translate-x-1/2 z-[100] flex items-center gap-2 px-4 py-2.5 rounded-full shadow-lg text-xs font-semibold animate-in fade-in slide-in-from-bottom-3 duration-200"
            style={{
              background: "var(--color-neutral-900)",
              color: "#FFFFFF",
              maxWidth: "90vw",
            }}
          >
            <span className="w-4 h-4 rounded-full bg-primary text-neutral-900 flex items-center justify-center shrink-0">
              <CheckIcon size={11} className="stroke-[3]" />
            </span>
            <span>Link copied successfully.</span>
          </div>,
          document.body
        )}
    </>
  );
}
