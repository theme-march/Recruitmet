"use client";

import React, { useState, useEffect, useMemo, useRef } from "react";
import Link from "next/link";
import { createPortal } from "react-dom";
import { htmlElementToPdfBlob } from "@/lib/html-to-pdf";
import { toast } from "sonner";
import { useAccess } from "@/hooks/use-access";
import {
  Landmark,
  Search,
  CheckCircle2,
  Clock,
  Printer,
  ChevronUp,
  FileText,
  User,
  ShieldCheck,
  AlertTriangle,
  Plus,
  RefreshCw,
  ExternalLink,
  Trash2,
  Check,
  X,
  Phone,
  FileCheck,
  Building,
  UserCheck,
  Eye,
  Lock,
  History,
} from "lucide-react";

type CandidateItem = {
  fileId: string;
  fileNo: string;
  candidateId: string;
  fullName: string;
  candidateNo: string;
  phone: string;
  photoUrl?: string;
  country: string;
  profession: string;
  currentStage: string;
  passportNumber: string;
  passportExpiry?: string;
  isPassportValid: boolean;
  isPassportExpired: boolean;
  passportStatus: "Valid" | "Expired" | "Missing";
  medicalStatus: string;
  isMedicalFit: boolean;
  isMedicalExpired: boolean;
  fitCardNumber?: string;
  mofaNumber?: string;
  isMofaDone: boolean;
  mofaStatus: "Allocated" | "Missing";
  policeStatus?: string;
  takamulStatus?: string;
  isReadyForEmbassy: boolean;
  missingRequirements: string[];
  docStatus: "READY" | "MISSING_DOCS" | "EXPIRED" | "AT_EMBASSY" | "STAMPED" | "RETURNED";
  submissionStatus: "READY" | "AT_EMBASSY" | "STAMPED" | "RETURNED" | "NOT_READY";
  isReSubmission?: boolean;
  wasPreviouslyRejected?: boolean;
  embassyRejectionCount?: number;
  embassySubmissionCount?: number;
  embassyHistory?: Array<{
    id: string;
    batchNo: string;
    centerName: string;
    submissionDate?: string;
    status: string;
    returnDate?: string;
    stampedDate?: string;
    remarks?: string;
  }>;
  currentBatchNo?: string;
  currentBatchId?: string;
  submittedAt?: string;
  assignedOfficerName?: string;
  assignedToId?: string;
};

type BatchItem = {
  id: string;
  batchId: string;
  fileId: string;
  candidateName: string;
  passportNumber: string;
  mofaNumber?: string;
  profession?: string;
  status: string;
  visaNumber?: string;
  stampedDate?: string;
  returnDate?: string;
  remarks?: string;
  file?: {
    assignedTo?: { id: string; name: string };
    candidate?: { assignedTo?: { id: string; name: string } };
  };
};

type EmbassyBatch = {
  id: string;
  batchNo: string;
  centerName: string;
  country: string;
  submissionDate: string;
  expectedReturn?: string;
  tokenNumber?: string;
  submittedBy?: string;
  contactPhone?: string;
  status: string;
  candidateCount: number;
  docsSummary?: string;
  remarks?: string;
  createdAt: string;
  items: BatchItem[];
};

type DestinationCountry = {
  id: string;
  name: string;
  code: string;
  flag?: string;
  active: boolean;
};

export function EmbassySubmissionPage() {
  const { isSuperAdmin } = useAccess();
  const [activeTab, setActiveTab] = useState<"ready" | "active" | "history" | "rejected">("ready");
  const [countryFilter, setCountryFilter] = useState<string>("All");
  const [destinationCountries, setDestinationCountries] = useState<DestinationCountry[]>([]);
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [readinessFilter, setReadinessFilter] = useState<string>("all");
  const [officers, setOfficers] = useState<{ id: string; name: string }[]>([]);
  const [selectedOfficer, setSelectedOfficer] = useState<string>("");
  const [pageSize, setPageSize] = useState<number>(10);
  const [page, setPage] = useState<number>(1);

  const [candidates, setCandidates] = useState<CandidateItem[]>([]);
  const [batches, setBatches] = useState<EmbassyBatch[]>([]);
  const [metrics, setMetrics] = useState({
    readyCount: 0,
    passportsAtEmbassy: 0,
    activeBatchesCount: 0,
    totalStamped: 0,
    totalBatches: 0,
  });

  const [loading, setLoading] = useState<boolean>(true);
  const [selectedFileIds, setSelectedFileIds] = useState<string[]>([]);
  const [expandedBatchIds, setExpandedBatchIds] = useState<string[]>([]);

  // Modals
  const [showCreateModal, setShowCreateModal] = useState<boolean>(false);
  const [printBatch, setPrintBatch] = useState<EmbassyBatch | null>(null);
  const [manifestBatch, setManifestBatch] = useState<EmbassyBatch | null>(null);
  const [historyModalCandidate, setHistoryModalCandidate] = useState<CandidateItem | null>(null);

  // Form State for new batch
  const [formData, setFormData] = useState({
    centerName: "Tasheer VFS Center, Dhaka",
    country: "Saudi Arabia",
    submissionDate: new Date().toISOString().slice(0, 10),
    expectedReturn: "",
    tokenNumber: "",
    submittedBy: "Agency Submission Officer",
    contactPhone: "+880 ",
    docsSummary: "Original Passports, GAMCA Medical FIT Slips, MOFA Slips, Photos",
    remarks: "",
  });
  const [submitting, setSubmitting] = useState<boolean>(false);

  const printRef = useRef<HTMLDivElement>(null);
  const pdfFrameRef = useRef<HTMLIFrameElement>(null);
  const [challanPdfUrl, setChallanPdfUrl] = useState<string | null>(null);
  const [challanPdfError, setChallanPdfError] = useState(false);

  // Renders the challan as a real A4 PDF so it can be previewed, printed and downloaded exactly as it will look on paper.
  useEffect(() => {
    if (!printBatch) {
      setChallanPdfUrl(null);
      setChallanPdfError(false);
      return;
    }
    let cancelled = false;
    let objectUrl: string | null = null;
    setChallanPdfUrl(null);
    setChallanPdfError(false);
    const timer = window.setTimeout(async () => {
      try {
        const node = printRef.current;
        if (!node) throw new Error("Challan is not ready");
        const blob = await htmlElementToPdfBlob(node, `Embassy Delivery Challan ${printBatch.batchNo}`);
        if (cancelled) return;
        objectUrl = URL.createObjectURL(blob);
        setChallanPdfUrl(objectUrl);
      } catch {
        if (!cancelled) setChallanPdfError(true);
      }
    }, 80);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [printBatch]);

  const printChallanPdf = () => {
    const frame = pdfFrameRef.current?.contentWindow;
    if (frame) {
      frame.focus();
      frame.print();
    } else if (challanPdfUrl) {
      window.open(challanPdfUrl, "_blank");
    }
  };

  const fetchCandidates = async () => {
    try {
      const params = new URLSearchParams();
      if (countryFilter !== "All") params.set("country", countryFilter);
      if (searchQuery.trim()) params.set("q", searchQuery.trim());
      if (readinessFilter !== "all") params.set("readiness", readinessFilter);
      if (selectedOfficer) params.set("officerId", selectedOfficer);

      const res = await fetch(`/api/embassy-submission/candidates?${params.toString()}`);
      const data = await res.json();
      if (data.ok) {
        setCandidates(data.candidates || []);
      }
    } catch (err) {
      console.error("Error fetching candidates:", err);
    }
  };

  const fetchBatches = async () => {
    try {
      const params = new URLSearchParams();
      if (countryFilter !== "All") params.set("country", countryFilter);
      if (searchQuery.trim()) params.set("q", searchQuery.trim());
      if (selectedOfficer) params.set("officerId", selectedOfficer);

      const res = await fetch(`/api/embassy-submission?${params.toString()}`);
      const data = await res.json();
      if (data.ok) {
        setBatches(data.batches || []);
        if (data.metrics) {
          setMetrics(data.metrics);
        }
        if (data.officers && data.officers.length > 0) {
          setOfficers(data.officers);
        }
      }
    } catch (err) {
      console.error("Error fetching batches:", err);
    }
  };

  const fetchDestinationCountries = async () => {
    try {
      const res = await fetch("/api/countries");
      if (!res.ok) return;
      const json = await res.json();
      const list: DestinationCountry[] = (json.data || json || []).filter(
        (c: any) => c.active !== false
      );
      if (list.length > 0) {
        setDestinationCountries(list);
      }
    } catch (err) {
      console.error("Error fetching destination countries:", err);
    }
  };

  const loadData = async () => {
    setLoading(true);
    await Promise.all([fetchCandidates(), fetchBatches(), fetchDestinationCountries()]);
    setLoading(false);
  };

  useEffect(() => {
    setPage(1);
    loadData();
  }, [countryFilter, readinessFilter, selectedOfficer]);

  // Handle Search submission
  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    fetchCandidates();
    fetchBatches();
  };

  const getCenterForCountry = (countryName: string) => {
    const lower = (countryName || "").toLowerCase();
    if (lower.includes("saudi") || lower.includes("ksa")) return "Tasheer VFS Center, Dhaka";
    if (lower.includes("dubai") || lower.includes("uae") || lower.includes("emirates")) return "Dubai / UAE Visa Center, Dhaka";
    if (lower.includes("oman")) return "Embassy of the Sultanate of Oman, Dhaka";
    if (lower.includes("qatar")) return "Qatar Visa Center (QVC), Dhaka";
    if (lower.includes("kuwait")) return "Embassy of the State of Kuwait, Dhaka";
    if (lower.includes("malaysia")) return "One Stop Centre (OSC) Malaysia, Dhaka";
    if (lower.includes("malta") || lower.includes("italy") || lower.includes("schengen") || lower.includes("poland") || lower.includes("romania")) return "VFS Global Center, Dhaka";
    if (lower.includes("egypt")) return "Embassy of Egypt, Dhaka";
    if (lower.includes("jordan")) return "Embassy of the Hashemite Kingdom of Jordan, Dhaka";
    return "Embassy / Visa Application Center, Dhaka";
  };

  // Toggle selection with country-lock validation
  const toggleSelectCandidate = (fileId: string) => {
    setSelectedFileIds((prev) => {
      if (prev.includes(fileId)) {
        return prev.filter((id) => id !== fileId);
      }
      const candidateToSelect = candidates.find((c) => c.fileId === fileId);
      if (prev.length > 0 && candidateToSelect) {
        const firstSelected = candidates.find((c) => prev.includes(c.fileId));
        if (firstSelected && firstSelected.country !== candidateToSelect.country) {
          toast.error(
            `Cannot mix destination countries in one batch. Currently selecting for "${firstSelected.country}". Clear selection or filter by country to select "${candidateToSelect.country}".`
          );
          return prev;
        }
      }
      if (prev.length === 0 && page > 1) {
        setPage(1);
      }
      return [...prev, fileId];
    });
  };

  // Active batch country based on selected candidates
  const activeBatchCountry = useMemo(() => {
    if (selectedFileIds.length === 0) return null;
    const firstSelected = candidates.find((c) => selectedFileIds.includes(c.fileId));
    return firstSelected?.country || null;
  }, [selectedFileIds, candidates]);

  // Keep candidates order stable without jumping when selecting/deselecting
  const sortedCandidates = useMemo(() => {
    return candidates;
  }, [candidates]);

  // Selected candidates preview objects
  const selectedCandidatesList = useMemo(() => {
    return candidates.filter((c) => selectedFileIds.includes(c.fileId));
  }, [candidates, selectedFileIds]);

  const uniqueSelectedCountries = useMemo(() => {
    return Array.from(new Set(selectedCandidatesList.map((c) => c.country)));
  }, [selectedCandidatesList]);

  const clearSelection = () => {
    setSelectedFileIds([]);
  };

  // Quick pick: next 10 READY candidates, all from a single destination country
  const handleSelectNextReady = () => {
    const ready = candidates.filter((c) => c.submissionStatus === "READY");
    if (ready.length === 0) {
      toast.error("No ready candidates available to select.");
      return;
    }
    const target = ready[0].country;
    const picked = ready.filter((c) => c.country === target).slice(0, 10);
    setSelectedFileIds(picked.map((c) => c.fileId));
    setPage(1);
  };

  // Open modal with dynamic country resolution
  const handleOpenCreateModal = () => {
    if (selectedCandidatesList.length > 0) {
      const firstCandidateCountry = selectedCandidatesList[0].country;
      const matched = destinationCountries.find(
        (c) =>
          c.name.toLowerCase() === firstCandidateCountry?.toLowerCase() ||
          (firstCandidateCountry?.toLowerCase().includes("saudi") && c.name.toLowerCase().includes("saudi")) ||
          (firstCandidateCountry?.toLowerCase().includes("dubai") && c.name.toLowerCase().includes("dubai")) ||
          (firstCandidateCountry?.toLowerCase().includes("oman") && c.name.toLowerCase().includes("oman")) ||
          (firstCandidateCountry?.toLowerCase().includes("qatar") && c.name.toLowerCase().includes("qatar"))
      );
      const countryName = firstCandidateCountry || (matched ? matched.name : "Saudi Arabia");
      const centerName = getCenterForCountry(countryName);

      setFormData((prev) => ({
        ...prev,
        country: countryName,
        centerName,
      }));
    } else if (destinationCountries.length > 0 && !destinationCountries.some((c) => c.name === formData.country)) {
      setFormData((prev) => ({ ...prev, country: destinationCountries[0].name }));
    }
    setShowCreateModal(true);
  };

  // Create Batch Submit
  const handleCreateBatch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (selectedFileIds.length === 0) {
      toast.error("Please select at least 1 candidate to bundle into an embassy batch.");
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch("/api/embassy-submission", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...formData,
          fileIds: selectedFileIds,
        }),
      });
      const data = await res.json();
      if (data.ok) {
        toast.success(data.message || "Embassy batch created successfully!");
        setShowCreateModal(false);
        setSelectedFileIds([]);
        await loadData();
        setActiveTab("active");
        if (data.batch) {
          setPrintBatch(data.batch);
        }
      } else {
        toast.error(data.error || "Failed to create batch");
      }
    } catch (err: any) {
      toast.error(err.message || "An error occurred.");
    } finally {
      setSubmitting(false);
    }
  };

  // Update Batch (e.g. mark stamped or returned)
  const handleUpdateBatchStatus = async (batchId: string, status: string) => {
    try {
      const res = await fetch(`/api/embassy-submission/${batchId}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status }),
      });
      const data = await res.json();
      if (data.ok) {
        toast.success(data.message || "Batch status updated successfully!");
        await loadData();
      } else {
        toast.error(data.error || "Failed to update batch status");
      }
    } catch (err: any) {
      toast.error(err.message || "An error occurred while updating batch status.");
    }
  };

  // Update Individual Batch Item (e.g. Stamp 2 candidates and Reject 1 candidate)
  const handleUpdateItemStatus = async (batchId: string, itemId: string, action: "STAMP" | "REJECT") => {
    let reason = "";
    if (action === "REJECT") {
      const input = prompt("Enter rejection / return reason (optional):", "Visa rejected / documents returned by embassy");
      if (input === null) return; // user cancelled prompt
      reason = input.trim();
    }

    try {
      const payload: any =
        action === "STAMP"
          ? { stampedItemIds: [itemId] }
          : { returnedItemIds: [itemId], remarks: reason || "Returned by Embassy" };

      const res = await fetch(`/api/embassy-submission/${batchId}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (data.ok) {
        toast.success(data.message || "Candidate outcome recorded successfully!");
        await loadData();
        if (data.batch) {
          setManifestBatch(data.batch);
        }
      } else {
        toast.error(data.error || "Failed to update candidate outcome");
      }
    } catch (err: any) {
      toast.error(err.message || "An error occurred while updating outcome.");
    }
  };

  const handleDeleteBatch = async (batchId: string) => {
    if (!confirm("Are you sure you want to permanently delete this embassy submission batch? Candidates will be returned to the ready pool.")) {
      return;
    }
    try {
      const res = await fetch(`/api/embassy-submission/${batchId}`, { method: "DELETE" });
      const data = await res.json();
      if (data.ok) {
        toast.success(data.message || "Embassy batch deleted successfully!");
        await loadData();
      } else {
        toast.error(data.error || "Failed to delete batch");
      }
    } catch (err: any) {
      toast.error(err.message || "An error occurred while deleting batch.");
    }
  };

  const toggleExpandBatch = (batchId: string) => {
    setExpandedBatchIds((prev) =>
      prev.includes(batchId) ? prev.filter((id) => id !== batchId) : [...prev, batchId]
    );
  };

  // Filter batches for Active vs History tabs
  const activeBatches = useMemo(() => {
    // Only batches where at least one candidate is STILL pending at the embassy
    return batches.filter(
      (b) => b.status === "AT_EMBASSY" && b.items.some((it) => it.status === "SUBMITTED")
    );
  }, [batches]);

  const stampedBatches = useMemo(() => {
    // Batches that have completed stamped visas (including partial batches with stamped items)
    return batches.filter(
      (b) => b.status === "STAMPED" || b.items.some((it) => it.status === "STAMPED")
    );
  }, [batches]);

  const rejectedBatches = useMemo(() => {
    // Batches that have returned / rejected visas
    return batches.filter(
      (b) =>
        b.status === "RETURNED" ||
        b.items.some((it) => it.status === "RETURNED" || it.status === "REJECTED")
    );
  }, [batches]);

  const displayedBatches = useMemo(() => {
    if (activeTab === "active") return activeBatches;
    if (activeTab === "history") return stampedBatches;
    if (activeTab === "rejected") return rejectedBatches;
    return [];
  }, [activeTab, activeBatches, stampedBatches, rejectedBatches]);

  const totalCandidatePages = Math.max(1, Math.ceil(sortedCandidates.length / pageSize));
  const paginatedCandidates = useMemo(() => {
    const start = (page - 1) * pageSize;
    return sortedCandidates.slice(start, start + pageSize);
  }, [sortedCandidates, page, pageSize]);

  const pageSelectableCandidates = useMemo(() => {
    const available = paginatedCandidates.filter((c) => c.submissionStatus !== "AT_EMBASSY");
    const target = activeBatchCountry || available[0]?.country;
    if (!target) return available;
    return available.filter((c) => c.country === target);
  }, [paginatedCandidates, activeBatchCountry]);

  const isAllSelectableChecked = useMemo(() => {
    return (
      pageSelectableCandidates.length > 0 &&
      pageSelectableCandidates.every((c) => selectedFileIds.includes(c.fileId))
    );
  }, [pageSelectableCandidates, selectedFileIds]);

  const handleToggleSelectAllOnPage = () => {
    if (pageSelectableCandidates.length === 0) return;
    if (isAllSelectableChecked) {
      const pageIds = new Set(pageSelectableCandidates.map((c) => c.fileId));
      setSelectedFileIds((prev) => prev.filter((id) => !pageIds.has(id)));
    } else {
      const toAdd = pageSelectableCandidates.map((c) => c.fileId);
      setSelectedFileIds((prev) => Array.from(new Set([...prev, ...toAdd])));
    }
  };

  const totalBatchPages = Math.max(1, Math.ceil(displayedBatches.length / pageSize));
  const paginatedBatches = useMemo(() => {
    const start = (page - 1) * pageSize;
    return displayedBatches.slice(start, start + pageSize);
  }, [displayedBatches, page, pageSize]);

  return (
    <div className="agents-page country-design-page channel-partners-design embassy-submission-page">
      {/* 1. Breadcrumb matching Agents & Channel Partners */}
      <div className="country-design-breadcrumb">Dashboard / Operations / Embassy Submissions</div>

      {/* 2. Page Heading matching Agents & Channel Partners */}
      <div className="country-design-heading">
        <div>
          <h1>🏛️ Embassy Submissions &amp; Manifest</h1>
          <p>
            Bundle candidate documents into official batches, track submissions at Tasheer / Embassy, and generate printable delivery manifests.
            {!isSuperAdmin && (
              <span style={{ marginLeft: "8px", color: "#0284c7", fontWeight: 600, fontSize: "12px", background: "#e0f2fe", padding: "2px 8px", borderRadius: "12px" }}>
                • Desk Scoped (Your Assigned Candidates)
              </span>
            )}
          </p>
        </div>
        <div className="country-design-actions">
          <button
            data-action-ui="neutral"
            data-action-size="normal"
            type="button"
            onClick={loadData}
            title="Refresh submissions"
          >
            <RefreshCw size={14} className={loading ? "animate-spin" : ""} /> Refresh
          </button>
          <button
            data-action-ui="primary"
            data-action-size="normal"
            className="channel-create-action"
            type="button"
            onClick={handleOpenCreateModal}
          >
            + Create Embassy Batch {selectedFileIds.length > 0 && `(${selectedFileIds.length})`}
          </button>
        </div>
      </div>

      {/* 3. Metric Cards matching Agents & Channel Partners */}
      <div className="country-design-metrics channel-partner-metrics">
        <div className="country-design-metric">
          <div>
            <span>READY FOR SUBMISSION</span>
            <FileText size={16} style={{ color: "#007aff" }} />
          </div>
          <b>{metrics.readyCount}</b>
          <p>Prepared candidate dossiers</p>
        </div>

        <div className="country-design-metric">
          <div>
            <span>PASSPORTS AT EMBASSY</span>
            <Clock size={16} style={{ color: "#34c759" }} />
          </div>
          <b>{metrics.passportsAtEmbassy}</b>
          <p>Under embassy verification</p>
        </div>

        <div className="country-design-metric">
          <div>
            <span>ACTIVE EMBASSY LOTS</span>
            <Building size={16} style={{ color: "#6c4dff" }} />
          </div>
          <b>{metrics.activeBatchesCount}</b>
          <p>Active dispatch batches</p>
        </div>

        <div className="country-design-metric">
          <div>
            <span>VISAS STAMPED / RECEIVED</span>
            <CheckCircle2 size={16} style={{ color: "#ff9500" }} />
          </div>
          <b>{metrics.totalStamped}</b>
          <p>Completed visa stamps</p>
        </div>
      </div>

      {/* 4. Results Workspace matching Agents & Channel Partners */}
      <div className="agents-results-panel country-design-workspace channel-partner-workspace">
        {/* Clean & Unified Header Toolbar */}
        <div className="embassy-toolbar"
          style={{
            background: "#ffffff",
            borderBottom: "1px solid #ebebed",
            padding: "12px 16px",
            display: "flex",
            flexDirection: "column",
            gap: "10px",
          }}
        >
          {/* Row 1: Stage / View Selector (Left) + Context Dropdowns (Right) */}
          <div className="embassy-toolbar-filters"
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              flexWrap: "wrap",
              gap: "10px",
            }}
          >
            {/* Left: View Mode Dropdown */}
            <div className="embassy-filter-group" style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <span className="embassy-filter-label">Stage:</span>
              <span className="country-design-select">
                <select
                  aria-label="Workflow view selector"
                  value={activeTab}
                  onChange={(e) => {
                    setActiveTab(e.target.value as "ready" | "active" | "history" | "rejected");
                    setPage(1);
                  }}
                  style={{
                    minWidth: 210,
                    fontWeight: 600,
                    color: activeTab === "history" ? "#248a3d" : activeTab === "rejected" ? "#d70015" : "#007aff",
                  }}
                >
                  <option value="ready">Ready to Submit ({candidates.filter((c) => c.submissionStatus === "READY").length})</option>
                  <option value="active">At Embassy ({activeBatches.length})</option>
                  <option value="history">Stamped History ({stampedBatches.length})</option>
                  <option value="rejected">Reject History ({rejectedBatches.length})</option>
                </select>
                <span className="directory-select-arrow" aria-hidden="true">⌄</span>
              </span>
            </div>

            {/* Right: Filter, Desk, Country, Per Page */}
            <div className="embassy-context-filters" style={{ display: "flex", alignItems: "center", gap: 14, flexWrap: "wrap" }}>
              {activeTab === "ready" && (
                <label className="embassy-filter-group">
                  <span className="embassy-filter-label">Filter:</span>
                  <span className="country-design-select">
                    <select
                      aria-label="Readiness filter"
                      value={readinessFilter}
                      onChange={(e) => {
                        setReadinessFilter(e.target.value);
                        setPage(1);
                      }}
                      style={{ minWidth: 150 }}
                    >
                      <option value="all">All Active</option>
                      <option value="ready">Ready for Embassy</option>
                      <option value="missing">Missing Docs</option>
                      <option value="expired">Expired Docs</option>
                      <option value="rejected">Embassy Rejected</option>
                    </select>
                    <span className="directory-select-arrow" aria-hidden="true">⌄</span>
                  </span>
                </label>
              )}

              {isSuperAdmin && officers.length > 0 && (
                <label className="embassy-filter-group">
                  <span className="embassy-filter-label">Desk / Officer:</span>
                  <span className="country-design-select">
                    <select
                      aria-label="Desk or officer"
                      value={selectedOfficer}
                      onChange={(e) => {
                        setSelectedOfficer(e.target.value);
                        setPage(1);
                      }}
                      style={{ minWidth: 165 }}
                    >
                      <option value="">All Desks (All Staff)</option>
                      {officers.map((off) => (
                        <option key={off.id} value={off.id}>
                          {off.name}
                        </option>
                      ))}
                    </select>
                    <span className="directory-select-arrow" aria-hidden="true">⌄</span>
                  </span>
                </label>
              )}

              <label className="embassy-filter-group">
                <span className="embassy-filter-label">Country:</span>
                <span className="country-design-select">
                  <select
                    aria-label="Country filter"
                    value={countryFilter}
                    onChange={(e) => {
                      setCountryFilter(e.target.value);
                      setPage(1);
                    }}
                    style={{ minWidth: 135 }}
                  >
                    <option value="All">All Countries</option>
                    {destinationCountries.map((c) => (
                      <option key={c.id || c.code} value={c.name}>
                        {c.name} {c.flag || ""}
                      </option>
                    ))}
                  </select>
                  <span className="directory-select-arrow" aria-hidden="true">⌄</span>
                </span>
              </label>

              <label className="embassy-filter-group">
                <span className="embassy-filter-label">Per Page:</span>
                <span className="country-design-select">
                  <select
                    aria-label="Rows per page"
                    value={pageSize}
                    onChange={(e) => {
                      setPageSize(Number(e.target.value));
                      setPage(1);
                    }}
                  >
                    <option value="10">10</option>
                    <option value="25">25</option>
                    <option value="50">50</option>
                  </select>
                  <span className="directory-select-arrow" aria-hidden="true">⌄</span>
                </span>
              </label>
            </div>
          </div>

          {/* Row 2: Search Input (Left) + Batch Actions / Guidance (Right) */}
          <div className="embassy-toolbar-actions"
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              flexWrap: "wrap",
              gap: "10px",
              paddingTop: "10px",
              borderTop: "1px solid #f1f5f9",
            }}
          >
            {/* Search Input Form */}
            <form className="embassy-search-form"
              onSubmit={handleSearch}
              style={{
                display: "flex",
                alignItems: "center",
                gap: "8px",
                flex: 1,
                maxWidth: "460px",
              }}
            >
              <label className="country-design-search directory-design-search" style={{ flex: 1, width: "auto" }}>
                <Search size={14} aria-hidden="true" />
                <input
                  type="text"
                  aria-label="Search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={
                    activeTab === "ready"
                      ? "Search candidate name, phone, passport, file..."
                      : "Search batch no, center, destination..."
                  }
                />
                {searchQuery && (
                  <button
                    data-action-ui="ghost"
                    data-action-size="icon"
                    type="button"
                    aria-label="Clear search"
                    onClick={() => {
                      setSearchQuery("");
                      fetchCandidates();
                      fetchBatches();
                    }}
                    style={{ border: "none", background: "transparent", cursor: "pointer", padding: 2, display: "flex", color: "#8e8e93" }}
                  >
                    <X size={14} />
                  </button>
                )}
              </label>
              <button data-action-ui="primary" data-action-size="normal" type="submit" className="directory-design-filter-button">
                Search
              </button>
            </form>

            {/* Right: Batch Action Buttons OR Helper Guidance */}
            {activeTab === "ready" && (
              <div className="embassy-batch-actions" style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                {selectedFileIds.length > 0 ? (
                  <>
                    {activeBatchCountry && (
                      <span
                        style={{
                          fontSize: "12px",
                          fontWeight: 700,
                          padding: "6px 12px",
                          borderRadius: "8px",
                          background: "#eaf2ff",
                          color: "#007aff",
                          border: "1px solid #b9d7ff",
                          display: "inline-flex",
                          alignItems: "center",
                          gap: "6px",
                        }}
                        title={`Batch Destination: ${activeBatchCountry}`}
                      >
                        🎯 Batch Target: <b>{activeBatchCountry}</b>
                      </span>
                    )}

                    <button
                      type="button"
                      onClick={clearSelection}
                      style={{
                        height: "36px",
                        fontSize: "12px",
                        fontWeight: 600,
                        color: "#ff3b30",
                        background: "#fff0f0",
                        border: "1px solid #ffd5d2",
                        padding: "0 14px",
                        borderRadius: "8px",
                        cursor: "pointer",
                        display: "inline-flex",
                        alignItems: "center",
                      }}
                    >
                      Clear ({selectedFileIds.length})
                    </button>

                    <button
                      type="button"
                      onClick={handleOpenCreateModal}
                      style={{
                        height: "36px",
                        fontSize: "12px",
                        fontWeight: 700,
                        color: "#ffffff",
                        background: "#007aff",
                        border: "none",
                        padding: "0 16px",
                        borderRadius: "8px",
                        cursor: "pointer",
                        display: "inline-flex",
                        alignItems: "center",
                        gap: "6px",
                        boxShadow: "0 1px 3px rgba(0, 122, 255, 0.25)",
                      }}
                    >
                      + Create Batch with Selected ({selectedFileIds.length})
                    </button>
                  </>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={handleSelectNextReady}
                      style={{
                        height: "36px",
                        fontSize: "12px",
                        fontWeight: 700,
                        color: "#007aff",
                        background: "#eaf2ff",
                        border: "1px solid #b9d7ff",
                        padding: "0 14px",
                        borderRadius: "8px",
                        cursor: "pointer",
                        display: "inline-flex",
                        alignItems: "center",
                      }}
                    >
                      Select Next 10 Ready Candidates
                    </button>
                    <span className="embassy-selection-hint"
                      style={{
                        fontSize: "12px",
                        color: "#64748b",
                        fontWeight: 500,
                        display: "inline-flex",
                        alignItems: "center",
                        gap: "6px",
                        background: "#f8fafc",
                        padding: "6px 12px",
                        borderRadius: "8px",
                        border: "1px solid #e2e8f0",
                      }}
                    >
                      💡 Use the SL or checkbox to select or unselect a candidate.
                    </span>
                  </>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Count Header */}
        <div className="country-design-count">
          {activeTab === "ready"
            ? `Showing ${sortedCandidates.length ? (page - 1) * pageSize + 1 : 0}–${Math.min(page * pageSize, sortedCandidates.length)} of ${sortedCandidates.length} Total Candidates (${candidates.filter(c => c.isReadyForEmbassy).length} Ready, ${candidates.filter(c => c.docStatus === "MISSING_DOCS").length} Missing Docs, ${candidates.filter(c => c.docStatus === "EXPIRED").length} Expired, ${candidates.filter(c => c.wasPreviouslyRejected || c.docStatus === "RETURNED" || c.submissionStatus === "RETURNED").length} Embassy Rejected)`
            : activeTab === "active"
              ? `Showing 1–${activeBatches.length} of ${activeBatches.length} Active Embassy Lots`
              : activeTab === "history"
                ? `Showing 1–${stampedBatches.length} of ${stampedBatches.length} Completed Stamped Lots`
                : `Showing 1–${rejectedBatches.length} of ${rejectedBatches.length} Embassy Rejected Lots`}
        </div>

        {/* 5. Tab 1 Content: Ready to Submit Table */}
        {activeTab === "ready" && (
          <>
            <div style={{ width: "100%", overflowX: "auto", WebkitOverflowScrolling: "touch" }} className="country-design-table channel-partner-table">
              <table style={{ width: "100%", minWidth: "1250px", borderCollapse: "collapse", tableLayout: "auto" }}>
                <thead>
                  <tr>
                    <th
                      scope="col"
                      style={{ width: "45px", textAlign: "center", cursor: pageSelectableCandidates.length > 0 ? "pointer" : "default" }}
                      onClick={handleToggleSelectAllOnPage}
                      title="Select/unselect all visible candidates"
                    >
                      <input
                        type="checkbox"
                        checked={isAllSelectableChecked}
                        onChange={() => {}}
                        onClick={(e) => {
                          e.stopPropagation();
                          handleToggleSelectAllOnPage();
                        }}
                        style={{ cursor: "pointer" }}
                      />
                    </th>
                    <th
                      scope="col"
                      style={{ width: "50px", cursor: pageSelectableCandidates.length > 0 ? "pointer" : "default", userSelect: "none" }}
                      onClick={handleToggleSelectAllOnPage}
                      title="Click SL to select/unselect all visible candidates"
                    >
                      SL
                    </th>
                    <th scope="col" style={{ minWidth: "260px" }}>Candidate &amp; File</th>
                    <th scope="col" style={{ width: "180px" }}>Passport Info</th>
                    <th scope="col" style={{ width: "140px" }}>Medical (FIT)</th>
                    <th scope="col" style={{ width: "160px" }}>Saudi MOFA No.</th>
                    <th scope="col" style={{ width: "210px" }}>Readiness Checklist</th>
                    <th scope="col" style={{ width: "160px" }}>Status</th>
                    <th scope="col" style={{ width: "120px", whiteSpace: "nowrap" }}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {loading ? (
                    <tr>
                      <td colSpan={9} className="channel-partner-empty">Loading candidate readiness...</td>
                    </tr>
                  ) : candidates.length === 0 ? (
                    <tr>
                      <td colSpan={9} className="channel-partner-empty">No candidate dossiers found matching your filter criteria.</td>
                    </tr>
                  ) : (
                    paginatedCandidates.map((c, index) => {
                      const isSelected = selectedFileIds.includes(c.fileId);
                      const isAtEmbassy = c.submissionStatus === "AT_EMBASSY";
                      const isDifferentCountry = Boolean(activeBatchCountry && c.country !== activeBatchCountry);
                      const isCheckboxDisabled = isAtEmbassy || isDifferentCountry;
                      const tone = ["blue", "purple", "orange", "green"][index % 4];

                      return (
                        <tr key={c.fileId} className={`channel-partner-row tone-${tone} ${isSelected ? "selected-row" : ""}`} style={{ background: isSelected ? "#f0f7ff" : undefined }}>
                          <td
                            style={{ textAlign: "center", cursor: isCheckboxDisabled ? "not-allowed" : "pointer" }}
                            onClick={() => {
                              if (!isCheckboxDisabled) {
                                toggleSelectCandidate(c.fileId);
                              }
                            }}
                          >
                            {isDifferentCountry ? (
                              <div
                                style={{
                                  display: "inline-flex",
                                  alignItems: "center",
                                  justifyContent: "center",
                                  width: "20px",
                                  height: "20px",
                                  borderRadius: "6px",
                                  background: "#f1f5f9",
                                  border: "1px solid #cbd5e1",
                                  color: "#64748b",
                                  cursor: "not-allowed",
                                }}
                                title={`Locked: Destination is ${c.country}. Currently batching for "${activeBatchCountry}". Clear selection to switch country.`}
                              >
                                <Lock size={12} />
                              </div>
                            ) : isAtEmbassy ? (
                              <div
                                style={{
                                  display: "inline-flex",
                                  alignItems: "center",
                                  justifyContent: "center",
                                  width: "20px",
                                  height: "20px",
                                  borderRadius: "6px",
                                  background: "#eaf2ff",
                                  border: "1px solid #b9d7ff",
                                  color: "#007aff",
                                  cursor: "not-allowed",
                                }}
                                title={`Locked: Candidate is already at embassy in active batch ${c.currentBatchNo}`}
                              >
                                <Lock size={12} />
                              </div>
                            ) : (
                              <input
                                type="checkbox"
                                checked={isSelected}
                                onChange={() => {}}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  if (!isCheckboxDisabled) {
                                    toggleSelectCandidate(c.fileId);
                                  }
                                }}
                                style={{ cursor: "pointer", width: "16px", height: "16px" }}
                                title={isSelected ? "Click to unselect" : "Click to select"}
                              />
                            )}
                          </td>
                          <td
                            className="channel-partner-serial"
                            onClick={() => {
                              if (!isCheckboxDisabled) {
                                toggleSelectCandidate(c.fileId);
                              }
                            }}
                            style={{
                              cursor: isCheckboxDisabled ? "not-allowed" : "pointer",
                              userSelect: "none",
                              fontWeight: isSelected ? 700 : 500,
                              color: isSelected ? "#007aff" : undefined,
                            }}
                            title={
                              isDifferentCountry
                                ? `Locked: Batch target is ${activeBatchCountry}`
                                : isAtEmbassy
                                ? `Locked: Candidate is already at embassy in batch ${c.currentBatchNo}`
                                : isSelected
                                ? "Click SL to unselect candidate"
                                : "Click SL to select candidate"
                            }
                          >
                            {(page - 1) * pageSize + index + 1}
                          </td>
                          <td>
                            <div className="channel-partner-identity">
                              <div className="channel-partner-avatar">
                                {c.photoUrl ? (
                                  <img src={c.photoUrl} alt="" />
                                ) : (
                                  c.fullName.slice(0, 2).toUpperCase()
                                )}
                              </div>
                              <div>
                                <div style={{ display: "flex", alignItems: "center", gap: "6px", flexWrap: "wrap" }}>
                                  <Link href={`/file/${c.fileId}`} target="_blank">{c.fullName}</Link>
                                  {c.isReSubmission && (
                                    <span style={{ fontSize: "10.5px", padding: "1px 6px", borderRadius: "4px", background: "#fef3c7", color: "#b45309", border: "1px solid #fde68a", fontWeight: 700 }} title="Previously rejected by Embassy; documents now updated and ready to re-submit">
                                      🔄 Re-submission
                                    </span>
                                  )}
                                  {Boolean(c.embassyRejectionCount && c.embassyRejectionCount > 0) && (
                                    <button
                                      type="button"
                                      onClick={() => setHistoryModalCandidate(c)}
                                      style={{
                                        fontSize: "10.5px",
                                        padding: "1px 6px",
                                        borderRadius: "4px",
                                        background: "#fef2f2",
                                        color: "#dc2626",
                                        border: "1px solid #fca5a5",
                                        fontWeight: 700,
                                        cursor: "pointer",
                                        display: "inline-flex",
                                        alignItems: "center",
                                        gap: "3px",
                                      }}
                                      title={`Candidate has ${c.embassyRejectionCount} Embassy rejection(s). Click to view full history.`}
                                    >
                                      ✕ {c.embassyRejectionCount}x Rejected
                                    </button>
                                  )}
                                </div>
                                <small>
                                  {c.fileNo} • {c.country} ({c.profession})
                                  {c.assignedOfficerName && c.assignedOfficerName !== "Unassigned" && (
                                    <span style={{ marginLeft: "6px", color: "#0284c7", fontWeight: 600 }}>
                                      • Desk: {c.assignedOfficerName}
                                    </span>
                                  )}
                                </small>
                              </div>
                            </div>
                          </td>
                          <td>
                            <div className="channel-partner-contact">
                              <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
                                <span style={{ fontWeight: 600, color: c.passportStatus === "Expired" ? "#ff3b30" : undefined }}>
                                  {c.passportNumber || "No Passport"}
                                </span>
                                {c.passportStatus === "Expired" ? (
                                  <span style={{ fontSize: "10px", fontWeight: 700, padding: "1px 5px", borderRadius: "4px", background: "#fff0f0", color: "#ff3b30" }}>
                                    Expired
                                  </span>
                                ) : c.passportStatus === "Missing" ? (
                                  <span style={{ fontSize: "10px", fontWeight: 700, padding: "1px 5px", borderRadius: "4px", background: "#f2f2f7", color: "#8e8e93" }}>
                                    Missing
                                  </span>
                                ) : (
                                  <span style={{ fontSize: "10px", fontWeight: 600, padding: "1px 5px", borderRadius: "4px", background: "#e5f8eb", color: "#166534" }}>
                                    Valid
                                  </span>
                                )}
                              </div>
                              <small style={{ color: c.passportStatus === "Expired" ? "#ff3b30" : undefined }}>
                                {c.passportExpiry ? `Exp: ${c.passportExpiry}` : c.passportStatus === "Missing" ? "No Passport Record" : "Valid"}
                              </small>
                            </div>
                          </td>
                          <td>
                            {c.isMedicalExpired ? (
                              <span className="channel-partner-status inactive" style={{ background: "#fff0f0", color: "#ff3b30" }}>
                                ⚠️ Expired
                              </span>
                            ) : c.isMedicalFit ? (
                              <span className="channel-partner-status active">
                                ✓ FIT
                              </span>
                            ) : /unfit/i.test(c.medicalStatus) ? (
                              <span className="channel-partner-status inactive" style={{ background: "#fff0f0", color: "#ff3b30" }}>
                                ✕ UNFIT
                              </span>
                            ) : c.medicalStatus === "Missing" ? (
                              <span className="channel-partner-status inactive" style={{ background: "#f2f2f7", color: "#8e8e93" }}>
                                Missing
                              </span>
                            ) : (
                              <span className="channel-partner-status" style={{ background: "#fff4df", color: "#b45309" }}>
                                ⏳ {c.medicalStatus}
                              </span>
                            )}
                          </td>
                          <td>
                            {c.mofaNumber ? (
                              <span className="channel-partner-code">MOFA: {c.mofaNumber}</span>
                            ) : (
                              <span style={{ fontSize: "11px", color: "#b45309", background: "#fff8ee", border: "1px solid #fed7aa", padding: "2px 8px", borderRadius: "6px", fontWeight: 600 }}>
                                Missing MOFA
                              </span>
                            )}
                          </td>
                          <td>
                            {c.isReSubmission ? (
                              <span className="channel-partner-referrals has-candidates" style={{ background: "#ecfdf5", color: "#047857", border: "1px solid #a7f3d0" }}>
                                🔄 Re-submission Ready (All Docs)
                              </span>
                            ) : c.isReadyForEmbassy ? (
                              <span className="channel-partner-referrals has-candidates">
                                ✓ 100% Ready (All Docs)
                              </span>
                            ) : c.docStatus === "EXPIRED" ? (
                              <span className="channel-partner-referrals" style={{ background: "#fff0f0", color: "#ff3b30", border: "1px solid #fecaca" }} title={c.missingRequirements.join(", ")}>
                                ⚠️ {c.missingRequirements[0] || "Expired"}
                              </span>
                            ) : (
                              <span className="channel-partner-referrals" style={{ background: "#fff8ee", color: "#b45309", border: "1px solid #fed7aa" }} title={c.missingRequirements.join(", ")}>
                                Missing: {c.missingRequirements.join(", ")}
                              </span>
                            )}
                          </td>
                          <td>
                            {isAtEmbassy ? (
                              <span className="channel-partner-status" style={{ background: "#eaf2ff", color: "#007aff" }}>
                                🏛️ At Embassy ({c.currentBatchNo})
                              </span>
                            ) : c.submissionStatus === "STAMPED" ? (
                              <span className="channel-partner-status active">
                                ✓ Stamped
                              </span>
                            ) : c.isReSubmission ? (
                              <span className="channel-partner-status active" style={{ background: "#ecfdf5", color: "#047857", border: "1px solid #a7f3d0", fontWeight: 700 }}>
                                🔄 Ready (Re-submit{c.embassyRejectionCount ? ` • ${c.embassyRejectionCount}x Prev. Reject` : ""})
                              </span>
                            ) : c.submissionStatus === "RETURNED" || c.docStatus === "RETURNED" ? (
                              <span className="channel-partner-status inactive" style={{ background: "#fee2e2", color: "#dc2626", border: "1px solid #fecaca", fontWeight: 700 }}>
                                ✕ Embassy : Reject ({c.embassyRejectionCount || 1}x)
                              </span>
                            ) : c.docStatus === "READY" ? (
                              <span className="channel-partner-status active">
                                ● Ready to Bundle
                              </span>
                            ) : c.docStatus === "EXPIRED" ? (
                              <span className="channel-partner-status inactive" style={{ background: "#fff0f0", color: "#ff3b30" }}>
                                ● Expired
                              </span>
                            ) : (
                              <span className="channel-partner-status" style={{ background: "#fff4df", color: "#b45309" }}>
                                ● Missing Docs
                              </span>
                            )}
                          </td>
                          <td>
                            <div style={{ display: "inline-flex", alignItems: "center", gap: "6px" }}>
                              <Link
                                href={`/file/${c.fileId}`}
                                target="_blank"
                                style={{
                                  height: "28px",
                                  padding: "0 10px",
                                  borderRadius: "8px",
                                  background: "#eaf2ff",
                                  color: "#007aff",
                                  fontSize: "11px",
                                  fontWeight: 600,
                                  textDecoration: "none",
                                  display: "inline-flex",
                                  alignItems: "center",
                                  whiteSpace: "nowrap",
                                }}
                              >
                                Open File
                              </Link>
                              {Boolean(c.embassyRejectionCount && c.embassyRejectionCount > 0) && (
                                <button
                                  type="button"
                                  onClick={() => setHistoryModalCandidate(c)}
                                  style={{
                                    height: "28px",
                                    padding: "0 8px",
                                    fontSize: "11px",
                                    background: "#fef2f2",
                                    color: "#dc2626",
                                    border: "1px solid #fecaca",
                                    borderRadius: "8px",
                                    cursor: "pointer",
                                    fontWeight: 700,
                                    display: "inline-flex",
                                    alignItems: "center",
                                    gap: "3px",
                                    whiteSpace: "nowrap",
                                  }}
                                  title="View Embassy Submission & Rejection History"
                                >
                                  📜 History ({c.embassyRejectionCount}x)
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>

            {/* Pagination footer matching exact design */}
            <div className="country-design-pagination">
              <span>{sortedCandidates.length} Total Candidates</span>
              <div>
                <button
                  data-action-ui="neutral"
                  data-action-size="normal"
                  type="button"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                >
                  ← Previous
                </button>
                <span className="country-design-page-indicator">
                  Page {page} of {totalCandidatePages}
                </span>
                <button
                  data-action-ui="neutral"
                  data-action-size="normal"
                  type="button"
                  disabled={page >= totalCandidatePages}
                  onClick={() => setPage((p) => Math.min(totalCandidatePages, p + 1))}
                >
                  Next →
                </button>
              </div>
            </div>
          </>
        )}

        {/* 6. Tab 2 & 3: Active Batches / Stamped History / Reject History */}
        {(activeTab === "active" || activeTab === "history" || activeTab === "rejected") && (
          <>
            <div style={{ width: "100%", overflowX: "auto", WebkitOverflowScrolling: "touch" }} className="country-design-table channel-partner-table">
              <table style={{ width: "100%", minWidth: "1280px", borderCollapse: "collapse", tableLayout: "auto" }}>
                <thead>
                  <tr>
                    <th scope="col" style={{ width: "50px" }}>SL</th>
                    <th scope="col" style={{ width: "160px" }}>Batch No.</th>
                    <th scope="col" style={{ minWidth: "260px" }}>Submission Center &amp; Target</th>
                    <th scope="col" style={{ width: "180px" }}>Enclosed Passports</th>
                    <th scope="col" style={{ minWidth: "200px" }}>Officer / Contact</th>
                    <th scope="col" style={{ width: "140px" }}>Status</th>
                    <th scope="col" style={{ minWidth: "320px", whiteSpace: "nowrap" }}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {displayedBatches.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="channel-partner-empty">
                        {activeTab === "active"
                          ? "No active batches currently at embassy. Switch to 'Ready to Submit' to create a batch."
                          : activeTab === "history"
                          ? "No completed stamped submission records found."
                          : "No rejected / returned submission records found."}
                      </td>
                    </tr>
                  ) : (
                    paginatedBatches.map((batch, index) => {
                      const isExpanded = expandedBatchIds.includes(batch.id);
                      const isStamped = batch.status === "STAMPED" || (batch.status === "PARTIAL" && activeTab === "history");
                      const isRejected = batch.status === "RETURNED" || activeTab === "rejected";
                      const tone = isRejected ? "orange" : isStamped ? "green" : "blue";
                      const stampedCount = batch.items.filter((i) => i.status === "STAMPED").length;
                      const returnedCount = batch.items.filter((i) => i.status === "RETURNED" || i.status === "REJECTED").length;

                      return (
                        <React.Fragment key={batch.id}>
                          <tr className={`channel-partner-row tone-${tone}`}>
                            <td className="channel-partner-serial">{(page - 1) * pageSize + index + 1}</td>
                            <td>
                              <span className="channel-partner-code">{batch.batchNo}</span>
                            </td>
                            <td>
                              <div className="channel-partner-identity">
                                <div className="channel-partner-avatar">
                                  <Landmark size={15} />
                                </div>
                                <div>
                                  <span style={{ fontWeight: 600, color: "#1d1d1f", fontSize: "13px" }}>{batch.centerName}</span>
                                  <small>{batch.country} • Submitted: {batch.submissionDate.slice(0, 10)}</small>
                                </div>
                              </div>
                            </td>
                            <td>
                              <button
                                type="button"
                                onClick={() => setManifestBatch(batch)}
                                className="channel-partner-referrals has-candidates"
                                style={{
                                  border: "none",
                                  cursor: "pointer",
                                  display: "inline-flex",
                                  alignItems: "center",
                                  gap: "5px",
                                }}
                                title="View Manifest Modal"
                              >
                                <Eye size={12} /> {batch.items.length} Passports Enclosed
                              </button>
                            </td>
                            <td>
                              <div className="channel-partner-contact">
                                <span>{batch.submittedBy || "Authorized Representative"}</span>
                                <small>{batch.contactPhone || "No Phone Recorded"}</small>
                              </div>
                            </td>
                            <td>
                              <span
                                className={`channel-partner-status ${isStamped ? "active" : isRejected ? "inactive" : "inactive"}`}
                                style={{
                                  background:
                                    isRejected && returnedCount > 0 && activeTab === "rejected"
                                      ? "#fee2e2"
                                      : isStamped
                                      ? "#e5f8eb"
                                      : batch.status === "PARTIAL"
                                      ? "#eff6ff"
                                      : "#fff4df",
                                  color:
                                    isRejected && returnedCount > 0 && activeTab === "rejected"
                                      ? "#dc2626"
                                      : isStamped
                                      ? "#34c759"
                                      : batch.status === "PARTIAL"
                                      ? "#0284c7"
                                      : "#ff9500",
                                }}
                              >
                                {batch.status === "STAMPED"
                                  ? "✓ Visas Stamped"
                                  : batch.status === "PARTIAL"
                                  ? activeTab === "rejected"
                                    ? `✕ ${returnedCount} Rejected (${stampedCount} Stamped)`
                                    : `✓ ${stampedCount} Stamped (${returnedCount} Rejected)`
                                  : batch.status === "RETURNED"
                                  ? "✕ All Rejected"
                                  : "🏛️ At Embassy"}
                              </span>
                            </td>
                            <td style={{ whiteSpace: "nowrap", padding: "10px 14px" }}>
                              <div style={{ display: "inline-flex", alignItems: "center", gap: "6px", flexWrap: "nowrap", whiteSpace: "nowrap" }}>
                                <button
                                  type="button"
                                  onClick={() => setPrintBatch(batch)}
                                  style={{
                                    height: "30px",
                                    padding: "0 10px",
                                    borderRadius: "8px",
                                    background: "#eaf2ff",
                                    color: "#007aff",
                                    border: "none",
                                    fontSize: "11.5px",
                                    fontWeight: 600,
                                    cursor: "pointer",
                                    display: "inline-flex",
                                    alignItems: "center",
                                    gap: "5px",
                                    whiteSpace: "nowrap",
                                    flexShrink: 0,
                                  }}
                                >
                                  <Printer size={13} /> Print Challan
                                </button>

                                {batch.status === "AT_EMBASSY" && (
                                  <button
                                    type="button"
                                    onClick={() => handleUpdateBatchStatus(batch.id, "STAMPED")}
                                    style={{
                                      height: "30px",
                                      padding: "0 10px",
                                      borderRadius: "8px",
                                      background: "#e5f8eb",
                                      color: "#34c759",
                                      border: "none",
                                      fontSize: "11.5px",
                                      fontWeight: 600,
                                      cursor: "pointer",
                                      display: "inline-flex",
                                      alignItems: "center",
                                      gap: "5px",
                                      whiteSpace: "nowrap",
                                      flexShrink: 0,
                                    }}
                                  >
                                    <CheckCircle2 size={13} /> Mark Stamped
                                  </button>
                                )}

                                <button
                                  type="button"
                                  onClick={() => setManifestBatch(batch)}
                                  title="View Enclosed Passports Manifest"
                                  style={{
                                    width: "30px",
                                    height: "30px",
                                    borderRadius: "8px",
                                    background: "#f2f2f7",
                                    color: "#1d1d1f",
                                    border: "none",
                                    display: "grid",
                                    placeItems: "center",
                                    cursor: "pointer",
                                    flexShrink: 0,
                                  }}
                                >
                                  <Eye size={14} />
                                </button>

                                {(batch.status === "AT_EMBASSY" || isSuperAdmin) && (
                                  <button
                                    type="button"
                                    onClick={() => handleDeleteBatch(batch.id)}
                                    title="Delete Batch"
                                    style={{
                                      width: "30px",
                                      height: "30px",
                                      borderRadius: "8px",
                                      background: "#fff0f0",
                                      color: "#ff3b30",
                                      border: "none",
                                      display: "grid",
                                      placeItems: "center",
                                      cursor: "pointer",
                                      flexShrink: 0,
                                    }}
                                  >
                                    <Trash2 size={14} />
                                  </button>
                                )}
                              </div>
                            </td>
                          </tr>
                        </React.Fragment>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>

            {/* Pagination footer matching exact design */}
            <div className="country-design-pagination">
              <span>{displayedBatches.length} Total {activeTab === "active" ? "Active Embassy Lots" : "Completed Submission Lots"}</span>
              <div>
                <button
                  data-action-ui="neutral"
                  data-action-size="normal"
                  type="button"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                >
                  ← Previous
                </button>
                <span className="country-design-page-indicator">
                  Page {page} of {totalBatchPages}
                </span>
                <button
                  data-action-ui="neutral"
                  data-action-size="normal"
                  type="button"
                  disabled={page >= totalBatchPages}
                  onClick={() => setPage((p) => Math.min(totalBatchPages, p + 1))}
                >
                  Next →
                </button>
              </div>
            </div>
          </>
        )}
      </div>

      {/* 7. Create Embassy Batch Modal */}
      {showCreateModal && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(15, 23, 42, 0.65)",
            backdropFilter: "blur(4px)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            zIndex: 1000,
            padding: "20px",
          }}
        >
          <div
            style={{
              background: "#ffffff",
              borderRadius: "16px",
              width: "100%",
              maxWidth: "680px",
              maxHeight: "90vh",
              overflowY: "auto",
              boxShadow: "0 20px 40px rgba(0,0,0,0.2)",
            }}
          >
            {/* Modal Header */}
            <div style={{ padding: "20px 24px", borderBottom: "1px solid #e2e8f0", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                <Landmark size={22} color="#007aff" />
                <h2 style={{ margin: 0, fontSize: "18px", fontWeight: 800, color: "#1d1d1f" }}>
                  Create Embassy Submission Batch ({selectedFileIds.length} Passports)
                  {!isSuperAdmin && (
                    <span style={{ marginLeft: "8px", fontSize: "11px", fontWeight: 600, color: "#0284c7", background: "#e0f2fe", padding: "2px 8px", borderRadius: "10px" }}>
                      My Desk Only
                    </span>
                  )}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                style={{ background: "none", border: "none", cursor: "pointer", color: "#8e8e93" }}
              >
                <X size={20} />
              </button>
            </div>

              {/* Selected Candidates Summary */}
            <form onSubmit={handleCreateBatch} style={{ padding: "24px", display: "flex", flexDirection: "column", gap: "16px" }}>
              {uniqueSelectedCountries.length > 1 && (
                <div style={{ padding: "12px 16px", borderRadius: "10px", background: "#fff0f0", border: "1px solid #fecdd3", color: "#9f1239", fontSize: "12px" }}>
                  <div style={{ fontWeight: 800, marginBottom: "4px", display: "flex", alignItems: "center", gap: "6px" }}>
                    <AlertTriangle size={16} /> Mixed Destination Countries Detected!
                  </div>
                  <div style={{ marginBottom: "10px" }}>
                    An embassy submission batch and official manifest can only be submitted to a single destination embassy or visa center. You have selected candidates for: <b>{uniqueSelectedCountries.join(", ")}</b>.
                  </div>
                  <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", alignItems: "center" }}>
                    <span style={{ fontWeight: 700 }}>Choose batch to create now:</span>
                    {uniqueSelectedCountries.map((cName) => {
                      const count = selectedCandidatesList.filter((c) => c.country === cName).length;
                      return (
                        <button
                          key={cName}
                          type="button"
                          onClick={() => {
                            const onlyThisCountry = selectedCandidatesList.filter((c) => c.country === cName).map((c) => c.fileId);
                            setSelectedFileIds(onlyThisCountry);
                            const centerName = getCenterForCountry(cName);
                            setFormData((prev) => ({ ...prev, country: cName, centerName }));
                          }}
                          style={{
                            padding: "6px 12px",
                            borderRadius: "6px",
                            background: "#ffffff",
                            border: "1px solid #e11d48",
                            color: "#e11d48",
                            fontWeight: 700,
                            cursor: "pointer",
                            fontSize: "11px",
                          }}
                        >
                          Create {cName} Batch Only ({count})
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {selectedCandidatesList.some((c) => !c.isReadyForEmbassy) && uniqueSelectedCountries.length <= 1 && (
                <div style={{ padding: "10px 14px", borderRadius: "8px", background: "#fff8ee", border: "1px solid #fed7aa", color: "#b45309", fontSize: "12px", display: "flex", alignItems: "center", gap: "8px" }}>
                  <AlertTriangle size={15} style={{ flexShrink: 0 }} />
                  <span>
                    <b>Notice:</b> {selectedCandidatesList.filter((c) => !c.isReadyForEmbassy).length} selected candidate(s) have pending/missing documents. They will still be included in this embassy batch manifest.
                  </span>
                </div>
              )}

              <div style={{ background: "#f8fafc", padding: "14px 16px", borderRadius: "10px", border: "1px solid #e2e8f0" }}>
                <div style={{ fontSize: "11px", fontWeight: 700, color: "#64748b", textTransform: "uppercase", marginBottom: "8px" }}>
                  SELECTED CANDIDATES ({selectedCandidatesList.length}):
                </div>
                <div style={{ display: "flex", flexWrap: "wrap", gap: "6px", maxHeight: "100px", overflowY: "auto" }}>
                  {selectedCandidatesList.length === 0 ? (
                    <span style={{ fontSize: "12px", color: "#8e8e93" }}>No candidates currently selected. You can select candidates on the main table or proceed.</span>
                  ) : (
                    selectedCandidatesList.map((c, i) => (
                      <span
                        key={c.fileId}
                        style={{
                          fontSize: "11px",
                          fontWeight: 600,
                          background: c.isReadyForEmbassy ? "#ffffff" : "#fff8ee",
                          border: `1px solid ${c.isReadyForEmbassy ? "#cbd5e1" : "#fed7aa"}`,
                          padding: "3px 8px",
                          borderRadius: "6px",
                          display: "flex",
                          alignItems: "center",
                          gap: "4px",
                        }}
                      >
                        <b>#{i + 1}</b> {c.fullName} ({c.passportNumber || "No Passport"}) • <i>{c.country}</i>
                        {!c.isReadyForEmbassy && (
                          <span style={{ fontSize: "10px", color: "#b45309", fontWeight: 700 }}>
                            [{c.missingRequirements[0] || "Incomplete"}]
                          </span>
                        )}
                      </span>
                    ))
                  )}
                </div>
              </div>

              {/* Form Fields */}
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "14px" }}>
                <div>
                  <label style={{ fontSize: "12px", fontWeight: 700, color: "#334155", display: "block", marginBottom: "4px" }}>
                    Submission Center / Embassy *
                  </label>
                  <input
                    type="text"
                    required
                    value={formData.centerName}
                    onChange={(e) => setFormData({ ...formData, centerName: e.target.value })}
                    list="centers-list"
                    style={{ width: "100%", height: "38px", padding: "0 10px", borderRadius: "8px", border: "1px solid #cbd5e1", fontSize: "13px" }}
                  />
                  <datalist id="centers-list">
                    <option value="Tasheer VFS Center, Dhaka" />
                    <option value="Royal Embassy of Saudi Arabia, Dhaka" />
                    <option value="Dubai / UAE Visa Center, Dhaka" />
                    <option value="Embassy of the Sultanate of Oman, Dhaka" />
                    <option value="Qatar Visa Center (QVC), Dhaka" />
                    <option value="VFS Global Center, Dhaka" />
                  </datalist>
                </div>

                <div>
                  <label style={{ fontSize: "12px", fontWeight: 700, color: "#334155", display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "4px" }}>
                    <span>Destination Country *</span>
                    <span style={{ fontSize: "11px", fontWeight: 600, color: "#64748b", display: "inline-flex", alignItems: "center", gap: "4px" }}>
                      <Lock size={11} /> Auto-locked from dossier
                    </span>
                  </label>
                  <div
                    style={{
                      width: "100%",
                      height: "38px",
                      padding: "0 12px",
                      borderRadius: "8px",
                      border: "1px solid #cbd5e1",
                      background: "#f1f5f9",
                      fontSize: "13px",
                      fontWeight: 700,
                      color: "#0f172a",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      cursor: "not-allowed",
                    }}
                    title="Destination country is auto-locked from the selected candidate files and cannot be changed."
                  >
                    <span>{formData.country || "Not specified"}</span>
                    <Lock size={14} color="#64748b" />
                  </div>
                  <input type="hidden" name="country" value={formData.country} />
                </div>

                <div>
                  <label style={{ fontSize: "12px", fontWeight: 700, color: "#334155", display: "block", marginBottom: "4px" }}>
                    Submission Date *
                  </label>
                  <input
                    type="date"
                    required
                    value={formData.submissionDate}
                    onChange={(e) => setFormData({ ...formData, submissionDate: e.target.value })}
                    style={{ width: "100%", height: "38px", padding: "0 10px", borderRadius: "8px", border: "1px solid #cbd5e1", fontSize: "13px" }}
                  />
                </div>

                <div>
                  <label style={{ fontSize: "12px", fontWeight: 700, color: "#334155", display: "block", marginBottom: "4px" }}>
                    Expected Return Date (Optional)
                  </label>
                  <input
                    type="date"
                    value={formData.expectedReturn}
                    onChange={(e) => setFormData({ ...formData, expectedReturn: e.target.value })}
                    style={{ width: "100%", height: "38px", padding: "0 10px", borderRadius: "8px", border: "1px solid #cbd5e1", fontSize: "13px" }}
                  />
                </div>

                <div>
                  <label style={{ fontSize: "12px", fontWeight: 700, color: "#334155", display: "block", marginBottom: "4px" }}>
                    Submission Representative / Officer
                  </label>
                  <input
                    type="text"
                    value={formData.submittedBy}
                    onChange={(e) => setFormData({ ...formData, submittedBy: e.target.value })}
                    placeholder="e.g. Md. Kabir (Messenger)"
                    style={{ width: "100%", height: "38px", padding: "0 10px", borderRadius: "8px", border: "1px solid #cbd5e1", fontSize: "13px" }}
                  />
                </div>

                <div>
                  <label style={{ fontSize: "12px", fontWeight: 700, color: "#334155", display: "block", marginBottom: "4px" }}>
                    Representative Phone
                  </label>
                  <input
                    type="text"
                    value={formData.contactPhone}
                    onChange={(e) => setFormData({ ...formData, contactPhone: e.target.value })}
                    placeholder="+880 1..."
                    style={{ width: "100%", height: "38px", padding: "0 10px", borderRadius: "8px", border: "1px solid #cbd5e1", fontSize: "13px" }}
                  />
                </div>
              </div>

              <div>
                <label style={{ fontSize: "12px", fontWeight: 700, color: "#334155", display: "block", marginBottom: "4px" }}>
                  Enclosed Documents Summary
                </label>
                <input
                  type="text"
                  value={formData.docsSummary}
                  onChange={(e) => setFormData({ ...formData, docsSummary: e.target.value })}
                  style={{ width: "100%", height: "38px", padding: "0 10px", borderRadius: "8px", border: "1px solid #cbd5e1", fontSize: "13px" }}
                />
              </div>

              <div>
                <label style={{ fontSize: "12px", fontWeight: 700, color: "#334155", display: "block", marginBottom: "4px" }}>
                  Batch Remarks / Special Instructions
                </label>
                <textarea
                  rows={2}
                  value={formData.remarks}
                  onChange={(e) => setFormData({ ...formData, remarks: e.target.value })}
                  placeholder="Enter any token slot time or notes..."
                  style={{ width: "100%", padding: "8px 10px", borderRadius: "8px", border: "1px solid #cbd5e1", fontSize: "13px" }}
                />
              </div>

              {/* Action Buttons */}
              <div style={{ display: "flex", justifyContent: "flex-end", gap: "10px", marginTop: "10px", paddingTop: "14px", borderTop: "1px solid #e2e8f0" }}>
                <button
                  type="button"
                  onClick={() => setShowCreateModal(false)}
                  style={{ padding: "9px 18px", borderRadius: "8px", border: "1px solid #cbd5e1", background: "#ffffff", fontSize: "13px", fontWeight: 600, cursor: "pointer" }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting || selectedFileIds.length === 0 || uniqueSelectedCountries.length > 1}
                  title={uniqueSelectedCountries.length > 1 ? "Please select one country batch above before proceeding" : ""}
                  style={{
                    padding: "9px 20px",
                    borderRadius: "8px",
                    border: "none",
                    background: uniqueSelectedCountries.length > 1 ? "#94a3b8" : "#007aff",
                    color: "#ffffff",
                    fontSize: "13px",
                    fontWeight: 700,
                    cursor: submitting || selectedFileIds.length === 0 || uniqueSelectedCountries.length > 1 ? "not-allowed" : "pointer",
                    display: "flex",
                    alignItems: "center",
                    gap: "6px",
                  }}
                >
                  {submitting ? "Creating Batch..." : "Confirm & Dispatch Batch"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 8. Official Printable Delivery Challan Modal */}
      {printBatch && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(15, 23, 42, 0.75)",
            backdropFilter: "blur(5px)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            zIndex: 1100,
            padding: "20px",
          }}
        >
          <div
            style={{
              background: "#ffffff",
              borderRadius: "16px",
              width: "100%",
              maxWidth: "850px",
              maxHeight: "92vh",
              display: "flex",
              flexDirection: "column",
              overflow: "hidden",
              boxShadow: "0 25px 50px rgba(0,0,0,0.25)",
            }}
          >
            {/* Modal Header & Print button */}
            <div style={{ padding: "14px 20px", background: "#f8fafc", borderBottom: "1px solid #e2e8f0", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <div style={{ fontSize: "14px", fontWeight: 700, color: "#334155" }}>
                Printable Embassy Delivery Challan
              </div>
              <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                {challanPdfUrl && (
                  <a
                    href={challanPdfUrl}
                    download={`Embassy-Challan-${printBatch.batchNo}.pdf`}
                    style={{
                      background: "#eef2ff",
                      color: "#4338ca",
                      border: "1px solid #c7d2fe",
                      padding: "7px 14px",
                      borderRadius: "8px",
                      fontSize: "12.5px",
                      fontWeight: 700,
                      textDecoration: "none",
                      display: "flex",
                      alignItems: "center",
                      gap: "6px",
                    }}
                  >
                    Download PDF
                  </a>
                )}
                <button
                  type="button"
                  onClick={printChallanPdf}
                  disabled={!challanPdfUrl}
                  style={{
                    background: "#007aff",
                    color: "#ffffff",
                    border: "none",
                    padding: "7px 16px",
                    borderRadius: "8px",
                    fontSize: "12.5px",
                    fontWeight: 700,
                    cursor: challanPdfUrl ? "pointer" : "default",
                    opacity: challanPdfUrl ? 1 : 0.55,
                    display: "flex",
                    alignItems: "center",
                    gap: "6px",
                  }}
                >
                  <Printer size={15} /> Print Challan
                </button>
                <button
                  type="button"
                  onClick={() => setPrintBatch(null)}
                  style={{ background: "none", border: "none", cursor: "pointer", color: "#64748b" }}
                >
                  <X size={20} />
                </button>
              </div>
            </div>

            {/* PDF preview of the challan */}
            <div style={{ flex: 1, minHeight: "70vh", background: "#e2e8f0", display: "flex", alignItems: "center", justifyContent: "center" }}>
              {challanPdfUrl ? (
                <iframe
                  ref={pdfFrameRef}
                  title="Embassy Delivery Challan PDF"
                  src={`${challanPdfUrl}#toolbar=0&navpanes=0&view=FitH`}
                  style={{ width: "100%", height: "100%", minHeight: "70vh", border: 0, background: "#ffffff" }}
                />
              ) : challanPdfError ? (
                <div style={{ color: "#b91c1c", fontSize: "13px", fontWeight: 600 }}>Could not prepare the PDF. Close and open the challan again.</div>
              ) : (
                <div style={{ color: "#475569", fontSize: "13px", fontWeight: 600 }}>Preparing PDF…</div>
              )}
            </div>

            {/* Source page for the PDF (A4 width, rendered off-screen behind the app) */}
            {createPortal(
            <div
              ref={printRef}
              style={{
                position: "fixed",
                left: 0,
                top: 0,
                zIndex: -1,
                width: "794px",
                padding: "44px 48px",
                background: "#ffffff",
                color: "#0f172a",
                fontFamily: "Arial, sans-serif",
                pointerEvents: "none",
              }}
            >
              {/* Agency Header */}
              <div style={{ textAlign: "center", borderBottom: "2px solid #0f172a", paddingBottom: "16px", marginBottom: "20px" }}>
                <h1 style={{ margin: "0 0 4px", fontSize: "22px", fontWeight: 900, textTransform: "uppercase", letterSpacing: "1px" }}>
                  INTERNATIONAL RECRUITMENT AGENCY
                </h1>
                <div style={{ fontSize: "12px", color: "#475569", fontWeight: 600 }}>
                  Approved by Govt. of Bangladesh (RL License # 1234) • Dhaka, Bangladesh
                </div>
                <div style={{ marginTop: "10px", display: "inline-block", background: "#0f172a", color: "#ffffff", padding: "4px 16px", borderRadius: "4px", fontSize: "13px", fontWeight: 800, textTransform: "uppercase", letterSpacing: "0.5px" }}>
                  EMBASSY SUBMISSION MANIFEST / DELIVERY CHALLAN
                </div>
              </div>

              {/* Challan Metadata */}
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "16px", background: "#f8fafc", padding: "14px 18px", borderRadius: "8px", border: "1px solid #e2e8f0", marginBottom: "22px", fontSize: "12px" }}>
                <div>
                  <div><b>Challan / Batch No:</b> <span style={{ fontFamily: "monospace", fontSize: "13px", color: "#007aff" }}>{printBatch.batchNo}</span></div>
                  <div style={{ marginTop: "4px" }}><b>Submission Center:</b> {printBatch.centerName}</div>
                  <div style={{ marginTop: "4px" }}><b>Target Country:</b> {printBatch.country}</div>
                  {printBatch.tokenNumber && <div style={{ marginTop: "4px" }}><b>Token / Slip No:</b> {printBatch.tokenNumber}</div>}
                </div>
                <div>
                  <div><b>Submission Date:</b> {printBatch.submissionDate.slice(0, 10)}</div>
                  <div style={{ marginTop: "4px" }}><b>Representative:</b> {printBatch.submittedBy || "Agency Messenger"}</div>
                  <div style={{ marginTop: "4px" }}><b>Contact Phone:</b> {printBatch.contactPhone || "+880..."}</div>
                  <div style={{ marginTop: "4px" }}><b>Total Passports:</b> <b>{printBatch.items.length} Nos</b></div>
                </div>
              </div>

              {/* Candidates Manifest Table */}
              <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "12px", marginBottom: "24px" }}>
                <thead>
                  <tr style={{ background: "#0f172a", color: "#ffffff", textAlign: "left" }}>
                    <th style={{ padding: "8px 10px", width: "35px" }}>SL</th>
                    <th style={{ padding: "8px 10px" }}>Candidate Name</th>
                    <th style={{ padding: "8px 10px" }}>Passport Number</th>
                    <th style={{ padding: "8px 10px" }}>MOFA Number</th>
                    <th style={{ padding: "8px 10px" }}>Profession</th>
                    <th style={{ padding: "8px 10px", textAlign: "center" }}>Enclosed Documents</th>
                  </tr>
                </thead>
                <tbody>
                  {printBatch.items.map((item, idx) => (
                    <tr key={item.id} style={{ borderBottom: "1px solid #cbd5e1" }}>
                      <td style={{ padding: "8px 10px", fontWeight: 700 }}>{idx + 1}</td>
                      <td style={{ padding: "8px 10px", fontWeight: 700 }}>{item.candidateName}</td>
                      <td style={{ padding: "8px 10px", fontFamily: "monospace", fontWeight: 700 }}>{item.passportNumber}</td>
                      <td style={{ padding: "8px 10px" }}>{item.mofaNumber || "Allocated"}</td>
                      <td style={{ padding: "8px 10px" }}>{item.profession || "Labor"}</td>
                      <td style={{ padding: "8px 10px", textAlign: "center", fontSize: "11px" }}>
                        [✓] Passport [✓] Medical [✓] MOFA
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>

              {/* Enclosed Documents Checklist */}
              <div style={{ border: "1px dashed #94a3b8", padding: "10px 14px", borderRadius: "6px", marginBottom: "36px", fontSize: "11.5px" }}>
                <b>Enclosed Summary:</b> {printBatch.docsSummary || "Original Passports, GAMCA Medical FIT Slips, MOFA Slips, Photographs"}
              </div>

              {/* Signature Blocks */}
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "40px", paddingTop: "40px" }}>
                <div style={{ textAlign: "center", borderTop: "1px solid #0f172a", paddingTop: "8px" }}>
                  <div style={{ fontSize: "12px", fontWeight: 800 }}>SUBMITTED BY</div>
                  <div style={{ fontSize: "11px", color: "#64748b" }}>{printBatch.submittedBy || "Agency Authorized Representative"}</div>
                  <div style={{ fontSize: "11px", color: "#94a3b8", marginTop: "2px" }}>Signature &amp; Date</div>
                </div>

                <div style={{ textAlign: "center", borderTop: "1px solid #0f172a", paddingTop: "8px" }}>
                  <div style={{ fontSize: "12px", fontWeight: 800 }}>RECEIVED BY</div>
                  <div style={{ fontSize: "11px", color: "#64748b" }}>Embassy / Tasheer VFS Official</div>
                  <div style={{ fontSize: "11px", color: "#94a3b8", marginTop: "2px" }}>Seal, Signature &amp; Date</div>
                </div>
              </div>
            </div>,
            document.body,
            )}
          </div>
        </div>
      )}

      {/* 9. Enclosed Candidate Passports Manifest Modal */}
      {manifestBatch && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(15, 23, 42, 0.65)",
            backdropFilter: "blur(4px)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            zIndex: 1050,
            padding: "20px",
          }}
        >
          <div
            style={{
              background: "#ffffff",
              borderRadius: "16px",
              width: "100%",
              maxWidth: "1080px",
              maxHeight: "90vh",
              display: "flex",
              flexDirection: "column",
              overflow: "hidden",
              boxShadow: "0 20px 40px rgba(0,0,0,0.2)",
            }}
          >
            {/* Modal Header */}
            <div
              style={{
                padding: "18px 24px",
                borderBottom: "1px solid #e2e8f0",
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                background: "#f8fafc",
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
                <div
                  style={{
                    width: "40px",
                    height: "40px",
                    borderRadius: "10px",
                    background: manifestBatch.status === "STAMPED" ? "#e5f8eb" : "#eaf2ff",
                    color: manifestBatch.status === "STAMPED" ? "#34c759" : "#007aff",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  <Landmark size={20} />
                </div>
                <div>
                  <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                    <h2 style={{ margin: 0, fontSize: "16px", fontWeight: 800, color: "#0f172a" }}>
                      Enclosed Candidate Passports Manifest ({manifestBatch.items.length})
                    </h2>
                    <span
                      style={{
                        fontSize: "11px",
                        fontWeight: 700,
                        padding: "2px 8px",
                        borderRadius: "6px",
                        background:
                          manifestBatch.status === "STAMPED"
                            ? "#e5f8eb"
                            : manifestBatch.status === "PARTIAL"
                            ? "#eff6ff"
                            : "#fff4df",
                        color:
                          manifestBatch.status === "STAMPED"
                            ? "#34c759"
                            : manifestBatch.status === "PARTIAL"
                            ? "#0284c7"
                            : "#ff9500",
                      }}
                    >
                      {manifestBatch.status === "STAMPED"
                        ? "✓ Visas Stamped"
                        : manifestBatch.status === "PARTIAL"
                        ? "⚡ Partial Outcome"
                        : "🏛️ At Embassy"}
                    </span>
                  </div>
                  <div style={{ fontSize: "12px", color: "#64748b", marginTop: "2px" }}>
                    Batch <b>#{manifestBatch.batchNo}</b> • {manifestBatch.centerName} ({manifestBatch.country})
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setManifestBatch(null)}
                style={{ background: "none", border: "none", cursor: "pointer", color: "#64748b" }}
              >
                <X size={20} />
              </button>
            </div>

            {/* Meta Strip */}
            <div
              style={{
                padding: "12px 24px",
                background: "#ffffff",
                borderBottom: "1px solid #f1f5f9",
                display: "grid",
                gridTemplateColumns: "1fr 1fr",
                gap: "12px",
                fontSize: "12px",
              }}
            >
              <div>
                <span style={{ color: "#64748b" }}>Submission Date: </span>
                <b>{manifestBatch.submissionDate.slice(0, 10)}</b>
                {manifestBatch.tokenNumber && (
                  <span style={{ marginLeft: "12px" }}>
                    <span style={{ color: "#64748b" }}>Token / Slip: </span>
                    <b>#{manifestBatch.tokenNumber}</b>
                  </span>
                )}
              </div>
              <div>
                <span style={{ color: "#64748b" }}>Representative: </span>
                <b>{manifestBatch.submittedBy || "Authorized Representative"}</b>
                {manifestBatch.contactPhone && (
                  <span style={{ color: "#64748b", marginLeft: "4px" }}>({manifestBatch.contactPhone})</span>
                )}
              </div>
            </div>

            {/* Candidates Table */}
            <div style={{ padding: "16px 24px", overflowY: "auto", flex: 1 }}>
              <div style={{ width: "100%", overflowX: "auto" }}>
                <table style={{ width: "100%", minWidth: "980px", borderCollapse: "collapse", fontSize: "12.5px" }}>
                  <thead>
                    <tr style={{ background: "#f8fafc", color: "#64748b", fontWeight: 700, borderBottom: "1px solid #e2e8f0", textAlign: "left" }}>
                      <th style={{ padding: "10px 12px", width: "45px" }}>SL</th>
                      <th style={{ padding: "10px 12px", minWidth: "220px" }}>Candidate Name</th>
                      <th style={{ padding: "10px 12px", width: "160px" }}>Passport Number</th>
                      <th style={{ padding: "10px 12px", width: "150px" }}>MOFA Number</th>
                      <th style={{ padding: "10px 12px", minWidth: "160px" }}>Profession</th>
                      <th style={{ padding: "10px 12px", width: "130px" }}>Status</th>
                      <th style={{ padding: "10px 12px", width: "230px", textAlign: "right" }}>Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {manifestBatch.items.map((item, idx) => (
                      <tr key={item.id} style={{ borderBottom: "1px solid #f1f5f9" }}>
                        <td style={{ padding: "12px 12px", color: "#94a3b8", fontWeight: 600 }}>{idx + 1}</td>
                        <td style={{ padding: "12px 12px", fontWeight: 700, color: "#0f172a", whiteSpace: "nowrap" }}>
                          {item.candidateName}
                        </td>
                        <td style={{ padding: "12px 12px", whiteSpace: "nowrap" }}>
                          <span
                            className="channel-partner-code"
                            style={{
                              whiteSpace: "nowrap",
                              display: "inline-block",
                              letterSpacing: "0.5px",
                              fontWeight: 700,
                            }}
                          >
                            {item.passportNumber}
                          </span>
                        </td>
                        <td style={{ padding: "12px 12px", color: "#334155", whiteSpace: "nowrap" }}>
                          {item.mofaNumber || "N/A"}
                        </td>
                        <td style={{ padding: "12px 12px", color: "#334155", whiteSpace: "nowrap" }}>
                          {item.profession || "General"}
                        </td>
                        <td style={{ padding: "12px 12px", whiteSpace: "nowrap" }}>
                          {item.status === "STAMPED" ? (
                            <span
                              className="channel-partner-status active"
                              style={{ fontSize: "11px", padding: "3px 8px" }}
                            >
                              ✓ STAMPED
                            </span>
                          ) : item.status === "RETURNED" ? (
                            <span
                              className="channel-partner-status inactive"
                              style={{
                                fontSize: "11px",
                                padding: "3px 8px",
                                background: "#fff0f0",
                                color: "#e11d48",
                                border: "1px solid #fecdd3",
                              }}
                            >
                              ✕ REJECTED
                            </span>
                          ) : (
                            <span
                              className="channel-partner-status"
                              style={{
                                fontSize: "11px",
                                padding: "3px 8px",
                                background: "#fff4df",
                                color: "#b45309",
                              }}
                            >
                              ⏳ SUBMITTED
                            </span>
                          )}
                        </td>
                        <td style={{ padding: "12px 12px", textAlign: "right", whiteSpace: "nowrap" }}>
                          <div style={{ display: "inline-flex", alignItems: "center", gap: "6px" }}>
                            {item.status === "SUBMITTED" && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => handleUpdateItemStatus(manifestBatch.id, item.id, "STAMP")}
                                  style={{
                                    height: "26px",
                                    padding: "0 8px",
                                    borderRadius: "6px",
                                    background: "#e5f8eb",
                                    color: "#166534",
                                    border: "1px solid #86efac",
                                    fontSize: "11px",
                                    fontWeight: 700,
                                    cursor: "pointer",
                                    display: "inline-flex",
                                    alignItems: "center",
                                    gap: "3px",
                                    whiteSpace: "nowrap",
                                  }}
                                  title="Mark candidate as stamped (approved)"
                                >
                                  <Check size={11} /> Stamp
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleUpdateItemStatus(manifestBatch.id, item.id, "REJECT")}
                                  style={{
                                    height: "26px",
                                    padding: "0 8px",
                                    borderRadius: "6px",
                                    background: "#fff0f0",
                                    color: "#e11d48",
                                    border: "1px solid #fecdd3",
                                    fontSize: "11px",
                                    fontWeight: 700,
                                    cursor: "pointer",
                                    display: "inline-flex",
                                    alignItems: "center",
                                    gap: "3px",
                                    whiteSpace: "nowrap",
                                  }}
                                  title="Mark candidate as rejected / returned by embassy"
                                >
                                  <X size={11} /> Reject
                                </button>
                              </>
                            )}
                            <Link
                              href={`/file/${item.fileId}`}
                              target="_blank"
                              style={{
                                fontSize: "11px",
                                height: "26px",
                                padding: "0 8px",
                                borderRadius: "6px",
                                background: "#eaf2ff",
                                color: "#007aff",
                                textDecoration: "none",
                                fontWeight: 600,
                                display: "inline-flex",
                                alignItems: "center",
                                gap: "3px",
                                whiteSpace: "nowrap",
                              }}
                            >
                              View File <ExternalLink size={11} />
                            </Link>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Modal Footer */}
            <div
              style={{
                padding: "14px 24px",
                borderTop: "1px solid #e2e8f0",
                background: "#f8fafc",
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
              }}
            >
              <button
                type="button"
                onClick={() => {
                  const b = manifestBatch;
                  setManifestBatch(null);
                  setPrintBatch(b);
                }}
                style={{
                  height: "32px",
                  padding: "0 14px",
                  borderRadius: "8px",
                  background: "#eaf2ff",
                  color: "#007aff",
                  border: "none",
                  fontSize: "12px",
                  fontWeight: 700,
                  cursor: "pointer",
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "6px",
                }}
              >
                <Printer size={14} /> Print Challan
              </button>

              <button
                type="button"
                onClick={() => setManifestBatch(null)}
                style={{
                  height: "32px",
                  padding: "0 16px",
                  borderRadius: "8px",
                  border: "1px solid #cbd5e1",
                  background: "#ffffff",
                  fontSize: "12px",
                  fontWeight: 600,
                  color: "#334155",
                  cursor: "pointer",
                }}
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 10. Candidate Embassy Submission & Rejection History Modal */}
      {historyModalCandidate && (
        <div
          role="dialog"
          aria-modal="true"
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(15, 23, 42, 0.6)",
            backdropFilter: "blur(4px)",
            display: "grid",
            placeItems: "center",
            zIndex: 9999,
            padding: "20px",
          }}
        >
          <div
            style={{
              background: "#ffffff",
              borderRadius: "16px",
              width: "100%",
              maxWidth: "800px",
              maxHeight: "90vh",
              overflow: "hidden",
              display: "flex",
              flexDirection: "column",
              boxShadow: "0 25px 50px -12px rgba(0, 0, 0, 0.25)",
              border: "1px solid #e2e8f0",
            }}
          >
            {/* Modal Header */}
            <div
              style={{
                padding: "18px 24px",
                borderBottom: "1px solid #f1f5f9",
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
                <div
                  style={{
                    width: "40px",
                    height: "40px",
                    borderRadius: "10px",
                    background: "#fee2e2",
                    color: "#dc2626",
                    display: "grid",
                    placeItems: "center",
                  }}
                >
                  <History size={20} />
                </div>
                <div>
                  <h2 style={{ fontSize: "16px", fontWeight: 800, color: "#0f172a", margin: 0 }}>
                    {historyModalCandidate.fullName} — Embassy Submission &amp; Rejection History
                  </h2>
                  <p style={{ fontSize: "12px", color: "#64748b", margin: "2px 0 0" }}>
                    File: <b>{historyModalCandidate.fileNo}</b> • Passport: <b>{historyModalCandidate.passportNumber || "N/A"}</b> • Country: <b>{historyModalCandidate.country}</b>
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setHistoryModalCandidate(null)}
                style={{
                  background: "transparent",
                  border: "none",
                  cursor: "pointer",
                  color: "#64748b",
                  padding: "4px",
                }}
              >
                <X size={20} />
              </button>
            </div>

            {/* Summary KPI Strip */}
            <div
              style={{
                padding: "14px 24px",
                background: "#f8fafc",
                borderBottom: "1px solid #e2e8f0",
                display: "grid",
                gridTemplateColumns: "1fr 1fr 1fr",
                gap: "12px",
              }}
            >
              <div style={{ background: "#ffffff", padding: "10px 14px", borderRadius: "8px", border: "1px solid #e2e8f0" }}>
                <div style={{ fontSize: "11px", color: "#64748b", fontWeight: 600 }}>TOTAL EMBASSY SUBMISSIONS</div>
                <div style={{ fontSize: "18px", fontWeight: 800, color: "#0f172a" }}>
                  {historyModalCandidate.embassySubmissionCount || historyModalCandidate.embassyHistory?.length || 1}
                </div>
              </div>
              <div style={{ background: "#fef2f2", padding: "10px 14px", borderRadius: "8px", border: "1px solid #fecaca" }}>
                <div style={{ fontSize: "11px", color: "#dc2626", fontWeight: 700 }}>TOTAL REJECTIONS</div>
                <div style={{ fontSize: "18px", fontWeight: 800, color: "#dc2626" }}>
                  {historyModalCandidate.embassyRejectionCount || 1} Time(s)
                </div>
              </div>
              <div style={{ background: "#ffffff", padding: "10px 14px", borderRadius: "8px", border: "1px solid #e2e8f0" }}>
                <div style={{ fontSize: "11px", color: "#64748b", fontWeight: 600 }}>CURRENT READINESS</div>
                <div style={{ fontSize: "14px", fontWeight: 700, color: historyModalCandidate.isReadyForEmbassy ? "#16a34a" : "#d97706" }}>
                  {historyModalCandidate.isReadyForEmbassy ? "✓ Ready to Re-submit" : "⚠️ Needs Document Fix"}
                </div>
              </div>
            </div>

            {/* Submissions & Rejections Table */}
            <div style={{ padding: "20px 24px", overflowY: "auto", flex: 1 }}>
              <div style={{ fontSize: "12px", fontWeight: 700, color: "#475569", textTransform: "uppercase", marginBottom: "10px" }}>
                All Submission Lots &amp; Outcomes:
              </div>
              <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "12.5px" }}>
                <thead>
                  <tr style={{ background: "#f1f5f9", textAlign: "left", color: "#475569", borderBottom: "1px solid #cbd5e1" }}>
                    <th style={{ padding: "8px 12px" }}>Attempt</th>
                    <th style={{ padding: "8px 12px" }}>Batch No</th>
                    <th style={{ padding: "8px 12px" }}>Center / Embassy</th>
                    <th style={{ padding: "8px 12px" }}>Date</th>
                    <th style={{ padding: "8px 12px" }}>Outcome</th>
                    <th style={{ padding: "8px 12px" }}>Remarks / Notes</th>
                  </tr>
                </thead>
                <tbody>
                  {(historyModalCandidate.embassyHistory && historyModalCandidate.embassyHistory.length > 0) ? (
                    historyModalCandidate.embassyHistory.map((h, i) => {
                      const isReject = h.status === "RETURNED" || h.status === "REJECTED";
                      const isStamped = h.status === "STAMPED";
                      return (
                        <tr key={h.id} style={{ borderBottom: "1px solid #f1f5f9" }}>
                          <td style={{ padding: "10px 12px", fontWeight: 700, color: "#64748b" }}>
                            #{historyModalCandidate.embassyHistory!.length - i}
                          </td>
                          <td style={{ padding: "10px 12px", fontFamily: "monospace", fontWeight: 700, color: "#0284c7" }}>
                            {h.batchNo}
                          </td>
                          <td style={{ padding: "10px 12px", fontWeight: 600 }}>{h.centerName}</td>
                          <td style={{ padding: "10px 12px", color: "#64748b" }}>{h.submissionDate || "N/A"}</td>
                          <td style={{ padding: "10px 12px" }}>
                            {isReject ? (
                              <span style={{ fontSize: "11px", padding: "3px 8px", borderRadius: "4px", background: "#fef2f2", color: "#dc2626", border: "1px solid #fecaca", fontWeight: 800 }}>
                                ✕ REJECTED
                              </span>
                            ) : isStamped ? (
                              <span style={{ fontSize: "11px", padding: "3px 8px", borderRadius: "4px", background: "#ecfdf5", color: "#047857", border: "1px solid #a7f3d0", fontWeight: 800 }}>
                                ✓ STAMPED
                              </span>
                            ) : (
                              <span style={{ fontSize: "11px", padding: "3px 8px", borderRadius: "4px", background: "#eff6ff", color: "#2563eb", border: "1px solid #bfdbfe", fontWeight: 700 }}>
                                🏛️ AT EMBASSY
                              </span>
                            )}
                          </td>
                          <td style={{ padding: "10px 12px", color: "#64748b" }}>{h.remarks || "—"}</td>
                        </tr>
                      );
                    })
                  ) : (
                    <tr>
                      <td colSpan={6} style={{ padding: "20px", textAlign: "center", color: "#64748b" }}>
                        No embassy submission history recorded yet.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

            {/* Modal Footer */}
            <div
              style={{
                padding: "14px 24px",
                borderTop: "1px solid #f1f5f9",
                background: "#f8fafc",
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
              }}
            >
              <Link
                href={`/file/${historyModalCandidate.fileId}`}
                target="_blank"
                style={{
                  height: "32px",
                  padding: "0 14px",
                  borderRadius: "8px",
                  background: "#eaf2ff",
                  color: "#007aff",
                  fontSize: "12px",
                  fontWeight: 700,
                  textDecoration: "none",
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "6px",
                }}
              >
                Open Full 360° Dossier →
              </Link>

              <button
                type="button"
                onClick={() => setHistoryModalCandidate(null)}
                style={{
                  height: "32px",
                  padding: "0 16px",
                  borderRadius: "8px",
                  border: "1px solid #cbd5e1",
                  background: "#ffffff",
                  fontSize: "12px",
                  fontWeight: 600,
                  color: "#334155",
                  cursor: "pointer",
                }}
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
