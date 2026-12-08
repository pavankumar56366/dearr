"use client";

import React, { useState, useEffect } from "react";
import type { AdminCategory } from "@/lib/admin-categories";
import { AdminCategoryForm } from "./AdminCategoryForm";
import { AdminCategoryNotFound } from "./AdminCategoryNotFound";

interface AdminEditCategoryClientProps {
  slug: string;
}

export function AdminEditCategoryClient({ slug }: AdminEditCategoryClientProps) {
  const [category, setCategory] = useState<AdminCategory | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    async function loadCategory() {
      setLoading(true);
      setError("");
      try {
        const response = await fetch("/api/admin/categories", { cache: "no-store", signal: controller.signal });
        const data = await response.json();
        if (!response.ok || !data.ok || !Array.isArray(data.categories)) {
          throw new Error(data.error || "Unable to load category.");
        }
        const found = data.categories.find((item: AdminCategory) => item.slug === slug);
        if (!controller.signal.aborted) setCategory(found ? { ...found, description: found.description ?? "" } : null);
      } catch (err) {
        if (!controller.signal.aborted) setError(err instanceof Error ? err.message : "Unable to load category.");
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }
    loadCategory();
    return () => controller.abort();
  }, [slug, attempt]);

  if (error) {
    return <div role="alert" className="space-y-3 p-6">
      <p>{error}</p>
      <button type="button" className="btn-base btn-primary" onClick={() => setAttempt(n => n + 1)}>Retry</button>
    </div>;
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[300px]" aria-busy="true">
        <div className="flex flex-col items-center gap-2">
          <div className="w-7 h-7 border-2 border-primary border-t-transparent rounded-full animate-spin" />
          <span className="text-xs text-neutral-500 font-medium">
            Loading category...
          </span>
        </div>
      </div>
    );
  }

  if (!category) {
    return <AdminCategoryNotFound slug={slug} />;
  }

  return <AdminCategoryForm mode="edit" initialCategory={category} />;
}
