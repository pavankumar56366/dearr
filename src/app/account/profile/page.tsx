"use client";

import Link from "next/link";
import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { AccountShell, ProfileCard } from "@/components/customer/account";
import { useAuth } from "@/context/AuthContext";

export default function ProfilePage() {
  const { user, isLoading } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (!isLoading && !user) router.replace("/login");
  }, [isLoading, user, router]);

  return (
    <AccountShell>
      {user && (
        <div className="space-y-4">
          <Link href="/account" className="inline-flex items-center min-h-11 text-sm font-semibold">
            ← My Account
          </Link>
          <ProfileCard profile={{
            id: user.id,
            fullName: user.fullName || "Dearr Customer",
            email: user.email,
            phone: user.phone || "",
            createdAt: new Date(user.createdAt).toISOString(),
            role: "customer",
          }} />
        </div>
      )}
    </AccountShell>
  );
}
