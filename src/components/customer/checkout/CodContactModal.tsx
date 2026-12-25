"use client";

import React, { useEffect, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { CloseIcon, PhoneIcon, CheckIcon } from "@/components/customer/Icons";

const COD_PHONE_DISPLAY = "+91 93912 63354";
const COD_PHONE_RAW = "9391263354";
const COD_PHONE_E164 = "+919391263354";
const INSTAGRAM_URL =
  "https://www.instagram.com/dearr.in_?utm_source=ig_web_button_share_sheet&stkn=ZDNlZDc0MzIxNw==";

interface CodContactModalProps {
  isOpen: boolean;
  onClose: () => void;
  totalAmount?: number;
  itemNames?: string[];
}

const emptySubscribe = () => () => {};

export default function CodContactModal({
  isOpen,
  onClose,
  totalAmount,
  itemNames = [],
}: CodContactModalProps) {
  const isClient = useSyncExternalStore(emptySubscribe, () => true, () => false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [isOpen, onClose]);

  if (!isClient || !isOpen) return null;

  const summaryParts: string[] = [];
  if (itemNames.length > 0) {
    summaryParts.push(`Items: ${itemNames.slice(0, 3).join(", ")}${itemNames.length > 3 ? ` (+${itemNames.length - 3} more)` : ""}`);
  }
  if (typeof totalAmount === "number" && totalAmount > 0) {
    summaryParts.push(`Total: ₹${totalAmount.toLocaleString("en-IN")}`);
  }
  const whatsappText = encodeURIComponent(
    `Hi Dearr! I would like to request Cash on Delivery for my order.${summaryParts.length > 0 ? `\n${summaryParts.join(" | ")}` : ""}`
  );
  const whatsappUrl = `https://wa.me/91${COD_PHONE_RAW}?text=${whatsappText}`;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(COD_PHONE_DISPLAY);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard API unavailable in restricted contexts
    }
  };

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="cod-contact-modal-title"
      className="fixed inset-0 z-[70] flex items-end sm:items-center justify-center sm:p-4"
    >
      {/* Backdrop */}
      <button
        type="button"
        aria-label="Close Cash on Delivery contact details"
        onClick={onClose}
        className="fixed inset-0 bg-neutral-900/50 backdrop-blur-xs animate-fade-in"
      />

      {/* Modal / Mobile Bottom Sheet */}
      <div className="relative z-10 w-full max-w-md rounded-t-[24px] sm:rounded-2xl bg-surface border border-neutral-200 shadow-modal px-5 pt-3 pb-[calc(1.5rem+env(safe-area-inset-bottom,0px))] sm:p-6 animate-slide-up space-y-5">
        <div
          aria-hidden="true"
          className="mx-auto h-1 w-10 rounded-full bg-neutral-300 sm:hidden"
        />

        <div className="flex items-start justify-between gap-3">
          <div>
            <h2
              id="cod-contact-modal-title"
              className="text-lg font-bold text-neutral-900"
            >
              Want Cash on Delivery?
            </h2>
            <p className="mt-1 text-xs sm:text-sm text-neutral-600 leading-relaxed">
              We&apos;re happy to help! Reach out directly on phone, WhatsApp, or Instagram to confirm your Cash on Delivery order offline with our team.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-neutral-100 text-neutral-700 hover:bg-neutral-200 transition-colors cursor-pointer"
          >
            <CloseIcon size={18} />
          </button>
        </div>

        {/* Contact Options */}
        <div className="space-y-3">
          {/* Phone Number Card */}
          <div className="rounded-xl border border-neutral-200 bg-neutral-50 p-3.5 flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primary/25 text-neutral-900">
                <PhoneIcon size={18} />
              </span>
              <div className="min-w-0">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-neutral-500">
                  Call / WhatsApp
                </p>
                <a
                  href={`tel:${COD_PHONE_E164}`}
                  className="text-base font-bold text-neutral-900 hover:underline tabular-nums whitespace-nowrap"
                >
                  {COD_PHONE_DISPLAY}
                </a>
              </div>
            </div>
            <button
              type="button"
              onClick={handleCopy}
              className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg border border-neutral-300 bg-white px-3 text-xs font-semibold text-neutral-800 hover:bg-neutral-100 transition-colors cursor-pointer"
            >
              {copied ? (
                <>
                  <CheckIcon size={14} className="text-success" />
                  <span>Copied</span>
                </>
              ) : (
                <span>Copy</span>
              )}
            </button>
          </div>

          {/* Direct Action Links */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <a
              href={`tel:${COD_PHONE_E164}`}
              className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-primary hover:bg-[#91BC7A] text-neutral-900 text-xs sm:text-sm font-bold transition-colors"
            >
              <PhoneIcon size={16} />
              <span>Call Now</span>
            </a>
            <a
              href={whatsappUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex h-11 items-center justify-center gap-2 rounded-xl border border-emerald-300 bg-emerald-50 hover:bg-emerald-100 text-emerald-900 text-xs sm:text-sm font-bold transition-colors"
            >
              <span>WhatsApp Us</span>
            </a>
          </div>

          {/* Instagram Link */}
          <a
            href={INSTAGRAM_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center justify-between gap-3 rounded-xl border border-neutral-200 bg-white p-3.5 hover:bg-neutral-50 transition-colors group"
          >
            <div className="flex items-center gap-3 min-w-0">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-pink-50 text-pink-600">
                <svg
                  width="18"
                  height="18"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <rect width="20" height="20" x="2" y="2" rx="5" ry="5" />
                  <path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z" />
                  <line x1="17.5" x2="17.51" y1="6.5" y2="6.5" />
                </svg>
              </span>
              <div className="min-w-0">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-neutral-500">
                  Instagram DM
                </p>
                <p className="text-sm font-bold text-neutral-900 truncate">
                  @dearr.in_
                </p>
              </div>
            </div>
            <span className="text-xs font-semibold text-neutral-600 group-hover:text-neutral-900 shrink-0">
              Message →
            </span>
          </a>
        </div>

        <p className="rounded-lg bg-amber-50/70 border border-amber-200/80 px-3 py-2 text-[11px] text-amber-900 leading-relaxed">
          Note: Orders placed directly through online payment above are confirmed automatically on the website. Cash on Delivery orders are noted separately by our team after you contact us.
        </p>

        <button
          type="button"
          onClick={onClose}
          className="w-full h-10 rounded-xl border border-neutral-300 text-xs font-semibold text-neutral-700 hover:bg-neutral-50 transition-colors cursor-pointer"
        >
          Close
        </button>
      </div>
    </div>,
    document.body
  );
}
