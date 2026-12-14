"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  BellRing,
  Briefcase,
  Building2,
  Calendar,
  Camera,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Coins,
  CreditCard,
  Download,
  Eye,
  FileCheck,
  FileText,
  Filter,
  Globe,
  Globe2,
  GraduationCap,
  Layers,
  MapPin,
  Phone,
  Plane,
  Save,
  Plus,
  RefreshCcw,
  Search,
  Sparkles,
  Upload,
  User,
  UserCheck,
  UsersRound,
  X,
  XCircle,
  ArrowRight,
  Trash2,
} from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Fragment, useState, useMemo, useEffect } from "react";
import { toast } from "sonner";
import { moduleItemPath } from "@/lib/modules";
import { useAccess } from "@/hooks/use-access";
import { CandidateProfileImageField } from "@/components/modules/candidate-profile-image-field";
import { CandidateBulkUploadModal } from "@/components/modules/candidate-bulk-upload-modal";
import { TransferHistoryModal } from "@/components/modules/transfer-history-modal";
import { MoneyReceiptModal, type ReceiptData } from "@/components/modals/money-receipt-modal";
import { usePaymentRequest } from "@/hooks/use-payment-request";
import { PAYMENT_METHODS } from "@/lib/payment-methods";
import { confirmAction } from "@/components/ui/confirm-dialog";
import { useBrand } from "@/components/layout/brand-provider";

type CandidateItem = {
  id: string;
  candidateNo: string;
  registrationNo: string;
  fullName: string;
  phone: string;
  additionalPhones: string[];
  photo?: string | null;
  profileImageUrl?: string | null;
  email: string;
  district: string;
  address: string;
  dob: string;
  gender: string;
  maritalStatus: string;
  education: string;
  experience: string;
  profession: string;
  preferredCountry: string;
  rawCountry: string;
  passportNo: string;
  nationalId: string;
  source: string;
  agent?: string;
  agentId?: string | null;
  status: string;
  createdAt: string;
  totalPaid: number;
  packageCost?: number;
  contractPackage?: number;
  discount?: number;
  packageTitle?: string;
  dueAmount?: number;
  pendingDiscountRequest?: {
    id: string;
    requestedDiscount: number;
    reason: string;
    requestedByName: string;
    createdAt: string;
  } | null;
  assignedToId?: string | null;
  officerName?: string;
  isAssignedToMe?: boolean;
  isUnassigned?: boolean;
  isLockedByOther?: boolean;
  isTransferred?: boolean;
  transferNote?: string | null;
  pendingTransfer?: {
    id: string;
    senderId: string;
    senderName: string;
    recipientId: string | null;
    recipientName: string | null;
    reason: string | null;
    createdAt: string;
    status: string;
  } | null;
  isPendingIncomingTransfer?: boolean;
  isPendingOutgoingTransfer?: boolean;
  activeFile: {
    id: string;
    fileNo: string;
    currentStage: string;
    status: string;
    company: string;
    officer: string;
    agent?: string | null;
    medicalResult?: string | null;
    visaResult?: string | null;
    manpowerResult?: string | null;
    embassyRejectionCount?: number;
    stageDetails?: Record<string, Record<string, string | number | null | undefined>>;
  } | null;
  latestCall: {
    id: string;
    leadNo: string;
    status: string;
    officer: string;
    followUpAt: string | null;
  } | null;
  latestInterview: {
    id: string;
    status: string;
    scheduledAt: string;
    title: string;
    company: string;
    scheduleId?: string | null;
  } | null;
  interviewOptions: InterviewOptions;
};

type InterviewOptions = {
  interviewScheduleId: string;
  interviewSchedule: string;
  interviewDate: string;
  workCategory: string;
  workSubCategory: string;
  company: string;
  interviewStatus: string;
  fileStatus: string;
};

type ScheduleOption = {
  id: string;
  title: string;
  company?: string | null;
  profession?: string | null;
  scheduledAt: string;
};

type CandidateCategoryOption = {
  id: string;
  name: string;
  professions: Array<{ id: string; name: string }>;
};

type CandidateCompanyOption = { id: string; name: string };
type CandidateFileStatusOption = { id: string; name: string };

const emptyInterviewOptions: InterviewOptions = {
  interviewScheduleId: "",
  interviewSchedule: "",
  interviewDate: "",
  workCategory: "",
  workSubCategory: "",
  company: "",
  interviewStatus: "",
  fileStatus: "",
};

function toDateTimeLocal(value: string): string {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value.slice(0, 16);
  const pad = (number: number) => String(number).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

type ApiResponse = {
  data: CandidateItem[];
  summary: {
    totalCandidates: number;
    inProcessingFiles: number;
    withInterviews: number;
    withoutFiles: number;
    totalPackageValue?: number;
    totalCollected?: number;
    totalDue?: number;
    myDeskCount?: number;
    incomingTransfersCount?: number;
    outgoingPendingTransfersCount?: number;
    poolCount?: number;
    allCount?: number;
  };
  filters: {
    countries: string[];
    stages: string[];
    officers?: Array<{ id: string; name: string; email: string }>;
  };
  meta: {
    page: number;
    pageSize: number;
    total: number;
    totalPages: number;
  };
};

function getCountryFlag(name: string): string {
  const n = name.toLowerCase();
  if (n.includes("saudi") || n.includes("ksa")) return "🇸🇦";
  if (n.includes("dubai") || n.includes("uae") || n.includes("emirates")) return "🇦🇪";
  if (n.includes("oman")) return "🇴🇲";
  if (n.includes("malaysia")) return "🇲🇾";
  if (n.includes("singapore")) return "🇸🇬";
  if (n.includes("qatar")) return "🇶🇦";
  if (n.includes("kuwait")) return "🇰🇼";
  if (n.includes("bahrain")) return "🇧🇭";
  if (n.includes("romania")) return "🇷🇴";
  if (n.includes("italy")) return "🇮🇹";
  if (n.includes("poland")) return "🇵🇱";
  return "🌍";
}

function getCountryAbbr(name: string): string {
  const n = name.toLowerCase();
  if (n.includes("saudi") || n.includes("ksa")) return "KSA";
  if (n.includes("dubai") || n.includes("uae") || n.includes("emirates")) return "Dubai";
  if (n.includes("oman")) return "Oman";
  if (n.includes("bahrain")) return "Bahrain";
  if (n.includes("qatar")) return "Qatar";
  if (n.includes("kuwait")) return "Kuwait";
  if (n.includes("malaysia")) return "Malaysia";
  return name.split(" ")[0] || "Global";
}

function formatDateTime(val?: string | null): { date: string; time: string } {
  if (!val || val === "—") return { date: "—", time: "" };
  const d = new Date(val);
  if (isNaN(d.getTime())) return { date: val, time: "" };
  return {
    date: new Intl.DateTimeFormat("en-GB", { day: "2-digit", month: "short", year: "numeric" }).format(d),
    time: new Intl.DateTimeFormat("en-US", { hour: "2-digit", minute: "2-digit", hour12: true }).format(d),
  };
}

function formatDate(val?: string | null): string {
  if (!val || val === "—") return "—";
  const d = new Date(val);
  if (isNaN(d.getTime())) return val;
  return new Intl.DateTimeFormat("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(d);
}

function formatTk(amount?: number | null): string {
  return `৳ ${(amount || 0).toLocaleString()}`;
}

function getCountryStages(countryName: string): string[] {
  const norm = (countryName || "").trim().toLowerCase();
  if (!countryName || norm === "all" || norm === "all countries") {
    return [
      "Passport Entry",
      "Medical",
      "MOFA",
      "Takamul",
      "Bio Finger",
      "Police Clearance",
      "First Payment",
      "Approval Application",
      "Visa Stamping",
      "Visa Hold",
      "Second Payment",
      "Manpower",
      "Ready For Flight",
      "Flight",
      "Hold File",
      "No File",
    ];
  }
  if (norm.includes("saudi") || norm.includes("ksa")) {
    return [
      "Passport Entry",
      "Medical",
      "MOFA",
      "Takamul",
      "Bio Finger",
      "Police Clearance",
      "First Payment",
      "Visa Stamping",
      "Visa Hold",
      "Second Payment",
      "Manpower",
      "Ready For Flight",
      "Flight",
      "Hold File",
      "No File",
    ];
  }
  if (norm.includes("dubai") || norm.includes("uae") || norm.includes("emirates")) {
    return [
      "Passport Entry",
      "Medical",
      "First Payment",
      "Approval Application",
      "Visa Stamping",
      "Visa Hold",
      "Second Payment",
      "Manpower",
      "Ready For Flight",
      "Flight",
      "Hold File",
      "No File",
    ];
  }
  if (norm.includes("romania") || norm.includes("italy") || norm.includes("poland") || norm.includes("croatia")) {
    return [
      "Passport Entry",
      "Medical",
      "Police Clearance",
      "Approval Application",
      "First Payment",
      "Visa Stamping",
      "Visa Hold",
      "Second Payment",
      "Manpower",
      "Ready For Flight",
      "Flight",
      "Hold File",
      "No File",
    ];
  }
  // Standard General Pipeline for Bahrain, Oman, Qatar, Kuwait, Malaysia, Singapore, Other, etc.
  return [
    "Passport Entry",
    "Medical",
    "Police Clearance",
    "First Payment",
    "Visa Stamping",
    "Visa Hold",
    "Second Payment",
    "Manpower",
    "Ready For Flight",
    "Flight",
    "Hold File",
    "No File",
  ];
}

function directoryStageStyle(stage: string) {
  const name = (stage || "").toLowerCase();
  if (name.includes("reject")) return { background: "#fef2f2", color: "#dc2626", border: "1px solid #fecaca" };
  if (name.includes("flight")) return { background: "#e5f8eb", color: "#34c759" };
  if (name.includes("police") || name.includes("medical")) return { background: "#ecfdf5", color: "#15803d" };
  if (name.includes("takamul")) return { background: "#fdf4ff", color: "#a21caf" };
  if (name.includes("manpower")) return { background: "#fff7ed", color: "#c2410c" };
  if (name.includes("visa") || name.includes("mofa")) return { background: "#f5f3ff", color: "#6d28d9" };
  return { background: "#eaf2ff", color: "#007aff" };
}

function interviewStatusStyle(status?: string | null): React.CSSProperties {
  const norm = (status || "").trim().toLowerCase();
  if (norm.includes("select") || norm.includes("pass")) {
    return { background: "#ecfdf5", color: "#065f46", border: "1px solid #a7f3d0" };
  }
  if (norm.includes("reject") || norm.includes("fail")) {
    return { background: "#fef2f2", color: "#991b1b", border: "1px solid #fecaca" };
  }
  if (norm.includes("absent")) {
    return { background: "#f1f5f9", color: "#475569", border: "1px solid #cbd5e1" };
  }
  if (norm.includes("wait") || norm.includes("schedul")) {
    return { background: "#fffbeb", color: "#92400e", border: "1px solid #fde68a" };
  }
  if (norm.includes("reschedul")) {
    return { background: "#eff6ff", color: "#1e40af", border: "1px solid #bfdbfe" };
  }
  return { background: "#f8fafc", color: "#334155", border: "1px solid #e2e8f0" };
}

function DirectoryAvatar({ name, imageUrl }: { name: string; imageUrl?: string | null }) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  return <div className="candidate-mobile-avatar">
    {imageUrl && imageUrl !== failedUrl ? <img src={imageUrl} alt={name} onError={() => setFailedUrl(imageUrl)} /> : name.slice(0, 2).toUpperCase()}
  </div>;
}

export function AllCandidatesListPage({ initialData, userRole }: { initialData?: ApiResponse; userRole?: string } = {}) {
  const brand = useBrand();
  const access = useAccess();
  const paymentRequest = usePaymentRequest();
  const effectiveRole = userRole || access.roleKey;
  const isAccountant = effectiveRole === "ACCOUNTS" || access.isAccountant;
  const isProcessingManager = effectiveRole === "PROCESSING_OFFICER" || access.isProcessingManager;
  const isSuperAdmin = effectiveRole === "SUPER_ADMIN" || access.isSuperAdmin;
  const isFrontDesk = effectiveRole === "CALL_CENTER" || access.isFrontDesk;
  const userId = access.userId;
  const searchParams = useSearchParams();
  const urlDesk = searchParams?.get("desk");
  const [desk, setDesk] = useState(urlDesk || (isProcessingManager ? "my" : "all"));
  const [deskTouched, setDeskTouched] = useState(Boolean(urlDesk));

  useEffect(() => {
    if (urlDesk) {
      setDesk(urlDesk);
      setDeskTouched(true);
    }
  }, [urlDesk]);

  useEffect(() => {
    if (!deskTouched && isProcessingManager) {
      setDesk("my");
    }
  }, [isProcessingManager, deskTouched]);

  const [search, setSearch] = useState("");
  const [appliedSearch, setAppliedSearch] = useState("");
  const [country, setCountry] = useState(searchParams?.get("country") ?? "");
  const [stage, setStage] = useState("");
  const [status, setStatus] = useState("");
  const [paymentFilter, setPaymentFilter] = useState("");
  const [collectingCandidate, setCollectingCandidate] = useState<CandidateItem | null>(null);
  const [confirmCollect, setConfirmCollect] = useState(false);
  const [directAmount, setDirectAmount] = useState<number>(50000);
  const [directMethod, setDirectMethod] = useState<string>("Cash at Office");
  const [directType, setDirectType] = useState<string>("First Payment (Medical Deposit)");
  const [directRef, setDirectRef] = useState<string>("");
  const [directNotes, setDirectNotes] = useState<string>("");
  const [isSubmittingPayment, setIsSubmittingPayment] = useState<boolean>(false);
  const [activeReceipt, setActiveReceipt] = useState<ReceiptData | null>(null);

  const handleDirectCollectSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!collectingCandidate) return;
    setIsSubmittingPayment(true);
    try {
      const candidate = collectingCandidate;
      const generatedRef = directRef || `REC-${Math.floor(100000 + Math.random() * 900000)}`;
      const res = await paymentRequest("/api/payment-collection", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fileId: candidate.activeFile?.id || candidate.id,
          candidateId: candidate.id,
          amount: Number(directAmount),
          type: directType,
          method: directMethod,
          reference: generatedRef,
          notes: directNotes,
        }),
      });
      const resJson = await res.json();
      if (!res.ok) throw new Error(resJson.error?.message || resJson.message || "Failed to record payment");

      toast.success(`Payment of ৳ ${Number(directAmount).toLocaleString()} collected successfully!`);
      await query.refetch();

      setActiveReceipt({
        receiptNo: resJson.data?.receipts?.[0]?.receiptNo || generatedRef,
        date: new Date().toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" }),
        candidateName: candidate.fullName,
        candidateNo: candidate.candidateNo,
        fileNo: candidate.activeFile?.fileNo || candidate.candidateNo,
        passportNo: candidate.passportNo,
        phone: candidate.phone,
        country: candidate.preferredCountry,
        profession: candidate.profession || "General Trade",
        agent: candidate.agent || "Direct Office",
        company: candidate.activeFile?.company || "Direct Sponsor",
        currentStage: candidate.activeFile?.currentStage || "Active",
        paymentType: directType,
        paymentMethod: directMethod,
        referenceNo: generatedRef,
        amount: Number(directAmount),
        previouslyPaid: candidate.totalPaid,
        totalPaid: candidate.totalPaid + Number(directAmount),
        totalPackage: candidate.packageCost || 0,
        officerName: resJson.data?.collector || "Accounts & Cashier",
        collectorName: resJson.data?.collector || "Accounts & Cashier",
        collectorRole: (resJson.data?.collector || "").toLowerCase().includes("account") ? "Accounts & Cashier" : "Desk Officer / Processing Officer",
        collectorBranch: "Dhaka Head Office",
        receivingAccount: directMethod === "Bank Transfer / Deposit"
          ? `${brand.companyName} Corporate Bank Account`
          : directMethod === "bKash / Nagad / MFS"
          ? `${brand.companyName} Merchant Wallet (bKash/Nagad)`
          : directMethod === "Bank Cheque"
          ? "Company Clearing Account (Cheque)"
          : "Dhaka Head Office · Cash Drawer",
      });
      setCollectingCandidate(null);
    } catch (err: any) {
      toast.error(err.message || "Failed to collect payment");
    } finally {
      setIsSubmittingPayment(false);
    }
  };

  const [claimingId, setClaimingId] = useState<string | null>(null);
  const [transferCandidate, setTransferCandidate] = useState<CandidateItem | null>(null);
  const [transferTargetId, setTransferTargetId] = useState<string>("pool");
  const [transferReason, setTransferReason] = useState<string>("");
  const [transferring, setTransferring] = useState<boolean>(false);
  const [historyTarget, setHistoryTarget] = useState<{
    candidateName: string;
    candidateNo?: string;
    fileNo?: string | null;
    fileId?: string | null;
    candidateId?: string | null;
  } | null>(null);
  const [acceptingTransferId, setAcceptingTransferId] = useState<string | null>(null);
  const [rejectingTransfer, setRejectingTransfer] = useState<{
    transferId: string;
    candidateName: string;
    senderName: string;
  } | null>(null);
  const [rejectReason, setRejectReason] = useState("");
  const [rejecting, setRejecting] = useState(false);
  const [cancellingTransferId, setCancellingTransferId] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const queryClient = useQueryClient();
  const [deletingCandidateId, setDeletingCandidateId] = useState<string | null>(null);

  // Super Administrator only: permanently removes the candidate and everything linked to them.
  async function handleDeleteCandidate(row: { id: string; fullName: string; candidateNo?: string }) {
    const label = `${row.fullName}${row.candidateNo ? ` (${row.candidateNo})` : ""}`;
    const ok = await confirmAction({
      title: "Delete candidate?",
      message: `${label} and everything linked to them (file, passport and stage records, documents, interviews, calls, payments and receipts) will be permanently deleted. This cannot be undone.`,
      confirmLabel: "Yes, delete",
      cancelLabel: "No",
      tone: "danger",
    });
    if (!ok) return;
    setDeletingCandidateId(row.id);
    try {
      const res = await fetch(`/api/candidates/${row.id}`, { method: "DELETE" });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json?.error?.message || json?.message || "Could not delete the candidate.");
      toast.success(json.message || "Candidate deleted.");
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["all-candidates-list"] }),
        queryClient.invalidateQueries({ queryKey: ["payment-collection"] }),
        queryClient.invalidateQueries({ queryKey: ["dashboard-data"] }),
      ]);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not delete the candidate.");
    } finally {
      setDeletingCandidateId(null);
    }
  }
  const [showBulkUpload, setShowBulkUpload] = useState(false);
  const [selectedCandidate, setSelectedCandidate] = useState<CandidateItem | null>(null);
  const [activeStageTab, setActiveStageTab] = useState<string | null>(null);
  const [detailsPhotoFile, setDetailsPhotoFile] = useState<File | null>(null);
  const [updatingPhoto, setUpdatingPhoto] = useState(false);
  const [editingInterviewOptions, setEditingInterviewOptions] = useState(false);
  const [savingInterviewOptions, setSavingInterviewOptions] = useState(false);
  const [interviewDraft, setInterviewDraft] = useState<InterviewOptions>(emptyInterviewOptions);
  const [reviewingDiscountId, setReviewingDiscountId] = useState<string | null>(null);

  const handleReviewDiscountFromDirectory = async (fileId: string, requestId: string, decision: "APPROVE" | "REJECT", amount?: number) => {
    if (decision === "APPROVE" && !(await confirmAction({ title: "Approve discount?", message: `Approve discount of ৳${(amount || 0).toLocaleString()} BDT and apply to candidate contract package?`, confirmLabel: "Yes, continue", cancelLabel: "No", tone: "success" }))) {
      return;
    }
    if (decision === "REJECT" && !(await confirmAction({ title: "Decline request?", message: "Are you sure you want to decline this discount request?", confirmLabel: "Yes, continue", cancelLabel: "No", tone: "danger" }))) {
      return;
    }

    setReviewingDiscountId(requestId);
    try {
      const res = await fetch(`/api/files/${fileId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "review-discount-request",
          requestId,
          decision,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) throw new Error(data.error || data.message || "Failed to process discount request");
      toast.success(decision === "APPROVE" ? "Discount approved and applied successfully!" : "Discount request declined.");
      void queryClient.invalidateQueries({ queryKey: ["all-candidates-list"] });
      void queryClient.invalidateQueries({ queryKey: ["payment-collection"] });
      void queryClient.invalidateQueries({ queryKey: ["dashboard-data"] });
      await query.refetch();
    } catch (err: any) {
      toast.error(err.message || "Failed to review discount");
    } finally {
      setReviewingDiscountId(null);
    }
  };

  const handleTransferFile = async () => {
    if (!transferCandidate?.activeFile?.id) return;
    setTransferring(true);
    try {
      const res = await fetch(`/api/files/${transferCandidate.activeFile.id}/transfer`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          targetOfficerId: transferTargetId,
          reason: transferReason || "Transferred by processing officer",
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error?.message || json.message || "Failed to transfer file");
      toast.success(
        json.message ||
          (transferTargetId === "pool"
            ? `File ${transferCandidate.activeFile.fileNo} released to unassigned pool.`
            : `File ${transferCandidate.activeFile.fileNo} transfer requested successfully.`)
      );
      setTransferCandidate(null);
      await queryClient.invalidateQueries({ queryKey: ["all-candidates-list"] });
    } catch (err: any) {
      toast.error(err.message || "Failed to transfer candidate file");
    } finally {
      setTransferring(false);
    }
  };

  const handleAcceptTransfer = async (transferId: string, candidateName: string) => {
    try {
      setAcceptingTransferId(transferId);
      const res = await fetch(`/api/transfers/${transferId}/accept`, {
        method: "POST",
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error?.message || json.message || "Failed to accept transfer");
      toast.success(json.message || `Transfer accepted! ${candidateName} is now on your desk.`);
      await queryClient.invalidateQueries({ queryKey: ["all-candidates-list"] });
    } catch (err: any) {
      toast.error(err.message || "Failed to accept transfer");
    } finally {
      setAcceptingTransferId(null);
    }
  };

  const handleConfirmReject = async () => {
    if (!rejectingTransfer) return;
    setRejecting(true);
    try {
      const res = await fetch(`/api/transfers/${rejectingTransfer.transferId}/reject`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason: rejectReason.trim() }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error?.message || json.message || "Failed to decline transfer");
      toast.success(
        json.message || `Transfer declined. ${rejectingTransfer.candidateName} returned to ${rejectingTransfer.senderName}.`
      );
      setRejectingTransfer(null);
      setRejectReason("");
      await queryClient.invalidateQueries({ queryKey: ["all-candidates-list"] });
    } catch (err: any) {
      toast.error(err.message || "Failed to decline transfer");
    } finally {
      setRejecting(false);
    }
  };

  const handleCancelTransfer = async (transferId: string, candidateName: string) => {
    if (!(await confirmAction({ title: "Cancel transfer?", message: `Cancel pending transfer for ${candidateName}? The candidate will remain on your desk.`, confirmLabel: "Yes, continue", cancelLabel: "No", tone: "danger" }))) return;
    try {
      setCancellingTransferId(transferId);
      const res = await fetch(`/api/transfers/${transferId}/cancel`, {
        method: "POST",
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error?.message || json.message || "Failed to cancel transfer");
      toast.success(json.message || `Transfer cancelled. Candidate retained on your desk.`);
      await queryClient.invalidateQueries({ queryKey: ["all-candidates-list"] });
    } catch (err: any) {
      toast.error(err.message || "Failed to cancel transfer");
    } finally {
      setCancellingTransferId(null);
    }
  };

  const handleClaimFile = async (candidate: CandidateItem) => {
    const targetFileId = candidate.activeFile?.id;
    setClaimingId(targetFileId || candidate.id);
    try {
      let res: Response;
      if (targetFileId) {
        res = await fetch(`/api/files/${targetFileId}/claim`, { method: "POST" });
      } else {
        res = await fetch(`/api/candidates/${candidate.id}/assign`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ assignedToId: userId, reason: "Self-claimed from unassigned pool" }),
        });
      }
      const json = await res.json();
      if (!res.ok) throw new Error(json.error?.message || json.message || "Failed to claim file");
      toast.success(`Candidate ${candidate.fullName} has been claimed to your desk successfully!`);
      await queryClient.invalidateQueries({ queryKey: ["all-candidates-list"] });
      if (selectedCandidate && selectedCandidate.id === candidate.id) {
        setSelectedCandidate((prev) =>
          prev
            ? {
                ...prev,
                isAssignedToMe: true,
                isUnassigned: false,
                isLockedByOther: false,
                officerName: "Sadia Islam",
              }
            : null
        );
      }
    } catch (err: any) {
      toast.error(err.message || "Failed to claim candidate file");
    } finally {
      setClaimingId(null);
    }
  };

  const openCandidateProfile = (candidate: CandidateItem) => {
    const normalizedOptions = {
      ...emptyInterviewOptions,
      ...candidate.interviewOptions,
    };
    setSelectedCandidate({ ...candidate, interviewOptions: normalizedOptions });
    setActiveStageTab(candidate.activeFile?.currentStage || "Passport Entry");
    setInterviewDraft({
      ...normalizedOptions,
      interviewDate: toDateTimeLocal(normalizedOptions.interviewDate),
    });
    setEditingInterviewOptions(false);
  };

  const handleDetailsPhotoUpload = async (file: File | null) => {
    if (!selectedCandidate || !file) return;
    setUpdatingPhoto(true);
    try {
      const formData = new FormData();
      formData.set("file", file);
      const res = await fetch(`/api/candidates/${selectedCandidate.id}/photo`, {
        method: "POST",
        body: formData,
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error?.message || "Failed to upload photo");
      toast.success("Profile photo updated successfully!");
      setDetailsPhotoFile(null);
      const newUrl = `/api/candidates/${selectedCandidate.id}/photo?v=${Date.now()}`;
      setSelectedCandidate({
        ...selectedCandidate,
        profileImageUrl: newUrl,
        photo: json.data?.objectKey || newUrl,
      });
      await queryClient.invalidateQueries({ queryKey: ["all-candidates-list"] });
    } catch (err: any) {
      toast.error(err.message || "Failed to update profile photo");
    } finally {
      setUpdatingPhoto(false);
    }
  };

  const handleDetailsPhotoRemove = async () => {
    if (!selectedCandidate) return;
    setUpdatingPhoto(true);
    try {
      const res = await fetch(`/api/candidates/${selectedCandidate.id}/photo`, {
        method: "DELETE",
      });
      if (!res.ok) throw new Error("Failed to remove photo");
      toast.success("Profile photo removed.");
      setSelectedCandidate({
        ...selectedCandidate,
        profileImageUrl: null,
        photo: null,
      });
      await queryClient.invalidateQueries({ queryKey: ["all-candidates-list"] });
    } catch (err: any) {
      toast.error(err.message || "Failed to remove photo");
    } finally {
      setUpdatingPhoto(false);
    }
  };

  const isDefaultQuery = !appliedSearch && !country && !stage && !status && !paymentFilter && desk === "all" && page === 1;

  const query = useQuery({
    queryKey: ["all-candidates-list", appliedSearch, country, stage, status, desk, paymentFilter, page, pageSize],
    initialData: isDefaultQuery ? initialData : undefined,
    queryFn: async () => {
      const params = new URLSearchParams({
        q: appliedSearch,
        country,
        stage,
        status,
        desk,
        paymentStatus: paymentFilter,
        page: String(page),
        pageSize: String(pageSize),
      });
      const res = await fetch(`/api/all-candidates?${params}`, { cache: "no-store" });
      if (!res.ok) throw new Error("Could not load candidate list");
      return res.json() as Promise<ApiResponse>;
    },
    placeholderData: (prev) => prev,
  });

  const countriesQuery = useQuery<Array<{ name: string; candidateCount: number; flag?: string }>>({
    queryKey: ["active-countries-setup"],
    queryFn: async () => {
      const res = await fetch("/api/countries");
      if (!res.ok) return [];
      const json = await res.json();
      return (json.data || json || [])
        .filter((c: { active?: boolean }) => c.active !== false)
        .map((c: { name: string; candidateCount?: number; flag?: string }) => ({
          name: c.name,
          candidateCount: Number(c.candidateCount ?? 0),
          flag: c.flag || undefined,
        }));
    },
    staleTime: 0, // a newly added destination must show up immediately
  });

  const schedulesQuery = useQuery({
    queryKey: ["candidate-profile-interview-schedules"],
    queryFn: async ({ signal }) => {
      // The API caps pageSize at 100, so walk every page instead of silently truncating the schedule list.
      const all: ScheduleOption[] = [];
      let pageNo = 1;
      let totalPages = 1;
      do {
        const res = await fetch(`/api/interviews?pageSize=100&page=${pageNo}`, { signal });
        if (!res.ok) throw new Error("Could not load interview schedules");
        const json = await res.json();
        all.push(...((json.data || []) as ScheduleOption[]));
        totalPages = Number(json.meta?.totalPages ?? 1);
        pageNo += 1;
      } while (pageNo <= totalPages && pageNo <= 50);
      return all;
    },
    staleTime: 60_000,
  });

  const candidateOptionsQuery = useQuery({
    queryKey: ["candidate-profile-drive-options", selectedCandidate?.preferredCountry || ""],
    enabled: Boolean(selectedCandidate),
    queryFn: async () => {
      const countryName = selectedCandidate?.preferredCountry || "";
      const res = await fetch(`/api/candidate-options?country=${encodeURIComponent(countryName)}`);
      if (!res.ok) throw new Error("Could not load candidate options");
      const json = await res.json();
      return {
        categories: (json.data?.categories || []) as CandidateCategoryOption[],
        companies: (json.data?.companies || []) as CandidateCompanyOption[],
        fileStatuses: (json.data?.fileStatuses || []) as CandidateFileStatusOption[],
      };
    },
    staleTime: 60_000,
  });

  const profileSchedules = schedulesQuery.data ?? [];
  const profileCategories = candidateOptionsQuery.data?.categories ?? [];
  const profileCompanies = candidateOptionsQuery.data?.companies ?? [];
  const profileFileStatuses = candidateOptionsQuery.data?.fileStatuses ?? [];
  const profileCategory = profileCategories.find(
    (category) => category.name === interviewDraft.workCategory,
  );
  const profileProfessions = [
    ...new Set([
      ...(profileCategory?.professions.map((profession) => profession.name) ??
        profileCategories.flatMap((category) =>
          category.professions.map((profession) => profession.name),
        )),
      ...profileSchedules
        .map((schedule) => schedule.profession)
        .filter((value): value is string => Boolean(value)),
      ...(interviewDraft.workSubCategory ? [interviewDraft.workSubCategory] : []),
    ]),
  ];
  const profileCompanyNames = [
    ...new Set([
      ...profileCompanies.map((company) => company.name),
      ...profileSchedules
        .map((schedule) => schedule.company)
        .filter((value): value is string => Boolean(value)),
      ...(interviewDraft.company ? [interviewDraft.company] : []),
    ]),
  ];

  const handleProfileScheduleChange = (scheduleId: string) => {
    const schedule = profileSchedules.find((item) => item.id === scheduleId);
    if (!schedule) {
      setInterviewDraft((current) => ({
        ...current,
        interviewScheduleId: "",
        interviewSchedule: "",
      }));
      return;
    }
    const configuredCategory = profileCategories.find((category) =>
      category.professions.some((profession) => profession.name === schedule.profession),
    );
    setInterviewDraft((current) => ({
      ...current,
      interviewScheduleId: schedule.id,
      interviewSchedule: schedule.title,
      interviewDate: toDateTimeLocal(schedule.scheduledAt),
      company: schedule.company || current.company,
      workCategory: configuredCategory?.name || current.workCategory,
      workSubCategory: schedule.profession || current.workSubCategory,
      interviewStatus: current.interviewStatus || "Waiting For Interview",
    }));
  };

  const saveInterviewOptions = async () => {
    if (!selectedCandidate) return;
    setSavingInterviewOptions(true);
    try {
      const res = await fetch(`/api/candidates/${selectedCandidate.id}/interview-options`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(interviewDraft),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error?.message || "Could not update interview options");

      const savedOptions = json.data?.interviewOptions as InterviewOptions;
      setSelectedCandidate((current) =>
        current
          ? {
              ...current,
              interviewOptions: savedOptions,
              latestInterview: json.data?.latestInterview ?? current.latestInterview,
              profession:
                savedOptions.workSubCategory || savedOptions.workCategory || current.profession,
              activeFile: current.activeFile
                ? {
                    ...current.activeFile,
                    company: savedOptions.company || current.activeFile.company,
                  }
                : null,
            }
          : current,
      );
      setInterviewDraft({
        ...savedOptions,
        interviewDate: toDateTimeLocal(savedOptions.interviewDate),
      });
      setEditingInterviewOptions(false);
      await queryClient.invalidateQueries({ queryKey: ["all-candidates-list"] });
      toast.success("Interview & drive options updated from candidate profile.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not update interview options");
    } finally {
      setSavingInterviewOptions(false);
    }
  };

  const data = query.data?.data ?? [];
  const summary = query.data?.summary ?? {
    totalCandidates: 0,
    inProcessingFiles: 0,
    withInterviews: 0,
    withoutFiles: 0,
  };
  const meta = query.data?.meta ?? { page, pageSize, total: 0, totalPages: 1 };
  
  // Country tabs = the active destinations from Country Setup (added/edited/removed there). Nothing is hardcoded.
  const countries = useMemo<string[]>(() => {
    const fromCountrySetup = (countriesQuery.data || []).map((c) => c.name);
    if (fromCountrySetup.length > 0) return fromCountrySetup;
    return query.data?.filters?.countries ?? [];
  }, [countriesQuery.data, query.data?.filters?.countries]);

  // Flag shown on each tab comes from Country Setup too (static emoji map only as a fallback).
  const flagByCountry = useMemo(() => {
    const map = new Map<string, string>();
    for (const c of countriesQuery.data || []) if (c.flag) map.set(c.name, c.flag);
    return map;
  }, [countriesQuery.data]);

  const currentCountryStages = useMemo(() => {
    if (query.data?.filters?.stages && query.data.filters.stages.length > 0) {
      return query.data.filters.stages;
    }
    return getCountryStages(country);
  }, [country, query.data?.filters?.stages]);

  const handleSelectCountry = (newCountry: string) => {
    setCountry(newCountry);
    setPage(1);
    const validStages = getCountryStages(newCountry);
    if (stage && !validStages.includes(stage)) {
      setStage("");
    }
  };

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    setAppliedSearch(search.trim());
    setPage(1);
  };

  const clearFilters = () => {
    setSearch("");
    setAppliedSearch("");
    setCountry("");
    setStage("");
    setStatus("");
    setDesk("all");
    setPage(1);
  };

  const [exporting, setExporting] = useState(false);

  // Exports every candidate matching the current filters (not just this page) as a full Excel sheet.
  const exportExcel = async () => {
    if (exporting) return;
    setExporting(true);
    try {
      const params = new URLSearchParams({ q: appliedSearch, country, stage, status, desk, paymentStatus: paymentFilter, all: "1" });
      const res = await fetch(`/api/all-candidates?${params}`, { cache: "no-store" });
      if (!res.ok) throw new Error("Could not load candidates for export");
      const json = (await res.json()) as { data: any[] };
      const rows = json.data;
      if (!rows.length) {
        toast.info("There are no candidates to export.");
        return;
      }

      const dash = (value: unknown) => {
        const text = String(value ?? "").trim();
        return text === "—" ? "" : text;
      };
      const day = (value?: string | null) => (value ? new Date(value).toISOString().slice(0, 10) : "");

      const XLSX = await import("xlsx");
      const sheet = XLSX.utils.json_to_sheet(
        rows.map((c, index) => {
          const file = c.activeFile;
          const stages = file?.stageDetails ?? {};
          const interview = c.latestInterview;
          return {
            SL: index + 1,
            "Candidate ID": c.candidateNo,
            "Registration No": dash(c.registrationNo),
            "Full Name": c.fullName,
            Phone: c.phone,
            "Additional Phones": (c.additionalPhones ?? []).join(", "),
            Email: dash(c.email),
            "Date of Birth": dash(c.dob),
            Gender: dash(c.gender),
            "Marital Status": dash(c.maritalStatus),
            "Passport No": dash(c.passportNo),
            "Passport Issue Date": dash(stages["Passport Entry"]?.issueDate),
            "Passport Expiry Date": dash(stages["Passport Entry"]?.expiryDate),
            "National ID": dash(c.nationalId),
            District: dash(c.district),
            Address: dash(c.address),
            Education: dash(c.education),
            "Education Details": c.educationDetails ?? "",
            Experience: dash(c.experience),
            "Experience Details": c.experienceDetails ?? "",
            "Trade / Profession": c.profession,
            "Work Category": dash(c.interviewOptions?.workCategory),
            "Target Country": c.preferredCountry,
            "Agent Name": c.agent,
            "Agent Code / ID": c.agentCode || (c.agent === "Direct Office" ? "Direct" : ""),
            "Agent Phone": c.agentPhone ?? "",
            Source: dash(c.source),
            "Registered By": c.registeredBy ?? "",
            "Processing Officer": c.officerName,
            Office: c.officeName ?? "",
            "Interview Drive": interview?.title ?? "",
            "Interview Status": interview?.status ?? "",
            "File No": file?.fileNo ?? "",
            "Pipeline Stage": file?.currentStage ?? "",
            "File Status": file?.status ?? "",
            Company: file?.company ?? "",
            "Medical Result": dash(file?.medicalResult),
            "Medical Expiry": dash(stages["Medical"]?.expiryDate),
            "MOFA Number": dash(stages["MOFA"]?.mofaNumber),
            "MOFA Status": file ? dash(stages["MOFA"]?.status) : "",
            "Takamul Certificate": dash(stages["Takamul"]?.certNo),
            "Police Clearance": file ? dash(stages["Police Clearance"]?.status) : "",
            "Visa Number": dash(stages["Visa Stamping"]?.visaNumber),
            "Visa Status": dash(file?.visaResult),
            "Visa Expiry": dash(stages["Visa Stamping"]?.expiryDate),
            "Manpower Smart Card": dash(stages["Manpower"]?.smartCardNo),
            "Flight Ticket": dash(stages["Flight"]?.ticketNo),
            "Package Title": dash(c.packageTitle),
            "Package Cost (BDT)": c.packageCost || 0,
            "Discount (BDT)": c.discount || 0,
            "Total Paid (BDT)": c.totalPaid || 0,
            "Balance Due (BDT)": c.dueAmount ?? Math.max(0, (c.packageCost || 0) - (c.totalPaid || 0)),
            Status: c.status,
            "Registered On": day(c.createdAt),
          };
        }),
      );
      const widths = [5, 16, 14, 24, 15, 20, 26, 12, 9, 12, 14, 13, 13, 18, 14, 28, 14, 34, 14, 34, 18, 18, 16, 22, 14, 15, 14, 18, 22, 16, 22, 16, 16, 12, 12, 20, 12, 12, 14, 12, 18, 14, 14, 12, 12, 18, 16, 20, 14, 12, 14, 14, 12, 12];
      sheet["!cols"] = widths.map((wch) => ({ wch }));
      const book = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(book, sheet, "Candidates");
      XLSX.writeFile(book, `candidates-${new Date().toISOString().slice(0, 10)}.xlsx`);
      toast.success(`${rows.length} candidate${rows.length === 1 ? "" : "s"} exported to Excel.`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not export candidates.");
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="country-design-page directory-design-page" aria-busy={query.isFetching}>
      <nav className="country-design-breadcrumb" aria-label="Breadcrumb"><Link href="/dashboard">Dashboard</Link> / Candidate Directory</nav>
      <header className="country-design-heading">
        <div>
          <h1>{isProcessingManager ? "Candidates Processing Master List" : isAccountant ? "Candidate Accounts & Billing Directory" : "All Candidates Directory"}</h1>
          <p>
            {isProcessingManager
              ? "Overseas candidate files, stage workflows, and visa pipelines on your desk."
              : isAccountant
              ? "Central registry of candidate ledgers, packages, direct counter collection, and receipts."
              : "Central database of all registered candidates, overseas file pipelines, and interview registrations."}
          </p>
        </div>
        <div className="country-design-actions directory-design-actions">
          <button data-action-ui="neutral" data-action-size="normal" type="button" onClick={exportExcel} disabled={exporting} title="Download all matching candidates as an Excel file"><Download size={14} /> {exporting ? "Exporting…" : "Export Excel"}</button>
          {!isProcessingManager && !isAccountant && (
            <>
              <button
                data-action-ui="secondary"
                data-action-size="normal"
                type="button"
                onClick={() => setShowBulkUpload(true)}
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "6px",
                  background: "#f0edff",
                  color: "#4f46e5",
                  border: "1px solid #c7d2fe",
                  fontWeight: 700,
                }}
              >
                <Upload size={14} /> Bulk Upload
              </button>
              <Link data-action-ui="primary" data-action-size="normal" href={moduleItemPath("call-center", "Create Candidate")} className="directory-design-create"><Plus size={14} /> Create Candidate</Link>
            </>
          )}
          {isAccountant && (
            <Link
              data-action-ui="primary"
              data-action-size="normal"
              href="/payment-collection"
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "6px",
                background: "#007aff",
                color: "#ffffff",
                fontWeight: 700,
                padding: "0 14px",
                borderRadius: "18px",
                height: "36px",
                fontSize: "13px",
                textDecoration: "none",
              }}
            >
              <CreditCard size={14} /> Payment Desk
            </Link>
          )}
        </div>
      </header>

      <section className="country-design-metrics directory-design-metrics" aria-label="Candidate summary">
        {isProcessingManager ? (
          [
            { label: "My Active Desk", value: summary.myDeskCount ?? (summary.inProcessingFiles || 0), description: "Files on your active desk", Icon: UserCheck, tone: "blue" },
            { label: "Incoming Transfers", value: summary.incomingTransfersCount ?? 0, description: "Needs review & accept", Icon: Clock, tone: "purple" },
            { label: "Transferred Out", value: summary.outgoingPendingTransfersCount ?? 0, description: "Pending colleague accept", Icon: RefreshCcw, tone: "orange" },
            { label: "Unassigned Pool", value: summary.poolCount ?? (summary.withoutFiles || 0), description: "Available to claim", Icon: Sparkles, tone: "green" },
          ].map(({ label, value, description, Icon, tone }) => (
            <article key={label} className="country-design-metric">
              <div><span>{label}</span><Icon size={16} className={`directory-icon-${tone}`} /></div>
              <b>{value}</b><p>{description}</p>
            </article>
          ))
        ) : isAccountant ? (
          [
            { label: "Total Candidates", value: summary.totalCandidates, description: "In System Registry", Icon: UsersRound, tone: "blue" },
            { label: "Contract Packages", value: formatTk(summary.totalPackageValue), description: "Total Package Value", Icon: Briefcase, tone: "purple" },
            { label: "Total Collected", value: formatTk(summary.totalCollected), description: "Deposited to Office / Bank", Icon: Coins, tone: "green" },
            { label: "Outstanding Due", value: formatTk(summary.totalDue), description: "Pending Collection", Icon: CreditCard, tone: "orange" },
          ].map(({ label, value, description, Icon, tone }) => (
            <article key={label} className="country-design-metric">
              <div><span>{label}</span><Icon size={16} className={`directory-icon-${tone}`} /></div>
              <b>{value}</b><p>{description}</p>
            </article>
          ))
        ) : (
          [
            { label: "Total Candidates", value: summary.totalCandidates, description: "In System Registry", Icon: UsersRound, tone: "blue" },
            { label: "File Processing", value: summary.inProcessingFiles, description: "Active Overseas Files", Icon: Layers, tone: "green" },
            { label: "Interviews", value: summary.withInterviews, description: "Drives & Walk-ins", Icon: Calendar, tone: "purple" },
            { label: "Standalone", value: summary.withoutFiles, description: "Awaiting File Open", Icon: FileText, tone: "orange" },
          ].map(({ label, value, description, Icon, tone }) => (
            <article key={label} className="country-design-metric">
              <div><span>{label}</span><Icon size={16} className={`directory-icon-${tone}`} /></div>
              <b>{value}</b><p>{description}</p>
            </article>
          ))
        )}
      </section>

      <section className="country-design-workspace directory-design-workspace" aria-label="All candidates directory">
        {/* Country Tabs (Left) & Desk Filter Select (Right) */}
        <div
          className="country-design-tabs directory-design-country-tabs"
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            padding: "14px 20px",
            borderBottom: "1px solid #e5e5ea",
            minHeight: "60px",
            gap: "16px",
            flexWrap: "wrap",
          }}
        >
          <div className="directory-country-options" role="group" aria-label="Filter by country" style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
            {[{ id: "", label: "All Countries", flag: "🌍" }, ...countries.map((cName: string) => ({ id: cName, label: cName, flag: flagByCountry.get(cName) || getCountryFlag(cName) }))].map(c => (
              <button key={c.id || "all"} type="button" aria-pressed={country === c.id}
                className={country === c.id ? "selected" : ""} onClick={() => handleSelectCountry(c.id)}>{c.flag} {c.label}</button>
            ))}
          </div>

          {!isAccountant ? (
            <div className="directory-desk-filter" style={{ display: "inline-flex", alignItems: "center", gap: "8px", flexShrink: 0 }}>
              <span style={{ fontSize: "11px", fontWeight: 700, color: "#64748b", textTransform: "uppercase", letterSpacing: "0.5px", whiteSpace: "nowrap" }}>
                Desk Filter:
              </span>
              <div className="country-design-select">
                <select
                  id="desk-filter-select"
                  aria-label="Desk Filter"
                  value={desk}
                  onChange={(e) => {
                    setDeskTouched(true);
                    setDesk(e.target.value);
                    setPage(1);
                  }}
                  style={{ minWidth: "170px", maxWidth: "230px" }}
                >
                  <option value="my">My Desk ({summary.myDeskCount ?? (isProcessingManager ? summary.inProcessingFiles : data.length)})</option>
                  <option value="incoming">Incoming Transfers ({summary.incomingTransfersCount ?? 0})</option>
                  <option value="outgoing">Transferred Out ({summary.outgoingPendingTransfersCount ?? 0})</option>
                  <option value="unassigned">Unassigned Pool ({summary.poolCount ?? summary.withoutFiles})</option>
                  {isProcessingManager ? (
                    <option value="all">My Desk + Pool ({summary.allCount ?? summary.totalCandidates})</option>
                  ) : (
                    <option value="all">All Candidates ({summary.allCount ?? summary.totalCandidates})</option>
                  )}
                </select>
                <span className="directory-select-arrow" aria-hidden="true">⌄</span>
              </div>
            </div>
          ) : (
            <div className="directory-desk-filter" style={{ display: "inline-flex", alignItems: "center", gap: "8px", flexShrink: 0 }}>
              <span style={{ fontSize: "11px", fontWeight: 700, color: "#64748b", textTransform: "uppercase", letterSpacing: "0.5px", whiteSpace: "nowrap" }}>
                Billing Filter:
              </span>
              <div className="country-design-select">
                <select
                  id="billing-filter-select"
                  aria-label="Billing Filter"
                  value={paymentFilter}
                  onChange={(e) => {
                    setPaymentFilter(e.target.value);
                    setPage(1);
                  }}
                  style={{ minWidth: "170px", maxWidth: "230px" }}
                >
                  <option value="">All Accounts ({summary.totalCandidates})</option>
                  <option value="due">With Outstanding Due</option>
                  <option value="paid">Fully Paid</option>
                  <option value="none">No Deposit Yet</option>
                </select>
                <span className="directory-select-arrow" aria-hidden="true">⌄</span>
              </div>
            </div>
          )}
        </div>
        <form onSubmit={handleSearch} className="country-design-filters directory-design-filters">
          <div className="country-design-filter-fields">
            <label className="country-design-search directory-design-search"><Search size={14} aria-hidden="true" /><input
              aria-label="Search Candidate" value={search} onChange={e => setSearch(e.target.value)} placeholder="Name, phone, passport, ID or file..." /></label>
            <div className="country-design-select">
              <select aria-label="Recruitment Stage" value={stage} onChange={e => {setStage(e.target.value);setPage(1);}}>
                <option value="">All Stages</option>
                {currentCountryStages.map(st => <option key={st} value={st}>{st}</option>)}
              </select>
              <span className="directory-select-arrow" aria-hidden="true">⌄</span>
            </div>
            <div className="country-design-select"><select aria-label="Candidate Status" value={status} onChange={e => {setStatus(e.target.value);setPage(1);}}>
              <option value="">All Statuses</option><option value="ACTIVE">Active</option><option value="PENDING">Pending</option>
              <option value="COMPLETED">Completed</option><option value="HOLD">Hold</option><option value="RETURNED">Returned</option>
            </select><span className="directory-select-arrow" aria-hidden="true">⌄</span></div>
            <button data-action-ui="primary" data-action-size="normal" type="submit" className="directory-design-filter-button">Apply</button>
            <button data-action-ui="neutral" data-action-size="normal" type="button" className="directory-design-filter-button" onClick={clearFilters}>Clear</button>
          </div>
          <label className="country-design-page-size">Per Page:<span className="country-design-select"><select
            aria-label="Candidates per page" value={pageSize} onChange={e => {setPageSize(Number(e.target.value));setPage(1);}}>
            {[10,20,50,100].map(size => <option key={size} value={size}>{size}</option>)}</select><span className="directory-select-arrow" aria-hidden="true">⌄</span></span></label>
        </form>
        <div className="country-design-count">
          Showing {data.length > 0 ? (meta.page - 1) * meta.pageSize + 1 : 0}–{Math.min(meta.page * meta.pageSize, meta.total)} of {meta.total} Total Candidates
        </div>
        <div className="desktop-candidates-table country-design-table directory-design-table" style={{ overflowX: "auto", WebkitOverflowScrolling: "touch", width: "100%" }}>
          {isProcessingManager ? (
            <table style={{ minWidth: "1400px", width: "100%" }}>
              <colgroup>
                {[50, 270, 260, 140, 180, 160, 165, 165].map((width, i) => (
                  <col key={i} style={{ width }} />
                ))}
              </colgroup>
              <thead>
                <tr>
                  {["SL", "Actions", "Candidate Details", "Passport & Origin", "Destination & Trade", "Agent / Source", "Current Stage", "Financial Ledger"].map((label) => (
                    <th key={label}>{label}</th>
                  ))}
                </tr>
              </thead>
              <tbody style={{ opacity: query.isFetching ? 0.75 : 1 }}>
                {data.map((row, index) => (
                  <tr key={row.id}>
                    <td className="country-design-serial">{(meta.page - 1) * meta.pageSize + index + 1}</td>
                    <td style={{ width: "270px", minWidth: "270px" }}>
                      <div className="directory-design-row-actions" style={{ display: "flex", alignItems: "center", flexWrap: "nowrap", gap: "5px", width: "100%" }}>
                        {row.isPendingIncomingTransfer && row.pendingTransfer ? (
                          <>
                            <button
                              data-action-ui="primary"
                              data-action-size="compact"
                              type="button"
                              className="country-design-dossier"
                              style={{ background: "#16a34a", color: "#fff", fontWeight: 700, border: "none", padding: "5px 11px", borderRadius: "8px", fontSize: "11px", whiteSpace: "nowrap", boxShadow: "0 1px 3px rgba(22, 163, 74, 0.25)", display: "inline-flex", alignItems: "center", gap: "4px", flexShrink: 0 }}
                              onClick={() => handleAcceptTransfer(row.pendingTransfer!.id, row.fullName)}
                              disabled={acceptingTransferId === row.pendingTransfer.id}
                              title="Accept candidate to your desk"
                            >
                              <CheckCircle2 size={12} /> {acceptingTransferId === row.pendingTransfer.id ? "Accepting..." : "Accept"}
                            </button>
                            <button
                              data-action-ui="neutral"
                              data-action-size="compact"
                              type="button"
                              className="country-design-dossier"
                              style={{ background: "#fef2f2", color: "#dc2626", border: "1px solid #fca5a5", fontWeight: 700, padding: "5px 9px", borderRadius: "8px", fontSize: "11px", whiteSpace: "nowrap", display: "inline-flex", alignItems: "center", gap: "4px", flexShrink: 0 }}
                              onClick={() =>
                                setRejectingTransfer({
                                  transferId: row.pendingTransfer!.id,
                                  candidateName: row.fullName,
                                  senderName: row.pendingTransfer!.senderName,
                                })
                              }
                              title="Decline / Reject this transfer"
                            >
                              <XCircle size={12} /> Decline
                            </button>
                          </>
                        ) : row.isPendingOutgoingTransfer && row.pendingTransfer ? (
                          <>
                            {row.activeFile && (
                              <Link
                                data-action-ui="secondary"
                                data-action-size="compact"
                                href={`/file/${row.activeFile.id}?view=pipeline`}
                                title="Open Interactive Stage Processing Pipeline"
                                className="country-design-dossier"
                                style={{ background: "#007aff", color: "#fff", border: "none", padding: "5px 10px", borderRadius: "8px", fontSize: "11px", fontWeight: 700, textDecoration: "none", whiteSpace: "nowrap", display: "inline-flex", alignItems: "center", gap: "4px", boxShadow: "0 1px 3px rgba(0, 122, 255, 0.25)", flexShrink: 0 }}
                              >
                                <Layers size={11} /> Pipeline →
                              </Link>
                            )}
                            <button
                              data-action-ui="neutral"
                              data-action-size="compact"
                              type="button"
                              className="country-design-dossier"
                              style={{ background: "#fef2f2", color: "#dc2626", border: "1px solid #fecaca", fontWeight: 700, padding: "5px 9px", borderRadius: "8px", fontSize: "11px", whiteSpace: "nowrap", display: "inline-flex", alignItems: "center", gap: "4px", flexShrink: 0 }}
                              onClick={() => handleCancelTransfer(row.pendingTransfer!.id, row.fullName)}
                              disabled={cancellingTransferId === row.pendingTransfer.id}
                              title="Cancel transfer and retain candidate on your desk"
                            >
                              <X size={11} /> {cancellingTransferId === row.pendingTransfer.id ? "..." : "Cancel"}
                            </button>
                          </>
                        ) : (row.isAssignedToMe || isSuperAdmin) ? (
                          <>
                            {row.activeFile && (
                              <Link
                                data-action-ui="secondary"
                                data-action-size="compact"
                                href={`/file/${row.activeFile.id}?view=pipeline`}
                                title="Open Interactive Stage Processing Pipeline"
                                className="country-design-dossier"
                                style={{ background: "#007aff", color: "#fff", border: "none", padding: "5px 10px", borderRadius: "8px", fontSize: "11px", fontWeight: 700, textDecoration: "none", whiteSpace: "nowrap", display: "inline-flex", alignItems: "center", gap: "4px", boxShadow: "0 1px 3px rgba(0, 122, 255, 0.25)", flexShrink: 0 }}
                              >
                                <Layers size={11} /> Pipeline →
                              </Link>
                            )}
                            <button
                              data-action-ui="secondary"
                              data-action-size="compact"
                              type="button"
                              className="country-design-dossier"
                              onClick={() => openCandidateProfile(row)}
                              title="View details and contact info"
                              style={{ background: "#f2f2f7", color: "#1d1d1f", border: "1px solid #e5e5ea", padding: "5px 9px", borderRadius: "8px", fontSize: "11px", fontWeight: 600, whiteSpace: "nowrap", display: "inline-flex", alignItems: "center", gap: "4px", flexShrink: 0 }}
                            >
                              <Eye size={11} /> Details
                            </button>
                            {row.activeFile && (
                              <button
                                data-action-ui="secondary"
                                data-action-size="compact"
                                type="button"
                                className="country-design-dossier"
                                onClick={() => {
                                  setTransferCandidate(row);
                                  setTransferTargetId("pool");
                                  setTransferReason("");
                                }}
                                title="Transfer candidate to another officer or pool"
                                style={{ color: "#7c3aed", borderColor: "#ddd6fe", background: "#f5f3ff", border: "1px solid #ddd6fe", padding: "5px 9px", borderRadius: "8px", fontSize: "11px", fontWeight: 700, whiteSpace: "nowrap", display: "inline-flex", alignItems: "center", gap: "4px", flexShrink: 0 }}
                              >
                                <RefreshCcw size={11} /> Transfer
                              </button>
                            )}
                            {isSuperAdmin && (
                              <button
                                data-action-ui="danger"
                                data-action-size="compact"
                                type="button"
                                className="country-design-dossier"
                                onClick={() => void handleDeleteCandidate(row)}
                                disabled={deletingCandidateId === row.id}
                                title="Permanently delete this candidate (Super Administrator only)"
                                aria-label={`Delete ${row.fullName}`}
                                style={{ background: "#fef2f2", color: "#dc2626", border: "1px solid #fecaca", padding: "5px 9px", borderRadius: "8px", fontSize: "11px", fontWeight: 700, whiteSpace: "nowrap", display: "inline-flex", alignItems: "center", gap: "4px" }}
                              >
                                <Trash2 size={11} /> {deletingCandidateId === row.id ? "..." : "Delete"}
                              </button>
                            )}
                          </>
                        ) : row.isUnassigned ? (
                          <>
                            <button
                              data-action-ui="primary"
                              data-action-size="compact"
                              type="button"
                              className="country-design-dossier"
                              style={{ background: "#0284c7", color: "#fff", fontWeight: 700, border: "none", padding: "5px 11px", borderRadius: "8px", fontSize: "11px", whiteSpace: "nowrap", display: "inline-flex", alignItems: "center", gap: "4px", boxShadow: "0 1px 3px rgba(2, 132, 199, 0.25)", flexShrink: 0 }}
                              onClick={() => handleClaimFile(row)}
                              disabled={claimingId === (row.activeFile?.id || row.id)}
                              title="Claim this candidate file to your personal desk"
                            >
                              <Sparkles size={11} /> {claimingId === (row.activeFile?.id || row.id) ? "..." : "⚡ Claim"}
                            </button>
                            <button
                              data-action-ui="secondary"
                              data-action-size="compact"
                              type="button"
                              className="country-design-dossier"
                              onClick={() => openCandidateProfile(row)}
                              style={{ background: "#f2f2f7", color: "#1d1d1f", border: "1px solid #e5e5ea", padding: "5px 9px", borderRadius: "8px", fontSize: "11px", fontWeight: 600, whiteSpace: "nowrap", display: "inline-flex", alignItems: "center", gap: "4px", flexShrink: 0 }}
                            >
                              <Eye size={11} /> Preview
                            </button>
                          </>
                        ) : (
                          <>
                            <span style={{ display: "inline-flex", alignItems: "center", gap: "4px", fontSize: "10.5px", fontWeight: 700, color: "#64748b", background: "#f1f5f9", padding: "4px 7px", borderRadius: "6px", border: "1px solid #cbd5e1", whiteSpace: "nowrap", flexShrink: 0 }}>
                              🔒 {row.officerName}
                            </span>
                            <button
                              data-action-ui="secondary"
                              data-action-size="compact"
                              type="button"
                              className="country-design-dossier"
                              onClick={() => openCandidateProfile(row)}
                              style={{ background: "#f2f2f7", color: "#1d1d1f", border: "1px solid #e5e5ea", padding: "4px 8px", borderRadius: "6px", fontSize: "10.5px", fontWeight: 600, whiteSpace: "nowrap", flexShrink: 0 }}
                            >
                              Preview
                            </button>
                          </>
                        )}
                      </div>
                    </td>
                    <td style={{ minWidth: "260px", paddingLeft: "10px" }}>
                      <div style={{ display: "flex", flexDirection: "column", gap: "6px", padding: "4px 0", minWidth: 0 }}>
                        <div>
                          {row.activeFile && (row.isAssignedToMe || isSuperAdmin) ? (
                            <Link
                              href={`/file/${row.activeFile.id}?view=pipeline`}
                              style={{ color: "#007aff", fontSize: "13.5px", fontWeight: 700, textDecoration: "none", lineHeight: "1.3" }}
                              className="hover:underline"
                            >
                              {row.fullName}
                            </Link>
                          ) : (
                            <span
                              onClick={() => openCandidateProfile(row)}
                              style={{ color: "#007aff", fontSize: "13.5px", fontWeight: 700, cursor: "pointer", lineHeight: "1.3" }}
                              className="hover:underline"
                            >
                              {row.fullName}
                            </span>
                          )}
                        </div>

                        <div style={{ display: "flex", alignItems: "center", gap: "6px", flexWrap: "wrap" }}>
                          <span
                            style={{
                              fontSize: "11px",
                              fontWeight: 700,
                              color: "#475569",
                              background: "#f1f5f9",
                              padding: "2px 7px",
                              borderRadius: "4px",
                              border: "1px solid #e2e8f0",
                              fontFamily: "monospace",
                              letterSpacing: "0.2px",
                            }}
                          >
                            {row.candidateNo}
                          </span>
                          {row.activeFile && (
                            <span
                              style={{
                                fontSize: "11px",
                                fontWeight: 700,
                                color: "#007aff",
                                background: "#eff6ff",
                                padding: "2px 7px",
                                borderRadius: "4px",
                                border: "1px solid #bfdbfe",
                                fontFamily: "monospace",
                                letterSpacing: "0.2px",
                              }}
                            >
                              {row.activeFile.fileNo}
                            </span>
                          )}
                          {(row.status === "REJECTED" || row.activeFile?.status === "REJECTED" || row.activeFile?.currentStage?.toLowerCase().includes("reject")) && (
                            <span
                              style={{
                                fontSize: "10.5px",
                                fontWeight: 800,
                                color: "#dc2626",
                                background: "#fef2f2",
                                padding: "2px 7px",
                                borderRadius: "4px",
                                border: "1px solid #fecaca",
                              }}
                            >
                              ✕ Embassy : Reject {row.activeFile?.embassyRejectionCount ? `(${row.activeFile.embassyRejectionCount}x)` : ""}
                            </span>
                          )}
                        </div>

                        {row.phone && (
                          <div style={{ display: "flex", alignItems: "center", gap: "5px", fontSize: "11.5px", color: "#64748b" }}>
                            <Phone size={11} className="shrink-0 text-slate-400" />
                            <span>{row.phone}</span>
                          </div>
                        )}

                        <div>
                          {row.isPendingIncomingTransfer && row.pendingTransfer ? (
                            <span
                              style={{
                                display: "inline-flex",
                                alignItems: "center",
                                gap: "4px",
                                fontSize: "10.5px",
                                fontWeight: 700,
                                color: "#1d4ed8",
                                background: "#eff6ff",
                                padding: "2px 8px",
                                borderRadius: "5px",
                                border: "1px solid #bfdbfe",
                                width: "fit-content",
                              }}
                            >
                              <BellRing size={11} /> Incoming from {row.pendingTransfer.senderName}
                            </span>
                          ) : row.isPendingOutgoingTransfer && row.pendingTransfer ? (
                            <span
                              style={{
                                display: "inline-flex",
                                alignItems: "center",
                                gap: "4px",
                                fontSize: "10.5px",
                                fontWeight: 700,
                                color: "#b45309",
                                background: "#fffbeb",
                                padding: "2px 8px",
                                borderRadius: "5px",
                                border: "1px solid #fde68a",
                                width: "fit-content",
                              }}
                            >
                              <Clock size={11} /> Sent to {row.pendingTransfer.recipientName}
                            </span>
                          ) : row.isAssignedToMe ? (
                            <span
                              style={{
                                display: "inline-flex",
                                alignItems: "center",
                                gap: "4px",
                                fontSize: "10.5px",
                                fontWeight: 700,
                                color: "#15803d",
                                background: "#ecfdf5",
                                padding: "2px 8px",
                                borderRadius: "5px",
                                border: "1px solid #a7f3d0",
                                width: "fit-content",
                              }}
                            >
                              <UserCheck size={11} /> On Your Desk
                            </span>
                          ) : row.isUnassigned ? (
                            <span
                              style={{
                                display: "inline-flex",
                                alignItems: "center",
                                gap: "4px",
                                fontSize: "10.5px",
                                fontWeight: 700,
                                color: "#0284c7",
                                background: "#f0f9ff",
                                padding: "2px 8px",
                                borderRadius: "5px",
                                border: "1px solid #bae6fd",
                                width: "fit-content",
                              }}
                            >
                              <Sparkles size={11} /> Open Pool File
                            </span>
                          ) : (
                            <span
                              style={{
                                display: "inline-flex",
                                alignItems: "center",
                                gap: "4px",
                                fontSize: "10.5px",
                                fontWeight: 600,
                                color: "#64748b",
                                background: "#f8fafc",
                                padding: "2px 8px",
                                borderRadius: "5px",
                                border: "1px solid #e2e8f0",
                                width: "fit-content",
                                maxWidth: "100%",
                                whiteSpace: "nowrap",
                                overflow: "hidden",
                                textOverflow: "ellipsis",
                              }}
                              title={`Desk: ${row.officerName}`}
                            >
                              🔒 Desk: {row.officerName}
                            </span>
                          )}
                        </div>
                      </div>
                    </td>
                    <td>
                      <div className="country-design-cell">
                        <b style={{ fontSize: "12.5px" }}>{row.passportNo || "—"}</b>
                        <small style={{ color: "var(--muted)", fontSize: "11px" }}>{row.district || "—"}</small>
                      </div>
                    </td>
                    <td>
                      <div className="country-design-cell">
                        <span className="directory-design-country" style={{ fontSize: "12px", fontWeight: 700 }}>
                          {getCountryFlag(row.preferredCountry)} {row.preferredCountry}
                        </span>
                        <b style={{ fontSize: "12px", marginTop: "2px" }}>{row.profession || "—"}</b>
                        {row.activeFile?.company && (
                          <small style={{ color: "var(--muted)", fontSize: "10.5px" }}>{row.activeFile.company}</small>
                        )}
                      </div>
                    </td>
                    <td>
                      {(() => {
                        const isAgency = Boolean(row.agentId);
                        const agentName = isAgency ? (row.agent || "Agency Partner") : "Direct Office";
                        const badgeLabel = isAgency ? "Agency Partner" : "Direct Office";
                        const agentTargetUrl = isAgency
                          ? `/agent/${row.agentId}`
                          : `/agents`;

                        return (
                          <div className="country-design-cell">
                            <b>
                              {isAgency ? (
                                <Link
                                  href={agentTargetUrl}
                                  style={{ color: "#007aff", textDecoration: "none", fontSize: "12px" }}
                                  className="hover:underline"
                                >
                                  {agentName}
                                </Link>
                              ) : (
                                <span style={{ color: "var(--ink)", fontSize: "12px" }}>
                                  {agentName}
                                </span>
                              )}
                            </b>
                            <small style={{ color: isAgency ? "#6366f1" : "var(--muted)", fontWeight: 600, fontSize: "10.5px" }}>
                              {badgeLabel}
                            </small>
                          </div>
                        );
                      })()}
                    </td>
                    <td>
                      {row.activeFile ? (
                        (!row.isAssignedToMe && !isSuperAdmin) ? (
                          <div className="directory-design-stage-cell">
                            <span className="country-design-stage" style={{ background: "#f8fafc", color: "#64748b", border: "1px dashed #cbd5e1" }}>
                              {row.isUnassigned ? "⚡ Pool File" : `🔒 Desk: ${row.officerName}`}
                            </span>
                          </div>
                        ) : (
                          <div className="directory-design-stage-cell">
                            <span className="country-design-stage" style={directoryStageStyle(row.activeFile.currentStage)}>
                              {row.activeFile.currentStage?.toLowerCase().includes("reject") ? <X size={12} /> : <CheckCircle2 size={12} />} {row.activeFile.currentStage}
                            </span>
                            <div className="directory-design-micro-badges">
                              {row.activeFile.medicalResult && (
                                <span className={`directory-design-micro ${/fit/i.test(row.activeFile.medicalResult) ? "medical" : "warning"}`}>
                                  Med: {row.activeFile.medicalResult}
                                </span>
                              )}
                              {row.activeFile.visaResult && (
                                <span className="directory-design-micro visa">Visa: {row.activeFile.visaResult}</span>
                              )}
                              {row.activeFile.manpowerResult && (
                                <span className="directory-design-micro manpower">BMET: {row.activeFile.manpowerResult}</span>
                              )}
                            </div>
                          </div>
                        )
                      ) : (
                        <span className="directory-design-micro paid">Registered (No File)</span>
                      )}
                    </td>
                    <td data-label="Financial Ledger">
                      {(!row.isAssignedToMe && !isSuperAdmin) ? (
                        <div className="country-design-cell financial" style={{ minWidth: "110px" }}>
                          <span style={{ fontSize: "11px", color: "var(--muted)", fontStyle: "italic", background: "#f8fafc", padding: "2px 6px", borderRadius: "4px", border: "1px solid #e2e8f0" }}>
                            {row.isUnassigned ? "🔒 Claim to view" : "🔒 Restricted desk"}
                          </span>
                        </div>
                      ) : (
                        (() => {
                          const gross = Number(row.contractPackage || row.packageCost) || 0;
                          const discount = Number(row.discount || 0);
                          const pkgCost = row.packageCost !== undefined ? row.packageCost : Math.max(0, gross - discount);
                          const paid = row.totalPaid || 0;
                          const due = row.dueAmount !== undefined ? row.dueAmount : Math.max(0, pkgCost - paid);
                          const advance = Math.max(0, paid - pkgCost);

                          return (
                            <div className="country-design-cell financial" style={{ minWidth: "110px" }}>
                              <b style={{ fontSize: "13px", color: paid > 0 ? "#059669" : "#1d1d1f", display: "block", fontWeight: 700 }}>
                                {formatTk(paid)}
                              </b>
                              <small style={{ fontSize: "10.5px", color: "var(--muted)", display: "block", marginTop: "1px" }}>
                                Pkg: {formatTk(pkgCost)}
                              </small>
                              <div style={{ marginTop: "2px" }}>
                                {due > 0 ? (
                                  <span style={{ fontSize: "10px", color: "#dc2626", fontWeight: 800, background: "#fef2f2", padding: "1px 5px", borderRadius: "3px", display: "inline-block" }}>
                                    Due: {formatTk(due)}
                                  </span>
                                ) : (
                                  <span style={{ fontSize: "10px", color: "#7c3aed", fontWeight: 800, background: "#f5f3ff", padding: "1px 5px", borderRadius: "3px", display: "inline-block" }}>
                                    {advance > 0 ? `+${formatTk(advance)} Adv` : "Paid in Full"}
                                  </span>
                                )}
                              </div>
                            </div>
                          );
                        })()
                      )}
                    </td>
                  </tr>
                ))}
                {query.isLoading && <tr><td colSpan={8} className="country-design-empty">Loading candidates...</td></tr>}
                {!query.isLoading && data.length === 0 && <tr><td colSpan={8} className="country-design-empty">No candidates found matching criteria.</td></tr>}
              </tbody>
            </table>
          ) : isAccountant ? (
            <table style={{ minWidth: "1350px", width: "100%" }}>
              <colgroup>
                {[50, 160, 240, 150, 160, 140, 130, 130, 130, 110].map((width, i) => (
                  <col key={i} style={{ width }} />
                ))}
              </colgroup>
              <thead>
                <tr style={{ background: "#f2f2f7", borderBottom: "1px solid #e5e5ea", textAlign: "left" }}>
                  <th style={{ height: "38px", padding: "0 12px", color: "#6b6b73", fontSize: "11px", fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.5px" }}>SL</th>
                  <th style={{ height: "38px", padding: "0 12px", color: "#6b6b73", fontSize: "11px", fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.5px", textAlign: "center" }}>Actions</th>
                  <th style={{ height: "38px", padding: "0 12px", color: "#6b6b73", fontSize: "11px", fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.5px" }}>Candidate Details</th>
                  <th style={{ height: "38px", padding: "0 12px", color: "#6b6b73", fontSize: "11px", fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.5px" }}>Passport &amp; Contact</th>
                  <th style={{ height: "38px", padding: "0 12px", color: "#6b6b73", fontSize: "11px", fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.5px" }}>Destination &amp; Trade</th>
                  <th style={{ height: "38px", padding: "0 12px", color: "#6b6b73", fontSize: "11px", fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.5px" }}>Current Stage</th>
                  <th style={{ height: "38px", padding: "0 12px", color: "#6b6b73", fontSize: "11px", fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.5px", textAlign: "right" }}>Agreed Package</th>
                  <th style={{ height: "38px", padding: "0 12px", color: "#6b6b73", fontSize: "11px", fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.5px", textAlign: "right" }}>Paid Amount</th>
                  <th style={{ height: "38px", padding: "0 12px", color: "#6b6b73", fontSize: "11px", fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.5px", textAlign: "right" }}>Outstanding Due</th>
                  <th style={{ height: "38px", padding: "0 12px", color: "#6b6b73", fontSize: "11px", fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.5px", textAlign: "center" }}>Status</th>
                </tr>
              </thead>
              <tbody style={{ opacity: query.isFetching ? 0.75 : 1 }}>
                {data.map((row, index) => {
                  const gross = Number(row.contractPackage || row.packageCost) || 0;
                  const discount = Number(row.discount || 0);
                  const pkgCost = row.packageCost !== undefined ? row.packageCost : Math.max(0, gross - discount);
                  const paid = row.totalPaid || 0;
                  const due = row.dueAmount !== undefined ? row.dueAmount : Math.max(0, pkgCost - paid);
                  const billingStatus = due <= 0 && paid > 0 ? "PAID" : paid > 0 ? "PARTIAL" : "PENDING";

                  return (
                    <tr key={row.id} style={{ borderBottom: "1px solid #f1f5f9" }}>
                      <td className="country-design-serial" style={{ padding: "10px 12px" }}>
                        {(meta.page - 1) * meta.pageSize + index + 1}
                      </td>
                      <td style={{ padding: "10px 12px", textAlign: "center" }}>
                        <div style={{ display: "inline-flex", alignItems: "center", gap: "6px" }}>
                          <button
                            type="button"
                            onClick={() => {
                              setCollectingCandidate(row);
                              setDirectAmount(due > 0 ? Math.min(due, 50000) : 50000);
                              setDirectType(paid > 0 ? "Second Payment (Visa Fee)" : "First Payment (Medical Deposit)");
                              setDirectMethod("Cash at Office");
                              setDirectRef(`REC-${Math.floor(100000 + Math.random() * 900000)}`);
                              setDirectNotes("");
                            }}
                            style={{
                              display: "inline-flex",
                              alignItems: "center",
                              justifyContent: "center",
                              gap: "5px",
                              height: "28px",
                              padding: "0 12px",
                              background: "#007aff",
                              color: "white",
                              borderRadius: "14px",
                              border: "none",
                              fontWeight: 600,
                              fontSize: "11.5px",
                              cursor: "pointer",
                              whiteSpace: "nowrap",
                              boxShadow: "0 1px 2px rgba(0, 122, 255, 0.2)",
                            }}
                            title="Collect counter deposit and issue receipt"
                          >
                            <CreditCard size={12} strokeWidth={2.2} />
                            <span>Collect</span>
                          </button>
                          <button
                            data-action-ui="secondary"
                            data-action-size="compact"
                            type="button"
                            className="country-design-dossier"
                            onClick={() => openCandidateProfile(row)}
                            style={{
                              background: "#f2f2f7",
                              color: "#1d1d1f",
                              border: "1px solid #e5e5ea",
                              height: "28px",
                              padding: "0 10px",
                              borderRadius: "14px",
                              fontSize: "11.5px",
                              fontWeight: 600,
                              whiteSpace: "nowrap",
                              display: "inline-flex",
                              alignItems: "center",
                              gap: "4px",
                              cursor: "pointer",
                            }}
                            title="View Candidate 360 Profile"
                          >
                            <Eye size={12} /> Preview
                          </button>
                        </div>
                      </td>
                      <td style={{ padding: "10px 12px" }}>
                        <div className="dashboard-candidate-identity">
                          <span className="dashboard-candidate-avatar">
                            {row.fullName.slice(0, 2).toUpperCase()}
                          </span>
                          <div>
                            <b
                              onClick={() => openCandidateProfile(row)}
                              style={{ display: "block", color: "var(--ink)", fontSize: "13px", fontWeight: 600, cursor: "pointer" }}
                              className="hover:underline"
                            >
                              {row.fullName}
                            </b>
                            <div style={{ display: "flex", gap: "4px", marginTop: "2px", alignItems: "center" }}>
                              <small style={{ color: "#8e8e93", fontSize: "11px" }}>{row.candidateNo}</small>
                              {row.activeFile?.fileNo && (
                                <small style={{ color: "#007aff", fontSize: "11px", fontWeight: 600 }}>• {row.activeFile.fileNo}</small>
                              )}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td style={{ padding: "10px 12px" }}>
                        <div>
                          <b style={{ display: "block", fontSize: "12px", fontWeight: 600, color: "#1e293b" }}>
                            📞 {row.phone}
                          </b>
                          <small style={{ display: "block", color: "#8e8e93", fontSize: "11px" }}>
                            📘 {row.passportNo || "—"} {row.district ? `(${row.district})` : ""}
                          </small>
                        </div>
                      </td>
                      <td style={{ padding: "10px 12px" }}>
                        <div>
                          <b style={{ fontSize: "12.5px", fontWeight: 600 }}>
                            {getCountryFlag(row.preferredCountry)} {row.preferredCountry}
                          </b>
                          <small style={{ display: "block", color: "#64748b", fontSize: "11px" }}>
                            🛠️ {row.profession || "General Trade"}
                          </small>
                        </div>
                      </td>
                      <td style={{ padding: "10px 12px" }}>
                        <div>
                          <span
                            style={{
                              display: "inline-block",
                              padding: "2px 8px",
                              borderRadius: "10px",
                              background: "#e0e7ff",
                              color: "#4338ca",
                              fontSize: "11px",
                              fontWeight: 600,
                            }}
                          >
                            ● {row.activeFile?.currentStage || "Passport Entry"}
                          </span>
                          {row.agent && (
                            <small style={{ display: "block", color: "#8e8e93", fontSize: "10.5px", marginTop: "2px" }}>
                              Agent: {row.agent}
                            </small>
                          )}
                        </div>
                      </td>
                      <td style={{ padding: "10px 12px", textAlign: "right" }}>
                        <b style={{ fontSize: "12.5px", fontWeight: 600 }}>{formatTk(pkgCost)}</b>
                      </td>
                      <td style={{ padding: "10px 12px", textAlign: "right" }}>
                        <b style={{ color: "#16a34a", fontSize: "12.5px", fontWeight: 700 }}>{formatTk(paid)}</b>
                      </td>
                      <td style={{ padding: "10px 12px", textAlign: "right" }}>
                        <b style={{ color: due > 0 ? "#dc2626" : "#64748b", fontSize: "12.5px", fontWeight: 700 }}>
                          {formatTk(due)}
                        </b>
                      </td>
                      <td style={{ padding: "10px 12px", textAlign: "center" }}>
                        <span
                          className={`country-design-status ${billingStatus.toLowerCase()}`}
                          style={{
                            fontSize: "10.5px",
                            fontWeight: 600,
                            padding: "2px 8px",
                            borderRadius: "12px",
                          }}
                        >
                          {billingStatus}
                        </span>
                      </td>
                    </tr>
                  );
                })}
                {query.isLoading && (
                  <tr><td colSpan={10} className="country-design-empty">Loading candidates...</td></tr>
                )}
                {!query.isLoading && data.length === 0 && (
                  <tr><td colSpan={10} className="country-design-empty">No candidates found matching criteria.</td></tr>
                )}
              </tbody>
            </table>
          ) : (
          <table style={{ minWidth: isFrontDesk ? "1780px" : "2125px", width: "100%" }}>
            <colgroup>{[50, 350, 260, 130, 135, 140, 130, 140, 165, 180, 210, 190, 155].slice(0, isFrontDesk ? 11 : 13).map((width, i) => <col key={i} style={{ width }} />)}</colgroup>
            <thead><tr>{["SL", "Actions", "Candidate", "Created", "Contact", "Passport / NID", "Target Country", "Trade / Profession", "Agent", "Interview", "Processing File", ...(isFrontDesk ? [] : ["Recruitment Stage", "Financial Ledger"])].map(label => <th key={label}>{label}</th>)}</tr></thead>
            <tbody style={{ opacity: query.isFetching ? 0.75 : 1 }}>
              {data.map((row, index) => (
                <tr key={row.id}>
                  <td className="country-design-serial">{(meta.page - 1) * meta.pageSize + index + 1}</td>
                  <td style={{ width: "350px", minWidth: "350px" }}>
                    <div className="directory-design-row-actions" style={{ display: "flex", alignItems: "center", flexWrap: "nowrap", gap: "5px", width: "100%" }}>
                    {row.isPendingIncomingTransfer && row.pendingTransfer ? (
                      <>
                        <button
                          data-action-ui="primary"
                          data-action-size="compact"
                          type="button"
                          className="country-design-dossier"
                          style={{ background: "#16a34a", color: "#fff", fontWeight: 700, border: "none", padding: "5px 11px", borderRadius: "8px", fontSize: "11px", whiteSpace: "nowrap", boxShadow: "0 1px 3px rgba(22, 163, 74, 0.25)", display: "inline-flex", alignItems: "center", gap: "4px", flexShrink: 0 }}
                          onClick={() => handleAcceptTransfer(row.pendingTransfer!.id, row.fullName)}
                          disabled={acceptingTransferId === row.pendingTransfer.id}
                          title="Accept candidate to your desk"
                        >
                          <CheckCircle2 size={12} /> {acceptingTransferId === row.pendingTransfer.id ? "Accepting..." : "Accept"}
                        </button>
                        <button
                          data-action-ui="neutral"
                          data-action-size="compact"
                          type="button"
                          className="country-design-dossier"
                          style={{ background: "#fef2f2", color: "#dc2626", border: "1px solid #fca5a5", fontWeight: 700, padding: "5px 9px", borderRadius: "8px", fontSize: "11px", whiteSpace: "nowrap", display: "inline-flex", alignItems: "center", gap: "4px", flexShrink: 0 }}
                          onClick={() =>
                            setRejectingTransfer({
                              transferId: row.pendingTransfer!.id,
                              candidateName: row.fullName,
                              senderName: row.pendingTransfer!.senderName,
                            })
                          }
                          title="Decline / Reject this transfer"
                        >
                          <XCircle size={12} /> Decline
                        </button>
                        <button
                          data-action-ui="secondary"
                          data-action-size="compact"
                          type="button"
                          className="country-design-dossier"
                          onClick={() => openCandidateProfile(row)}
                          style={{ background: "#f2f2f7", color: "#1d1d1f", border: "1px solid #e5e5ea", padding: "5px 9px", borderRadius: "8px", fontSize: "11px", fontWeight: 600, whiteSpace: "nowrap", display: "inline-flex", alignItems: "center", gap: "4px", flexShrink: 0 }}
                        >
                          <Eye size={11} /> Preview
                        </button>
                      </>
                    ) : row.isPendingOutgoingTransfer && row.pendingTransfer ? (
                      <>
                        {row.activeFile && !isFrontDesk && (
                          <Link
                            data-action-ui="secondary"
                            data-action-size="compact"
                            href={`/file/${row.activeFile.id}?view=pipeline`}
                            title="Open Interactive Stage Processing Pipeline"
                            className="country-design-dossier"
                            style={{ background: "#007aff", color: "#fff", border: "none", padding: "5px 10px", borderRadius: "8px", fontSize: "11px", fontWeight: 700, textDecoration: "none", whiteSpace: "nowrap", display: "inline-flex", alignItems: "center", gap: "4px", boxShadow: "0 1px 3px rgba(0, 122, 255, 0.25)", flexShrink: 0 }}
                          >
                            <Layers size={11} /> Pipeline →
                          </Link>
                        )}
                        <button
                          data-action-ui="secondary"
                          data-action-size="compact"
                          type="button"
                          className="country-design-dossier"
                          onClick={() => openCandidateProfile(row)}
                          title="View details and contact info"
                          style={{ background: "#f2f2f7", color: "#1d1d1f", border: "1px solid #e5e5ea", padding: "5px 9px", borderRadius: "8px", fontSize: "11px", fontWeight: 600, whiteSpace: "nowrap", display: "inline-flex", alignItems: "center", gap: "4px", flexShrink: 0 }}
                        >
                          <Eye size={11} /> Details
                        </button>
                        <button
                          data-action-ui="neutral"
                          data-action-size="compact"
                          type="button"
                          className="country-design-dossier"
                          style={{ background: "#fef2f2", color: "#dc2626", border: "1px solid #fecaca", fontWeight: 700, padding: "5px 9px", borderRadius: "8px", fontSize: "11px", whiteSpace: "nowrap", display: "inline-flex", alignItems: "center", gap: "4px", flexShrink: 0 }}
                          onClick={() => handleCancelTransfer(row.pendingTransfer!.id, row.fullName)}
                          disabled={cancellingTransferId === row.pendingTransfer.id}
                          title="Cancel transfer and retain candidate on your desk"
                        >
                          <X size={11} /> {cancellingTransferId === row.pendingTransfer.id ? "..." : "Cancel"}
                        </button>
                      </>
                    ) : (row.isAssignedToMe || isSuperAdmin) ? (
                      <>
                        {row.activeFile && !isFrontDesk && (
                          <Link
                            data-action-ui="secondary"
                            data-action-size="compact"
                            href={`/file/${row.activeFile.id}?view=pipeline`}
                            title="Open Interactive Stage Processing Pipeline"
                            className="country-design-dossier"
                            style={{ background: "#007aff", color: "#fff", border: "none", padding: "5px 10px", borderRadius: "8px", fontSize: "11px", fontWeight: 700, textDecoration: "none", whiteSpace: "nowrap", display: "inline-flex", alignItems: "center", gap: "4px", boxShadow: "0 1px 3px rgba(0, 122, 255, 0.25)", flexShrink: 0 }}
                          >
                            <Layers size={11} /> Pipeline →
                          </Link>
                        )}
                        <button
                          data-action-ui="secondary"
                          data-action-size="compact"
                          type="button"
                          className="country-design-dossier"
                          onClick={() => openCandidateProfile(row)}
                          title="View details and contact info"
                          style={{ background: "#f2f2f7", color: "#1d1d1f", border: "1px solid #e5e5ea", padding: "5px 9px", borderRadius: "8px", fontSize: "11px", fontWeight: 600, whiteSpace: "nowrap", display: "inline-flex", alignItems: "center", gap: "4px", flexShrink: 0 }}
                        >
                          <Eye size={11} /> Details
                        </button>
                        {row.activeFile && (
                          <button
                            data-action-ui="secondary"
                            data-action-size="compact"
                            type="button"
                            className="country-design-dossier"
                            onClick={() => {
                              setTransferCandidate(row);
                              setTransferTargetId("pool");
                              setTransferReason("");
                            }}
                            title="Transfer candidate to another officer or pool"
                            style={{ color: "#7c3aed", borderColor: "#ddd6fe", background: "#f5f3ff", border: "1px solid #ddd6fe", padding: "5px 9px", borderRadius: "8px", fontSize: "11px", fontWeight: 700, whiteSpace: "nowrap", display: "inline-flex", alignItems: "center", gap: "4px", flexShrink: 0 }}
                          >
                            <RefreshCcw size={11} /> Transfer
                          </button>
                        )}
                        {isSuperAdmin && (
                          <button
                            data-action-ui="danger"
                            data-action-size="compact"
                            type="button"
                            className="country-design-dossier"
                            onClick={() => void handleDeleteCandidate(row)}
                            disabled={deletingCandidateId === row.id}
                            title="Permanently delete this candidate (Super Administrator only)"
                            aria-label={`Delete ${row.fullName}`}
                            style={{ background: "#fef2f2", color: "#dc2626", border: "1px solid #fecaca", padding: "5px 9px", borderRadius: "8px", fontSize: "11px", fontWeight: 700, whiteSpace: "nowrap", display: "inline-flex", alignItems: "center", gap: "4px" }}
                          >
                            <Trash2 size={11} /> {deletingCandidateId === row.id ? "..." : "Delete"}
                          </button>
                        )}
                      </>
                    ) : row.isUnassigned ? (
                      <>
                        <button
                          data-action-ui="primary"
                          data-action-size="compact"
                          type="button"
                          className="country-design-dossier"
                          style={{ background: "#0284c7", color: "#fff", fontWeight: 700, border: "none", padding: "5px 11px", borderRadius: "8px", fontSize: "11px", whiteSpace: "nowrap", display: "inline-flex", alignItems: "center", gap: "4px", boxShadow: "0 1px 3px rgba(2, 132, 199, 0.25)", flexShrink: 0 }}
                          onClick={() => handleClaimFile(row)}
                          disabled={claimingId === (row.activeFile?.id || row.id)}
                          title="Claim this candidate file to your personal desk"
                        >
                          <Sparkles size={11} /> {claimingId === (row.activeFile?.id || row.id) ? "..." : "⚡ Claim"}
                        </button>
                        <button
                          data-action-ui="secondary"
                          data-action-size="compact"
                          type="button"
                          className="country-design-dossier"
                          onClick={() => openCandidateProfile(row)}
                          style={{ background: "#f2f2f7", color: "#1d1d1f", border: "1px solid #e5e5ea", padding: "5px 9px", borderRadius: "8px", fontSize: "11px", fontWeight: 600, whiteSpace: "nowrap", display: "inline-flex", alignItems: "center", gap: "4px", flexShrink: 0 }}
                        >
                          <Eye size={11} /> Preview
                        </button>
                      </>
                    ) : (
                      <>
                        <span style={{ display: "inline-flex", alignItems: "center", gap: "4px", fontSize: "10.5px", fontWeight: 700, color: "#64748b", background: "#f1f5f9", padding: "4px 7px", borderRadius: "6px", border: "1px solid #cbd5e1", whiteSpace: "nowrap", flexShrink: 0 }}>
                          🔒 {row.officerName}
                        </span>
                        <button
                          data-action-ui="secondary"
                          data-action-size="compact"
                          type="button"
                          className="country-design-dossier"
                          onClick={() => openCandidateProfile(row)}
                          style={{ background: "#f2f2f7", color: "#1d1d1f", border: "1px solid #e5e5ea", padding: "4px 8px", borderRadius: "6px", fontSize: "10.5px", fontWeight: 600, whiteSpace: "nowrap", flexShrink: 0 }}
                        >
                          Preview
                        </button>
                      </>
                    )}
                  </div></td>
                  <td style={{ minWidth: "260px" }}>
                    <div className="country-design-cell client" style={{ minWidth: 0, gap: "4px" }}>
                      <b>{row.fullName}</b>
                      <span className="country-design-candidate-id">{row.candidateNo}</span>
                      {row.isPendingIncomingTransfer && row.pendingTransfer ? (
                        <div style={{ display: "flex", gap: "4px", flexWrap: "wrap", marginTop: "3px" }}>
                          <span style={{ display: "inline-flex", alignItems: "center", gap: "3px", fontSize: "10px", fontWeight: 800, color: "#1d4ed8", background: "#eff6ff", padding: "1px 6px", borderRadius: "4px", border: "1px solid #bfdbfe", width: "fit-content", maxWidth: "100%", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }} title={`Incoming from ${row.pendingTransfer.senderName}`}>
                            🔔 Incoming from {row.pendingTransfer.senderName} (Needs Accept)
                          </span>
                        </div>
                      ) : row.isPendingOutgoingTransfer && row.pendingTransfer ? (
                        <div style={{ display: "flex", gap: "4px", flexWrap: "wrap", marginTop: "3px" }}>
                          <span style={{ display: "inline-flex", alignItems: "center", gap: "3px", fontSize: "10px", fontWeight: 800, color: "#b45309", background: "#fffbeb", padding: "1px 6px", borderRadius: "4px", border: "1px solid #fde68a", width: "fit-content", maxWidth: "100%", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }} title={`Transferred to ${row.pendingTransfer.recipientName}`}>
                            ⏳ Transferred to {row.pendingTransfer.recipientName}
                          </span>
                          <span style={{ display: "inline-flex", alignItems: "center", gap: "3px", fontSize: "10px", fontWeight: 800, color: "#15803d", background: "#ecfdf5", padding: "1px 6px", borderRadius: "4px", border: "1px solid #a7f3d0", width: "fit-content" }}>
                            👤 On Your Desk
                          </span>
                        </div>
                      ) : row.isAssignedToMe ? (
                        <div style={{ display: "flex", gap: "4px", flexWrap: "wrap", marginTop: "3px" }}>
                          <span style={{ display: "inline-flex", alignItems: "center", gap: "3px", fontSize: "10px", fontWeight: 800, color: "#15803d", background: "#ecfdf5", padding: "1px 6px", borderRadius: "4px", border: "1px solid #a7f3d0", width: "fit-content" }}>
                            👤 My Desk
                          </span>
                          {row.isTransferred && (
                            <span title={row.transferNote || "Transferred to your desk"} style={{ display: "inline-flex", alignItems: "center", gap: "3px", fontSize: "10px", fontWeight: 800, color: "#7c3aed", background: "#f5f3ff", padding: "1px 6px", borderRadius: "4px", border: "1px solid #ddd6fe", width: "fit-content" }}>
                              🔁 Transferred to You
                            </span>
                          )}
                        </div>
                      ) : row.isUnassigned ? (
                        <div style={{ display: "flex", gap: "4px", flexWrap: "wrap", marginTop: "3px" }}>
                          <span style={{ display: "inline-flex", alignItems: "center", gap: "3px", fontSize: "10px", fontWeight: 800, color: "#0284c7", background: "#f0f9ff", padding: "1px 6px", borderRadius: "4px", border: "1px solid #bae6fd", width: "fit-content" }}>
                            ⚡ Open Pool
                          </span>
                          {row.isTransferred && (
                            <span title={row.transferNote || "Transferred to pool"} style={{ display: "inline-flex", alignItems: "center", gap: "3px", fontSize: "10px", fontWeight: 800, color: "#b45309", background: "#fffbeb", padding: "1px 6px", borderRadius: "4px", border: "1px solid #fde68a", width: "fit-content" }}>
                              🔁 Transferred Pool
                            </span>
                          )}
                        </div>
                      ) : (
                        <span style={{ display: "inline-flex", alignItems: "center", gap: "3px", fontSize: "10px", fontWeight: 700, color: "#475569", background: "#f8fafc", padding: "2px 7px", borderRadius: "4px", border: "1px solid #e2e8f0", marginTop: "2px", width: "fit-content", maxWidth: "100%", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }} title={`Assigned Officer: ${row.officerName}`}>
                          🔒 {row.officerName}
                        </span>
                      )}
                    </div>
                  </td>
                  <td>{(() => { const created = formatDateTime(row.createdAt); return <div className="country-design-cell"><b>{created.date}</b>{created.time && <small>{created.time}</small>}</div>; })()}</td>
                  <td><div className="country-design-cell"><b>{row.phone}</b><small>{row.district || "—"}</small></div></td>
                  <td><div className="country-design-cell"><b>{row.passportNo}</b>{row.nationalId !== "—" && <small>NID: {row.nationalId}</small>}</div></td>
                  <td><span className="directory-design-country">{getCountryFlag(row.preferredCountry)} {row.preferredCountry}</span></td>
                  <td><div className="country-design-cell"><b>{row.profession}</b></div></td>
                  <td>
                    {(() => {
                      const isAgency = Boolean(row.agentId);
                      const agentName = isAgency ? (row.agent || "Agency Partner") : "Direct Office";
                      const badgeLabel = isAgency ? "Agency Partner" : "Direct Office";
                      const agentTargetUrl = isAgency
                        ? `/agent/${row.agentId}`
                        : `/agents`;

                      return (
                        <div className="country-design-cell">
                          <b>
                            {isAgency ? (
                              <Link
                                href={agentTargetUrl}
                                className="hover:underline transition-colors"
                                style={{
                                  color: "#007aff",
                                  textDecoration: "none",
                                }}
                                title={`Open Agent Profile: ${agentName}`}
                              >
                                {agentName}
                              </Link>
                            ) : (
                              <span style={{ color: "var(--ink)", fontSize: "12px" }}>
                                {agentName}
                              </span>
                            )}
                          </b>
                          <small
                            style={{
                              color: isAgency ? "#6366f1" : "var(--muted)",
                              fontWeight: 600,
                            }}
                          >
                            {badgeLabel}
                          </small>
                        </div>
                      );
                    })()}
                  </td>
                  <td>
                    {(() => {
                      const interviewDriveTitle = row.latestInterview?.title || (row.interviewOptions?.interviewSchedule && row.interviewOptions.interviewSchedule !== "—" ? row.interviewOptions.interviewSchedule : null);
                      const rawInterviewStatus = row.latestInterview?.status || (row.interviewOptions?.interviewStatus && row.interviewOptions.interviewStatus !== "—" && row.interviewOptions.interviewStatus !== "Not Scheduled" ? row.interviewOptions.interviewStatus : null);
                      const interviewStatus = rawInterviewStatus || (interviewDriveTitle ? "Waiting For Interview" : null);

                      if (!interviewDriveTitle) {
                        return <span className="directory-design-muted">No Interview</span>;
                      }

                      return (
                        <div className="country-design-cell">
                          <b>
                            {row.latestInterview?.scheduleId ? (
                              <Link
                                href={`/module/registration/interview/${row.latestInterview.scheduleId}`}
                                style={{ color: "inherit", textDecoration: "none" }}
                                title={`View Interview Drive: ${interviewDriveTitle}`}
                                className="hover:underline"
                              >
                                {interviewDriveTitle}
                              </Link>
                            ) : (
                              interviewDriveTitle
                            )}
                          </b>
                          <div style={{ display: "flex", alignItems: "center", gap: "5px", marginTop: "3px" }}>
                            <span
                              style={{
                                display: "inline-flex",
                                alignItems: "center",
                                padding: "1.5px 7px",
                                borderRadius: "6px",
                                fontSize: "10.5px",
                                fontWeight: 600,
                                ...interviewStatusStyle(interviewStatus),
                              }}
                            >
                              {interviewStatus}
                            </span>
                          </div>
                        </div>
                      );
                    })()}
                  </td>
                  <td>
                    {row.activeFile ? (
                      <div className="country-design-cell">
                        {(row.isAssignedToMe || isSuperAdmin) ? (
                          <Link href={`/file/${row.activeFile.id}`} className="country-design-candidate-id directory-design-file">
                            {row.activeFile.fileNo}
                          </Link>
                        ) : (
                          <span className="country-design-candidate-id directory-design-file" style={{ cursor: "default" }}>
                            {row.activeFile.fileNo}
                          </span>
                        )}
                        <small>{row.activeFile.company}</small>
                        <small style={{ color: row.isAssignedToMe ? "#16a34a" : row.isUnassigned ? "#0284c7" : "#64748b", fontWeight: 600 }}>
                          {row.isAssignedToMe ? "Desk: You (Assigned)" : row.isUnassigned ? "Desk: Open Pool" : `Desk: ${row.officerName}`}
                        </small>

                        {row.pendingDiscountRequest && (
                          <div style={{
                            marginTop: "6px",
                            padding: "6px 8px",
                            borderRadius: "7px",
                            background: "#fffbeb",
                            border: "1px solid #fde68a",
                            fontSize: "11px",
                            color: "#92400e",
                            lineHeight: "1.3",
                          }}>
                            <div style={{ display: "flex", alignItems: "center", gap: "4px", fontWeight: 800 }}>
                              <Clock size={11} color="#d97706" />
                              <span>Disc Req: ৳{Number(row.pendingDiscountRequest.requestedDiscount).toLocaleString()}</span>
                            </div>
                            {row.pendingDiscountRequest.reason && (
                              <div style={{ fontSize: "10px", color: "#b45309", fontStyle: "italic", marginTop: "2px", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", maxWidth: "185px" }} title={row.pendingDiscountRequest.reason}>
                                "{row.pendingDiscountRequest.reason}"
                              </div>
                            )}
                            <div style={{ fontSize: "9.5px", color: "#92400e", opacity: 0.85, marginTop: "1px" }}>
                              by {row.pendingDiscountRequest.requestedByName}
                            </div>
                            {isSuperAdmin && (
                              <div style={{ display: "flex", gap: "5px", marginTop: "5px" }}>
                                <button
                                  type="button"
                                  disabled={reviewingDiscountId === row.pendingDiscountRequest.id}
                                  onClick={() => handleReviewDiscountFromDirectory(row.activeFile!.id, row.pendingDiscountRequest!.id, "APPROVE", row.pendingDiscountRequest!.requestedDiscount)}
                                  style={{
                                    padding: "3px 8px",
                                    background: "#059669",
                                    color: "#fff",
                                    border: "none",
                                    borderRadius: "4px",
                                    fontSize: "10.5px",
                                    fontWeight: 700,
                                    cursor: "pointer",
                                    display: "inline-flex",
                                    alignItems: "center",
                                    gap: "3px",
                                    boxShadow: "0 1px 2px rgba(5, 150, 105, 0.2)",
                                  }}
                                  title={`Approve ৳${Number(row.pendingDiscountRequest.requestedDiscount).toLocaleString()} discount`}
                                >
                                  ✓ Approve ৳{Number(row.pendingDiscountRequest.requestedDiscount).toLocaleString()}
                                </button>
                                <button
                                  type="button"
                                  disabled={reviewingDiscountId === row.pendingDiscountRequest.id}
                                  onClick={() => handleReviewDiscountFromDirectory(row.activeFile!.id, row.pendingDiscountRequest!.id, "REJECT")}
                                  style={{
                                    padding: "3px 6px",
                                    background: "#fff",
                                    color: "#dc2626",
                                    border: "1px solid #fca5a5",
                                    borderRadius: "4px",
                                    fontSize: "10.5px",
                                    fontWeight: 600,
                                    cursor: "pointer",
                                  }}
                                  title="Reject discount request"
                                >
                                  Reject
                                </button>
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    ) : (
                      <span className="directory-design-muted">No File Yet</span>
                    )}
                  </td>
                  {!isFrontDesk && <td>
                    {row.activeFile ? (
                      (!row.isAssignedToMe && !isSuperAdmin) ? (
                        <div className="directory-design-stage-cell">
                          <span className="country-design-stage" style={{ background: "#f8fafc", color: "#64748b", border: "1px dashed #cbd5e1" }}>
                            {row.isUnassigned ? "⚡ Pool File (Claim to unlock)" : `🔒 Desk: ${row.officerName}`}
                          </span>
                        </div>
                      ) : (
                        <div className="directory-design-stage-cell">
                          <span className="country-design-stage" style={directoryStageStyle(row.activeFile.currentStage)}>
                            <CheckCircle2 size={12} /> {row.activeFile.currentStage}
                          </span>
                          <div className="directory-design-micro-badges">
                            {row.activeFile.medicalResult && <span className={`directory-design-micro ${/fit/i.test(row.activeFile.medicalResult) ? "medical" : "warning"}`}>Med: {row.activeFile.medicalResult}</span>}
                            {row.activeFile.visaResult && <span className="directory-design-micro visa">Visa: {row.activeFile.visaResult}</span>}
                            {row.activeFile.manpowerResult && <span className="directory-design-micro manpower">BMET: {row.activeFile.manpowerResult}</span>}
                          </div>
                        </div>
                      )
                    ) : (
                      <span className="directory-design-micro paid">Registered (No File)</span>
                    )}
                  </td>}
                  {!isFrontDesk && <td data-label="Financial Ledger">
                    {(!row.isAssignedToMe && !isSuperAdmin) ? (
                      <div className="country-design-cell financial" style={{ minWidth: "125px" }}>
                        <span style={{ fontSize: "11px", color: "var(--muted)", fontStyle: "italic", background: "#f8fafc", padding: "2px 6px", borderRadius: "4px", border: "1px solid #e2e8f0" }}>
                          {row.isUnassigned ? "🔒 Claim to view ledger" : "🔒 Restricted desk"}
                        </span>
                      </div>
                    ) : (
                      (() => {
                        const gross = Number(row.contractPackage || row.packageCost) || 0;
                        const discount = Number(row.discount || 0);
                        const pkgCost = row.packageCost !== undefined ? row.packageCost : Math.max(0, gross - discount);
                        const paid = row.totalPaid || 0;
                        const due = row.dueAmount !== undefined ? row.dueAmount : Math.max(0, pkgCost - paid);
                        const advance = Math.max(0, paid - pkgCost);

                        return (
                          <div className="country-design-cell financial" style={{ minWidth: "125px" }}>
                            <b style={{ fontSize: "13.5px", color: paid > 0 ? "#059669" : "#1d1d1f", display: "block", fontWeight: 700 }}>
                              {formatTk(paid)}
                            </b>
                            <small style={{ fontSize: "10.5px", color: "var(--muted)", display: "block", marginTop: "1px" }}>
                              Package: {formatTk(pkgCost)}
                              {discount > 0 && <span style={{ color: "#059669", fontWeight: 700, marginLeft: "3px" }}>(Disc: -{formatTk(discount)})</span>}
                            </small>
                            <div style={{ marginTop: "3px" }}>
                              {due > 0 ? (
                                <span style={{ fontSize: "10.5px", color: "#dc2626", fontWeight: 800, background: "#fef2f2", padding: "1px 6px", borderRadius: "3px", display: "inline-block" }}>
                                  Due: {formatTk(due)}
                                </span>
                              ) : (
                                <span style={{ fontSize: "10.5px", color: "#7c3aed", fontWeight: 800, background: "#f5f3ff", padding: "1px 6px", borderRadius: "3px", display: "inline-block" }}>
                                  {advance > 0 ? `+ ${formatTk(advance)} Advance` : "Paid in Full"}
                                </span>
                              )}
                            </div>
                          </div>
                        );
                      })()
                    )}
                  </td>}
                </tr>
              ))}
              {query.isLoading && <tr><td colSpan={isFrontDesk ? 11 : 13} className="country-design-empty">Loading candidates...</td></tr>}
              {!query.isLoading && data.length === 0 && <tr><td colSpan={isFrontDesk ? 11 : 13} className="country-design-empty">No candidates found matching criteria.</td></tr>}
            </tbody>
          </table>
          )}
        </div>

        {/* Mobile Candidate Card Feed (Stitch Design Reference: 097f249f1dc6408c94f8b28aa2585c52) */}
        <div className="mobile-candidates-stream">
          {data.map((row) => (
            <div className="candidate-mobile-card" key={row.id}>
              {/* Top Row: Avatar, Full Name, ID, Trade, Country */}
              <div className="candidate-mobile-top">
                <div className="candidate-mobile-bio">
                  <DirectoryAvatar name={row.fullName} imageUrl={row.profileImageUrl} />
                  <div className="candidate-mobile-title-block">
                    <h3 className="candidate-mobile-name">{row.fullName}</h3>
                    <div className="candidate-mobile-id-row">
                      <span className="candidate-mobile-id-badge">{row.candidateNo}</span>
                      <span className="candidate-mobile-trade">• {row.profession}</span>
                      {row.isAssignedToMe ? (
                        <>
                          <span style={{ fontSize: "10px", fontWeight: 800, color: "#15803d", background: "#ecfdf5", padding: "1px 6px", borderRadius: "4px" }}>👤 My Desk</span>
                          {row.isTransferred && (
                            <span style={{ fontSize: "10px", fontWeight: 800, color: "#7c3aed", background: "#f5f3ff", padding: "1px 6px", borderRadius: "4px" }}>🔁 Transferred to You</span>
                          )}
                        </>
                      ) : row.isUnassigned ? (
                        <>
                          <span style={{ fontSize: "10px", fontWeight: 800, color: "#0284c7", background: "#f0f9ff", padding: "1px 6px", borderRadius: "4px" }}>⚡ Open Pool</span>
                          {row.isTransferred && (
                            <span style={{ fontSize: "10px", fontWeight: 800, color: "#b45309", background: "#fffbeb", padding: "1px 6px", borderRadius: "4px" }}>🔁 Transferred Pool</span>
                          )}
                        </>
                      ) : (
                        <span style={{ fontSize: "10px", fontWeight: 700, color: "#475569", background: "#f8fafc", padding: "1px 6px", borderRadius: "4px" }}>🔒 {row.officerName}</span>
                      )}
                    </div>
                  </div>
                </div>
                <span className="candidate-mobile-country-badge">
                  <span>{getCountryFlag(row.preferredCountry)}</span>
                  <span>{getCountryAbbr(row.preferredCountry)}</span>
                </span>
              </div>

              {/* Quick Data Points Grid (2-columns) */}
              <div className="candidate-mobile-data-grid">
                <div className="candidate-mobile-data-col">
                  <span className="candidate-mobile-data-lbl">Contact &amp; Location</span>
                  <span className="candidate-mobile-data-val">{row.phone}</span>
                  <span className="candidate-mobile-data-sub">{row.district || "Direct Intake"}</span>
                </div>
                <div className="candidate-mobile-data-col">
                  <span className="candidate-mobile-data-lbl">National ID / Passport</span>
                  <span className="candidate-mobile-data-val">
                    {row.passportNo !== "—" ? row.passportNo : (row.nationalId !== "—" ? row.nationalId : "Unverified")}
                  </span>
                  <span className="candidate-mobile-data-sub">
                    {row.nationalId !== "—" && row.passportNo !== "—" ? `NID: ${row.nationalId}` : "Registry ID Verified"}
                  </span>
                </div>
              </div>

              {/* Interview Drive Strip (if assigned) */}
              {(() => {
                const interviewDriveTitle = row.latestInterview?.title || (row.interviewOptions?.interviewSchedule && row.interviewOptions.interviewSchedule !== "—" ? row.interviewOptions.interviewSchedule : null);
                const rawInterviewStatus = row.latestInterview?.status || (row.interviewOptions?.interviewStatus && row.interviewOptions.interviewStatus !== "—" && row.interviewOptions.interviewStatus !== "Not Scheduled" ? row.interviewOptions.interviewStatus : null);
                const interviewStatus = rawInterviewStatus || (interviewDriveTitle ? "Waiting For Interview" : null);

                if (!interviewDriveTitle) return null;

                return (
                  <div className="candidate-mobile-ledger" style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    padding: "7px 11px",
                    background: "#fdf4ff",
                    border: "1px solid #f5d0fe",
                    borderRadius: "9px",
                    margin: "4px 0 8px",
                    gap: "8px",
                  }}>
                    <div style={{ minWidth: 0, display: "flex", alignItems: "center", gap: "6px" }}>
                      <span style={{ fontSize: "13px" }}>🎯</span>
                      <div style={{ minWidth: 0 }}>
                        <span style={{ display: "block", fontSize: "11.5px", fontWeight: 700, color: "#701a75", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                          {interviewDriveTitle}
                        </span>
                        <small style={{ color: "#a21caf", fontSize: "10px", fontWeight: 600 }}>Interview Drive</small>
                      </div>
                    </div>
                    <span style={{
                      display: "inline-flex",
                      alignItems: "center",
                      padding: "2px 7px",
                      borderRadius: "6px",
                      fontSize: "10px",
                      fontWeight: 700,
                      flexShrink: 0,
                      ...interviewStatusStyle(interviewStatus),
                    }}>
                      {interviewStatus}
                    </span>
                  </div>
                );
              })()}

              {/* Processing File Stack */}
              {row.activeFile ? (
                <div className="candidate-mobile-file-strip">
                  <div className="candidate-mobile-file-meta">
                    <span style={{ fontSize: "14px" }}>📁</span>
                    <span className="candidate-mobile-file-no">{row.activeFile.fileNo}</span>
                    <span className="candidate-mobile-file-company">{row.activeFile.company}</span>
                  </div>
                </div>
              ) : (
                <div className="candidate-mobile-file-strip empty">
                  <span className="candidate-mobile-no-file-text">Awaiting Overseas File Opening</span>
                </div>
              )}

              {/* Financial Ledger Mobile Strip */}
              {!isFrontDesk && (() => {
                if (!row.isAssignedToMe && !isSuperAdmin && !isAccountant) {
                  return (
                    <div style={{ padding: "7px 11px", background: "#f8fafc", border: "1px solid #e2e8f0", borderRadius: "9px", margin: "5px 0 8px" }}>
                      <span style={{ fontSize: "11px", color: "var(--muted)", fontStyle: "italic" }}>
                        {row.isUnassigned ? "🔒 Ledger locked (Claim to unlock)" : `🔒 Desk: ${row.officerName}`}
                      </span>
                    </div>
                  );
                }

                const gross = Number(row.contractPackage || row.packageCost) || 0;
                const discount = Number(row.discount || 0);
                const pkgCost = row.packageCost !== undefined ? row.packageCost : Math.max(0, gross - discount);
                const paid = row.totalPaid || 0;
                const due = row.dueAmount !== undefined ? row.dueAmount : Math.max(0, pkgCost - paid);
                const advance = Math.max(0, paid - pkgCost);

                return (
                  <div style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    padding: "7px 11px",
                    background: "#f8fafc",
                    border: "1px solid #e2e8f0",
                    borderRadius: "9px",
                    margin: "5px 0 8px",
                    gap: "8px",
                  }}>
                    <div>
                      <span style={{ display: "block", fontSize: "10px", color: "var(--muted)", fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.4px" }}>
                        Financial Ledger
                      </span>
                      <div style={{ display: "flex", alignItems: "baseline", gap: "5px", marginTop: "1px" }}>
                        <b style={{ fontSize: "12.5px", color: paid > 0 ? "#059669" : "#1d1d1f", fontWeight: 700 }}>
                          {formatTk(paid)}
                        </b>
                        <small style={{ fontSize: "10.5px", color: "var(--muted)" }}>
                          / {formatTk(pkgCost)}
                        </small>
                      </div>
                    </div>
                    <div>
                      {due > 0 ? (
                        <span style={{ fontSize: "10.5px", color: "#dc2626", fontWeight: 800, background: "#fef2f2", padding: "2px 7px", borderRadius: "4px", display: "inline-block" }}>
                          Due: {formatTk(due)}
                        </span>
                      ) : (
                        <span style={{ fontSize: "10.5px", color: "#7c3aed", fontWeight: 800, background: "#f5f3ff", padding: "2px 7px", borderRadius: "4px", display: "inline-block" }}>
                          {advance > 0 ? `+ ${formatTk(advance)} Adv` : "Paid in Full"}
                        </span>
                      )}
                    </div>
                  </div>
                );
              })()}

              {/* Stage Micro Badges */}
              <div className="candidate-mobile-micro-badges">
                {row.activeFile ? (
                  <>
                    <span className="micro-badge stage-badge" style={{
                      "--directory-stage-bg": directoryStageStyle(row.activeFile.currentStage).background,
                      "--directory-stage-color": directoryStageStyle(row.activeFile.currentStage).color,
                    } as React.CSSProperties}>
                      {row.activeFile.currentStage}
                    </span>
                    {row.activeFile.medicalResult && (
                      <span className="micro-badge med-badge">
                        Med: {row.activeFile.medicalResult}
                      </span>
                    )}
                    {row.activeFile.visaResult && (
                      <span className="micro-badge visa-badge">
                        Visa: {row.activeFile.visaResult}
                      </span>
                    )}
                    {row.activeFile.manpowerResult && (
                      <span className="micro-badge bmet-badge">
                        BMET: {row.activeFile.manpowerResult}
                      </span>
                    )}
                  </>
                ) : (
                  <span className="micro-badge direct-badge">
                    Registry Intake
                  </span>
                )}
              </div>

              {/* Action Footer */}
              <div className="candidate-mobile-footer">
                <span className="candidate-mobile-src">
                  Agent:{" "}
                  {(() => {
                    const agentName = row.agent && !/^(direct|direct walk-in)$/i.test(row.agent)
                      ? row.agent
                      : (row.source && !/^(direct|direct walk-in|website|walk-in)$/i.test(row.source)
                        ? row.source
                        : "Direct Office");
                    const isAgency = (row.agent && !/^(direct|direct walk-in)$/i.test(row.agent)) ||
                      (row.source && !/^(direct|direct walk-in|website|walk-in)$/i.test(row.source));
                    const targetUrl = isAgency
                      ? (row.agentId ? `/agent/${row.agentId}` : `/agent/${encodeURIComponent(agentName)}`)
                      : `/agents`;

                    return (
                      <Link
                        href={targetUrl}
                        className="hover:underline font-semibold"
                        style={{ color: isAgency ? "#007aff" : "inherit", textDecoration: "none" }}
                        title={isAgency ? `Open Agent Profile: ${agentName}` : "View Agents"}
                      >
                        {agentName}
                      </Link>
                    );
                  })()}
                </span>
                <div className="candidate-mobile-actions">
                  {row.isPendingIncomingTransfer && row.pendingTransfer ? (
                    <>
                      <button
                        data-action-ui="primary"
                        data-action-size="normal"
                        type="button"
                        className="candidate-mobile-btn"
                        style={{ background: "#16a34a", color: "#fff", fontWeight: 800 }}
                        onClick={() => handleAcceptTransfer(row.pendingTransfer!.id, row.fullName)}
                        disabled={acceptingTransferId === row.pendingTransfer.id}
                      >
                        <CheckCircle2 size={14} /> {acceptingTransferId === row.pendingTransfer.id ? "Accepting..." : "✓ Accept Transfer"}
                      </button>
                      <button
                        data-action-ui="neutral"
                        data-action-size="normal"
                        type="button"
                        className="candidate-mobile-btn"
                        style={{ background: "#fee2e2", color: "#dc2626", border: "1px solid #fca5a5" }}
                        onClick={() =>
                          setRejectingTransfer({
                            transferId: row.pendingTransfer!.id,
                            candidateName: row.fullName,
                            senderName: row.pendingTransfer!.senderName,
                          })
                        }
                      >
                        <XCircle size={14} /> Decline
                      </button>
                      <button
                        data-action-ui="secondary"
                        data-action-size="normal"
                        type="button"
                        className="candidate-mobile-btn"
                        onClick={() =>
                          setHistoryTarget({
                            candidateName: row.fullName,
                            candidateNo: row.candidateNo,
                            fileNo: row.activeFile?.fileNo,
                            fileId: row.activeFile?.id,
                            candidateId: row.id,
                          })
                        }
                        style={{ color: "#7c3aed" }}
                      >
                        <Clock size={14} /> Log
                      </button>
                    </>
                  ) : row.isPendingOutgoingTransfer && row.pendingTransfer ? (
                    <>
                      <button data-action-ui="secondary" data-action-size="normal"
                        type="button"
                        className="candidate-mobile-btn details"
                        onClick={() => openCandidateProfile(row)}
                      >
                        <Eye size={14} /> Details
                      </button>
                      <button
                        data-action-ui="neutral"
                        data-action-size="normal"
                        type="button"
                        className="candidate-mobile-btn"
                        style={{ background: "#fef2f2", color: "#dc2626", border: "1px solid #fecaca" }}
                        onClick={() => handleCancelTransfer(row.pendingTransfer!.id, row.fullName)}
                        disabled={cancellingTransferId === row.pendingTransfer.id}
                      >
                        <X size={14} /> Cancel
                      </button>
                      <button
                        data-action-ui="secondary"
                        data-action-size="normal"
                        type="button"
                        className="candidate-mobile-btn"
                        onClick={() =>
                          setHistoryTarget({
                            candidateName: row.fullName,
                            candidateNo: row.candidateNo,
                            fileNo: row.activeFile?.fileNo,
                            fileId: row.activeFile?.id,
                            candidateId: row.id,
                          })
                        }
                        style={{ color: "#7c3aed" }}
                      >
                        <Clock size={14} /> Log
                      </button>
                    </>
                  ) : (row.isAssignedToMe || isSuperAdmin) ? (
                    <>
                      <button data-action-ui="secondary" data-action-size="normal"
                        type="button"
                        className="candidate-mobile-btn details"
                        onClick={() => openCandidateProfile(row)}
                      >
                        <Eye size={14} /> Details
                      </button>
                      {!isFrontDesk && <Link data-action-ui="secondary" data-action-size="normal"
                        href={`/candidate/${row.id}/cv`}
                        className="candidate-mobile-btn cv"
                        style={{ textDecoration: "none" }}
                        title="Generate & Download CV"
                      >
                        <FileText size={14} /> CV
                      </Link>}
                      {row.activeFile && !isFrontDesk && (
                        <Link data-action-ui="secondary" data-action-size="normal"
                          href={`/file/${row.activeFile.id}?view=pipeline`}
                          className="candidate-mobile-btn pipeline"
                        >
                          <Layers size={14} /> Pipeline
                        </Link>
                      )}
                      {row.activeFile && (
                        <button
                          data-action-ui="secondary"
                          data-action-size="normal"
                          type="button"
                          className="candidate-mobile-btn transfer"
                          onClick={() => {
                            setTransferCandidate(row);
                            setTransferTargetId("pool");
                            setTransferReason("");
                          }}
                          style={{ color: "#7c3aed" }}
                        >
                          <RefreshCcw size={14} /> Transfer
                        </button>
                      )}
                      <button
                        data-action-ui="secondary"
                        data-action-size="normal"
                        type="button"
                        className="candidate-mobile-btn"
                        onClick={() =>
                          setHistoryTarget({
                            candidateName: row.fullName,
                            candidateNo: row.candidateNo,
                            fileNo: row.activeFile?.fileNo,
                            fileId: row.activeFile?.id,
                            candidateId: row.id,
                          })
                        }
                        style={{ color: "#7c3aed" }}
                      >
                        <Clock size={14} /> Log
                      </button>
                    </>
                  ) : row.isUnassigned ? (
                    <>
                      <button
                        data-action-ui="primary"
                        data-action-size="normal"
                        type="button"
                        className="candidate-mobile-btn"
                        style={{ background: "#2563eb", color: "#fff", fontWeight: 700 }}
                        onClick={() => handleClaimFile(row)}
                        disabled={claimingId === (row.activeFile?.id || row.id)}
                      >
                        <Sparkles size={14} /> {claimingId === (row.activeFile?.id || row.id) ? "Claiming..." : "⚡ Claim"}
                      </button>
                      <button data-action-ui="secondary" data-action-size="normal"
                        type="button"
                        className="candidate-mobile-btn details"
                        onClick={() => openCandidateProfile(row)}
                      >
                        <Eye size={14} /> Preview
                      </button>
                      <button
                        data-action-ui="secondary"
                        data-action-size="normal"
                        type="button"
                        className="candidate-mobile-btn"
                        onClick={() =>
                          setHistoryTarget({
                            candidateName: row.fullName,
                            candidateNo: row.candidateNo,
                            fileNo: row.activeFile?.fileNo,
                            fileId: row.activeFile?.id,
                            candidateId: row.id,
                          })
                        }
                        style={{ color: "#7c3aed" }}
                      >
                        <Clock size={14} /> Log
                      </button>
                    </>
                  ) : isAccountant ? (
                    <>
                      <button
                        type="button"
                        className="candidate-mobile-btn"
                        style={{ background: "#007aff", color: "#fff", fontWeight: 700, display: "inline-flex", alignItems: "center", justifyContent: "center", gap: "6px", whiteSpace: "nowrap" }}
                        onClick={() => {
                          setCollectingCandidate(row);
                          const gross = Number(row.contractPackage || row.packageCost) || 0;
                          const discount = Number(row.discount || 0);
                          const pkgCost = row.packageCost !== undefined ? row.packageCost : Math.max(0, gross - discount);
                          const paid = row.totalPaid || 0;
                          const due = row.dueAmount !== undefined ? row.dueAmount : Math.max(0, pkgCost - paid);
                          setDirectAmount(due > 0 ? Math.min(due, 50000) : 50000);
                          setDirectType(paid > 0 ? "Second Payment (Visa Fee)" : "First Payment (Medical Deposit)");
                          setDirectMethod("Cash at Office");
                          setDirectRef(`REC-${Math.floor(100000 + Math.random() * 900000)}`);
                          setDirectNotes("");
                        }}
                      >
                        <CreditCard size={14} />
                        <span>Collect Payment</span>
                      </button>
                      <button data-action-ui="secondary" data-action-size="normal"
                        type="button"
                        className="candidate-mobile-btn details"
                        onClick={() => openCandidateProfile(row)}
                      >
                        <Eye size={14} /> View Info
                      </button>
                    </>
                  ) : (
                    <>
                      <span style={{ fontSize: "11px", fontWeight: 700, color: "#475569", background: "#f1f5f9", padding: "4px 8px", borderRadius: "6px" }}>
                        🔒 {row.officerName}
                      </span>
                      <button data-action-ui="secondary" data-action-size="normal"
                        type="button"
                        className="candidate-mobile-btn details"
                        onClick={() => openCandidateProfile(row)}
                      >
                        <Eye size={14} /> View Info
                      </button>
                      <button
                        data-action-ui="secondary"
                        data-action-size="normal"
                        type="button"
                        className="candidate-mobile-btn"
                        onClick={() =>
                          setHistoryTarget({
                            candidateName: row.fullName,
                            candidateNo: row.candidateNo,
                            fileNo: row.activeFile?.fileNo,
                            fileId: row.activeFile?.id,
                            candidateId: row.id,
                          })
                        }
                        style={{ color: "#7c3aed" }}
                      >
                        <Clock size={14} /> Log
                      </button>
                    </>
                  )}
                </div>
              </div>
            </div>
          ))}

          {!query.isLoading && data.length === 0 && (
            <div style={{ padding: "32px 16px", textAlign: "center", color: "var(--muted)", background: "#ffffff", borderRadius: "16px", border: "1px solid var(--line)" }}>
              <UsersRound size={32} style={{ opacity: 0.3, margin: "0 auto 8px" }} />
              <p style={{ margin: 0, fontWeight: 700, fontSize: "13px" }}>No candidates found matching criteria.</p>
            </div>
          )}
        </div>

        <div className="country-design-pagination">
          <span>{meta.total} Total Candidates</span>
          <div>
            <button data-action-ui="neutral" data-action-size="normal" type="button" disabled={page <= 1} onClick={() => setPage(p => Math.max(1,p - 1))}>← Previous</button>
            <span className="country-design-page-indicator">Page {meta.page} of {meta.totalPages}</span>
            <button data-action-ui="neutral" data-action-size="normal" type="button" disabled={page >= meta.totalPages} onClick={() => setPage(p => Math.min(meta.totalPages,p + 1))}>Next →</button>
          </div>
        </div>
      </section>

      {/* 6. CANDIDATE 360° DETAILS MODAL */}
      {selectedCandidate && (
        <div className="master-modal-overlay candidate-profile-modal"
          role="dialog"
          aria-modal="true"
          aria-label="Candidate details"
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(15, 23, 42, 0.65)",
            backdropFilter: "blur(6px)",
            zIndex: 9999,
            display: "flex",
            justifyContent: "center",
            alignItems: "center",
            padding: "20px",
          }}
          onClick={() => setSelectedCandidate(null)}
        >
          <div className="master-modal-card master-modal-inline-card master-modal-panel"
            style={{
              width: "100%",
              maxWidth: "760px",
              maxHeight: "88vh",
              background: "#fff",
              borderRadius: "20px",
              boxShadow: "0 25px 50px -12px rgba(15, 23, 42, 0.3), 0 0 0 1px rgba(0, 0, 0, 0.06)",
              display: "flex",
              flexDirection: "column",
              overflow: "hidden",
            }}
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div className="master-modal-header cpm-header" style={{ padding: "20px 24px", borderBottom: "1px solid var(--line)", background: "#fafafd", display: "flex", justifyContent: "space-between", alignItems: "center", flexShrink: 0 }}>
              <div style={{ display: "flex", alignItems: "center", gap: "14px" }}>
                <div className="master-modal-accent master-modal-icon"
                  style={{
                    width: "48px",
                    height: "48px",
                    borderRadius: "50%",
                    background: "#e0e7ff",
                    color: "#4338ca",
                    fontSize: "16px",
                    fontWeight: 800,
                    display: "grid",
                    placeItems: "center",
                    flexShrink: 0,
                    overflow: "hidden",
                    border: "2px solid #fff",
                    boxShadow: "0 2px 8px rgba(0, 0, 0, 0.08)",
                  }}
                >
                  {selectedCandidate.profileImageUrl ? (
                    <img
                      src={selectedCandidate.profileImageUrl}
                      alt={selectedCandidate.fullName}
                      style={{ width: "100%", height: "100%", objectFit: "cover" }}
                    />
                  ) : (
                    selectedCandidate.fullName.slice(0, 2).toUpperCase()
                  )}
                </div>
                <div>
                  <div style={{ display: "flex", alignItems: "center", gap: "8px", marginBottom: "4px" }}>
                    <span className="master-modal-accent" style={{ fontSize: "11px", fontWeight: 800, background: "#f0edff", color: "#7258e8", padding: "3px 8px", borderRadius: "6px" }}>
                      {selectedCandidate.candidateNo}
                    </span>
                    {selectedCandidate.activeFile && (
                      <span style={{ fontSize: "11px", fontWeight: 800, background: "#ecfdf5", color: "#059669", padding: "3px 8px", borderRadius: "6px" }}>
                        {selectedCandidate.activeFile.fileNo}
                      </span>
                    )}
                  </div>
                  <h2 style={{ fontSize: "18px", fontWeight: 800, color: "var(--ink)", margin: 0 }}>
                    {selectedCandidate.fullName}
                  </h2>
                  <p style={{ fontSize: "12px", color: "var(--muted)", margin: "4px 0 0" }}>
                    {(() => {
                      const agentName = selectedCandidate.agent && !/^(direct|direct walk-in)$/i.test(selectedCandidate.agent)
                        ? selectedCandidate.agent
                        : (selectedCandidate.source && !/^(direct|direct walk-in|website|walk-in)$/i.test(selectedCandidate.source)
                          ? selectedCandidate.source
                          : "Direct Office");
                      const isAgency = (selectedCandidate.agent && !/^(direct|direct walk-in)$/i.test(selectedCandidate.agent)) ||
                        (selectedCandidate.source && !/^(direct|direct walk-in|website|walk-in)$/i.test(selectedCandidate.source));
                      const targetUrl = isAgency
                        ? (selectedCandidate.agentId ? `/agent/${selectedCandidate.agentId}` : `/agent/${encodeURIComponent(agentName)}`)
                        : `/agents`;

                      return (
                        <>
                          Registered on {formatDate(selectedCandidate.createdAt)} · Agent:{" "}
                          <Link
                            href={targetUrl}
                            style={{ color: isAgency ? "#007aff" : "inherit", textDecoration: "none" }}
                            className="hover:underline font-bold"
                            title={isAgency ? `Open ${agentName} Profile` : "View Agents Directory"}
                          >
                            {agentName}
                          </Link>
                        </>
                      );
                    })()}
                  </p>
                </div>
              </div>

              <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                <button
                  type="button"
                  data-action-ui="secondary"
                  data-action-size="compact"
                  onClick={() =>
                    setHistoryTarget({
                      candidateName: selectedCandidate.fullName,
                      candidateNo: selectedCandidate.candidateNo,
                      fileNo: selectedCandidate.activeFile?.fileNo,
                      fileId: selectedCandidate.activeFile?.id,
                      candidateId: selectedCandidate.id,
                    })
                  }
                  style={{ color: "#7c3aed" }}
                  title="View full transfer history log"
                >
                  <Clock size={12} /> Transfer History
                </button>
                {((selectedCandidate.isAssignedToMe || isSuperAdmin) && !isFrontDesk) ? (
                  <>
                    <Link
                      data-action-ui="primary"
                      data-action-size="compact"
                      href={`/candidate/${selectedCandidate.id}/cv`}
                      style={{ textDecoration: "none" }}
                      title="Generate and Download CV"
                    >
                      <FileText size={12} /> Generate CV
                    </Link>
                    {Boolean(/saudi/i.test(selectedCandidate.preferredCountry || "")) && (
                      <Link
                        data-action-ui="secondary"
                        data-action-size="compact"
                        href={`/candidate/${selectedCandidate.id}/mofa`}
                        style={{ textDecoration: "none" }}
                        title="Generate Saudi Embassy MOFA Form"
                      >
                        <FileCheck size={12} /> Generate MOFA
                      </Link>
                    )}
                  </>
                ) : selectedCandidate.isUnassigned ? (
                  <button
                    data-action-ui="primary"
                    data-action-size="compact"
                    type="button"
                    onClick={() => handleClaimFile(selectedCandidate)}
                    disabled={claimingId === (selectedCandidate.activeFile?.id || selectedCandidate.id)}
                    style={{ background: "#2563eb", color: "#fff", fontWeight: 700 }}
                  >
                    <Sparkles size={12} /> {claimingId === (selectedCandidate.activeFile?.id || selectedCandidate.id) ? "Claiming..." : "⚡ Claim File to My Desk"}
                  </button>
                ) : (
                  <span style={{ fontSize: "11px", fontWeight: 700, color: "#475569", background: "#f1f5f9", padding: "4px 8px", borderRadius: "6px" }}>
                    🔒 Managed by {selectedCandidate.officerName}
                  </span>
                )}
                <button data-action-ui="neutral" data-action-size="icon" className="master-modal-close"
                  onClick={() => setSelectedCandidate(null)}
                  aria-label="Close candidate details"
                  style={{
                    background: "transparent",
                    border: "none",
                    color: "var(--muted)",
                    cursor: "pointer",
                    padding: "4px",
                  }}
                >
                  <X size={20} />
                </button>
              </div>
            </div>

            {/* Modal Body */}
            <div className="cpm-body" style={{ padding: "24px", display: "flex", flexDirection: "column", gap: "20px", overflowY: "auto", flex: 1 }}>
              {/* Desk Alert Banner if candidate is not assigned to me */}
              {(!selectedCandidate.isAssignedToMe && !isSuperAdmin) && (
                selectedCandidate.isUnassigned ? (
                  <div style={{ background: "linear-gradient(135deg, #eff6ff 0%, #e0e7ff 100%)", border: "1.5px solid #93c5fd", borderRadius: "12px", padding: "14px 16px", display: "flex", justifyContent: "space-between", alignItems: "center", gap: "12px", flexWrap: "wrap" }}>
                    <div>
                      <div style={{ fontWeight: 800, fontSize: "13.5px", color: "#1e3a8a", display: "flex", alignItems: "center", gap: "6px" }}>
                        <Sparkles size={16} color="#2563eb" /> Unassigned Candidate in Office Pool
                      </div>
                      <div style={{ fontSize: "12px", color: "#3b82f6", marginTop: "3px" }}>
                        You are viewing public intake info. Claim this file to your desk to unlock confidential dossier notes, embassy MOFA/CV documents, and active pipeline stages.
                      </div>
                    </div>
                    <button
                      type="button"
                      data-action-ui="primary"
                      onClick={() => handleClaimFile(selectedCandidate)}
                      disabled={claimingId === (selectedCandidate.activeFile?.id || selectedCandidate.id)}
                      style={{ background: "#2563eb", color: "#fff", fontWeight: 800, padding: "8px 16px", borderRadius: "8px", border: "none", cursor: "pointer", whiteSpace: "nowrap" }}
                    >
                      {claimingId === (selectedCandidate.activeFile?.id || selectedCandidate.id) ? "Claiming..." : "⚡ Claim File to My Desk"}
                    </button>
                  </div>
                ) : (
                  <div style={{ background: "#f8fafc", border: "1.5px solid #cbd5e1", borderRadius: "12px", padding: "12px 16px", display: "flex", alignItems: "center", gap: "10px" }}>
                    <UserCheck size={18} color="#64748b" />
                    <div>
                      <div style={{ fontWeight: 700, fontSize: "13px", color: "#334155" }}>
                        Active Processing File Managed by {selectedCandidate.officerName}
                      </div>
                      <div style={{ fontSize: "12px", color: "#64748b", marginTop: "2px" }}>
                        This candidate dossier is assigned to another officer. Pipeline actions and file modifications are restricted to their desk.
                      </div>
                    </div>
                  </div>
                )
              )}

              {/* Profile Photo Editor */}
              <div className="master-modal-panel cpm-panel" style={{ background: "#f8fafc", padding: "16px", borderRadius: "12px", border: "1px solid var(--line)" }}>
                <CandidateProfileImageField
                  candidateName={selectedCandidate.fullName}
                  imageUrl={selectedCandidate.profileImageUrl}
                  selectedFile={detailsPhotoFile}
                  onFileChange={(file) => {
                    setDetailsPhotoFile(file);
                    if (file) handleDetailsPhotoUpload(file);
                  }}
                  onRemoveExisting={() => handleDetailsPhotoRemove()}
                  disabled={updatingPhoto}
                  compact
                  label="Candidate Profile Photo (View / Change / Delete)"
                />
              </div>

              {/* Quick Call & Actions */}
              <div className="candidate-detail-actions">
                <a
                  className="candidate-detail-action"
                  data-action-ui="success"
                  href={`tel:${selectedCandidate.phone.replace(/[^+\d]/g, "")}`}
                >
                  <Phone size={16} aria-hidden="true" />
                  <span>Call Candidate</span>
                </a>

                {selectedCandidate.activeFile ? (
                  ((selectedCandidate.isAssignedToMe || isSuperAdmin) && !isFrontDesk) ? (
                    <>
                      <Link
                        className="candidate-detail-action"
                        data-action-ui="primary"
                        href={`/file/${selectedCandidate.activeFile.id}?view=pipeline`}
                        aria-label="Open Stage Processing Pipeline"
                      >
                        <Layers size={16} aria-hidden="true" />
                        <span>Processing Pipeline</span>
                      </Link>
                      <Link
                        className="candidate-detail-action"
                        data-action-ui="secondary"
                        href={`/file/${selectedCandidate.activeFile.id}?view=dossier`}
                      >
                        <Sparkles size={16} aria-hidden="true" />
                        <span>Master Dossier</span>
                      </Link>
                    </>
                  ) : null
                ) : (
                  (selectedCandidate.isAssignedToMe || isSuperAdmin) && (
                    <Link
                      className="candidate-detail-action"
                      data-action-ui="primary"
                      href={moduleItemPath("call-center", "Create Candidate")}
                    >
                      <Plus size={16} aria-hidden="true" />
                      <span>Open File</span>
                    </Link>
                  )
                )}
              </div>

              {/* Basic Information */}
              <div className="master-modal-panel cpm-panel" style={{ background: "#f8fafc", padding: "16px", borderRadius: "12px", border: "1px solid var(--line)" }}>
                <h3 className="cpm-title" style={{ fontSize: "12px", fontWeight: 800, color: "var(--ink)", textTransform: "uppercase", letterSpacing: "0.5px", margin: "0 0 12px", display: "flex", alignItems: "center", gap: "6px" }}>
                  <User size={14} className="text-indigo-600" /> Basic &amp; Contact Details
                </h3>
                <div className="cpm-grid" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "10px", fontSize: "12.5px" }}>
                  <div><span style={{ color: "var(--muted)", display: "block", fontSize: "11px" }}>Primary Phone:</span><b>{selectedCandidate.phone}</b></div>
                  <div><span style={{ color: "var(--muted)", display: "block", fontSize: "11px" }}>Additional Phones:</span><b>{selectedCandidate.additionalPhones.length ? selectedCandidate.additionalPhones.join(", ") : "None"}</b></div>
                  <div><span style={{ color: "var(--muted)", display: "block", fontSize: "11px" }}>District:</span><b>{selectedCandidate.district}</b></div>
                  <div><span style={{ color: "var(--muted)", display: "block", fontSize: "11px" }}>Date of Birth:</span><b>{selectedCandidate.dob}</b></div>
                  <div><span style={{ color: "var(--muted)", display: "block", fontSize: "11px" }}>Gender / Marital:</span><b>{selectedCandidate.gender} / {selectedCandidate.maritalStatus}</b></div>
                  <div><span style={{ color: "var(--muted)", display: "block", fontSize: "11px" }}>Last Education:</span><b>{selectedCandidate.education}</b></div>
                  <div>
                    <span style={{ color: "var(--muted)", display: "block", fontSize: "11px" }}>Agent / Partner:</span>
                    {(() => {
                      const agentName = selectedCandidate.agent && !/^(direct|direct walk-in)$/i.test(selectedCandidate.agent)
                        ? selectedCandidate.agent
                        : (selectedCandidate.source && !/^(direct|direct walk-in|website|walk-in)$/i.test(selectedCandidate.source)
                          ? selectedCandidate.source
                          : "Direct Office");
                      const isAgency = (selectedCandidate.agent && !/^(direct|direct walk-in)$/i.test(selectedCandidate.agent)) ||
                        (selectedCandidate.source && !/^(direct|direct walk-in|website|walk-in)$/i.test(selectedCandidate.source));
                      const targetUrl = isAgency
                        ? (selectedCandidate.agentId ? `/agent/${selectedCandidate.agentId}` : `/agent/${encodeURIComponent(agentName)}`)
                        : `/agents`;

                      return (
                        <Link
                          href={targetUrl}
                          style={{
                            color: isAgency ? "#007aff" : "inherit",
                            textDecoration: "none",
                            fontWeight: 700,
                          }}
                          className="hover:underline"
                          title={isAgency ? `Open ${agentName} Profile` : "View Agents Directory"}
                        >
                          {agentName}
                        </Link>
                      );
                    })()}
                  </div>
                </div>
              </div>

              {/* Passport & Identity */}
              <div className="master-modal-panel cpm-panel" style={{ background: "#f8fafc", padding: "16px", borderRadius: "12px", border: "1px solid var(--line)" }}>
                <h3 className="cpm-title" style={{ fontSize: "12px", fontWeight: 800, color: "var(--ink)", textTransform: "uppercase", letterSpacing: "0.5px", margin: "0 0 12px", display: "flex", alignItems: "center", gap: "6px" }}>
                  <FileCheck size={14} className="text-emerald-600" /> Passport &amp; Legal Identity
                </h3>
                <div className="cpm-grid" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "10px", fontSize: "12.5px" }}>
                  <div><span style={{ color: "var(--muted)", display: "block", fontSize: "11px" }}>Passport Number:</span><b>{selectedCandidate.passportNo}</b></div>
                  <div><span style={{ color: "var(--muted)", display: "block", fontSize: "11px" }}>National ID (NID):</span><b>{selectedCandidate.nationalId}</b></div>
                  <div><span style={{ color: "var(--muted)", display: "block", fontSize: "11px" }}>Target Country:</span><b>{getCountryFlag(selectedCandidate.preferredCountry)} {selectedCandidate.preferredCountry}</b></div>
                  <div><span style={{ color: "var(--muted)", display: "block", fontSize: "11px" }}>Trade / Profession:</span><b>{selectedCandidate.profession}</b></div>
                </div>
              </div>

              {/* Processing File & Recruitment Stage Status */}
              {selectedCandidate.activeFile ? (
                (isFrontDesk || (!selectedCandidate.isAssignedToMe && !isSuperAdmin)) ? (
                  <div className="master-modal-panel" style={{ background: "#f8fafc", padding: "28px 20px", borderRadius: "12px", border: "1.5px dashed #cbd5e1", textAlign: "center", color: "#64748b" }}>
                    <Layers size={32} style={{ margin: "0 auto 10px", opacity: 0.4 }} />
                    <div style={{ fontWeight: 800, fontSize: "14px", color: "#1e293b" }}>
                      {isFrontDesk ? "Pipeline & Financial Ledger are handled by the Processing Officer" : selectedCandidate.isUnassigned ? "Stage Pipeline & Document Workflow Locked" : `Restricted to ${selectedCandidate.officerName}`}
                    </div>
                    <p style={{ fontSize: "12px", color: "#64748b", margin: "6px auto 14px", maxWidth: "420px" }}>
                      {selectedCandidate.isUnassigned
                        ? "Full interactive stages (MOFA, Medical, Takamul, Biometrics, Visa Stamping) and financial records unlock once claimed to your desk."
                        : `This candidate's processing pipeline is currently managed by ${selectedCandidate.officerName}.`}
                    </p>
                    {selectedCandidate.isUnassigned && (
                      <button
                        type="button"
                        data-action-ui="primary"
                        onClick={() => handleClaimFile(selectedCandidate)}
                        disabled={claimingId === (selectedCandidate.activeFile?.id || selectedCandidate.id)}
                        style={{ background: "#2563eb", color: "#fff", fontWeight: 800, padding: "8px 18px", borderRadius: "8px", border: "none", cursor: "pointer" }}
                      >
                        <Sparkles size={14} /> {claimingId === (selectedCandidate.activeFile?.id || selectedCandidate.id) ? "Claiming File..." : "⚡ Claim File to My Desk"}
                      </button>
                    )}
                  </div>
                ) : (
                  <div className="master-modal-panel" style={{ background: "#f5f3ff", padding: "16px", borderRadius: "12px", border: "1px solid #ddd6fe" }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "12px", flexWrap: "wrap", gap: "8px" }}>
                    <h3 style={{ fontSize: "12px", fontWeight: 800, color: "#5b21b6", textTransform: "uppercase", letterSpacing: "0.5px", margin: 0, display: "flex", alignItems: "center", gap: "6px" }}>
                      <Layers size={14} /> Stage Processing Pipeline (Interactive Workflow)
                    </h3>
                    <Link data-action-ui="secondary" data-action-size="normal" className="master-modal-accent"
                      href={`/file/${selectedCandidate.activeFile.id}?view=pipeline`}
                      style={{
                        fontSize: "11px",
                        fontWeight: 800,
                        color: "#7258e8",
                        textDecoration: "none",
                        display: "inline-flex",
                        alignItems: "center",
                        gap: "4px",
                        background: "#fff",
                        padding: "3px 8px",
                        borderRadius: "6px",
                        border: "1px solid #dcd5fb",
                      }}
                    >
                      ⚡ Open Full Pipeline ➔
                    </Link>
                  </div>

                  {/* Visual Stage Pipeline Progression Bar */}
                  <div className="master-modal-panel" style={{ background: "#fff", padding: "12px", borderRadius: "10px", border: "1px solid #e9d5ff", marginBottom: "14px" }}>
                    <div style={{ fontSize: "11px", fontWeight: 700, color: "#6b21a8", marginBottom: "8px", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                      <span>Progress Stages ({selectedCandidate.preferredCountry}) — Click any stage to preview info</span>
                      <span style={{ color: "#059669", fontWeight: 800 }}>
                        Current: {selectedCandidate.activeFile.currentStage}
                      </span>
                    </div>
                    <div style={{ display: "flex", gap: "6px", overflowX: "auto", paddingBottom: "4px" }}>
                      {getCountryStages(selectedCandidate.preferredCountry)
                        .filter((st) => !["Hold File", "No File", "Visa Hold"].includes(st))
                        .map((st, idx, arr) => {
                          const currentStageNorm = (selectedCandidate.activeFile?.currentStage || "").toLowerCase();
                          const thisStageNorm = st.toLowerCase();
                          const currentIdx = arr.findIndex((x) => x.toLowerCase() === currentStageNorm);
                          const isDone = currentIdx !== -1 ? idx < currentIdx || selectedCandidate.activeFile?.status === "COMPLETED" : false;
                          const isCurrent = thisStageNorm === currentStageNorm && selectedCandidate.activeFile?.status !== "COMPLETED";
                          const isSelected = (activeStageTab || selectedCandidate.activeFile?.currentStage || "").toLowerCase() === thisStageNorm;

                          return (
                            <button
                              type="button"
                              key={st}
                              onClick={() => setActiveStageTab(st)}
                              title={`Click to preview ${st} stage details (in-modal)`}
                              style={{
                                flexShrink: 0,
                                display: "inline-flex",
                                flexDirection: "column",
                                alignItems: "center",
                                gap: "4px",
                                padding: "6px 10px",
                                borderRadius: "8px",
                                background: isSelected ? "#1e1b4b" : isDone ? "#ecfdf5" : "#f8fafc",
                                border: isSelected ? "2px solid #6366f1" : isCurrent ? "2px solid #1e1b4b" : isDone ? "1px solid #a7f3d0" : "1px solid #e2e8f0",
                                color: isSelected ? "#fff" : isDone ? "#065f46" : "#64748b",
                                cursor: "pointer",
                                fontSize: "11px",
                                fontWeight: 700,
                                minWidth: "82px",
                                textAlign: "center",
                                transition: "all 0.15s ease",
                                boxShadow: isSelected ? "0 2px 8px rgba(30, 27, 75, 0.25)" : "none",
                              }}
                            >
                              <div style={{ display: "flex", alignItems: "center", gap: "4px" }}>
                                <span style={{ fontSize: "10px", opacity: isSelected ? 0.9 : 0.6 }}>#{idx + 1}</span>
                                {isDone ? (
                                  <CheckCircle2 size={12} color={isSelected ? "#34d399" : "#059669"} />
                                ) : isCurrent ? (
                                  <span style={{ width: "8px", height: "8px", borderRadius: "50%", background: isSelected ? "#818cf8" : "#4338ca", display: "inline-block" }} />
                                ) : (
                                  <Clock size={10} color={isSelected ? "#cbd5e1" : "#94a3b8"} />
                                )}
                              </div>
                              <span style={{ whiteSpace: "nowrap" }}>{st}</span>
                            </button>
                          );
                        })}
                    </div>
                  </div>

                  {/* Active Selected Stage Preview Card */}
                  {(() => {
                    const activeTab = activeStageTab || selectedCandidate.activeFile.currentStage;
                    const stages = getCountryStages(selectedCandidate.preferredCountry).filter((st) => !["Hold File", "No File", "Visa Hold"].includes(st));
                    const currentStageNorm = (selectedCandidate.activeFile?.currentStage || "").toLowerCase();
                    const activeStageNorm = activeTab.toLowerCase();
                    const currentIdx = stages.findIndex((x) => x.toLowerCase() === currentStageNorm);
                    const activeIdx = stages.findIndex((x) => x.toLowerCase() === activeStageNorm);
                    const isDone = currentIdx !== -1 ? activeIdx < currentIdx || selectedCandidate.activeFile?.status === "COMPLETED" : false;
                    const isCurrent = activeStageNorm === currentStageNorm;

                    return (
                      <div style={{ background: "#ffffff", padding: "14px", borderRadius: "10px", border: "1.5px solid #d8b4fe", marginBottom: "12px", boxShadow: "0 2px 6px rgba(124, 58, 237, 0.06)" }}>
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "12px", borderBottom: "1px solid #f3e8ff", paddingBottom: "8px", flexWrap: "wrap", gap: "6px" }}>
                          <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                            <span style={{ fontSize: "12.5px", fontWeight: 800, color: "#3b0764", display: "inline-flex", alignItems: "center", gap: "5px" }}>
                              <Layers size={14} color="#7c3aed" /> Stage #{activeIdx + 1}: {activeTab}
                            </span>
                            {isCurrent ? (
                              <span style={{ display: "inline-flex", alignItems: "center", gap: "3px", background: "#eff6ff", color: "#1d4ed8", padding: "2px 7px", borderRadius: "999px", fontSize: "10.5px", fontWeight: 700, border: "1px solid #bfdbfe" }}>
                                ● Current In-Progress
                              </span>
                            ) : isDone ? (
                              <span style={{ display: "inline-flex", alignItems: "center", gap: "3px", background: "#ecfdf5", color: "#059669", padding: "2px 7px", borderRadius: "999px", fontSize: "10.5px", fontWeight: 700, border: "1px solid #a7f3d0" }}>
                                ✓ Completed
                              </span>
                            ) : (
                              <span style={{ display: "inline-flex", alignItems: "center", gap: "3px", background: "#f8fafc", color: "#64748b", padding: "2px 7px", borderRadius: "999px", fontSize: "10.5px", fontWeight: 700, border: "1px solid #e2e8f0" }}>
                                ⏱ Upcoming Stage
                              </span>
                            )}
                          </div>
                          <Link
                            href={`/file/${selectedCandidate.activeFile.id}?stage=${encodeURIComponent(activeTab)}`}
                            style={{
                              fontSize: "11px",
                              fontWeight: 700,
                              color: "#6d28d9",
                              textDecoration: "none",
                              display: "inline-flex",
                              alignItems: "center",
                              gap: "3px",
                              background: "#faf5ff",
                              padding: "3px 8px",
                              borderRadius: "6px",
                              border: "1px solid #e9d5ff",
                            }}
                            title={`Open ${activeTab} in File Processing Workspace`}
                          >
                            Open in Pipeline ➔
                          </Link>
                        </div>

                        {/* Stage Specific Fields */}
                        {(() => {
                          const details = selectedCandidate.activeFile.stageDetails?.[activeTab] || {};
                          const stageNorm = activeTab.toLowerCase();

                          const rowStyle: React.CSSProperties = { display: "flex", flexDirection: "column", gap: "2px" };
                          const labelStyle: React.CSSProperties = { color: "#6b21a8", fontSize: "11px", fontWeight: 600 };
                          const valStyle: React.CSSProperties = { color: "#1e1b4b", fontSize: "12.5px", fontWeight: 700 };

                          if (stageNorm.includes("passport")) {
                            return (
                              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "10px" }}>
                                <div style={rowStyle}><span style={labelStyle}>Passport Number:</span><b style={valStyle}>{String(details.number || selectedCandidate.passportNo || "—")}</b></div>
                                <div style={rowStyle}><span style={labelStyle}>Verification Status:</span><b style={{ ...valStyle, color: "#059669" }}>{String(details.status || "Verified")}</b></div>
                                <div style={rowStyle}><span style={labelStyle}>Issue Date:</span><b style={valStyle}>{String(details.issueDate || "2023-10-29")}</b></div>
                                <div style={rowStyle}><span style={labelStyle}>Expiry Date:</span><b style={valStyle}>{String(details.expiryDate || "2033-10-28")}</b></div>
                                <div style={rowStyle}><span style={labelStyle}>Issuing Authority:</span><b style={valStyle}>{String(details.authority || "DIP/DHAKA")}</b></div>
                                <div style={rowStyle}><span style={labelStyle}>Place of Issue:</span><b style={valStyle}>DHAKA</b></div>
                              </div>
                            );
                          }

                          if (stageNorm.includes("medical")) {
                            const isFit = /fit/i.test(String(details.result || selectedCandidate.activeFile.medicalResult || ""));
                            return (
                              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "10px" }}>
                                <div style={rowStyle}>
                                  <span style={labelStyle}>Medical Fitness:</span>
                                  <b style={{ ...valStyle, color: isFit ? "#059669" : "#d97706" }}>
                                    {String(details.result || selectedCandidate.activeFile.medicalResult || "Pending / In Progress")}
                                  </b>
                                </div>
                                <div style={rowStyle}><span style={labelStyle}>Medical Center:</span><b style={valStyle}>{String(details.center || "Ibn Sina GCC Medical Center, Dhaka")}</b></div>
                                <div style={rowStyle}><span style={labelStyle}>Test / Report Date:</span><b style={valStyle}>{String(details.testDate || "2026-11-03")}</b></div>
                                <div style={rowStyle}><span style={labelStyle}>Validity Expiry:</span><b style={valStyle}>{String(details.expiryDate || "2027-02-01")}</b></div>
                              </div>
                            );
                          }

                          if (stageNorm.includes("mofa")) {
                            return (
                              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "10px" }}>
                                <div style={rowStyle}><span style={labelStyle}>MOFA Number:</span><b style={valStyle}>{String(details.mofaNumber || "Pending MOFA Entry")}</b></div>
                                <div style={rowStyle}><span style={labelStyle}>MOFA Status:</span><b style={{ ...valStyle, color: /done|approved|ready/i.test(String(details.status || "")) ? "#059669" : "#d97706" }}>{String(details.status || "Pending")}</b></div>
                                <div style={rowStyle}><span style={labelStyle}>Submit Date:</span><b style={valStyle}>{String(details.submitDate || "—")}</b></div>
                                <div style={rowStyle}><span style={labelStyle}>Done Date:</span><b style={valStyle}>{String(details.doneDate || "—")}</b></div>
                              </div>
                            );
                          }

                          if (stageNorm.includes("takamul") || stageNorm.includes("skill")) {
                            return (
                              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "10px" }}>
                                <div style={rowStyle}><span style={labelStyle}>Takamul Profession:</span><b style={valStyle}>{String(details.profession || selectedCandidate.profession || "Electrician")}</b></div>
                                <div style={rowStyle}><span style={labelStyle}>Assessment Result:</span><b style={{ ...valStyle, color: "#059669" }}>{String(details.reportStatus || "Selected (Passed)")}</b></div>
                                <div style={rowStyle}><span style={labelStyle}>Registration No:</span><b style={valStyle}>{String(details.regNo || "—")}</b></div>
                                <div style={rowStyle}><span style={labelStyle}>Certificate No:</span><b style={valStyle}>{String(details.certNo || "—")}</b></div>
                              </div>
                            );
                          }

                          if (stageNorm.includes("finger") || stageNorm.includes("bio")) {
                            return (
                              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "10px" }}>
                                <div style={rowStyle}><span style={labelStyle}>Biometrics Status:</span><b style={{ ...valStyle, color: /done|completed|approved/i.test(String(details.status || "")) ? "#059669" : "#6366f1" }}>{String(details.status || "Scheduled / Pending")}</b></div>
                                <div style={rowStyle}><span style={labelStyle}>Biometric Center:</span><b style={valStyle}>{String(details.center || "VFS Global / GCC Bio Center")}</b></div>
                                <div style={rowStyle}><span style={labelStyle}>Appointment Date:</span><b style={valStyle}>{String(details.date || "Scheduled")}</b></div>
                                <div style={rowStyle}><span style={labelStyle}>Fingerprint Type:</span><b style={valStyle}>Ten Finger Biometric</b></div>
                              </div>
                            );
                          }

                          if (stageNorm.includes("police")) {
                            return (
                              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "10px" }}>
                                <div style={rowStyle}><span style={labelStyle}>Police Clearance Result:</span><b style={{ ...valStyle, color: "#059669" }}>{String(details.result || "Clear / Verified")}</b></div>
                                <div style={rowStyle}><span style={labelStyle}>Clearance Status:</span><b style={{ ...valStyle, color: "#059669" }}>{String(details.status || "Approved")}</b></div>
                                <div style={rowStyle}><span style={labelStyle}>Application Number:</span><b style={valStyle}>{String(details.appNo || "PCC-FILE-KSA-001")}</b></div>
                                <div style={rowStyle}><span style={labelStyle}>Issue Date:</span><b style={valStyle}>{String(details.issueDate || "2026-11-03")}</b></div>
                              </div>
                            );
                          }

                          if (stageNorm.includes("first payment")) {
                            return (
                              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "10px" }}>
                                <div style={rowStyle}><span style={labelStyle}>Payment Status:</span><b style={{ ...valStyle, color: "#059669" }}>{String(details.status || "Deposited")}</b></div>
                                <div style={rowStyle}><span style={labelStyle}>Total Deposited:</span><b style={{ ...valStyle, color: "#059669" }}>{String(details.totalPaid || `৳ ${selectedCandidate.totalPaid.toLocaleString("en-IN")}`)}</b></div>
                                <div style={rowStyle}><span style={labelStyle}>Balance Remaining:</span><b style={{ ...valStyle, color: (selectedCandidate.dueAmount ?? 0) > 0 ? "#e11d48" : "#059669" }}>{String(details.dueAmount || `৳ ${(selectedCandidate.dueAmount ?? 0).toLocaleString("en-IN")}`)}</b></div>
                                <div style={rowStyle}><span style={labelStyle}>Package Category:</span><b style={valStyle}>{String(details.packageTitle || "General Work Visa")}</b></div>
                              </div>
                            );
                          }

                          if (stageNorm.includes("visa")) {
                            return (
                              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "10px" }}>
                                <div style={rowStyle}><span style={labelStyle}>Visa Number:</span><b style={valStyle}>{String(details.visaNumber || "VISA-KSA-SA-001")}</b></div>
                                <div style={rowStyle}><span style={labelStyle}>Visa Status:</span><b style={{ ...valStyle, color: "#059669" }}>{String(details.status || selectedCandidate.activeFile.visaResult || "Visa Done")}</b></div>
                                <div style={rowStyle}><span style={labelStyle}>Issue Date:</span><b style={valStyle}>{String(details.issueDate || "2026-11-03")}</b></div>
                                <div style={rowStyle}><span style={labelStyle}>Expiry Date:</span><b style={valStyle}>{String(details.expiryDate || "2027-02-01")}</b></div>
                              </div>
                            );
                          }

                          if (stageNorm.includes("second payment")) {
                            return (
                              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "10px" }}>
                                <div style={rowStyle}><span style={labelStyle}>Second Payment Status:</span><b style={{ ...valStyle, color: (selectedCandidate.dueAmount ?? 0) === 0 ? "#059669" : "#e11d48" }}>{String(details.status || ((selectedCandidate.dueAmount ?? 0) === 0 ? "Fully Paid" : "Due"))}</b></div>
                                <div style={rowStyle}><span style={labelStyle}>Paid Amount:</span><b style={{ ...valStyle, color: "#059669" }}>৳ {selectedCandidate.totalPaid.toLocaleString("en-IN")}</b></div>
                                <div style={rowStyle}><span style={labelStyle}>Due Balance:</span><b style={{ ...valStyle, color: (selectedCandidate.dueAmount ?? 0) > 0 ? "#e11d48" : "#059669" }}>৳ {(selectedCandidate.dueAmount ?? 0).toLocaleString("en-IN")}</b></div>
                              </div>
                            );
                          }

                          if (stageNorm.includes("manpower") || stageNorm.includes("bmet")) {
                            return (
                              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "10px" }}>
                                <div style={rowStyle}><span style={labelStyle}>BMET Smart Card / Ref:</span><b style={valStyle}>{String(details.smartCardNo || "BMET-CARD-SA-001")}</b></div>
                                <div style={rowStyle}><span style={labelStyle}>Manpower Status:</span><b style={{ ...valStyle, color: "#059669" }}>{String(details.status || selectedCandidate.activeFile.manpowerResult || "Approved")}</b></div>
                                <div style={rowStyle}><span style={labelStyle}>Sponsoring Company:</span><b style={valStyle}>{String(details.company || selectedCandidate.activeFile.company || "Almarai")}</b></div>
                                <div style={rowStyle}><span style={labelStyle}>Approval Date:</span><b style={valStyle}>{String(details.approvedAt || "2026-11-03")}</b></div>
                              </div>
                            );
                          }

                          if (stageNorm.includes("flight") || stageNorm.includes("ticket")) {
                            return (
                              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "10px" }}>
                                <div style={rowStyle}><span style={labelStyle}>Flight / Ticket Status:</span><b style={{ ...valStyle, color: "#059669" }}>{String(details.status || "Flight Ready")}</b></div>
                                <div style={rowStyle}><span style={labelStyle}>E-Ticket Number:</span><b style={valStyle}>{String(details.ticketNo || "TKT-95033370")}</b></div>
                                <div style={rowStyle}><span style={labelStyle}>Baggage Allowance:</span><b style={valStyle}>{String(details.baggage || "30 kg Check-in + 7 kg Cabin")}</b></div>
                                <div style={rowStyle}><span style={labelStyle}>Destination:</span><b style={valStyle}>{selectedCandidate.preferredCountry}</b></div>
                              </div>
                            );
                          }

                          return (
                            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "10px" }}>
                              <div style={rowStyle}><span style={labelStyle}>Stage Name:</span><b style={valStyle}>{activeTab}</b></div>
                              <div style={rowStyle}><span style={labelStyle}>Stage Status:</span><b style={{ ...valStyle, color: isCurrent ? "#059669" : "#6b7280" }}>{isCurrent ? "Active In-Progress" : "Upcoming"}</b></div>
                              <div style={rowStyle}><span style={labelStyle}>Associated File:</span><b style={valStyle}>{selectedCandidate.activeFile.fileNo}</b></div>
                              <div style={rowStyle}><span style={labelStyle}>Assigned Officer:</span><b style={valStyle}>{selectedCandidate.activeFile.officer}</b></div>
                            </div>
                          );
                        })()}
                      </div>
                    );
                  })()}

                  {/* Overall File & Financial Summary Strip */}
                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "10px", fontSize: "12px", background: "#f8fafc", padding: "10px 12px", borderRadius: "8px", border: "1px solid #e2e8f0" }}>
                    <div><span style={{ color: "#6b21a8", display: "block", fontSize: "10.5px" }}>File Number:</span><b>{selectedCandidate.activeFile.fileNo}</b></div>
                    <div><span style={{ color: "#6b21a8", display: "block", fontSize: "10.5px" }}>Assigned Officer:</span><b>{selectedCandidate.activeFile.officer}</b></div>
                    <div><span style={{ color: "#6b21a8", display: "block", fontSize: "10.5px" }}>Total Deposited:</span><b style={{ color: "#059669" }}>৳ {selectedCandidate.totalPaid.toLocaleString("en-IN")}</b></div>
                    <div><span style={{ color: "#6b21a8", display: "block", fontSize: "10.5px" }}>Balance Due:</span><b style={{ color: (selectedCandidate.dueAmount ?? 0) > 0 ? "#e11d48" : "#059669" }}>৳ {(selectedCandidate.dueAmount ?? 0).toLocaleString("en-IN")}</b></div>
                  </div>
                </div>
                )
              ) : (
                <div className="master-modal-panel cpm-panel" style={{ background: "#f8fafc", padding: "16px", borderRadius: "12px", border: "1px dashed var(--line)", textAlign: "center" }}>
                  <p style={{ margin: 0, fontSize: "12.5px", color: "var(--muted)", fontWeight: 600 }}>
                    Candidate is registered in system but has no active overseas processing file opened yet.
                  </p>
                </div>
              )}

              {/* Interview & Drive Options — optional at registration, editable here later */}
              <div className="master-modal-panel" style={{ background: "#fdf4ff", padding: "16px", borderRadius: "12px", border: "1px solid #f5d0fe" }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: "12px", marginBottom: "12px" }}>
                  <div>
                    <h3 style={{ fontSize: "12px", fontWeight: 700, color: "#86198f", textTransform: "uppercase", letterSpacing: "0.5px", margin: 0, display: "flex", alignItems: "center", gap: "6px" }}>
                      <Calendar size={14} /> Interview &amp; Drive Options
                    </h3>
                    <p style={{ margin: "4px 0 0", color: "#a21caf", fontSize: "11px" }}>
                      Optional — add or update these details whenever they become available.
                    </p>
                  </div>
                  {!editingInterviewOptions && (selectedCandidate.isAssignedToMe || isSuperAdmin) && (
                    <button data-action-ui="secondary" data-action-size="normal"
                      type="button"
                      onClick={() => setEditingInterviewOptions(true)}
                      style={{ padding: "6px 11px", borderRadius: "7px", border: "1px solid #e9d5ff", background: "#fff", color: "#86198f", fontSize: "11px", fontWeight: 700, cursor: "pointer", whiteSpace: "nowrap" }}
                    >
                      Edit options
                    </button>
                  )}
                </div>

                {editingInterviewOptions ? (
                  <div className="work-form-grid" style={{ gap: "12px" }}>
                    <label>
                      <span>Interview Schedule</span>
                      <select
                        value={interviewDraft.interviewScheduleId}
                        onChange={(event) => handleProfileScheduleChange(event.target.value)}
                      >
                        <option value="">No schedule selected</option>
                        {profileSchedules.map((schedule) => (
                          <option key={schedule.id} value={schedule.id}>
                            {schedule.title} · {new Date(schedule.scheduledAt).toLocaleString()}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label>
                      <span>Interview Date</span>
                      <input
                        type="datetime-local"
                        value={interviewDraft.interviewDate}
                        onChange={(event) => setInterviewDraft((current) => ({ ...current, interviewDate: event.target.value }))}
                      />
                    </label>
                    <label>
                      <span>Interested Work Category</span>
                      <select
                        value={interviewDraft.workCategory}
                        onChange={(event) => setInterviewDraft((current) => ({ ...current, workCategory: event.target.value, workSubCategory: "" }))}
                      >
                        <option value="">No category selected</option>
                        {profileCategories.map((category) => (
                          <option key={category.id} value={category.name}>{category.name}</option>
                        ))}
                      </select>
                    </label>
                    <label>
                      <span>Interested Work Sub Category</span>
                      <select
                        value={interviewDraft.workSubCategory}
                        onChange={(event) => setInterviewDraft((current) => ({ ...current, workSubCategory: event.target.value }))}
                      >
                        <option value="">No sub category selected</option>
                        {profileProfessions.map((profession) => (
                          <option key={profession} value={profession}>{profession}</option>
                        ))}
                      </select>
                    </label>
                    <label>
                      <span>Interested Company</span>
                      <select
                        value={interviewDraft.company}
                        onChange={(event) => setInterviewDraft((current) => ({ ...current, company: event.target.value }))}
                      >
                        <option value="">No company selected</option>
                        {profileCompanyNames.map((company) => (
                          <option key={company} value={company}>{company}</option>
                        ))}
                      </select>
                    </label>
                    <label>
                      <span>Interview Status</span>
                      <select
                        value={interviewDraft.interviewStatus}
                        onChange={(event) => setInterviewDraft((current) => ({ ...current, interviewStatus: event.target.value }))}
                      >
                        <option value="">No status selected</option>
                        <option value="Waiting For Interview">Waiting For Interview</option>
                        <option value="Scheduled">Scheduled</option>
                        <option value="Selected">Selected</option>
                        <option value="Rejected">Rejected</option>
                        <option value="Absent">Absent</option>
                      </select>
                    </label>
                    <label>
                      <span>File Status</span>
                      <select
                        value={interviewDraft.fileStatus}
                        onChange={(event) => setInterviewDraft((current) => ({ ...current, fileStatus: event.target.value }))}
                      >
                        <option value="">No file status selected</option>
                        {profileFileStatuses.map((fileStatus) => (
                          <option key={fileStatus.id} value={fileStatus.name}>{fileStatus.name}</option>
                        ))}
                      </select>
                    </label>
                    <div style={{ gridColumn: "1 / -1", display: "flex", justifyContent: "flex-end", gap: "8px", marginTop: "2px" }}>
                      <button data-action-ui="neutral" data-action-size="normal"
                        type="button"
                        disabled={savingInterviewOptions}
                        onClick={() => {
                          setInterviewDraft({
                            ...emptyInterviewOptions,
                            ...selectedCandidate.interviewOptions,
                            workSubCategory: selectedCandidate.interviewOptions?.workSubCategory || selectedCandidate.profession || "",
                            company: selectedCandidate.interviewOptions?.company || selectedCandidate.activeFile?.company || "",
                            interviewDate: toDateTimeLocal(selectedCandidate.interviewOptions?.interviewDate || ""),
                          });
                          setEditingInterviewOptions(false);
                        }}
                        style={{ padding: "7px 13px", borderRadius: "8px", border: "1px solid #e2e8f0", background: "#fff", color: "#64748b", fontSize: "11.5px", fontWeight: 700, cursor: "pointer" }}
                      >
                        Cancel
                      </button>
                      <button data-action-ui="primary" data-action-size="normal" className="master-modal-primary"
                        type="button"
                        disabled={savingInterviewOptions}
                        onClick={saveInterviewOptions}
                        style={{ display: "inline-flex", alignItems: "center", gap: "5px", padding: "7px 14px", borderRadius: "8px", border: "none", background: "#86198f", color: "#fff", fontSize: "11.5px", fontWeight: 700, cursor: savingInterviewOptions ? "not-allowed" : "pointer", opacity: savingInterviewOptions ? 0.65 : 1 }}
                      >
                        <Save size={13} /> {savingInterviewOptions ? "Saving..." : "Save options"}
                      </button>
                    </div>
                  </div>
                ) : selectedCandidate.latestInterview || Object.values(selectedCandidate.interviewOptions).some(Boolean) || selectedCandidate.profession || selectedCandidate.activeFile?.company ? (
                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "10px", fontSize: "12.5px" }}>
                    <div><span style={{ color: "#701a75", display: "block", fontSize: "11px" }}>Schedule:</span><b>{selectedCandidate.interviewOptions.interviewSchedule || selectedCandidate.latestInterview?.title || "—"}</b></div>
                    <div><span style={{ color: "#701a75", display: "block", fontSize: "11px" }}>Interview Status:</span><b>{selectedCandidate.interviewOptions.interviewStatus || selectedCandidate.latestInterview?.status || "—"}</b></div>
                    <div><span style={{ color: "#701a75", display: "block", fontSize: "11px" }}>Interview Date:</span><b>{formatDate(selectedCandidate.interviewOptions.interviewDate || selectedCandidate.latestInterview?.scheduledAt)}</b></div>
                    <div><span style={{ color: "#701a75", display: "block", fontSize: "11px" }}>Interested Company:</span><b>{selectedCandidate.interviewOptions.company || selectedCandidate.latestInterview?.company || selectedCandidate.activeFile?.company || "—"}</b></div>
                    <div><span style={{ color: "#701a75", display: "block", fontSize: "11px" }}>Work Category:</span><b>{selectedCandidate.interviewOptions.workCategory || profileCategory?.name || "—"}</b></div>
                    <div><span style={{ color: "#701a75", display: "block", fontSize: "11px" }}>Work Sub Category / Trade:</span><b>{selectedCandidate.interviewOptions.workSubCategory || selectedCandidate.profession || "—"}</b></div>
                    <div><span style={{ color: "#701a75", display: "block", fontSize: "11px" }}>File Status:</span><b>{selectedCandidate.interviewOptions.fileStatus || "—"}</b></div>
                  </div>
                ) : (
                  <div className="master-modal-panel" style={{ padding: "12px", borderRadius: "9px", border: "1px dashed #e9d5ff", background: "rgba(255,255,255,0.65)", color: "#a21caf", fontSize: "12px", fontWeight: 600, textAlign: "center" }}>
                    No interview or drive details added yet.
                  </div>
                )}
              </div>

            </div>
          </div>
        </div>
      )}

      {/* TRANSFER CANDIDATE MODAL */}
      {transferCandidate && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(15, 23, 42, 0.6)",
            backdropFilter: "blur(4px)",
            zIndex: 9999,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: "16px",
          }}
          onClick={() => !transferring && setTransferCandidate(null)}
        >
          <div
            style={{
              background: "#ffffff",
              borderRadius: "16px",
              width: "100%",
              maxWidth: "480px",
              boxShadow: "0 25px 50px -12px rgba(0, 0, 0, 0.25)",
              overflow: "hidden",
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div
              style={{
                padding: "18px 24px",
                borderBottom: "1px solid #e2e8f0",
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                background: "#f8fafc",
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                <div
                  style={{
                    width: "36px",
                    height: "36px",
                    borderRadius: "10px",
                    background: "#ede9fe",
                    color: "#7c3aed",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    fontWeight: "bold",
                  }}
                >
                  <RefreshCcw size={18} />
                </div>
                <div>
                  <h3 style={{ margin: 0, fontSize: "16px", fontWeight: 700, color: "#0f172a" }}>
                    Transfer Candidate File
                  </h3>
                  <p style={{ margin: 0, fontSize: "12px", color: "#64748b" }}>
                    {transferCandidate.fullName} ({transferCandidate.activeFile?.fileNo || transferCandidate.candidateNo})
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setTransferCandidate(null)}
                disabled={transferring}
                style={{
                  background: "none",
                  border: "none",
                  cursor: "pointer",
                  color: "#94a3b8",
                  padding: "4px",
                }}
              >
                <X size={20} />
              </button>
            </div>

            <div style={{ padding: "20px 24px", display: "flex", flexDirection: "column", gap: "16px" }}>
              <div>
                <label style={{ display: "block", fontSize: "12px", fontWeight: 700, color: "#334155", marginBottom: "6px" }}>
                  Transfer Destination
                </label>
                <select
                  value={transferTargetId}
                  onChange={(e) => setTransferTargetId(e.target.value)}
                  disabled={transferring}
                  style={{
                    width: "100%",
                    padding: "10px 12px",
                    borderRadius: "8px",
                    border: "1.5px solid #cbd5e1",
                    fontSize: "13px",
                    fontWeight: 600,
                    background: "#fff",
                    color: "#0f172a",
                    outline: "none",
                  }}
                >
                  <option value="pool">⚡ Release to Unassigned &amp; Transferred Pool (Open to all)</option>
                  {query.data?.filters?.officers
                    ?.filter((o) => o.id !== userId)
                    ?.map((officer) => (
                      <option key={officer.id} value={officer.id}>
                        👤 Handover to: {officer.name} ({officer.email})
                      </option>
                    ))}
                </select>
                <small style={{ display: "block", marginTop: "5px", color: "#64748b", fontSize: "11.5px" }}>
                  {transferTargetId === "pool"
                    ? "The file will be released into the Unassigned & Transferred Pool for any Processing Officer to claim."
                    : "The file will immediately appear in the selected Processing Officer's 'My Desk'."}
                </small>
              </div>

              <div>
                <label style={{ display: "block", fontSize: "12px", fontWeight: 700, color: "#334155", marginBottom: "6px" }}>
                  Transfer Note / Reason
                </label>
                <textarea
                  value={transferReason}
                  onChange={(e) => setTransferReason(e.target.value)}
                  disabled={transferring}
                  placeholder="Reason for transfer (e.g. Workload rebalance, Medical processing handover, etc.)..."
                  rows={3}
                  style={{
                    width: "100%",
                    padding: "10px 12px",
                    borderRadius: "8px",
                    border: "1.5px solid #cbd5e1",
                    fontSize: "13px",
                    fontFamily: "inherit",
                    resize: "none",
                    outline: "none",
                  }}
                />
              </div>
            </div>

            <div
              style={{
                padding: "14px 24px",
                background: "#f8fafc",
                borderTop: "1px solid #e2e8f0",
                display: "flex",
                justifyContent: "flex-end",
                gap: "10px",
              }}
            >
              <button
                type="button"
                onClick={() => setTransferCandidate(null)}
                disabled={transferring}
                style={{
                  padding: "8px 16px",
                  borderRadius: "8px",
                  border: "1px solid #cbd5e1",
                  background: "#fff",
                  color: "#475569",
                  fontWeight: 600,
                  fontSize: "13px",
                  cursor: "pointer",
                }}
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleTransferFile}
                disabled={transferring}
                style={{
                  padding: "8px 18px",
                  borderRadius: "8px",
                  border: "none",
                  background: "#7c3aed",
                  color: "#fff",
                  fontWeight: 700,
                  fontSize: "13px",
                  cursor: transferring ? "not-allowed" : "pointer",
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "6px",
                }}
              >
                {transferring ? (
                  <>Transferring...</>
                ) : (
                  <>
                    <RefreshCcw size={14} /> Confirm Transfer
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 7. BULK UPLOAD CANDIDATES MODAL */}
      <CandidateBulkUploadModal
        isOpen={showBulkUpload}
        onClose={() => setShowBulkUpload(false)}
        onSuccess={() => {
          void queryClient.invalidateQueries({ queryKey: ["all-candidates-list"] });
        }}
      />

      {/* 8. TRANSFER HISTORY LOG MODAL */}
      <TransferHistoryModal
        isOpen={Boolean(historyTarget)}
        onClose={() => setHistoryTarget(null)}
        candidateName={historyTarget?.candidateName}
        candidateNo={historyTarget?.candidateNo}
        fileNo={historyTarget?.fileNo}
        fileId={historyTarget?.fileId}
        candidateId={historyTarget?.candidateId}
      />

      {/* 9. DECLINE TRANSFER CONFIRMATION MODAL */}
      {rejectingTransfer && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            zIndex: 99999,
            background: "rgba(15, 23, 42, 0.65)",
            backdropFilter: "blur(4px)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: "16px",
          }}
          onClick={() => !rejecting && setRejectingTransfer(null)}
        >
          <div
            style={{
              background: "#ffffff",
              borderRadius: "16px",
              width: "100%",
              maxWidth: "480px",
              boxShadow: "0 25px 50px -12px rgba(0, 0, 0, 0.25)",
              border: "1px solid #e2e8f0",
              overflow: "hidden",
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ padding: "18px 24px", borderBottom: "1px solid #e2e8f0", background: "#fef2f2", display: "flex", alignItems: "center", gap: "12px" }}>
              <div style={{ width: "36px", height: "36px", borderRadius: "8px", background: "#fee2e2", color: "#dc2626", display: "flex", alignItems: "center", justifyContent: "center" }}>
                <XCircle size={20} />
              </div>
              <div>
                <h3 style={{ margin: 0, fontSize: "15px", fontWeight: 800, color: "#991b1b" }}>
                  Decline Candidate Transfer
                </h3>
                <p style={{ margin: "2px 0 0", fontSize: "12px", color: "#b91c1c" }}>
                  Candidate: {rejectingTransfer.candidateName} • From: {rejectingTransfer.senderName}
                </p>
              </div>
            </div>
            <div style={{ padding: "20px 24px", display: "flex", flexDirection: "column", gap: "12px" }}>
              <p style={{ margin: 0, fontSize: "13px", color: "#475569" }}>
                Declining this transfer will keep this candidate on <b>{rejectingTransfer.senderName}</b>&apos;s desk and record your decline in the permanent transfer log.
              </p>
              <div>
                <label style={{ display: "block", fontSize: "12px", fontWeight: 700, color: "#334155", marginBottom: "6px" }}>
                  Reason for declining (optional):
                </label>
                <textarea
                  value={rejectReason}
                  onChange={(e) => setRejectReason(e.target.value)}
                  placeholder="e.g. Current workload full, candidate preferred trade/country mismatch..."
                  rows={3}
                  style={{ width: "100%", padding: "10px 12px", borderRadius: "8px", border: "1px solid #cbd5e1", fontSize: "13px" }}
                />
              </div>
            </div>
            <div style={{ padding: "14px 24px", borderTop: "1px solid #e2e8f0", background: "#f8fafc", display: "flex", justifyContent: "flex-end", gap: "10px" }}>
              <button
                type="button"
                onClick={() => setRejectingTransfer(null)}
                disabled={rejecting}
                style={{ padding: "8px 16px", borderRadius: "8px", border: "1px solid #cbd5e1", background: "#fff", color: "#475569", fontWeight: 700, fontSize: "12.5px", cursor: "pointer" }}
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmReject}
                disabled={rejecting}
                style={{ padding: "8px 18px", borderRadius: "8px", border: "none", background: "#dc2626", color: "#fff", fontWeight: 700, fontSize: "12.5px", cursor: "pointer" }}
              >
                {rejecting ? "Declining..." : "Confirm Decline"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 10. DIRECT COLLECT PAYMENT MODAL (Accounts & Cashier) */}
      {collectingCandidate && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(15, 23, 42, 0.65)",
            backdropFilter: "blur(4px)",
            zIndex: 99999,
            display: "grid",
            placeItems: "center",
            padding: "20px",
            overflowY: "auto",
          }}
          onClick={() => !isSubmittingPayment && setCollectingCandidate(null)}
        >
          <div
            style={{
              background: "#ffffff",
              borderRadius: "16px",
              maxWidth: "580px",
              width: "100%",
              padding: "24px 28px",
              boxShadow: "0 20px 40px rgba(0,0,0,0.25)",
            }}
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: "18px", borderBottom: "1px solid #e2e8f0", paddingBottom: "14px" }}>
              <div>
                <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                  <span style={{ fontSize: "20px" }}>💳</span>
                  <h3 style={{ margin: 0, fontSize: "16px", fontWeight: 700, color: "#1d1d1f" }}>
                    Counter Cashier Deposit &amp; Money Receipt
                  </h3>
                </div>
                <p style={{ margin: "4px 0 0", fontSize: "12px", color: "#8e8e93" }}>
                  Candidate: <b>{collectingCandidate.fullName}</b> ({collectingCandidate.candidateNo}) · Passport: <b>{collectingCandidate.passportNo || "—"}</b>
                </p>
              </div>
              <button
                type="button"
                disabled={isSubmittingPayment}
                onClick={() => setCollectingCandidate(null)}
                style={{
                  background: "#f1f5f9",
                  border: "none",
                  borderRadius: "6px",
                  width: "28px",
                  height: "28px",
                  cursor: "pointer",
                  fontWeight: 700,
                  color: "#64748b",
                }}
              >
                ✕
              </button>
            </div>

            {/* Financial Snapshot Card */}
            {(() => {
              const gross = Number(collectingCandidate.contractPackage || collectingCandidate.packageCost) || 0;
              const discount = Number(collectingCandidate.discount || 0);
              const pkgCost = collectingCandidate.packageCost !== undefined ? collectingCandidate.packageCost : Math.max(0, gross - discount);
              const paid = collectingCandidate.totalPaid || 0;
              const due = collectingCandidate.dueAmount !== undefined ? collectingCandidate.dueAmount : Math.max(0, pkgCost - paid);

              return (
                <div
                  style={{
                    background: "#f8fafc",
                    border: "1px solid #e2e8f0",
                    borderRadius: "10px",
                    padding: "12px 16px",
                    marginBottom: "18px",
                    display: "grid",
                    gridTemplateColumns: "repeat(3, 1fr)",
                    gap: "10px",
                    textAlign: "center",
                  }}
                >
                  <div>
                    <small style={{ color: "#8e8e93", display: "block", fontSize: "11px", fontWeight: 600 }}>Total Package</small>
                    <b style={{ fontSize: "14px", color: "#1e293b" }}>{formatTk(pkgCost)}</b>
                  </div>
                  <div>
                    <small style={{ color: "#8e8e93", display: "block", fontSize: "11px", fontWeight: 600 }}>Already Paid</small>
                    <b style={{ fontSize: "14px", color: "#16a34a" }}>{formatTk(paid)}</b>
                  </div>
                  <div>
                    <small style={{ color: "#8e8e93", display: "block", fontSize: "11px", fontWeight: 600 }}>Outstanding Due</small>
                    <b style={{ fontSize: "14px", color: due > 0 ? "#dc2626" : "#64748b" }}>
                      {formatTk(due)}
                    </b>
                  </div>
                </div>
              );
            })()}

            {/* Deposit Form (same fields as the Payment stage form) */}
            {(() => {
              const gross = Number(collectingCandidate.contractPackage || collectingCandidate.packageCost) || 0;
              const discount = Number(collectingCandidate.discount || 0);
              const pkgCost = collectingCandidate.packageCost !== undefined ? Number(collectingCandidate.packageCost) : Math.max(0, gross - discount);
              const paid = Number(collectingCandidate.totalPaid || 0);
              const due = collectingCandidate.dueAmount !== undefined ? Number(collectingCandidate.dueAmount) : Math.max(0, pkgCost - paid);
              const amount = Number(directAmount) || 0;
              const afterDue = Math.max(0, due - amount);
              const extra = Math.max(0, amount - due);
              const labelStyle = { display: "block", fontSize: "12px", fontWeight: 700, marginBottom: "4px", color: "#334155" } as const;
              const fieldStyle = { width: "100%", height: "40px", padding: "0 12px", borderRadius: "8px", border: "1px solid #cbd5e1", fontSize: "13px", background: "white", boxSizing: "border-box" } as const;

              return (
                <form onSubmit={(e) => { e.preventDefault(); if (Number(directAmount) > 0) setConfirmCollect(true); }} style={{ display: "flex", flexDirection: "column", gap: "14px" }}>
                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "12px" }}>
                    <div>
                      <label style={labelStyle}>Payment Title / Purpose *</label>
                      <input
                        type="text"
                        required
                        list="cashier-payment-titles"
                        value={directType}
                        onChange={(e) => setDirectType(e.target.value)}
                        placeholder="e.g. Second Payment (Visa Fee)"
                        style={fieldStyle}
                      />
                      <datalist id="cashier-payment-titles">
                        <option value="First Payment (Medical Deposit)" />
                        <option value="Second Payment (Visa Fee)" />
                        <option value="Third Payment (Manpower & BMET)" />
                        <option value="Final Payment (Flight Clearance)" />
                        <option value="Walk-in Counter Deposit" />
                      </datalist>
                    </div>
                    <div>
                      <label style={labelStyle}>Deposit Amount (BDT) *</label>
                      <input
                        type="number"
                        min={1}
                        required
                        value={directAmount}
                        onChange={(e) => setDirectAmount(Number(e.target.value))}
                        style={{ ...fieldStyle, border: "1.5px solid #007aff", fontSize: "15px", fontWeight: 700, color: "#0f172a" }}
                      />
                    </div>
                  </div>

                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "12px" }}>
                    <div>
                      <label style={labelStyle}>Payment Method *</label>
                      <select value={directMethod} onChange={(e) => setDirectMethod(e.target.value)} style={{ ...fieldStyle, fontWeight: 600 }}>
                        {PAYMENT_METHODS.map((method) => <option key={method} value={method}>{method}</option>)}
                      </select>
                    </div>
                    <div>
                      <label style={labelStyle}>Receipt / Reference No</label>
                      <input type="text" value={directRef} onChange={(e) => setDirectRef(e.target.value)} placeholder="e.g. REC-849201" style={fieldStyle} />
                    </div>
                  </div>

                  <div>
                    <label style={labelStyle}>Remarks / Collection Note (Optional)</label>
                    <input type="text" value={directNotes} onChange={(e) => setDirectNotes(e.target.value)} placeholder="e.g. Received counter cash deposit" style={fieldStyle} />
                  </div>

                  {/* Live balance preview */}
                  <div
                    style={{
                      display: "grid",
                      gridTemplateColumns: "1fr auto",
                      rowGap: "4px",
                      padding: "10px 14px",
                      borderRadius: "10px",
                      background: extra > 0 ? "#fffbeb" : "#f0fdf4",
                      border: `1px solid ${extra > 0 ? "#fde68a" : "#bbf7d0"}`,
                      fontSize: "12.5px",
                      color: "#334155",
                    }}
                  >
                    <span>This deposit</span><b>{formatTk(amount)}</b>
                    <span>Balance due after this deposit</span>
                    <b style={{ color: afterDue > 0 ? "#dc2626" : "#16a34a" }}>{afterDue > 0 ? formatTk(afterDue) : "Fully paid"}</b>
                    {extra > 0 && (
                      <>
                        <span style={{ color: "#b45309" }}>Exceeds due — recorded as advance</span>
                        <b style={{ color: "#b45309" }}>{formatTk(extra)}</b>
                      </>
                    )}
                  </div>

                  <div style={{ display: "flex", justifyContent: "flex-end", gap: "10px", borderTop: "1px solid #e2e8f0", paddingTop: "14px" }}>
                    <button
                      type="button"
                      disabled={isSubmittingPayment}
                      onClick={() => setCollectingCandidate(null)}
                      data-action-ui="neutral" data-action-size="normal"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={isSubmittingPayment || amount <= 0}
                      data-action-ui="primary" data-action-size="normal"
                    >
                      {isSubmittingPayment ? "Saving Payment..." : "💳 Record Payment & Issue Receipt"}
                    </button>
                  </div>
                  {confirmCollect && (
                    <div
                      role="alertdialog"
                      aria-modal="true"
                      aria-label="Confirm payment"
                      style={{ position: "fixed", inset: 0, zIndex: 100000, display: "grid", placeItems: "center", background: "rgba(15,23,42,0.45)", padding: "20px" }}
                      onClick={(e) => { e.stopPropagation(); if (!isSubmittingPayment) setConfirmCollect(false); }}
                    >
                      <div style={{ background: "#fff", borderRadius: "14px", padding: "22px 24px", width: "100%", maxWidth: "400px", boxShadow: "0 20px 40px rgba(0,0,0,.3)" }} onClick={(e) => e.stopPropagation()}>
                        <h4 style={{ margin: "0 0 8px", fontSize: "16px", fontWeight: 700, color: "#0f172a" }}>Confirm payment</h4>
                        {extra > 0 && (
                          <p style={{ margin: "0 0 10px", padding: "8px 10px", borderRadius: "8px", background: "#fffbeb", border: "1px solid #fde68a", color: "#92400e", fontSize: "12.5px", fontWeight: 600 }}>
                            ⚠ Alert: this is {formatTk(extra)} more than the remaining due ({formatTk(due)}). The extra will be recorded as advance.
                          </p>
                        )}
                        <p style={{ margin: 0, fontSize: "13.5px", lineHeight: 1.55, color: "#475569" }}>
                          Record <b style={{ color: "#0f172a" }}>{formatTk(amount)}</b> from <b style={{ color: "#0f172a" }}>{collectingCandidate.fullName}</b> via {directMethod}?
                          {" "}Balance due after this deposit: <b style={{ color: afterDue > 0 ? "#dc2626" : "#16a34a" }}>{afterDue > 0 ? formatTk(afterDue) : "Fully paid"}</b>.
                        </p>
                        <div style={{ display: "flex", justifyContent: "flex-end", gap: "10px", marginTop: "18px" }}>
                          <button type="button" data-action-ui="neutral" data-action-size="normal" disabled={isSubmittingPayment} onClick={() => setConfirmCollect(false)}>
                            Cancel
                          </button>
                          <button
                            type="button"
                            disabled={isSubmittingPayment}
                            onClick={async (e) => { await handleDirectCollectSubmit(e as unknown as React.FormEvent); setConfirmCollect(false); }}
                            data-action-ui="primary" data-action-size="normal"
                          >
                            {isSubmittingPayment ? "Saving..." : "OK"}
                          </button>
                        </div>
                      </div>
                    </div>
                  )}
                </form>
              );
            })()}
          </div>
        </div>
      )}

      {/* 11. PRINTABLE MONEY RECEIPT MODAL */}
      {activeReceipt && (
        <MoneyReceiptModal
          receipt={activeReceipt}
          onClose={() => setActiveReceipt(null)}
        />
      )}
    </div>
  );
}
