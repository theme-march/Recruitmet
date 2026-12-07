"use client";

import { useEffect, useRef, useState } from "react";
import { ScanViewerDialog } from "./scan-viewer-dialog";

export type DocumentViewerData = {
  title: string;
  category: string;
  url?: string;
  backUrl?: string;
  fileType?: "image" | "pdf" | "other";
  fileNumber?: string;
  uploadedAt?: string;
  verifiedStatus?: string;
  candidateName?: string;
  passportNo?: string;
  candidateNo?: string;
  country?: string;
  profession?: string;
  company?: string;
  extraMeta?: Record<string, string>;
  fileName?: string;
};

const CATEGORY_LABELS: Record<string, string> = {
  passport: "Passport", passport_back: "Passport", medical: "Medical", fit_card: "Fit Card", police: "Police PCC", pcc: "Police PCC",
  takamul: "Takamul", mofa: "MOFA", visa: "E-Visa", evisa: "E-Visa", approval: "Labor Approval", offer_letter: "Offer Letter",
  manpower: "Manpower", flight: "Flight Ticket", payment: "Payment", cv: "CV",
};

export function DocumentViewerModal({
  doc,
  onClose,
  onAttachFile,
}: {
  doc: DocumentViewerData;
  onClose: () => void;
  onAttachFile?: (category: string, fileData: { url: string; fileName: string; size: string }) => void;
}) {
  const [activeTab, setActiveTab] = useState<"front" | "back">(doc.category === "passport_back" ? "back" : "front");
  const [frontUrl, setFrontUrl] = useState<string | undefined>(doc.url);
  const [backUrl, setBackUrl] = useState<string | undefined>(doc.backUrl);
  const [currentFileName, setCurrentFileName] = useState<string | undefined>(doc.fileName);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const isPassport = doc.category.toLowerCase().includes("passport") || doc.title.toLowerCase().includes("passport");
  const url = isPassport ? (activeTab === "back" ? backUrl : frontUrl) : (frontUrl || doc.url);
  const category = isPassport && activeTab === "back" ? "passport_back" : doc.category;
  const label = CATEGORY_LABELS[doc.category] || doc.title;
  const inferredPdf = Boolean(url) && (/application\/pdf/i.test(url!) || /\.pdf($|\?)/i.test(url!) || /\.pdf$/i.test(currentFileName || "") || doc.fileType === "pdf");
  const [detectedType, setDetectedType] = useState<{ url: string; pdf: boolean } | null>(null);
  useEffect(() => {
    if (!url || url.startsWith("data:")) return;
    const controller = new AbortController();
    void fetch(url, { method: url.startsWith("blob:") ? "GET" : "HEAD", signal: controller.signal })
      .then(response => { if (response.ok) setDetectedType({ url, pdf: /application\/pdf/i.test(response.headers.get("content-type") || "") }); })
      .catch(() => {});
    return () => controller.abort();
  }, [url]);
  const isPdf = detectedType && detectedType.url === url ? detectedType.pdf : inferredPdf;

  const handleFileSelect = (file: File) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      const result = e.target?.result as string;
      if (isPassport && activeTab === "back") setBackUrl(result); else setFrontUrl(result);
      setCurrentFileName(file.name);
      onAttachFile?.(category, { url: result, fileName: file.name, size: (file.size / (1024 * 1024)).toFixed(2) + " MB" });
    };
    reader.readAsDataURL(file);
  };

  const rows: [string, string | undefined][] = [
    ["Document type", label],
    ["Status", doc.verifiedStatus],
    ["File no", doc.fileNumber],
    ["Candidate", doc.candidateName],
    ["Passport no", doc.passportNo],
    ["Uploaded", doc.uploadedAt],
    ...Object.entries(doc.extraMeta || {}),
  ];

  return (
    <>
      <ScanViewerDialog
        title={`Scanned ${label} Copy${isPassport && activeTab === "back" ? " (Back / Address Page)" : ""}`}
        subtitle={currentFileName || doc.fileNumber}
        url={url}
        pdf={isPdf}
        fileName={currentFileName}
        tabs={isPassport && (backUrl || doc.backUrl) ? [
          { value: "front", label: "Front", active: activeTab === "front", onSelect: () => setActiveTab("front") },
          { value: "back", label: "Back", active: activeTab === "back", onSelect: () => setActiveTab("back") },
        ] : undefined}
        onClose={onClose}
        onReplace={onAttachFile ? () => fileInputRef.current?.click() : undefined}
      >
        <dl className="history-values">
          {rows.filter(([, value]) => value).map(([name, value]) => (
            <div key={name}><dt>{name}</dt><dd>{value}</dd></div>
          ))}
        </dl>
      </ScanViewerDialog>
      <input
        type="file"
        ref={fileInputRef}
        style={{ display: "none" }}
        accept="image/*,application/pdf"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) handleFileSelect(f);
          e.target.value = "";
        }}
      />
    </>
  );
}
