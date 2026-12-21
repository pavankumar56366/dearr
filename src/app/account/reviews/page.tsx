import type { Metadata } from "next";
import MyReviewsPageClient from "./MyReviewsPageClient";

export const metadata: Metadata = {
  title: "My Reviews — Dearr Account",
  description: "View, edit, or delete your Dearr product reviews and check moderation status.",
  robots: { index: false, follow: false },
};

export default function MyReviewsPage() {
  return <MyReviewsPageClient />;
}
