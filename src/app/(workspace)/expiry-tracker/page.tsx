import type { Metadata } from "next";
import { connection } from "next/server";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/session";
import { ExpiryTrackerPage } from "@/components/modules/expiry-tracker-page";

export const metadata: Metadata = {
  title: "Document Expiry & Validity Tracker | Orbit Overseas",
  description: "Monitor passport, medical GAMCA, and visa expiration dates to prevent costly delays",
};

export default async function ExpiryTrackerRoutePage() {
  await connection();
  const session = await getSession();
  if (!session) redirect("/login");

  return <ExpiryTrackerPage />;
}
