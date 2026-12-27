"use client";

import { useState } from "react";
import { FolderDown } from "lucide-react";
import { toast } from "sonner";

type Props = { candidateId?: string; params?: Record<string, string> };

/** With `candidateId`: that candidate's files. Without: Excel list and files of everyone matching the filters. */
export function CandidateDownloadButton({ candidateId, params }: Props) {
  const [busy, setBusy] = useState(false);

  async function download() {
    if (busy) return;
    setBusy(true);
    try {
      const query = new URLSearchParams(candidateId ? { candidateId } : params);
      const response = await fetch(`/api/all-candidates/files?${query}`, { cache: "no-store" });
      if (!response.ok) {
        const body = await response.json().catch(() => ({}));
        throw new Error(body.error?.message || "Could not prepare the download.");
      }
      const url = URL.createObjectURL(await response.blob());
      const link = document.createElement("a");
      link.href = url;
      link.download = decodeURIComponent(response.headers.get("content-disposition")?.match(/filename\*=UTF-8''([^;]+)/)?.[1] ?? "candidates.zip");
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Download failed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <button
      type="button"
      data-action-ui="secondary"
      data-action-size={candidateId ? "compact" : "normal"}
      onClick={download}
      disabled={busy}
      title={candidateId ? "Download this candidate's files (ZIP)" : "Excel list and all files of the filtered candidates (ZIP)"}
      style={{ display: "inline-flex", alignItems: "center", gap: 5, whiteSpace: "nowrap", flexShrink: 0 }}
    >
      <FolderDown size={candidateId ? 11 : 14} /> {busy ? "Preparing…" : candidateId ? "Download" : "Download All"}
    </button>
  );
}
