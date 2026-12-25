"use client";

import React from "react";
import Image from "next/image";
import Link from "next/link";
import { GoogleIcon } from "./AuthIcons";

interface WelcomeGateProps {
  redirectParam?: string | null;
}

/**
 * WelcomeGate — Dedicated "Let's you in" entry card for Dearr auth flow.
 * Shows only real supported auth methods (Google OAuth + Email/Password).
 */
export function WelcomeGate({ redirectParam }: WelcomeGateProps) {
  const safeRedirect =
    redirectParam &&
    redirectParam.startsWith("/") &&
    !redirectParam.startsWith("//") &&
    !redirectParam.startsWith("/\\")
      ? redirectParam
      : null;

  const googleHref = safeRedirect
    ? `/api/auth/google?redirect=${encodeURIComponent(safeRedirect)}`
    : "/api/auth/google";

  const passwordHref = safeRedirect
    ? `/login?mode=password&redirect=${encodeURIComponent(safeRedirect)}`
    : "/login?mode=password";

  const signupHref = safeRedirect
    ? `/signup?redirect=${encodeURIComponent(safeRedirect)}`
    : "/signup";

  return (
    <div className="w-full flex flex-col items-center">
      {/* Framed Dearr 3D-print showcase visual */}
      <div className="relative mb-6 flex items-center justify-center">
        <div
          className="absolute inset-0 scale-110 rounded-full bg-gradient-to-br from-primary/30 via-canvas to-secondary/25 blur-lg pointer-events-none"
          aria-hidden="true"
        />
        <div className="relative w-36 h-36 sm:w-40 sm:h-40 rounded-full overflow-hidden border-4 border-surface shadow-[0_8px_24px_rgba(32,33,36,0.10)] ring-1 ring-primary/35 bg-[#1a1b1e]">
          <Image
            src="/product-samples/1.jpeg"
            alt="Dearr 3D Printed Radha Krishna gift"
            fill
            priority
            sizes="(max-width: 640px) 144px, 160px"
            className="object-cover object-[center_18%]"
          />
        </div>
        <span
          className="absolute -bottom-1.5 px-3 py-0.5 rounded-full bg-secondary text-neutral-900 text-[10px] font-bold tracking-wide uppercase shadow-xs"
        >
          Dearr Gifts
        </span>
      </div>

      {/* Heading */}
      <div className="text-center mb-7">
        <h1 className="font-display text-3xl sm:text-[34px] font-bold leading-tight text-neutral-900">
          Let&apos;s you in
        </h1>
        <p className="mt-1.5 text-sm text-neutral-500">
          Sign in to manage your orders, reviews, and wishlist
        </p>
      </div>

      {/* Real auth options only (Google OAuth + Password) */}
      <div className="w-full space-y-3.5">
        <a
          href={googleHref}
          id="gate-google-signin-btn"
          className="w-full h-12 rounded-xl border border-neutral-200 bg-surface hover:bg-neutral-100/80 active:scale-98 transition-all flex items-center justify-center gap-3 text-sm font-semibold text-neutral-900 focus-visible:outline-2 focus-visible:outline-primary"
        >
          <GoogleIcon size={18} />
          <span>Continue with Google</span>
        </a>

        {/* Divider */}
        <div className="relative py-2 flex items-center justify-center">
          <div className="w-full border-t border-neutral-200" />
          <span className="absolute px-3 bg-surface text-xs text-neutral-500 font-medium">
            or
          </span>
        </div>

        {/* Primary pill CTA: password sign-in */}
        <Link
          href={passwordHref}
          className="w-full h-12 rounded-full bg-primary hover:bg-[#91BC7A] active:scale-98 text-neutral-900 text-sm font-semibold tracking-wide transition-all shadow-[0_4px_14px_rgba(42,124,19,0.18)] flex items-center justify-center focus-visible:outline-2 focus-visible:outline-neutral-900"
        >
          Sign in with password
        </Link>
      </div>

      {/* Footer sign-up prompt */}
      <p className="text-center text-xs text-neutral-600 mt-7">
        Don&apos;t have an account?{" "}
        <Link
          href={signupHref}
          className="font-semibold text-neutral-900 hover:text-success transition-colors underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-primary rounded-sm"
        >
          Sign up
        </Link>
      </p>
    </div>
  );
}
