"use client";

import React from "react";
import Image from "next/image";
import Link from "next/link";
import { ArrowLeftIcon } from "@/components/customer/Icons";

interface AuthShellProps {
  title?: string;
  subtitle?: string;
  backHref?: string;
  backLabel?: string;
  centerHeading?: boolean;
  maxWidthClass?: string;
  children: React.ReactNode;
}

/**
 * AuthShell — Clean centered-card authentication layout in Dearr brand colors.
 * Mobile: full-height clean cream/surface flow with generous touch spacing.
 * Desktop: focused centered card over warm #F4F1E8 canvas with subtle brand wash.
 */
export function AuthShell({
  title,
  subtitle,
  backHref = "/",
  backLabel = "Go back",
  centerHeading = false,
  maxWidthClass = "max-w-[440px]",
  children,
}: AuthShellProps) {
  return (
    <div className="relative w-full flex-1 flex flex-col items-center justify-center min-h-[100dvh] bg-[#F4F1E8] px-4 py-5 sm:px-6 sm:py-8 overflow-x-clip">
      {/* Subtle Dearr brand ambient accents */}
      <div
        className="pointer-events-none fixed inset-0 overflow-hidden"
        aria-hidden="true"
      >
        <div className="absolute -top-28 -left-24 w-72 h-72 sm:w-96 sm:h-96 rounded-full bg-primary/18 blur-3xl" />
        <div className="absolute -bottom-28 -right-24 w-72 h-72 sm:w-96 sm:h-96 rounded-full bg-secondary/14 blur-3xl" />
      </div>

      <div className={`relative z-10 w-full ${maxWidthClass} animate-in fade-in slide-in-from-bottom-2 duration-300`}>
        <div className="w-full bg-surface rounded-[28px] shadow-[0_12px_40px_rgba(32,33,36,0.08)] border border-neutral-200/80 px-5 py-5 sm:px-8 sm:py-7">
          {/* Top bar: Back arrow, Dearr logo, locale pill */}
          <div className="flex items-center justify-between gap-3 mb-5">
            <Link
              href={backHref}
              aria-label={backLabel}
              className="inline-flex items-center justify-center w-10 h-10 -ml-1.5 rounded-full text-neutral-900 bg-neutral-100/70 hover:bg-neutral-200/70 active:scale-95 transition-all focus-visible:outline-2 focus-visible:outline-primary shrink-0"
            >
              <ArrowLeftIcon size={18} />
            </Link>

            <Link
              href="/"
              aria-label="Dearr Home"
              className="focus-visible:outline-2 focus-visible:outline-primary rounded-lg"
            >
              <Image
                src="/brand/dearr-logo.png"
                alt="Dearr - Love Collects. We Deliver."
                width={118}
                height={34}
                priority
                className="h-7 w-auto object-contain"
                style={{ width: "auto" }}
              />
            </Link>

            <span className="text-[11px] font-semibold text-neutral-500 border border-neutral-200 rounded-full px-2.5 py-1 whitespace-nowrap shrink-0">
              IN &bull; EN
            </span>
          </div>

          {/* Optional Heading */}
          {(title || subtitle) && (
            <div className={`mb-5 ${centerHeading ? "text-center" : ""}`}>
              {title && (
                <h1 className="font-display text-[28px] sm:text-[32px] font-bold leading-tight text-neutral-900 text-balance">
                  {title}
                </h1>
              )}
              {subtitle && (
                <p className="mt-1.5 text-sm text-neutral-500 leading-relaxed">
                  {subtitle}
                </p>
              )}
            </div>
          )}

          {children}
        </div>
      </div>
    </div>
  );
}
