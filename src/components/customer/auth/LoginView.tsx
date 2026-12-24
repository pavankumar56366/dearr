"use client";

import React from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/context/AuthContext";
import { AuthShell } from "./AuthShell";
import { WelcomeGate } from "./WelcomeGate";
import { LoginForm } from "./LoginForm";

interface LoginViewProps {
  initialMode?: "gate" | "password";
  oauthError?: string | null;
  initialRedirect?: string | null;
}

/**
 * LoginView — Dedicated Welcome Gate ("Let's you in") + Password Login screen.
 * Defaults to the Welcome Gate unless ?mode=password or an OAuth ?error= is present.
 */
export function LoginView({
  initialMode = "gate",
  oauthError = null,
  initialRedirect = null,
}: LoginViewProps) {
  const router = useRouter();
  const { isLoggedIn, isLoading } = useAuth();

  const safeRedirect =
    initialRedirect &&
    initialRedirect.startsWith("/") &&
    !initialRedirect.startsWith("//") &&
    !initialRedirect.startsWith("/\\")
      ? initialRedirect
      : null;

  React.useEffect(() => {
    if (!isLoading && isLoggedIn) {
      router.replace(safeRedirect || "/account");
    }
  }, [isLoading, isLoggedIn, router, safeRedirect]);

  const showPasswordForm = initialMode === "password" || Boolean(oauthError);
  const backToGateHref = safeRedirect
    ? `/login?redirect=${encodeURIComponent(safeRedirect)}`
    : "/login";

  if (!showPasswordForm) {
    return (
      <AuthShell backHref="/" backLabel="Back to home">
        <WelcomeGate redirectParam={safeRedirect} />
      </AuthShell>
    );
  }

  return (
    <AuthShell
      title="Login to your Account"
      subtitle="Enter your email and password to access your orders, wishlist, and cart"
      backHref={backToGateHref}
      backLabel="Back to sign-in options"
    >
      <LoginForm oauthError={oauthError} redirectParam={safeRedirect} />
    </AuthShell>
  );
}
