"use client";

import React, { useState, useRef, useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useAuth } from "@/context/AuthContext";
import { MailIcon, GoogleIcon, SocialIcon } from "./AuthIcons";
import { CheckIcon } from "@/components/customer/Icons";
import { PasswordField } from "./PasswordField";

/** Maps Google OAuth callback error codes to user-friendly messages. */
const OAUTH_ERROR_MESSAGES: Record<string, string> = {
  google_denied: "Google sign-in was cancelled. You can try again or use your email and password.",
  google_error: "Google sign-in encountered an error. Please try again.",
  missing_code: "Google sign-in was incomplete. Please try again.",
  missing_state: "Security validation failed during Google sign-in. Please try again.",
  invalid_state: "Security validation failed during Google sign-in. Please try again.",
  token_error: "Could not verify your Google identity. Please try again.",
  email_not_verified: "Your Google account email is not verified. Please verify your email with Google and try again.",
  email_exists_use_password:
    "An account with this email already exists. Please sign in with your email and password, or use the Forgot Password link.",
  account_conflict: "A Google account conflict was detected. Please contact support.",
  account_suspended: "Your account has been suspended. Please contact support.",
  profile_error: "Could not create or load your account. Please try again or contact support.",
  oauth_config_error: "Google sign-in is temporarily unavailable. Please use email and password.",
  server_error: "An unexpected error occurred during Google sign-in. Please try again.",
};

interface FeedbackState {
  type: "error" | "success";
  message: string;
}

interface LoginFormProps {
  oauthError?: string | null;
  redirectParam?: string | null;
}

export function LoginForm({ oauthError, redirectParam }: LoginFormProps) {
  const router = useRouter();
  const { login } = useAuth();
  const redirectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (redirectTimerRef.current) {
        clearTimeout(redirectTimerRef.current);
      }
    };
  }, []);

  const safeRedirect =
    redirectParam &&
    redirectParam.startsWith("/") &&
    !redirectParam.startsWith("//") &&
    !redirectParam.startsWith("/\\")
      ? redirectParam
      : null;

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [rememberMe, setRememberMe] = useState(false);
  const [errors, setErrors] = useState<{ email?: string; password?: string }>({});
  const [isLoading, setIsLoading] = useState(false);
  const [feedback, setFeedback] = useState<FeedbackState | null>(
    oauthError
      ? {
          type: "error",
          message: OAUTH_ERROR_MESSAGES[oauthError] ?? "Google sign-in failed. Please try again.",
        }
      : null
  );

  const validate = () => {
    const nextErrors: { email?: string; password?: string } = {};

    if (!email.trim()) {
      nextErrors.email = "Please enter your email address";
    } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      nextErrors.email = "Please enter a valid email address";
    }

    if (!password) {
      nextErrors.password = "Please enter your password";
    }

    setErrors(nextErrors);
    return Object.keys(nextErrors).length === 0;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);

    if (!validate()) {
      return;
    }

    setIsLoading(true);

    try {
      const result = await login(email, password, rememberMe);

      if (!result.ok) {
        setFeedback({
          type: "error",
          message: result.error || "Invalid email or password.",
        });
      } else {
        setFeedback({
          type: "success",
          message: "Login successful! Redirecting...",
        });
        const destination = safeRedirect || "/account";

        if (redirectTimerRef.current) {
          clearTimeout(redirectTimerRef.current);
        }
        redirectTimerRef.current = setTimeout(() => {
          router.push(destination);
          if (!safeRedirect) {
            router.refresh();
          }
        }, 50);
      }
    } catch {
      setFeedback({
        type: "error",
        message: "Unable to reach the server. Please try again.",
      });
    } finally {
      setIsLoading(false);
    }
  };

  const googleHref = safeRedirect
    ? `/api/auth/google?redirect=${encodeURIComponent(safeRedirect)}`
    : "/api/auth/google";

  const signupHref = safeRedirect
    ? `/signup?redirect=${encodeURIComponent(safeRedirect)}`
    : "/signup";

  return (
    <div className="w-full">
      <form onSubmit={handleSubmit} noValidate className="space-y-4">
        {/* Feedback banner (distinct error vs success states) */}
        {feedback && (
          <div
            role={feedback.type === "error" ? "alert" : "status"}
            aria-live="polite"
            className={`p-3.5 rounded-xl border text-xs font-medium animate-in fade-in duration-200 ${
              feedback.type === "error"
                ? "bg-red-50 border-red-200 text-error"
                : "bg-primary/20 border-primary text-neutral-900"
            }`}
          >
            {feedback.message}
          </div>
        )}

        {/* Email Field */}
        <div className="space-y-1.5">
          <label
            htmlFor="login-email"
            className="block text-xs font-semibold text-neutral-900 tracking-wide"
          >
            Email
          </label>
          <div className="relative flex items-center w-full">
            <span className="absolute left-3.5 text-neutral-400 pointer-events-none flex items-center justify-center">
              <MailIcon size={18} />
            </span>
            <input
              id="login-email"
              name="email"
              type="email"
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
                if (errors.email) setErrors((prev) => ({ ...prev, email: undefined }));
              }}
              placeholder="name@example.com"
              autoComplete="email"
              inputMode="email"
              disabled={isLoading}
              aria-invalid={!!errors.email}
              aria-describedby={errors.email ? "email-error" : undefined}
              className={`w-full h-12 pl-10 pr-4 rounded-xl text-neutral-900 text-sm placeholder:text-neutral-400 border transition-all outline-none ${
                errors.email
                  ? "bg-red-50/50 border-error focus:bg-surface focus:ring-2 focus:ring-error/20"
                  : "bg-neutral-100/85 border-transparent hover:bg-neutral-100 focus:bg-surface focus:border-primary focus:ring-2 focus:ring-primary/25"
              } ${isLoading ? "bg-neutral-100 cursor-not-allowed text-neutral-400" : ""}`}
            />
          </div>
          {errors.email && (
            <p
              id="email-error"
              role="alert"
              aria-live="polite"
              className="text-xs font-medium text-error mt-1 animate-in fade-in duration-150"
            >
              {errors.email}
            </p>
          )}
        </div>

        {/* Password Field with Show/Hide Toggle */}
        <PasswordField
          id="login-password"
          name="password"
          value={password}
          onChange={(e) => {
            setPassword(e.target.value);
            if (errors.password) {
              setErrors((prev) => ({ ...prev, password: undefined }));
            }
          }}
          disabled={isLoading}
          error={errors.password}
          placeholder="••••••••"
        />

        {/* Remember me + Forgot Password row */}
        <div className="flex items-center justify-between gap-3 pt-0.5">
          <label
            htmlFor="login-remember"
            className="inline-flex items-center gap-2.5 text-xs font-medium text-neutral-700 cursor-pointer select-none min-h-9"
          >
            <span className="relative flex items-center justify-center w-5 h-5">
              <input
                id="login-remember"
                name="rememberMe"
                type="checkbox"
                checked={rememberMe}
                onChange={(e) => setRememberMe(e.target.checked)}
                disabled={isLoading}
                className="peer sr-only"
              />
              <span className="w-5 h-5 rounded-md border border-neutral-300 bg-neutral-100/80 transition-colors peer-checked:bg-primary peer-checked:border-primary peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-primary flex items-center justify-center text-neutral-900">
                {rememberMe && <CheckIcon size={12} strokeWidth={3} />}
              </span>
            </span>
            <span>
              Remember me{" "}
              <span className="text-neutral-500 font-normal">(30 days)</span>
            </span>
          </label>

          <Link
            href="/forgot-password"
            className="text-xs font-semibold text-neutral-700 hover:text-error transition-colors focus-visible:outline-2 focus-visible:outline-primary rounded-sm whitespace-nowrap"
          >
            Forgot password?
          </Link>
        </div>

        {/* Primary Login Pill Button */}
        <button
          type="submit"
          disabled={isLoading}
          className="w-full h-12 rounded-full bg-primary hover:bg-[#91BC7A] active:scale-98 text-neutral-900 text-sm font-semibold tracking-wide transition-all shadow-[0_4px_14px_rgba(42,124,19,0.18)] flex items-center justify-center gap-2 focus-visible:outline-2 focus-visible:outline-neutral-900 disabled:opacity-60 disabled:cursor-not-allowed cursor-pointer"
        >
          {isLoading ? (
            <>
              <svg
                className="animate-spin h-4 w-4 text-neutral-900"
                xmlns="http://www.w3.org/2000/svg"
                fill="none"
                viewBox="0 0 24 24"
                aria-hidden="true"
              >
                <circle
                  className="opacity-25"
                  cx="12"
                  cy="12"
                  r="10"
                  stroke="currentColor"
                  strokeWidth="4"
                />
                <path
                  className="opacity-75"
                  fill="currentColor"
                  d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"
                />
              </svg>
              <span>Signing in...</span>
            </>
          ) : (
            <span>Sign in</span>
          )}
        </button>

        {/* Divider */}
        <div className="relative py-2 flex items-center justify-center">
          <div className="w-full border-t border-neutral-200" />
          <span className="absolute px-3 bg-surface text-xs text-neutral-500 font-medium">
            or continue with
          </span>
        </div>

        {/* Google OAuth Button — real server-side OAuth flow */}
        <a
          href={googleHref}
          id="google-signin-btn"
          aria-label="Continue with Google"
          className={`w-full h-12 rounded-xl border border-neutral-200 bg-surface hover:bg-neutral-100/80 active:scale-98 transition-all flex items-center justify-center gap-3 text-sm font-semibold text-neutral-900 focus-visible:outline-2 focus-visible:outline-primary ${isLoading ? "pointer-events-none opacity-60" : ""}`}
        >
          <GoogleIcon size={18} />
          <span>Continue with Google</span>
        </a>

        {/* Sign up prompt */}
        <p className="text-center text-xs text-neutral-600 pt-2">
          Don&apos;t have an account?{" "}
          <Link
            href={signupHref}
            className="font-semibold text-neutral-900 hover:text-success transition-colors underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-primary rounded-sm"
          >
            Sign up
          </Link>
        </p>

        {/* Instagram link (required by scripts/verify-11-features.mjs) */}
        <div className="pt-2 flex items-center justify-center">
          <a
            href="https://www.instagram.com/dearr.in_?utm_source=ig_web_button_share_sheet&stkn=ZDNlZDc0MzIxNw=="
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[11px] font-medium text-neutral-500 hover:text-neutral-900 hover:bg-neutral-100 transition-colors focus-visible:outline-2 focus-visible:outline-primary"
            aria-label="Follow Dearr on Instagram (opens in new tab)"
          >
            <SocialIcon name="instagram" size={14} />
            <span>Follow @dearr.in_</span>
          </a>
        </div>
      </form>
    </div>
  );
}
