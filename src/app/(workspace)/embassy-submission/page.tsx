import type { Metadata } from "next";
import { connection } from "next/server";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/session";
import { EmbassySubmissionPage } from "@/components/modules/embassy-submission-page";

export const metadata: Metadata = {
  title: "Embassy Submission & Manifest | Orbit Overseas",
  description: "Bundle candidate documents, create embassy lots, and track submissions.",
};

export default async function EmbassySubmissionRoutePage() {
  await connection();
  const session = await getSession();
  if (!session) redirect("/login");

  return <EmbassySubmissionPage />;
}
