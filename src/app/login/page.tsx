import type { Metadata } from "next";
import { LoginView } from "@/components/customer/auth/LoginView";

export const metadata: Metadata = {
  title: "Login — Dearr",
  description: "Sign in to your Dearr account to manage your gift orders, wishlist, and deliveries.",
};

interface LoginPageProps {
  searchParams: Promise<{
    mode?: string | string[];
    error?: string | string[];
    redirect?: string | string[];
  }>;
}

function getFirstParam(value: string | string[] | undefined): string | null {
  if (typeof value === "string") return value;
  if (Array.isArray(value) && typeof value[0] === "string") return value[0];
  return null;
}

export default async function LoginPage({ searchParams }: LoginPageProps) {
  const params = await searchParams;
  const modeParam = getFirstParam(params.mode);
  const errorParam = getFirstParam(params.error);
  const rawRedirect = getFirstParam(params.redirect);
  const safeRedirect =
    rawRedirect &&
    rawRedirect.startsWith("/") &&
    !rawRedirect.startsWith("//") &&
    !rawRedirect.startsWith("/\\")
      ? rawRedirect
      : null;

  const initialMode =
    modeParam === "password" || Boolean(errorParam) ? "password" : "gate";

  return (
    <main className="w-full min-h-[100dvh] flex flex-col bg-[#F4F1E8]">
      <LoginView
        initialMode={initialMode}
        oauthError={errorParam}
        initialRedirect={safeRedirect}
      />
    </main>
  );
}
