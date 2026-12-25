"use client";

import React from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/context/AuthContext";
import { AuthShell } from "./AuthShell";
import { SignupForm } from "./SignupForm";

interface SignupViewProps {
  initialRedirect?: string | null;
}

export function SignupView({ initialRedirect = null }: SignupViewProps) {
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

  const backHref = safeRedirect
    ? `/login?redirect=${encodeURIComponent(safeRedirect)}`
    : "/login";

  return (
    <AuthShell
      title="Create your Account"
      subtitle="Join Dearr to order custom 3D prints, save your wishlist, and track deliveries"
      backHref={backHref}
      backLabel="Back to sign-in options"
      maxWidthClass="max-w-[480px]"
    >
      <SignupForm redirectParam={safeRedirect} />
    </AuthShell>
  );
}
