import type { Metadata } from "next";
import { SignupView } from "@/components/customer/auth/SignupView";

export const metadata: Metadata = {
  title: "Create Account — Dearr | 3D Printed Products",
  description: "Sign up for a Dearr account to order custom 3D prints, build your wishlist, and manage delivery addresses.",
  robots: {
    index: false,
    follow: false,
  },
};

interface SignupPageProps {
  searchParams: Promise<{
    redirect?: string | string[];
  }>;
}

export default async function SignupPage({ searchParams }: SignupPageProps) {
  const params = await searchParams;
  const rawRedirect =
    typeof params.redirect === "string"
      ? params.redirect
      : Array.isArray(params.redirect) && typeof params.redirect[0] === "string"
        ? params.redirect[0]
        : null;
  const safeRedirect =
    rawRedirect &&
    rawRedirect.startsWith("/") &&
    !rawRedirect.startsWith("//") &&
    !rawRedirect.startsWith("/\\")
      ? rawRedirect
      : null;

  return (
    <main className="w-full min-h-[100dvh] flex flex-col bg-[#F4F1E8]">
      <SignupView initialRedirect={safeRedirect} />
    </main>
  );
}
