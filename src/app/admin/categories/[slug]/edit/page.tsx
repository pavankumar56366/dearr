import type { Metadata } from "next";
import { AdminEditCategoryClient } from "@/components/admin/categories/AdminEditCategoryClient";

interface EditCategoryPageProps {
  params: Promise<{
    slug: string;
  }>;
}

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Edit Category — Dearr Founder Operations",
  description: "Update catalog category details, slug, and active status.",
  robots: {
    index: false,
    follow: false,
  },
};

/**
 * Edit Category Page
 * Route: /admin/categories/[slug]/edit
 */
export default async function EditCategoryPage({
  params,
}: EditCategoryPageProps) {
  const { slug } = await params;
  return <AdminEditCategoryClient key={slug} slug={slug} />;
}
