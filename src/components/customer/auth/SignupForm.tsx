"use client";

import React, { useState, useRef, useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useAuth } from "@/context/AuthContext";
import { GoogleIcon, MailIcon, PhoneIcon, SocialIcon } from "./AuthIcons";
import { UserIcon, CheckIcon } from "@/components/customer/Icons";
import { PasswordField } from "./PasswordField";

interface SignupErrors {
  fullName?: string;
  email?: string;
  phone?: string;
  password?: string;
  confirmPassword?: string;
}

interface FeedbackState {
  type: "error" | "success";
  message: string;
}

interface SignupFormProps {
  redirectParam?: string | null;
}

export function SignupForm({ redirectParam }: SignupFormProps) {
  const router = useRouter();
  const { signup } = useAuth();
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

  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [rememberMe, setRememberMe] = useState(false);
  const [errors, setErrors] = useState<SignupErrors>({});
  const [isLoading, setIsLoading] = useState(false);
  const [feedback, setFeedback] = useState<FeedbackState | null>(null);

  const validate = (): boolean => {
    const nextErrors: SignupErrors = {};

    if (!fullName.trim()) {
      nextErrors.fullName = "Please enter your full name";
    } else if (fullName.trim().length < 2) {
      nextErrors.fullName = "Full name must be at least 2 characters";
    }

    if (!email.trim()) {
      nextErrors.email = "Please enter your email address";
    } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      nextErrors.email = "Please enter a valid email address";
    }

    if (!phone.trim()) {
      nextErrors.phone = "Please enter your mobile number";
    } else if (!/^[6-9]\d{9}$/.test(phone.trim().replace(/\D/g, ""))) {
      nextErrors.phone = "Please enter a valid 10-digit mobile number (e.g. 9876543210)";
    }

    if (!password) {
      nextErrors.password = "Please enter a password";
    } else if (password.length < 8) {
      nextErrors.password = "Password must be at least 8 characters";
    }

    if (!confirmPassword) {
      nextErrors.confirmPassword = "Please confirm your password";
    } else if (confirmPassword !== password) {
      nextErrors.confirmPassword = "Passwords do not match";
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
      const result = await signup({
        name: fullName,
        email,
        phone,
        password,
        rememberMe,
      });

      if (!result.ok) {
        const errorMsg = result.error || "Registration failed. Please check your details.";
        setFeedback({ type: "error", message: errorMsg });
        if (errorMsg.toLowerCase().includes("email")) {
          setErrors((prev) => ({ ...prev, email: errorMsg }));
        }
      } else {
        setFeedback({
          type: "success",
          message: "Account created successfully! Redirecting...",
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

  const loginHref = safeRedirect
    ? `/login?mode=password&redirect=${encodeURIComponent(safeRedirect)}`
    : "/login?mode=password";

  const fieldClass = (hasError: boolean) =>
    `w-full h-12 rounded-xl text-neutral-900 text-sm placeholder:text-neutral-400 border transition-all outline-none ${
      hasError
        ? "bg-red-50/50 border-error focus:bg-surface focus:ring-2 focus:ring-error/20"
        : "bg-neutral-100/85 border-transparent hover:bg-neutral-100 focus:bg-surface focus:border-primary focus:ring-2 focus:ring-primary/25"
    } ${isLoading ? "bg-neutral-100 cursor-not-allowed text-neutral-400" : ""}`;

  return (
    <div className="w-full">
      <form onSubmit={handleSubmit} noValidate className="space-y-3.5">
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

        {/* Full Name */}
        <div className="space-y-1.5">
          <label
            htmlFor="signup-name"
            className="block text-xs font-semibold text-neutral-900 tracking-wide"
          >
            Full Name
          </label>
          <div className="relative flex items-center w-full">
            <span className="absolute left-3.5 text-neutral-400 pointer-events-none flex items-center justify-center">
              <UserIcon size={18} />
            </span>
            <input
              id="signup-name"
              name="fullName"
              type="text"
              value={fullName}
              onChange={(e) => {
                setFullName(e.target.value);
                if (errors.fullName) setErrors((prev) => ({ ...prev, fullName: undefined }));
              }}
              placeholder="e.g. Priya Sharma"
              autoComplete="name"
              disabled={isLoading}
              aria-invalid={!!errors.fullName}
              aria-describedby={errors.fullName ? "name-error" : undefined}
              className={`${fieldClass(!!errors.fullName)} pl-10 pr-4`}
            />
          </div>
          {errors.fullName && (
            <p
              id="name-error"
              role="alert"
              aria-live="polite"
              className="text-xs font-medium text-error mt-1 animate-in fade-in duration-150"
            >
              {errors.fullName}
            </p>
          )}
        </div>

        {/* Email Field */}
        <div className="space-y-1.5">
          <label
            htmlFor="signup-email"
            className="block text-xs font-semibold text-neutral-900 tracking-wide"
          >
            Email Address
          </label>
          <div className="relative flex items-center w-full">
            <span className="absolute left-3.5 text-neutral-400 pointer-events-none flex items-center justify-center">
              <MailIcon size={18} />
            </span>
            <input
              id="signup-email"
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
              aria-describedby={errors.email ? "signup-email-error" : undefined}
              className={`${fieldClass(!!errors.email)} pl-10 pr-4`}
            />
          </div>
          {errors.email && (
            <p
              id="signup-email-error"
              role="alert"
              aria-live="polite"
              className="text-xs font-medium text-error mt-1 animate-in fade-in duration-150"
            >
              {errors.email}
            </p>
          )}
        </div>

        {/* Phone Field */}
        <div className="space-y-1.5">
          <label
            htmlFor="signup-phone"
            className="block text-xs font-semibold text-neutral-900 tracking-wide"
          >
            Mobile Number
          </label>
          <div className="relative flex items-center w-full">
            <span className="absolute left-3.5 text-neutral-400 pointer-events-none flex items-center justify-center">
              <PhoneIcon size={18} />
            </span>
            <span className="absolute left-10 text-xs font-bold text-neutral-500 select-none">
              +91
            </span>
            <input
              id="signup-phone"
              name="phone"
              type="tel"
              inputMode="numeric"
              maxLength={10}
              value={phone}
              onChange={(e) => {
                setPhone(e.target.value.replace(/\D/g, ""));
                if (errors.phone) setErrors((prev) => ({ ...prev, phone: undefined }));
              }}
              placeholder="9876543210"
              autoComplete="tel-national"
              disabled={isLoading}
              aria-invalid={!!errors.phone}
              aria-describedby={errors.phone ? "signup-phone-error" : undefined}
              className={`${fieldClass(!!errors.phone)} pl-18 pr-4`}
            />
          </div>
          {errors.phone && (
            <p
              id="signup-phone-error"
              role="alert"
              aria-live="polite"
              className="text-xs font-medium text-error mt-1 animate-in fade-in duration-150"
            >
              {errors.phone}
            </p>
          )}
        </div>

        {/* Password & Confirm Password (side-by-side on tablet/desktop) */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <PasswordField
            id="signup-password"
            name="password"
            label="Password"
            value={password}
            onChange={(e) => {
              setPassword(e.target.value);
              if (errors.password) setErrors((prev) => ({ ...prev, password: undefined }));
            }}
            disabled={isLoading}
            error={errors.password}
            placeholder="Min. 8 chars"
            autoComplete="new-password"
          />

          <PasswordField
            id="signup-confirm-password"
            name="confirmPassword"
            label="Confirm Password"
            value={confirmPassword}
            onChange={(e) => {
              setConfirmPassword(e.target.value);
              if (errors.confirmPassword) {
                setErrors((prev) => ({ ...prev, confirmPassword: undefined }));
              }
            }}
            disabled={isLoading}
            error={errors.confirmPassword}
            placeholder="Re-enter"
            autoComplete="new-password"
          />
        </div>

        {/* Remember me */}
        <label
          htmlFor="signup-remember"
          className="inline-flex items-center gap-2.5 text-xs font-medium text-neutral-700 cursor-pointer select-none min-h-9"
        >
          <span className="relative flex items-center justify-center w-5 h-5">
            <input
              id="signup-remember"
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

        {/* Primary Create Account Pill Button */}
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
              <span>Creating Account...</span>
            </>
          ) : (
            <span>Sign up</span>
          )}
        </button>

        {/* Divider */}
        <div className="relative py-1.5 flex items-center justify-center">
          <div className="w-full border-t border-neutral-200" />
          <span className="absolute px-3 bg-surface text-xs text-neutral-500 font-medium">
            or continue with
          </span>
        </div>

        {/* Real Google OAuth Button */}
        <a
          href={googleHref}
          id="google-signup-btn"
          aria-label="Sign up with Google"
          className={`w-full h-12 rounded-xl border border-neutral-200 bg-surface hover:bg-neutral-100/80 active:scale-98 transition-all flex items-center justify-center gap-3 text-sm font-semibold text-neutral-900 focus-visible:outline-2 focus-visible:outline-primary ${isLoading ? "pointer-events-none opacity-60" : ""}`}
        >
          <GoogleIcon size={18} />
          <span>Continue with Google</span>
        </a>

        {/* Existing customer login link */}
        <p className="text-center text-xs text-neutral-600 pt-2">
          Already have an account?{" "}
          <Link
            href={loginHref}
            className="font-semibold text-neutral-900 hover:text-success transition-colors underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-primary rounded-sm"
          >
            Sign in
          </Link>
        </p>

        {/* Instagram link (required by scripts/verify-11-features.mjs) */}
        <div className="pt-1 flex items-center justify-center">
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
