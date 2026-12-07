"use client";
import { ledgerTotals, paymentAmounts } from "@/lib/payment-calculations";
import { buildPaymentReceipts } from "@/lib/payment-receipts";

import "./candidate-complete-dossier.css";
import { CandidateCompleteDossier } from "@/components/modules/candidate-complete-dossier";
import { FlightRouteFields } from "@/components/modules/flight-route-fields";
import { confirmAction } from "@/components/ui/confirm-dialog";
import { PassportPhotoDialog } from "@/components/modals/passport-photo-dialog";
import { isPassportPhotoStage } from "@/lib/passport-photo";
import { selectPackageForCategory } from "@/lib/package-selection";
import { PaymentTransactionHistory } from "@/components/modules/payment-transaction-history";
import { WorkflowRecordHistory } from "@/components/modules/workflow-record-history";
import { hydrateStageRecordForm } from "@/components/modules/workflow-record-editor";
import { recordCompleted, recordStatus, stageKeyFor, type StageRecord, type WorkflowHistory } from "@/lib/workflow-history";
import { workflowDocumentCategories } from "@/lib/workflow-document-category";
import { useWorkflowDocumentOCR } from "@/components/modules/use-workflow-document-ocr";
import { usePaymentRequest } from "@/hooks/use-payment-request";
import { useAccess } from "@/hooks/use-access";
import { countryModule } from "@/lib/permission-policy";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft,
  Briefcase,
  Building2,
  Calendar,
  Camera,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  Coins,
  Copy,
  CreditCard,
  DollarSign,
  Download,
  Edit2,
  ExternalLink,
  Eye,
  FileBadge,
  FileCheck,
  FileText,
  Filter,
  Fingerprint,
  Globe,
  GraduationCap,
  History,
  LayoutGrid,
  Loader2,
  Lock,
  Mail,
  MapPin,
  MessageCircle,
  MessageSquare,
  Minus,
  Paperclip,
  Phone,
  Plane,
  Play,
  Plus,
  Printer,
  Receipt,
  RotateCw,
  Save,
  ScanText,
  Search,
  Send,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Tag,
  Upload,
  UploadCloud,
  User,
  UserCheck,
  Users,
  X,
  XCircle,
} from "lucide-react";
import Link from "next/link";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState, useMemo } from "react";
import { toast } from "sonner";
import { CandidateProfileImageField } from "@/components/modules/candidate-profile-image-field";
import { MoneyReceiptModal, type ReceiptData, cleanPaymentType } from "@/components/modals/money-receipt-modal";
import { renameUpload } from "@/lib/upload-name";
import { DocumentViewerModal, type DocumentViewerData } from "@/components/modals/document-viewer-modal";
import { TransferHistoryModal } from "@/components/modules/transfer-history-modal";
import {
  MASTER_STAGES,
  getStageIcon,
  getDefaultStagesForCountry,
  getCountryFlagEmoji,
} from "@/lib/country-pipeline";
import { parseStageDescription } from "@/components/modules/country-pipeline-detail";
import { PAYMENT_METHODS } from "@/lib/payment-methods";

export type ProcessingFileData = {
  stageHistory?: WorkflowHistory;
  id: string;
  fileNo: string;
  country: string;
  currentStage: string;
  status: string;
  profession?: string;
  company?: string;
  demand?: string;
  openedAt?: string;
  deadline?: string;
  office?: { id: string; name: string; code?: string; city?: string };
  companyRecord?: { id: string; name: string };
  demandRecord?: { id: string; demandNo?: string; title?: string };
  candidate: {
    id: string;
    candidateNo: string;
    registrationNo?: string;
    fullName: string;
    phone: string;
    email?: string;
    district?: string;
    address?: string;
    dob?: string;
    gender?: string;
    maritalStatus?: string;
    education?: string;
    experience?: string;
    profession?: string;
    preferredCountry?: string;
    passportNo?: string;
    nationalId?: string;
    source?: string;
    agentName?: string;
    photo?: string | null;
    office?: { id: string; name: string } | string;
    status?: string;
    createdAt?: string;
    updatedAt?: string;
    phones?: Array<{ id: string; phone: string; label?: string; isPrimary: boolean }>;
    educations?: Array<{ id: string; level: string; institution?: string; subject?: string; passingYear?: number; result?: string }>;
    experiences?: Array<{ id: string; employer?: string; role: string; country?: string; years?: number; skills?: unknown }>;
    calls?: Array<{
      id: string;
      leadNo: string;
      fullName: string;
      phone: string;
      country?: string;
      workCategory?: string;
      source?: string;
      alternatePhones?: string[];
      notes?: unknown;
      updatedAt?: string;
      purpose?: string;
      priority: number;
      status: string;
      assignedTo?: { id: string; name: string; phone?: string };
      createdAt: string;
      followUps?: Array<{ id: string; dueAt: string; purpose: string; status: string; note?: string }>;
      callRecords?: Array<{ id: string; startedAt: string; durationSec?: number; outcome: string; note?: string }>;
    }>;
  };
  assignedTo?: { id: string; name: string; phone?: string };
  passport?: {
    id?: string;
    passportNumber: string;
    passportType?: string;
    expiryDate: string;
    issueDate: string;
    issuePlace?: string;
    issuingAuthority?: string;
    nationality?: string;
    verificationStatus: string;
    passportStatus?: string;
    givenName?: string;
    surname?: string;
    fullName?: string;
    fatherName?: string;
    motherName?: string;
    placeOfBirth?: string;
    nid?: string;
    address?: string;
    dob?: string;
    age?: string;
    gender?: string;
    scanUrl?: string;
    backScanUrl?: string;
    remarks?: string;
    verifiedBy?: string;
    verifiedAt?: string;
    documentId?: string;
  };
  medical?: Array<{
    id: string;
    center?: string;
    centerName?: string;
    result: string;
    testDate?: string;
    expiryDate?: string;
    metadata?: Record<string, unknown>;
    remarks?: string;
  }>;
  mofa?: Array<{
    id: string;
    mofaNumber: string;
    status: string;
    submitDate?: string;
    doneDate?: string;
    issuedAt?: string;
    metadata?: Record<string, unknown>;
  }>;
  visas?: Array<{
    id: string;
    visaNumber: string;
    status: string;
    issueDate?: string;
    expiryDate?: string;
    metadata?: Record<string, unknown>;
  }>;
  payments?: Array<{
    id: string;
    type: string;
    amount: number;
    currency?: string;
    status: string;
    referenceNo?: string;
    reference?: string;
    method?: string;
    collector?: string;
    collectedAt?: string;
    createdAt: string;
    refunds?: Array<{ id: string; amount: number; status: string; reason: string; requestedAt: string; transactionRef?: string }>;
  }>;
  flights?: Array<{
    ticketNo?: string;
    ticketNumber?: string;
    baggage?: string;
    flown?: boolean;
    flight?: {
      id?: string;
      airline: string;
      flightNumber?: string;
      flightNo?: string;
      departureDate?: string;
      departureAt?: string;
      arrivalAt?: string;
      departureAirport?: string;
      destination?: string;
      status: string;
      pnr?: string;
    };
  }>;
  police?: Array<{
    id: string;
    applicationNumber?: string;
    applicationDate?: string;
    issueDate?: string;
    expiryDate?: string;
    result?: string;
    status?: string;
    certificateKey?: string;
  }>;
  takamul?: Array<{
    id: string;
    registrationNumber?: string;
    certificateNumber?: string;
    examDate?: string;
    presentDate?: string;
    expiryDate?: string;
    centerDistrict?: string;
    takamulProfession?: string;
    occupation?: string;
    visaProfession?: string;
    status: string;
    reportStatus: string;
    doneBy?: string;
    remarks?: string;
  }>;
  manpower?: Array<{
    id: string;
    reference?: string;
    status?: string;
    company?: string;
    profession?: string;
    submittedAt?: string;
    approvedAt?: string;
    requirements?: Record<string, unknown>;
  }>;
  holds?: Array<{
    id: string;
    type?: string;
    reason: string;
    note?: string;
    status: string;
    actionDate?: string;
    expectedRelease?: string;
    createdAt: string;
    financialImpact?: number;
  }>;
  statusHistory?: Array<{
    id: string;
    previousStage?: string;
    newStage?: string;
    previousStatus?: string;
    newStatus?: string;
    fromStatus?: string;
    toStatus?: string;
    reason?: string;
    createdAt: string;
  }>;
  embassyBatchItems?: Array<{
    id: string;
    batchId: string;
    status: string;
    visaNumber?: string;
    stampedDate?: string;
    returnDate?: string;
    remarks?: string;
    createdAt?: string;
    batch?: {
      id?: string;
      batchNo: string;
      centerName: string;
      country?: string;
      submissionDate?: string;
      tokenNumber?: string;
      remarks?: string;
    };
  }>;
  documents?: Array<{
    id: string;
    type: string;
    title?: string;
    fileName?: string;
    fileUrl?: string;
    url?: string;
    downloadUrl?: string;
    sizeFormatted?: string;
    createdAt: string;
  }>;
  attachedFiles?: Record<string, { url: string; fileName: string; size: string; documentId?: string }>;
  agent?: string;
  agentRecord?: { id: string; name: string; code: string; phone?: string; district?: string } | null;
  biometrics?: Array<{
    id?: string;
    status?: string;
    fingerDate?: string;
    appointmentDate?: string;
    presentDate?: string;
    evidenceKey?: string;
    completedAt?: string;
  }>;
  workflowEvents?: Array<{
    id: string;
    stage: string;
    status: string;
    data?: {
      title?: string;
      description?: string;
      price?: number;
      fileName?: string;
      fileSize?: string;
      fileData?: string;
      authorRole?: string;
      createdAt?: string;
      requestedDiscount?: number;
      reason?: string;
      currentPackage?: number;
      currentDiscount?: number;
      requestedById?: string;
      requestedByName?: string;
      requestedAt?: string;
      decision?: string;
      approvedDiscount?: number;
      adminNote?: string;
      reviewedBy?: string;
      reviewedAt?: string;
      [key: string]: any;
    };
    completedBy?: string;
    createdAt: string;
  }>;
  contractPackage?: number;
  grossPackage?: number;
  discount?: number;
  packageTitle?: string;
  packageCost?: number;
  dueAmount?: number;
  advanceAmount?: number;
  demandQuotaRate?: number;
  activeTransfer?: {
    id: string;
    fileId: string | null;
    fileNo: string | null;
    candidateId: string;
    candidateNo: string | null;
    candidateName: string | null;
    senderId: string;
    senderName: string;
    recipientId: string | null;
    recipientName: string | null;
    isPool: boolean;
    status: string;
    reason: string | null;
    createdAt: string;
  } | null;
  transferHistory?: any[];
};

const saudiStages = [
  { id: "Passport Entry", stepNo: 1, label: "Passport", subtitle: "Entry & Expiry", description: "", fields: [], isCustom: false, code: "PASSPORT", icon: FileText },
  { id: "Medical", stepNo: 2, label: "Medical", subtitle: "Fit Result & Bio", description: "", fields: [], isCustom: false, code: "MEDICAL", icon: ShieldCheck },
  { id: "Police Clearance", stepNo: 3, label: "Police PCC", subtitle: "Clearance Cert", description: "", fields: [], isCustom: false, code: "PCC", icon: ShieldCheck },
  { id: "Payment", stepNo: 4, label: "Payment", subtitle: "Deposits & Fee", description: "", fields: [], isCustom: false, code: "PAYMENT", icon: CreditCard },
  { id: "Takamul", stepNo: 5, label: "Takamul", subtitle: "SVP Skill Test", description: "", fields: [], isCustom: false, code: "TAKAMUL", icon: GraduationCap },
  { id: "Mofa", stepNo: 6, label: "Visa / MOFA", subtitle: "Embassy Stamp", description: "", fields: [], isCustom: false, code: "MOFA", icon: Globe },
  { id: "Manpower", stepNo: 7, label: "Manpower", subtitle: "BMET Smart Card", description: "", fields: [], isCustom: false, code: "MANPOWER", icon: FileCheck },
  { id: "Flight", stepNo: 8, label: "Flight", subtitle: "Ticket & Depart", description: "", fields: [], isCustom: false, code: "FLIGHT", icon: Plane },
];

const dubaiStages = [
  { id: "Passport Entry", stepNo: 1, label: "Passport", subtitle: "Entry & Expiry", description: "", fields: [], isCustom: false, code: "PASSPORT", icon: FileText },
  { id: "Medical", stepNo: 2, label: "Medical", subtitle: "Fitness & Bio", description: "", fields: [], isCustom: false, code: "MEDICAL", icon: ShieldCheck },
  { id: "Payment", stepNo: 3, label: "Payment", subtitle: "Deposits & Fee", description: "", fields: [], isCustom: false, code: "PAYMENT", icon: CreditCard },
  { id: "Approval Application", stepNo: 4, label: "Labor Approval", subtitle: "Offer & MOHRE", description: "", fields: [], isCustom: false, code: "APPROVAL", icon: FileCheck },
  { id: "E-Visa Stamping", stepNo: 5, label: "E-Visa / Permit", subtitle: "Dubai Entry Visa", description: "", fields: [], isCustom: false, code: "VISA_STAMPING", icon: Globe },
  { id: "Manpower", stepNo: 6, label: "Manpower", subtitle: "BMET Clearance", description: "", fields: [], isCustom: false, code: "MANPOWER", icon: FileCheck },
  { id: "Flight", stepNo: 7, label: "Flight", subtitle: "Ready & Depart", description: "", fields: [], isCustom: false, code: "FLIGHT", icon: Plane },
];

const otherStages = [
  { id: "Passport Entry", stepNo: 1, label: "Passport", subtitle: "Entry & Expiry", description: "", fields: [], isCustom: false, code: "PASSPORT", icon: FileText },
  { id: "Medical", stepNo: 2, label: "Medical", subtitle: "Fitness & Bio", description: "", fields: [], isCustom: false, code: "MEDICAL", icon: ShieldCheck },
  { id: "Police Clearance", stepNo: 3, label: "Police PCC", subtitle: "Clearance Cert", description: "", fields: [], isCustom: false, code: "PCC", icon: ShieldCheck },
  { id: "Payment", stepNo: 4, label: "Payment", subtitle: "Deposits & Fee", description: "", fields: [], isCustom: false, code: "PAYMENT", icon: CreditCard },
  { id: "E-Visa Stamping", stepNo: 5, label: "Visa Stamping", subtitle: "Embassy Stamp", description: "", fields: [], isCustom: false, code: "VISA_STAMPING", icon: Globe },
  { id: "Manpower", stepNo: 6, label: "Manpower", subtitle: "BMET Clearance", description: "", fields: [], isCustom: false, code: "MANPOWER", icon: FileCheck },
  { id: "Flight", stepNo: 7, label: "Flight", subtitle: "Ticket & Depart", description: "", fields: [], isCustom: false, code: "FLIGHT", icon: Plane },
];

function FileUploadField({
  label,
  category,
  attachedFile,
  onFileSelect,
  onPreview,
  onRemove,
  fileId,
  canScan,
  onScanBusy,
  passportPhoto = false,
}: {
  passportPhoto?: boolean;
  label: string;
  category: string;
  attachedFile?: { url: string; fileName: string; size: string };
  onFileSelect: (file: File) => void | Promise<void>;
  fileId: string;
  canScan: boolean;
  onScanBusy: (busy: boolean) => void;
  onPreview: () => void;
  onRemove: () => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const selectedFile = useRef<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const [pendingPhoto, setPendingPhoto] = useState<File | null>(null);
  useEffect(() => () => onScanBusy(false), [onScanBusy]);
  const { scan, scanning, notice } = useWorkflowDocumentOCR(fileId, onScanBusy);
  const selectFile = async (file: File) => {
    if (!canScan || scanning || uploading) return;
    if (!["image/jpeg", "image/png", "image/webp", "application/pdf"].includes(file.type) || file.size > 10 * 1024 * 1024 || !file.size) {
      toast.error("Choose a JPG, PNG, WebP, or PDF document up to 10MB.");
      return;
    }
    if (passportPhoto) {
      if (!file.type.startsWith("image/")) { toast.error("Choose a JPG, PNG or WebP photo."); return; }
      setPendingPhoto(file);
      onScanBusy(true);
      return;
    }
    await attachFile(file);
  };
  const attachFile = async (file: File) => {
    const form = inputRef.current?.form || null;
    setUploading(true); onScanBusy(true);
    try {
      await onFileSelect(file);
      selectedFile.current = file;
      if (!passportPhoto && form?.isConnected) await scan(file, form);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Document upload failed. Please retry.");
    } finally { setUploading(false); onScanBusy(false); }
  };

  return (
    <div className="file-upload-field">
      {pendingPhoto && <PassportPhotoDialog file={pendingPhoto}
        onCancel={() => { setPendingPhoto(null); onScanBusy(false); }}
        onConfirm={async photo => { setPendingPhoto(null); await attachFile(photo); }} /> }
      <div className="file-upload-header">
        <span className="file-upload-label">
          <Paperclip size={14} className="text-indigo-600" /> {label}
        </span>
        <span className="file-upload-hint">{passportPhoto ? "JPG, PNG, WebP (Max 10MB)" : "PDF, JPG, PNG, WebP (Max 10MB)"}</span>
      </div>

      {attachedFile ? (
        <div className="file-attached-card">
          <div className="file-info-col">
            <div className="file-icon-badge">
              <FileText size={18} className="text-emerald-600" />
            </div>
            <div className="file-meta">
              <strong className="file-name">{attachedFile.fileName}</strong>
              <small className="file-size">
                {attachedFile.size} · <span className="text-emerald-600 font-bold">✓ Physical Scan Attached</span>
              </small>
            </div>
          </div>
          <div className="file-actions-row">
            {!passportPhoto && <button data-action-ui="primary" data-action-size="compact" type="button" disabled={scanning || !canScan} onClick={async () => {
              setUploading(true); onScanBusy(true);
              try {
                let file = selectedFile.current;
                if (!file) {
                  const response = await fetch(attachedFile.url);
                  if (!response.ok) throw new Error("Could not load document. Please upload it again.");
                  const blob = await response.blob();
                  file = new File([blob], attachedFile.fileName, { type: blob.type });
                }
                await scan(file, inputRef.current?.form || null);
              } catch { toast.error("Could not scan document. Please upload it again."); }
              finally { setUploading(false); onScanBusy(false); }
            }}>
              {scanning ? <Loader2 size={14} className="animate-spin" /> : <ScanText size={14} />} {scanning ? "Scanning..." : "OCR Auto-fill"}
            </button>}
            <button data-action-ui="secondary" data-action-size="compact" type="button" className="btn-file-view" onClick={onPreview}>
              <Eye size={14} /> View File
            </button>
            <button data-action-ui="secondary" data-action-size="compact" type="button" className="btn-file-change" disabled={scanning || !canScan} onClick={() => inputRef.current?.click()}>
              Replace
            </button>
            <button data-action-ui="danger" data-action-size="icon" type="button" className="btn-file-remove" disabled={scanning || !canScan} onClick={onRemove} title="Remove File">
              <X size={14} />
            </button>
          </div>
        </div>
      ) : (
        <div className="file-dropzone-empty" role="button" tabIndex={canScan ? 0 : -1}
          aria-disabled={!canScan || scanning}
          onKeyDown={(e) => { if (canScan && !scanning && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); inputRef.current?.click(); } }}
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => { e.preventDefault(); const dropped = e.dataTransfer.files[0]; if (dropped) void selectFile(dropped); }}
          onClick={() => { if (canScan && !scanning) inputRef.current?.click(); }}>
          <div className="dropzone-content">
            <div className="dropzone-icon">
              <UploadCloud size={20} className="text-indigo-500" />
            </div>
            <div className="dropzone-text">
              <strong>{passportPhoto ? "Click to upload or drag & drop photo" : "Click to upload or drag & drop document scan"}</strong>
              <span>{passportPhoto ? "Choose whether to keep the original or make it passport size" : "Upload a document to automatically fill this stage’s form"}</span>
            </div>
            <span data-action-ui="secondary" data-action-size="normal" className="btn-browse-file">Browse File</span>
          </div>
        </div>
      )}

      <p role="status" aria-live="polite" style={{ margin: "10px 0", fontSize: "13px", color: "var(--muted)" }}>
        {uploading && !scanning ? "Uploading document..." : scanning ? "Scanning document and extracting form details..." : passportPhoto ? "Choose a photo, then save this stage to store it." : notice || "OCR fills matching fields. Review extracted details before saving."}
      </p>
      <input
        ref={inputRef}
        type="file"
        accept={passportPhoto ? "image/jpeg,image/png,image/webp" : "image/jpeg,image/png,image/webp,application/pdf"}
        disabled={scanning || !canScan}
        style={{ display: "none" }}
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void selectFile(f);
          e.target.value = "";
        }}
      />
    </div>
  );
}

// wa.me needs international digits only; Bangladeshi local numbers (01XXXXXXXXX) get the 880 country code.
function whatsappDigits(phone: string): string {
  const digits = phone.replace(/\D/g, "");
  return /^01\d{9}$/.test(digits) ? `88${digits}` : digits;
}

// Whole years between an ISO date (YYYY-MM-DD) and today, by calendar comparison.
function ageFromISODate(dateStr: string): number {
  const [y, m, d] = dateStr.slice(0, 10).split("-").map(Number);
  const now = new Date();
  let age = now.getFullYear() - y;
  if (now.getMonth() + 1 < m || (now.getMonth() + 1 === m && now.getDate() < d)) age -= 1;
  return age;
}

function isValidISODate(dateStr?: string | null): boolean {
  if (!dateStr || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return false;
  const [yStr, mStr, dStr] = dateStr.split("-");
  const y = parseInt(yStr, 10);
  const m = parseInt(mStr, 10);
  const d = parseInt(dStr, 10);
  if (y < 1920 || y > 2100 || m < 1 || m > 12 || d < 1 || d > 31) return false;
  const dt = new Date(y, m - 1, d);
  return dt.getFullYear() === y && dt.getMonth() === m - 1 && dt.getDate() === d;
}

type BiometricStageCardProps = {
  currentCustomStage: any;
  stagesCount: number;
  file: any;
  savedCustomData: Record<string, any>;
  latestCustomEvent: any;
  selectedStageRecord: any;
  newStageRecord: boolean;
  onNewRecord: () => void;
  attachedFile: any;
  canEditFile: boolean;
  workflowOCRBusy: boolean;
  setWorkflowOCRBusy: (b: boolean) => void;
  onFileSelect: (f: File) => Promise<any>;
  onPreview: () => void;
  onRemove: () => Promise<any>;
  handleStageUpdate: (action: string, payload: any) => Promise<any>;
  saving: boolean;
};

function BiometricStageCard({
  currentCustomStage,
  stagesCount,
  file,
  savedCustomData,
  latestCustomEvent,
  selectedStageRecord,
  newStageRecord,
  onNewRecord,
  attachedFile,
  canEditFile,
  workflowOCRBusy,
  setWorkflowOCRBusy,
  onFileSelect,
  onPreview,
  onRemove,
  handleStageUpdate,
  saving,
}: BiometricStageCardProps) {
  const rawDoneVal = selectedStageRecord?.data?.biometricDone ?? savedCustomData["biometricDone"] ?? savedCustomData["verificationStatus"] ?? latestCustomEvent?.status;
  const initialDone = typeof rawDoneVal === "string" && /yes|done|completed|verified/i.test(rawDoneVal)
    ? "yes"
    : typeof rawDoneVal === "string" && /no|pending|failed|incomplete|hold/i.test(rawDoneVal)
      ? "no"
      : "no";

  const [biometricDone, setBiometricDone] = useState<"yes" | "no">(initialDone);
  const [showRemarks, setShowRemarks] = useState(Boolean(selectedStageRecord?.data?.remarks || savedCustomData["remarks"]));
  const [remarks, setRemarks] = useState(String(selectedStageRecord?.data?.remarks || savedCustomData["remarks"] || ""));

  useEffect(() => {
    setBiometricDone(initialDone);
    setRemarks(String(selectedStageRecord?.data?.remarks || savedCustomData["remarks"] || ""));
    setShowRemarks(Boolean(selectedStageRecord?.data?.remarks || savedCustomData["remarks"]));
  }, [selectedStageRecord?.id, newStageRecord, initialDone, savedCustomData]);

  const doSave = async (chosen: "yes" | "no") => {
    const isCompleted = chosen === "yes";
    const statusText = isCompleted ? "Completed / Verified" : "Pending";

    const formDataObj: Record<string, any> = {
      biometricDone: isCompleted ? "Yes" : "No",
      status: isCompleted ? "Done" : "Pending",
      verificationStatus: statusText,
    };
    if (remarks.trim()) {
      formDataObj["remarks"] = remarks.trim();
    }

    await handleStageUpdate("update-custom-stage", {
      stageCode: currentCustomStage.code,
      stageName: currentCustomStage.label,
      verificationStatus: statusText,
      formData: formDataObj,
    });
  };

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    await doSave(biometricDone);
  };

  const IconC = currentCustomStage.icon || Fingerprint || FileText;

  return (
    <div className="stage-card">
      {/* Header */}
      <div className="stage-card-header" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "12px" }}>
        <div style={{ display: "flex", alignItems: "center", gap: "14px", minWidth: 0, flex: "1 1 auto" }}>
          <div
            style={{
              width: "44px",
              height: "44px",
              borderRadius: "12px",
              background: "linear-gradient(135deg, #f0edff 0%, #e0e7ff 100%)",
              color: "#7258e8",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              border: "1px solid #dcd5fb",
              boxShadow: "0 2px 8px rgba(114, 88, 232, 0.12)",
              flexShrink: 0,
            }}
          >
            <IconC size={22} />
          </div>
          <div style={{ minWidth: 0 }}>
            <div style={{ display: "flex", alignItems: "center", gap: "8px", marginBottom: "3px" }}>
              <h2 style={{ margin: 0, fontSize: "18px", fontWeight: 800, color: "#0f172a" }}>
                {currentCustomStage.stepNo}. {currentCustomStage.label}
              </h2>
              <span
                style={{
                  fontSize: "11px",
                  fontWeight: 800,
                  background: "#f0edff",
                  color: "#7258e8",
                  padding: "2px 8px",
                  borderRadius: "6px",
                  border: "1px solid #dcd5fb",
                }}
              >
                Custom Stage
              </span>
            </div>
            <p style={{ margin: 0, fontSize: "12px", color: "#64748b", fontWeight: 500 }}>
              {currentCustomStage.subtitle || "Tasheer / VFS Global Biometrics"}
            </p>
          </div>
        </div>

        <div className="stage-card-header-actions" style={{ display: "flex", alignItems: "center", gap: "12px", flexShrink: 0, flexWrap: "nowrap", marginLeft: "auto", justifyContent: "flex-end" }}>
          <button
            data-action-ui="primary"
            data-action-size="normal"
            type="button"
            className="header-new-record-btn"
            onClick={onNewRecord}
          >
            + New Record
          </button>
          <span
            style={{
              fontSize: "12px",
              fontWeight: 700,
              color: "#991b1b",
              background: "#fee2e2",
              padding: "6px 12px",
              borderRadius: "20px",
              display: "flex",
              alignItems: "center",
              gap: "4px",
            }}
          >
            📌 Step #{currentCustomStage.stepNo} of {stagesCount}
          </span>
        </div>
      </div>

      {/* Guidance Banner */}
      <div className="stage-guidance-banner">
        <Sparkles size={16} className="text-indigo-600 shrink-0" />
        <span><b>Stage Information:</b> {currentCustomStage.description || "Biometric appointment & fingerprint check."}</span>
      </div>

      <form onSubmit={handleSubmit} style={{ display: "flex", flexDirection: "column", gap: "16px" }}>
        {/* Fingerprint Biometric Verification (Yes / No options with instant save) */}
        <div className="medical-checklist-wrapper full" style={{ margin: 0, width: "100%" }}>
          <span className="medical-checklist-title">Fingerprint Biometric Verification</span>
          <div className="medical-checklist-grid" style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))", gap: "12px", width: "100%" }}>
            
            {/* Option 1: Yes */}
            <div
              role="button"
              tabIndex={0}
              onClick={() => setBiometricDone("yes")}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  setBiometricDone("yes");
                }
              }}
              className={`checkbox-card medical-checkbox-card ${biometricDone === "yes" ? "selected" : ""}`}
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                height: "46px",
                padding: "0 14px",
                cursor: "pointer",
                borderRadius: "8px",
                border: biometricDone === "yes" ? "2px solid #007aff" : "1px solid #d1d5db",
                background: biometricDone === "yes" ? "#f0f7ff" : "#ffffff",
                transition: "all 0.15s ease",
                userSelect: "none",
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                <div
                  style={{
                    width: "18px",
                    height: "18px",
                    borderRadius: "4px",
                    border: biometricDone === "yes" ? "none" : "2px solid #94a3b8",
                    backgroundColor: biometricDone === "yes" ? "#007aff" : "#ffffff",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    color: "#ffffff",
                    fontSize: "12px",
                    fontWeight: 800,
                    flexShrink: 0,
                    transition: "all 0.15s ease",
                  }}
                >
                  {biometricDone === "yes" ? "✓" : null}
                </div>
                <span className="medical-checkbox-text" style={{ fontWeight: 700, color: biometricDone === "yes" ? "#0f172a" : "#334155" }}>
                  🖐️ Fingerprint Biometric: Yes
                </span>
              </div>
              <span
                style={{
                  fontSize: "11px",
                  fontWeight: 700,
                  padding: "2px 8px",
                  borderRadius: "6px",
                  background: biometricDone === "yes" ? "#e5f8eb" : "#f1f5f9",
                  color: biometricDone === "yes" ? "#16a34a" : "#64748b",
                }}
              >
                {biometricDone === "yes" ? "✓ Done" : "Select"}
              </span>
            </div>

            {/* Option 2: No */}
            <div
              role="button"
              tabIndex={0}
              onClick={() => setBiometricDone("no")}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  setBiometricDone("no");
                }
              }}
              className={`checkbox-card medical-checkbox-card ${biometricDone === "no" ? "selected" : ""}`}
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                height: "46px",
                padding: "0 14px",
                cursor: "pointer",
                borderRadius: "8px",
                border: biometricDone === "no" ? "2px solid #ef4444" : "1px solid #d1d5db",
                background: biometricDone === "no" ? "#fef2f2" : "#ffffff",
                transition: "all 0.15s ease",
                userSelect: "none",
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                <div
                  style={{
                    width: "18px",
                    height: "18px",
                    borderRadius: "4px",
                    border: biometricDone === "no" ? "none" : "2px solid #94a3b8",
                    backgroundColor: biometricDone === "no" ? "#ef4444" : "#ffffff",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    color: "#ffffff",
                    fontSize: "12px",
                    fontWeight: 800,
                    flexShrink: 0,
                    transition: "all 0.15s ease",
                  }}
                >
                  {biometricDone === "no" ? "✓" : null}
                </div>
                <span className="medical-checkbox-text" style={{ fontWeight: 700, color: biometricDone === "no" ? "#0f172a" : "#334155" }}>
                  ⏳ Fingerprint Biometric: No
                </span>
              </div>
              <span
                style={{
                  fontSize: "11px",
                  fontWeight: 700,
                  padding: "2px 8px",
                  borderRadius: "6px",
                  background: biometricDone === "no" ? "#fee2e2" : "#f1f5f9",
                  color: biometricDone === "no" ? "#dc2626" : "#64748b",
                }}
              >
                {biometricDone === "no" ? "✕ Pending" : "Select"}
              </span>
            </div>

          </div>
        </div>

        {/* OCR Upload Field (Always visible & Optional) */}
        <div style={{ animation: "fadeIn 0.2s ease" }}>
          <FileUploadField
            fileId={file.id}
            canScan={canEditFile && !workflowOCRBusy}
            onScanBusy={setWorkflowOCRBusy}
            label="Upload Biometric document for OCR (Optional)"
            category={`custom_${currentCustomStage.code}_scan`}
            attachedFile={attachedFile}
            onFileSelect={onFileSelect}
            onPreview={onPreview}
            onRemove={onRemove}
          />
        </div>

        {/* Optional remarks note */}
        <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
          {!showRemarks && !remarks ? (
            <div>
              <button
                type="button"
                onClick={() => setShowRemarks(true)}
                style={{
                  background: "none",
                  border: "none",
                  color: "#6366f1",
                  fontSize: "12px",
                  cursor: "pointer",
                  padding: 0,
                  fontWeight: 600,
                  textDecoration: "underline",
                }}
              >
                + Add optional remarks / notes
              </button>
            </div>
          ) : (
            <div>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "4px" }}>
                <label style={{ fontSize: "12px", fontWeight: 700, color: "#334155" }}>
                  Status / Milestone Remarks (Optional)
                </label>
                <button
                  type="button"
                  onClick={() => setShowRemarks(false)}
                  style={{
                    background: "none",
                    border: "none",
                    color: "#94a3b8",
                    fontSize: "11px",
                    cursor: "pointer",
                    padding: 0,
                  }}
                >
                  Hide
                </button>
              </div>
              <textarea
                rows={2}
                name="remarks"
                value={remarks}
                onChange={(e) => setRemarks(e.target.value)}
                placeholder="Enter stage processing notes, reference numbers, or verification status..."
                style={{ width: "100%", padding: "10px 14px", borderRadius: "8px", border: "1px solid var(--line)", background: "#ffffff", fontSize: "13px" }}
              />
            </div>
          )}
        </div>

        {/* Action Buttons */}
        <div className="form-actions" style={{ margin: 0, paddingTop: "14px", borderTop: "1px solid #f1f5f9", display: "flex", justifyContent: "flex-end", gap: "10px" }}>
          <button
            data-action-ui="primary"
            data-action-size="normal"
            type="submit"
            disabled={saving || workflowOCRBusy}
            className="primary-action-btn"
            style={{
              background: "linear-gradient(135deg, #7258e8 0%, #5e43e2 100%)",
              display: "inline-flex",
              alignItems: "center",
              gap: "8px",
              padding: "0 20px",
              height: "42px",
              borderRadius: "10px",
              fontWeight: 700,
              fontSize: "13px",
              boxShadow: "0 4px 14px rgba(114, 88, 232, 0.25)",
            }}
          >
            <Save size={15} /> {saving ? "Saving..." : newStageRecord ? "Save New Biometric Record" : "Save Biometric Details"}
          </button>
        </div>
      </form>
    </div>
  );
}


// ---- Workflow stage form validation -------------------------------------
const textOf = (v: unknown) => (v === null || v === undefined ? "" : String(v).trim());
const dateOf = (v: unknown) => {
  const t = textOf(v);
  if (!t) return null;
  const d = new Date(t);
  return Number.isNaN(d.getTime()) ? undefined : d; // undefined = not a real date
};

/** Returns a list of human-readable problems; empty list means the stage form is valid. */
function validateStagePayload(action: string, payload: Record<string, unknown>): string[] {
  const errors: string[] = [];
  const endOfToday = new Date(); endOfToday.setHours(23, 59, 59, 999);
  const required = (key: string, label: string) => { if (!textOf(payload[key])) errors.push(`${label} is required.`); };
  const date = (key: string, label: string, opts: { notFuture?: boolean } = {}) => {
    const d = dateOf(payload[key]);
    if (d === undefined) errors.push(`${label} is not a valid date.`);
    else if (d && opts.notFuture && d > endOfToday) errors.push(`${label} cannot be in the future.`);
    return d;
  };
  const after = (startKey: string, endKey: string, startLabel: string, endLabel: string, allowSame = false) => {
    const a = dateOf(payload[startKey]), b = dateOf(payload[endKey]);
    if (a && b && (allowSame ? b < a : b <= a)) errors.push(`${endLabel} must be ${allowSame ? "on or " : ""}after ${startLabel}.`);
  };
  const pattern = (key: string, label: string, re: RegExp, hint: string) => {
    const v = textOf(payload[key]);
    if (v && !re.test(v)) errors.push(`${label} ${hint}.`);
  };

  switch (action) {
    case "update-passport": {
      required("passportNumber", "Passport number");
      pattern("passportNumber", "Passport number", /^[A-Za-z0-9]{6,9}$/, "must be 6–9 letters/digits with no spaces");
      date("issueDate", "Passport issue date", { notFuture: true });
      date("expiryDate", "Passport expiry date");
      after("issueDate", "expiryDate", "issue date", "Expiry date");
      date("dob", "Date of birth", { notFuture: true });
      pattern("nid", "National ID", /^(\d{10}|\d{13}|\d{17})$/, "must be 10, 13 or 17 digits");
      const age = textOf(payload.ageVal ?? payload.age);
      if (age && (!/^\d+$/.test(age) || Number(age) < 14 || Number(age) > 70)) errors.push("Age must be between 14 and 70.");
      break;
    }
    case "update-medical":
      required("centerName", "Medical center");
      required("result", "Medical result");
      date("reportDate", "Report date", { notFuture: true });
      date("testDate", "Test date", { notFuture: true });
      date("expiryDate", "Medical expiry date");
      after("testDate", "expiryDate", "test date", "Expiry date");
      break;
    case "update-fit-card":
      required("fitCardNumber", "Fit card number");
      date("fitCardUpdate", "Fit card issue date", { notFuture: true });
      date("expiryDate", "Fit card expiry date");
      after("fitCardUpdate", "expiryDate", "issue date", "Expiry date");
      break;
    case "update-police":
      required("applicationNumber", "Application number");
      date("issueDate", "Issue date", { notFuture: true });
      break;
    case "record-payment": {
      required("type", "Payment title");
      const amount = Number(payload.amount);
      if (!Number.isFinite(amount) || amount <= 0) errors.push("Deposit amount must be greater than 0.");
      else if (amount > 100000000) errors.push("Deposit amount looks too large — please check it.");
      break;
    }
    case "update-takamul":
      required("registrationNumber", "Registration number");
      date("examDate", "Exam date", { notFuture: true });
      date("expiryDate", "Expiry date");
      after("examDate", "expiryDate", "exam date", "Expiry date");
      break;
    case "update-mofa":
      required("mofaNumber", "MOFA number");
      date("issueDate", "MOFA issue date", { notFuture: true });
      break;
    case "update-approval":
      required("applicationNo", "Application number");
      break;
    case "update-evisa":
      required("visaNumber", "Visa number");
      date("issueDate", "Visa issue date", { notFuture: true });
      date("expiryDate", "Visa expiry date");
      after("issueDate", "expiryDate", "issue date", "Expiry date");
      break;
    case "update-manpower":
      required("reference", "Manpower reference / smart card no");
      break;
    case "book-flight":
      required("airline", "Airline");
      required("flightNumber", "Flight number");
      required("departureDate", "Departure date");
      date("departureDate", "Departure date");
      date("arrivalDate", "Arrival date");
      after("departureDate", "arrivalDate", "departure", "Arrival", true);
      pattern("pnr", "PNR", /^[A-Za-z0-9]{5,8}$/, "must be 5–8 letters/digits");
      break;
    default:
      break;
  }
  return errors;
}

export function FileProcessingWorkspace({
  fileId,
  initialData,
}: {
  fileId?: string;
  initialData?: ProcessingFileData;
} = {}) {
  const { allows, isSuperAdmin, isAccountant, isProcessingManager, isFrontDesk, userId } = useAccess();
  const paymentRequest = usePaymentRequest();
  const queryClient = useQueryClient();
  const params = useParams();
  const id = fileId || (params?.id as string);
  const router = useRouter();
  const searchParams = useSearchParams();
  const stageParam = searchParams.get("stage") || searchParams.get("step") || searchParams.get("tab");

  // Navigation & View Modes (Default to interactive "pipeline" for operations, but default to "dossier" for Accounts & Cashier)
  const viewParam = searchParams.get("view");
  const [mainView, setMainView] = useState<"dossier" | "pipeline" | "ledger" | "timeline">(
    isAccountant
      ? (viewParam === "ledger" ? "ledger" : viewParam === "timeline" ? "timeline" : "dossier")
      : (viewParam === "dossier" || viewParam === "ledger" || viewParam === "timeline" ? viewParam : "pipeline")
  );

  // Accounts & Cashier should never be on "pipeline" view
  useEffect(() => {
    if (isAccountant && mainView === "pipeline") {
      setMainView(viewParam === "ledger" ? "ledger" : "dossier");
    }
  }, [isAccountant, mainView, viewParam]);

  const [recordEditor, setRecordEditor] = useState<{ stageKey: string; recordId?: string; isNew?: boolean; nonce?: number } | null>(null);
  const stageFormRef = useRef<HTMLDivElement>(null);
  const [draftDocumentIds, setDraftDocumentIds] = useState<string[]>([]);
  // Files chosen in the current form. They stay in the browser and are uploaded together with the record when Save is clicked.
  const pendingUploadsRef = useRef<Record<string, { file: File; docType: string }>>({});
  // Object URLs created for local previews, keyed by slot, so replaced/unmounted ones are revoked.
  const blobUrlsRef = useRef<Record<string, string>>({});
  const makeBlobUrl = (slot: string, blob: Blob) => {
    const previous = blobUrlsRef.current[slot];
    if (previous) URL.revokeObjectURL(previous);
    const next = URL.createObjectURL(blob);
    blobUrlsRef.current[slot] = next;
    return next;
  };
  useEffect(() => () => {
    Object.values(blobUrlsRef.current).forEach((url) => URL.revokeObjectURL(url));
    blobUrlsRef.current = {};
  }, []);
  const nameUpload = (picked: File, category: string) =>
    renameUpload(picked, category, file?.candidate.fullName, passportNoVal || file?.candidate.passportNo || file?.passport?.passportNumber);
  const [activeTab, setActiveTab] = useState<string>("Passport Entry");
  const initialStageLoadedRef = useRef(false);
  
  // Modals state
  const [saving, setSaving] = useState(false);
  const [profilePhotoFailed, setProfilePhotoFailed] = useState(false);
  const [showHoldModal, setShowHoldModal] = useState(false);
  const [showReturnModal, setShowReturnModal] = useState(false);
  const [showEditBioModal, setShowEditBioModal] = useState(false);
  const [savingBio, setSavingBio] = useState(false);
  const [bioPhotoFile, setBioPhotoFile] = useState<File | null>(null);
  const [removeBioPhoto, setRemoveBioPhoto] = useState(false);
  const [deductionAmount, setDeductionAmount] = useState(20000);
  const [actionLoading, setActionLoading] = useState(false);

  // Counter Cashier Direct Collection state
  const [showCollectModal, setShowCollectModal] = useState(false);
  // In-app alert shown when a payment is larger than what is still due.
  const [overpayAlert, setOverpayAlert] = useState<{ entered: number; due: number; proceed: () => void } | null>(null);
  // In-app "are you sure you want to save?" step for every workflow stage form.
  const [saveConfirm, setSaveConfirm] = useState<{ title: string; proceed: () => void } | null>(null);
  const [collectAmount, setCollectAmount] = useState<number>(0);
  const [collectType, setCollectType] = useState<string>("First Payment (Medical Deposit)");
  const [collectMethod, setCollectMethod] = useState<string>("Cash at Office");
  const [collectRef, setCollectRef] = useState<string>("");
  const [collectNotes, setCollectNotes] = useState<string>("");
  const [isCollectingPayment, setIsCollectingPayment] = useState(false);
  const [activeReceipt, setActiveReceipt] = useState<ReceiptData | null>(null);
  const [activeReceiptsList, setActiveReceiptsList] = useState<ReceiptData[]>([]);
  const [activeReceiptIndex, setActiveReceiptIndex] = useState<number>(0);
  const [activeDoc, setActiveDoc] = useState<DocumentViewerData | null>(null);
  const [showPackageModal, setShowPackageModal] = useState(false);
  const [pkgDraftPackage, setPkgDraftPackage] = useState<number>(0);
  const [pkgDraftDiscount, setPkgDraftDiscount] = useState<number>(0);
  const [pkgDraftTitle, setPkgDraftTitle] = useState<string>("");
  const [savingPackage, setSavingPackage] = useState(false);
  const [countryPackagesList, setCountryPackagesList] = useState<Array<{ id: string; name: string; price: number; description?: string | null; isDefault: boolean }>>([]);
  const [showDiscountRequestModal, setShowDiscountRequestModal] = useState(false);
  const [discountRequestAmount, setDiscountRequestAmount] = useState<number | "">("");
  const [discountRequestReason, setDiscountRequestReason] = useState("");
  const [submittingDiscountRequest, setSubmittingDiscountRequest] = useState(false);
  const [reviewingDiscount, setReviewingDiscount] = useState(false);
  const [newNote, setNewNote] = useState("");
  const [noteTitle, setNoteTitle] = useState("");
  const [notePrice, setNotePrice] = useState("");
  const [noteTag, setNoteTag] = useState("General Note");
  const [submittingNote, setSubmittingNote] = useState(false);
  const [notesList, setNotesList] = useState<Array<{ id: string; title?: string; text: string; author: string; role: string; createdAt: string; tag: string; price?: number; isDb?: boolean }>>([]);

  const handleCreateFileNote = async () => {
    if (!newNote.trim() && !noteTitle.trim()) {
      toast.error("Please enter a note title or description.");
      return;
    }
    setSubmittingNote(true);
    try {
      const res = await fetch(`/api/files/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "create-note",
          title: noteTitle.trim() || noteTag || "General Remark",
          description: newNote.trim(),
          price: notePrice ? Number(notePrice) : undefined,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error?.message || "Failed to save note");
      toast.success("Note saved successfully!");
      setNewNote("");
      setNoteTitle("");
      setNotePrice("");
      await query.refetch();
    } catch (err: any) {
      toast.error(err.message || "Failed to save note");
    } finally {
      setSubmittingNote(false);
    }
  };

  const handleDeleteFileNote = async (noteId: string) => {
    if (!confirm("Are you sure you want to delete this note?")) return;
    try {
      const res = await fetch(`/api/files/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "delete-note",
          noteId,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error?.message || "Failed to delete note");
      toast.success("Note removed successfully.");
      await query.refetch();
    } catch (err: any) {
      toast.error(err.message || "Failed to delete note");
    }
  };

  const handleOpenPackageModal = () => {
    if (!file) return;
    const currentGross = Number(file.grossPackage ?? file.contractPackage) || 0;
    const currentDisc = Number(file.discount || 0);
    setPkgDraftPackage(currentGross);
    setPkgDraftDiscount(currentDisc);
    setPkgDraftTitle(file.packageTitle || "");
    setCountryPackagesList([]);
    setShowPackageModal(true);

    fetch(`/api/country-packages?country=${encodeURIComponent(file.country)}`)
      .then((res) => res.json())
      .then((res) => {
        if (res.data && res.data.length > 0) {
          setCountryPackagesList(res.data);
          // If candidate doesn't have a specific packageTitle set yet,
          // select the matching work-category package, then the country default.
          if (!file.packageTitle) {
            const defaultPkg = selectPackageForCategory(res.data as Array<{ name: string; price: number; isDefault: boolean }>, file.profession || file.candidate.profession);
            if (defaultPkg) {
              setPkgDraftTitle(defaultPkg.name);
              if (file.contractPackage === null || file.contractPackage === undefined) {
                setPkgDraftPackage(Number(defaultPkg.price));
              }
            }
          }
        }
      })
      .catch(() => toast.error("Could not load country packages. Enter the package amount manually."));
  };

  const handleSelectPackagePreset = async (pkg: { name: string; price: number }) => {
    const currentTitle = (pkgDraftTitle || "").trim();
    const currentRate = Number(pkgDraftPackage) || 0;
    const isAlreadyActive = Boolean(
      (currentTitle && currentTitle.toLowerCase() === pkg.name.trim().toLowerCase()) &&
      currentRate === Number(pkg.price)
    );

    if (isAlreadyActive) {
      toast.info(`"${pkg.name}" package is already active.`);
      return;
    }

    const confirmed = await confirmAction({
      title: "Change package?",
      message: "The rate and package title will be updated for this candidate.",
      details: [["New package", pkg.name], ["New rate", `${Number(pkg.price).toLocaleString()} BDT`]],
      confirmLabel: "Change package",
    });
    if (confirmed) {
      setPkgDraftPackage(Number(pkg.price));
      setPkgDraftTitle(pkg.name);
      toast.success(`Package changed to "${pkg.name}" (${Number(pkg.price).toLocaleString()} BDT)!`, {
        icon: "✨",
      });
    }
  };

  const handleSavePackage = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingPackage(true);
    try {
      const res = await fetch(`/api/files/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "update-package",
          contractPackage: Number(pkgDraftPackage) || 0,
          discount: Number(pkgDraftDiscount) || 0,
          packageTitle: pkgDraftTitle ? pkgDraftTitle.trim() : null,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) throw new Error(data.error || "Failed to update package");
      toast.success("Contract package & discount updated successfully!");
      setShowPackageModal(false);
      void queryClient.invalidateQueries({ queryKey: ["file-processing-workspace", id] });
      void queryClient.invalidateQueries({ queryKey: ["all-candidates-list"] });
      void queryClient.invalidateQueries({ queryKey: ["payment-collection"] });
      void queryClient.invalidateQueries({ queryKey: ["dashboard-data"] });
      await query.refetch();
    } catch (err: any) {
      toast.error(err.message || "Failed to save package");
    } finally {
      setSavingPackage(false);
    }
  };

  const handleOpenDiscountRequestModal = () => {
    setDiscountRequestAmount("");
    setDiscountRequestReason("");
    setShowDiscountRequestModal(true);
  };

  const handleSubmitDiscountRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    const amount = Number(discountRequestAmount) || 0;
    if (amount <= 0) {
      toast.error("Please enter a valid discount amount in BDT.");
      return;
    }
    if (!discountRequestReason.trim()) {
      toast.error("Please provide a reason or justification for Super Admin.");
      return;
    }

    setSubmittingDiscountRequest(true);
    try {
      const res = await fetch(`/api/files/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "request-discount",
          requestedDiscount: amount,
          reason: discountRequestReason.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) throw new Error(data.error || data.message || "Failed to submit discount request");
      toast.success("Discount request submitted to Super Admin successfully!");
      setShowDiscountRequestModal(false);
      setDiscountRequestAmount("");
      setDiscountRequestReason("");
      void queryClient.invalidateQueries({ queryKey: ["file-processing-workspace", id] });
      await query.refetch();
    } catch (err: any) {
      toast.error(err.message || "Failed to submit discount request");
    } finally {
      setSubmittingDiscountRequest(false);
    }
  };

  const handleReviewDiscount = async (requestId: string, decision: "APPROVE" | "REJECT") => {
    const confirmed = await confirmAction(
      decision === "APPROVE"
        ? {
            title: "Approve discount request?",
            message: "The discount will be applied to this candidate's contract package.",
            confirmLabel: "Approve discount",
            tone: "success",
          }
        : {
            title: "Decline discount request?",
            message: "The requester will be notified that the discount was not approved.",
            confirmLabel: "Decline request",
            tone: "danger",
          },
    );
    if (!confirmed) return;

    setReviewingDiscount(true);
    try {
      const res = await fetch(`/api/files/${id}`, {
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
      void queryClient.invalidateQueries({ queryKey: ["file-processing-workspace", id] });
      void queryClient.invalidateQueries({ queryKey: ["all-candidates-list"] });
      void queryClient.invalidateQueries({ queryKey: ["payment-collection"] });
      void queryClient.invalidateQueries({ queryKey: ["dashboard-data"] });
      await query.refetch();
    } catch (err: any) {
      toast.error(err.message || "Failed to review discount");
    } finally {
      setReviewingDiscount(false);
    }
  };

  const handleCancelDiscountRequest = async (requestId: string) => {
    if (!(await confirmAction({
      title: "Cancel discount request?",
      message: "This pending discount request will be withdrawn.",
      confirmLabel: "Cancel request",
      cancelLabel: "Keep it",
      tone: "danger",
    }))) return;
    try {
      const res = await fetch(`/api/files/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "cancel-discount-request",
          requestId,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) throw new Error(data.error || data.message || "Failed to cancel request");
      toast.success("Discount request cancelled.");
      void queryClient.invalidateQueries({ queryKey: ["file-processing-workspace", id] });
      await query.refetch();
    } catch (err: any) {
      toast.error(err.message || "Failed to cancel request");
    }
  };

  // Physical file attachments map (Category -> { url, fileName, size, documentId? })
  const [attachedFiles, setAttachedFiles] = useState<Record<string, { url: string; fileName: string; size: string; documentId?: string }>>({});
  // Bumped after each saved stage record so the form is cleared even when no record was being edited.
  const [formResetNonce, setFormResetNonce] = useState(0);

  const [workflowOCRBusy, setWorkflowOCRBusy] = useState(false);

  // Passport stage state & OCR
  const [passportNoVal, setPassportNoVal] = useState<string>("");
  const [issueDateVal, setIssueDateVal] = useState<string>("");
  const [expiryDateVal, setExpiryDateVal] = useState<string>("");
  const [passportStatusVal, setPassportStatusVal] = useState<string>("Available");
  const [verificationStatusVal, setVerificationStatusVal] = useState<string>("Verified");
  const [givenNameVal, setGivenNameVal] = useState<string>("");
  const [surnameVal, setSurnameVal] = useState<string>("");
  const [candidateFullNameVal, setCandidateFullNameVal] = useState<string>("");
  const [dobVal, setDobVal] = useState<string>("");
  const [ageVal, setAgeVal] = useState<string>("");
  const [genderVal, setGenderVal] = useState<string>("");
  const [nationalityVal, setNationalityVal] = useState<string>("BANGLADESHI");
  const [placeOfBirthVal, setPlaceOfBirthVal] = useState<string>("");
  const [fatherNameVal, setFatherNameVal] = useState<string>("");
  const [motherNameVal, setMotherNameVal] = useState<string>("");
  const [nidVal, setNidVal] = useState<string>("");
  const [passportAddressVal, setPassportAddressVal] = useState<string>("");

  // Preview & OCR states
  const [isScanningOCR, setIsScanningOCR] = useState<boolean>(false);
  const [ocrExtractedNotice, setOcrExtractedNotice] = useState<string>("");
  const [mrzValidation, setMrzValidation] = useState<{
    found: boolean;
    docNumberValid: boolean;
    dobValid: boolean;
    expiryValid: boolean;
  } | null>(null);

  const passportInputRef = useRef<HTMLInputElement>(null);
  const passportBackInputRef = useRef<HTMLInputElement>(null);
  const [passportFile, setPassportFile] = useState<File | null>(null);
  const [passportPreviewUrl, setPassportPreviewUrl] = useState<string>("");
  const [passportBackFile, setPassportBackFile] = useState<File | null>(null);
  const [passportBackPreviewUrl, setPassportBackPreviewUrl] = useState<string | null>(null);

  const handleGivenNameChange = (val: string) => {
    setGivenNameVal(val);
    setCandidateFullNameVal(`${val} ${surnameVal}`.trim());
  };

  const handleSurnameChange = (val: string) => {
    setSurnameVal(val);
    setCandidateFullNameVal(`${givenNameVal} ${val}`.trim());
  };

  const handleDobChange = (val: string) => {
    setDobVal(val);
    if (val && isValidISODate(val)) {
      const ageYears = ageFromISODate(val);
      if (!isNaN(ageYears) && ageYears > 0 && ageYears < 120) {
        setAgeVal(String(ageYears));
      }
    }
  };

  const triggerOCR = async (fileToScan?: File, backFileToScan?: File) => {
    let fileTarget = fileToScan || passportFile;
    let backTarget = backFileToScan || passportBackFile;

    if (!fileTarget && passportPreviewUrl) {
      try {
        const resp = await fetch(passportPreviewUrl);
        const blob = await resp.blob();
        fileTarget = new File([blob], "passport_scan.jpg", { type: blob.type || "image/jpeg" });
      } catch (e) {
        // ignore
      }
    }
    if (!backTarget && passportBackPreviewUrl) {
      try {
        const resp = await fetch(passportBackPreviewUrl);
        const blob = await resp.blob();
        backTarget = new File([blob], "passport_back_scan.jpg", { type: blob.type || "image/jpeg" });
      } catch (e) {
        // ignore
      }
    }

    if (!fileTarget && !backTarget) {
      toast.error("Please upload or choose a passport file first.");
      return;
    }
    setIsScanningOCR(true);
    const toastId = toast.loading("Analyzing passport with OCR system...");
    try {
      const fd = new FormData();
      if (fileTarget || backTarget) fd.set("file", (fileTarget || backTarget)!);
      if (fileTarget && backTarget) fd.set("secondaryFile", backTarget);

      const res = await fetch("/api/ocr/passport", { method: "POST", body: fd });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || "OCR reading failed");
      }
      const d = json.data;
      if (d.mrzValidation) setMrzValidation(d.mrzValidation);
      if (d.passportNo?.trim()) setPassportNoVal(d.passportNo.trim());
      if (d.givenName?.trim()) setGivenNameVal(d.givenName.trim());
      if (d.surname?.trim()) setSurnameVal(d.surname.trim());
      if (d.fullName?.trim()) {
        setCandidateFullNameVal(d.fullName.trim());
      } else if (d.givenName?.trim() && d.surname?.trim()) {
        setCandidateFullNameVal(`${d.givenName.trim()} ${d.surname.trim()}`);
      }
      if (d.dob && isValidISODate(d.dob)) {
        setDobVal(d.dob);
        const ageYears = ageFromISODate(d.dob);
        if (!isNaN(ageYears) && ageYears > 0 && ageYears < 120) setAgeVal(String(ageYears));
      }
      if (d.issueDate && isValidISODate(d.issueDate)) setIssueDateVal(d.issueDate);
      if (d.expiryDate && isValidISODate(d.expiryDate)) setExpiryDateVal(d.expiryDate);
      if (d.sex?.trim()) setGenderVal(d.sex.trim());
      if (d.nationality?.trim()) setNationalityVal(d.nationality.trim());
      if (d.placeOfBirth?.trim()) setPlaceOfBirthVal(d.placeOfBirth.trim());
      if (d.fatherName?.trim()) setFatherNameVal(d.fatherName.trim());
      if (d.motherName?.trim()) setMotherNameVal(d.motherName.trim());
      if (d.nid?.trim()) setNidVal(d.nid.trim());
      if (d.address?.trim()) setPassportAddressVal(d.address.trim());
      setPassportStatusVal("Available");
      setVerificationStatusVal("Verified");

      toast.success(
        d.mrzValidation?.found
          ? "Passport scanned & verified with ICAO MRZ checksums!"
          : "Passport scanned & details extracted successfully!",
        { id: toastId, icon: "✨" }
      );
    } catch (err: any) {
      toast.error(err.message || "Failed to scan passport. You can enter details manually.", { id: toastId });
    } finally {
      setIsScanningOCR(false);
    }
  };

  const handleDroppedFile = async (f: File, type: "front" | "back") => {
    if (!file) return;
    if (f.size > 10 * 1024 * 1024) { toast.error("Passport file must be 10 MB or smaller."); return; }
    if (type === "front") {
      setPassportFile(f);
      const url = makeBlobUrl("passport", f);
      setPassportPreviewUrl(url);

      const named = nameUpload(f, "passport");
      pendingUploadsRef.current.passport = { file: named, docType: "Passport" };
      setAttachedFiles((prev) => ({
        ...prev,
        passport: { url, fileName: named.name, size: (f.size / (1024 * 1024)).toFixed(2) + " MB" },
      }));

      await triggerOCR(f, passportBackFile || undefined);
    } else {
      setPassportBackFile(f);
      const url = makeBlobUrl("passport_back", f);
      setPassportBackPreviewUrl(url);

      const named = nameUpload(f, "passport_back");
      pendingUploadsRef.current.passport_back = { file: named, docType: "Passport Back" };
      setAttachedFiles((prev) => ({
        ...prev,
        passport_back: { url, fileName: named.name, size: (f.size / (1024 * 1024)).toFixed(2) + " MB" },
      }));

      await triggerOCR(passportFile || undefined, f);
    }
  };

  const handlePassportFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (f) await handleDroppedFile(f, "front");
  };

  const handlePassportBackFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (f) await handleDroppedFile(f, "back");
  };

  const query = useQuery<ProcessingFileData>({
    queryKey: ["processing-file-detail", id],
    queryFn: async ({ signal }) => {
      const res = await fetch(`/api/files/${id}`, { signal });
      if (!res.ok) throw new Error("Could not load file details");
      const json = await res.json();
      return json.data as ProcessingFileData;
    },
    enabled: Boolean(id),
    initialData,
  });

  const countriesQuery = useQuery({
    queryKey: ["countries-list-stages"],
    queryFn: async ({ signal }) => {
      const res = await fetch("/api/countries", { signal });
      if (!res.ok) return [];
      const json = await res.json();
      return (json.data || []) as Array<{
        name: string;
        code: string;
        workflowType: string;
        workflow?: Array<{ code: string; name: string; sortOrder: number; active: boolean }>;
      }>;
    },
  });

  const file = query.data;
  useEffect(() => {
    setProfilePhotoFailed(false);
  }, [file?.candidate.photo, file?.candidate.updatedAt]);

  useEffect(() => {
    if (file && !file.stageHistory) {
      setPassportNoVal((prev) => prev || file.passport?.passportNumber || file.candidate.passportNo || "");
      if (file.passport?.issueDate) {
        setIssueDateVal((prev) => prev || file.passport!.issueDate.slice(0, 10));
      }
      if (file.passport?.expiryDate) {
        setExpiryDateVal((prev) => prev || file.passport!.expiryDate.slice(0, 10));
      }
      if (file.passport?.verificationStatus) {
        setVerificationStatusVal(file.passport.verificationStatus);
      }
      if (file.passport?.passportStatus) {
        setPassportStatusVal(file.passport.passportStatus);
      }
      if (file.passport?.givenName) {
        setGivenNameVal((prev) => prev || file.passport!.givenName || "");
      }
      if (file.passport?.surname) {
        setSurnameVal((prev) => prev || file.passport!.surname || "");
      }
      setCandidateFullNameVal((prev) => prev || file.candidate.fullName || "");
      if (file.passport?.dob || file.candidate.dob) {
        const d = (file.passport?.dob || file.candidate.dob)!.slice(0, 10);
        setDobVal((prev) => prev || d);
        if (d && isValidISODate(d)) {
          const ageYears = ageFromISODate(d);
          if (!isNaN(ageYears) && ageYears > 0 && ageYears < 120) setAgeVal(String(ageYears));
        }
      }
      if (file.passport?.age) {
        setAgeVal(file.passport.age);
      }
      if (file.passport?.gender || file.candidate.gender) {
        setGenderVal((prev) => prev || file.passport?.gender || file.candidate.gender || "");
      }
      if (file.passport?.nationality) {
        setNationalityVal((prev) => prev || file.passport!.nationality || "BANGLADESHI");
      }
      if (file.passport?.placeOfBirth || file.passport?.issuePlace) {
        setPlaceOfBirthVal((prev) => prev || file.passport?.placeOfBirth || file.passport?.issuePlace || "");
      }
      if (file.passport?.fatherName) {
        setFatherNameVal((prev) => prev || file.passport!.fatherName || "");
      }
      if (file.passport?.motherName) {
        setMotherNameVal((prev) => prev || file.passport!.motherName || "");
      }
      if (file.passport?.nid || file.candidate.nationalId) {
        setNidVal((prev) => prev || file.passport?.nid || file.candidate.nationalId || "");
      }
      if (file.passport?.address || file.candidate.address) {
        setPassportAddressVal((prev) => prev || file.passport?.address || file.candidate.address || "");
      }
      if (file.passport?.scanUrl || file.attachedFiles?.["passport"]?.url) {
        setPassportPreviewUrl((prev) => prev || file.passport?.scanUrl || file.attachedFiles?.["passport"]?.url || "");
      }
      if (file.passport?.backScanUrl || file.attachedFiles?.["passport_back"]?.url) {
        setPassportBackPreviewUrl((prev) => prev || file.passport?.backScanUrl || file.attachedFiles?.["passport_back"]?.url || "");
      }
    }
  }, [file]);

  useEffect(() => {
    if (file?.stageHistory) return;
    if (file?.attachedFiles && Object.keys(file.attachedFiles).length > 0) {
      setAttachedFiles((prev) => ({
        ...file.attachedFiles,
        ...prev,
      }));
    } else if (file?.documents && file.documents.length > 0) {
      const mapped: Record<string, { url: string; fileName: string; size: string; documentId?: string }> = {};
      for (const d of file.documents) {
        const u = d.url || (d as any).fileUrl || (d as any).downloadUrl;
        for (const cat of workflowDocumentCategories(d.type || "")) {
          if (!mapped[cat] && u) {
            mapped[cat] = {
              url: u,
              fileName: d.fileName || `${d.type} Document`,
              size: (d as any).sizeFormatted || "Attached",
              documentId: d.id,
            };
          }
        }
      }
      setAttachedFiles((prev) => ({ ...mapped, ...prev }));
    }
  }, [file?.attachedFiles, file?.documents]);
  const [showTransferHistory, setShowTransferHistory] = useState(false);
  const [acceptingTransfer, setAcceptingTransfer] = useState(false);
  const [rejectingTransferPrompt, setRejectingTransferPrompt] = useState(false);
  const [rejectReason, setRejectReason] = useState("");
  const [rejectingTransfer, setRejectingTransfer] = useState(false);
  const [cancellingTransfer, setCancellingTransfer] = useState(false);

  const isAssignedOfficer = Boolean(file?.assignedTo?.id && userId && file.assignedTo.id === userId);
  const isUnassignedFile = !file?.assignedTo?.id;
  const isLockedByOtherOfficer = Boolean(file?.assignedTo?.id && userId && file.assignedTo.id !== userId && !isSuperAdmin && !isAccountant);
  const isPendingIncomingTransfer = Boolean(
    file?.activeTransfer &&
    file.activeTransfer.status === "PENDING" &&
    file.activeTransfer.recipientId === userId
  );
  const isPendingOutgoingTransfer = Boolean(
    file?.activeTransfer &&
    file.activeTransfer.status === "PENDING" &&
    file.activeTransfer.senderId === userId
  );
  // Office Operations follow a candidate through the pipeline in view-only mode; they never change a step.
  // GAMCA medical validity: 60 days from the examination, 90 days once the MOFA is completed.
  const mofaCompleted = (file?.mofa ?? []).some((m) => Boolean(m.doneDate) || /approved|done|complete|valid/i.test(m.status || ""));
  const addDaysISO = (iso: string, days: number) => { const d = new Date(iso); if (Number.isNaN(d.getTime())) return ""; d.setDate(d.getDate() + days); return d.toISOString().slice(0, 10); };
  const canEditFile = !isFrontDesk && !isPendingIncomingTransfer && (allows("files", "edit") || allows(countryModule(file?.country ?? ""), "edit")) && (isSuperAdmin || isAssignedOfficer || isUnassignedFile);

  const handleAcceptTransfer = async () => {
    if (!file?.activeTransfer?.id) return;
    setAcceptingTransfer(true);
    try {
      const res = await fetch(`/api/transfers/${file.activeTransfer.id}/accept`, {
        method: "POST",
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error?.message || json.message || "Failed to accept transfer");
      toast.success(json.message || "Transfer accepted! Candidate is now on your desk.");
      await query.refetch();
      await queryClient.invalidateQueries({ queryKey: ["all-candidates-list"] });
    } catch (err: any) {
      toast.error(err.message || "Failed to accept transfer");
    } finally {
      setAcceptingTransfer(false);
    }
  };

  const handleConfirmReject = async () => {
    if (!file?.activeTransfer?.id) return;
    setRejectingTransfer(true);
    try {
      const res = await fetch(`/api/transfers/${file.activeTransfer.id}/reject`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason: rejectReason.trim() }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error?.message || json.message || "Failed to decline transfer");
      toast.success(json.message || "Transfer declined.");
      setRejectingTransferPrompt(false);
      setRejectReason("");
      await query.refetch();
      await queryClient.invalidateQueries({ queryKey: ["all-candidates-list"] });
    } catch (err: any) {
      toast.error(err.message || "Failed to decline transfer");
    } finally {
      setRejectingTransfer(false);
    }
  };

  const handleCancelTransfer = async () => {
    if (!file?.activeTransfer?.id) return;
    if (!confirm("Cancel this pending transfer? The candidate will remain on your desk.")) return;
    setCancellingTransfer(true);
    try {
      const res = await fetch(`/api/transfers/${file.activeTransfer.id}/cancel`, {
        method: "POST",
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error?.message || json.message || "Failed to cancel transfer");
      toast.success(json.message || "Transfer cancelled successfully.");
      await query.refetch();
      await queryClient.invalidateQueries({ queryKey: ["all-candidates-list"] });
    } catch (err: any) {
      toast.error(err.message || "Failed to cancel transfer");
    } finally {
      setCancellingTransfer(false);
    }
  };
  const stages = useMemo(() => {
    if (!file) return otherStages;

    const matchedCountry = (countriesQuery.data || []).find(
      (c) =>
        c.name.toLowerCase() === (file.country || "").toLowerCase() ||
        c.code.toLowerCase() === (file.country || "").toLowerCase()
    );

    if (matchedCountry?.workflow && matchedCountry.workflow.length > 0) {
      const activeDbStages = matchedCountry.workflow.filter((w) => w.active);
      if (activeDbStages.length > 0) {
        return activeDbStages.map((w: any, idx: number) => {
          const masterDef = MASTER_STAGES.find((m) => m.code === w.code);
          const iconName = w.icon || masterDef?.iconName || "FileText";
          const parsed = parseStageDescription(w.description || masterDef?.description);
          const isCustomStage = Boolean(w.isCustom || !masterDef);
          return {
            id: masterDef ? masterDef.id : (w.name || w.code),
            stepNo: idx + 1,
            label: w.name || masterDef?.label || "Stage",
            subtitle: w.subtitle || masterDef?.subtitle || "Milestone",
            description: parsed.text || "",
            fields: parsed.fields || [],
            icon: getStageIcon(iconName),
            code: w.code,
            isCustom: isCustomStage,
          };
        });
      }
    }

    // Default fallback to country template
    const defStages = getDefaultStagesForCountry(file.country || "", matchedCountry?.workflowType);
    return defStages.map((s, idx) => ({
      id: s.id,
      stepNo: idx + 1,
      label: s.label,
      subtitle: s.subtitle,
      description: s.description || "",
      fields: [] as any[],
      icon: s.icon,
      code: s.code,
      isCustom: false,
    }));
  }, [file, countriesQuery.data]);

  const isSaudi = /saudi|ksa/i.test(file?.country || "");
  const isDubai = /dubai|uae|emirates/i.test(file?.country || "");
  const isOtherCountry = !isSaudi && !isDubai;

  // Memoize latest files for Document Vault so only the newest/current file is displayed
  const latestVaultDocs = useMemo(() => {
    if (!file) return {};
    const stageCategories: Record<string, { cat: string; stageKey: string; altCat?: string }> = {
      passport: { cat: "passport", stageKey: "PASSPORT", altCat: "passport_back" },
      medical: { cat: "medical", stageKey: "MEDICAL" },
      pcc: { cat: "pcc", stageKey: "PCC", altCat: "police" },
      takamul: { cat: "takamul", stageKey: "TAKAMUL" },
      mofa: { cat: "mofa", stageKey: "MOFA" },
      approval: { cat: "approval", stageKey: "LABOR_APPROVAL", altCat: "offer_letter" },
      visa: { cat: "visa", stageKey: "VISA_STAMPING", altCat: "evisa" },
      manpower: { cat: "manpower", stageKey: "MANPOWER" },
      flight: { cat: "flight", stageKey: "FLIGHT" },
    };

    const result: Record<string, { url: string; backUrl?: string; fileName: string; uploadedAt?: string; size?: string }> = {};

    for (const [id, config] of Object.entries(stageCategories)) {
      let latestDocUrl = "";
      let latestDocBackUrl = "";
      let latestDocName = "";
      let latestDocDate = "";
      let latestDocSize = "";

      // 1. Check current record in stageHistory
      if (file.stageHistory) {
        const stageRecords = file.stageHistory.records.filter(r => r.stageKey === config.stageKey && !r.trashedAt);
        const currentRecord = stageRecords.find(r => r.isCurrent) || stageRecords[0];

        // Find documents linked to this current record
        if (currentRecord?.documentIds?.length) {
          const linkedDocs = file.stageHistory.documents.filter(d => 
            !d.trashedAt && currentRecord.documentIds.includes(d.id)
          );
          // Match primary category
          const match = linkedDocs.find(d => 
            workflowDocumentCategories(d.type).includes(config.cat) || 
            (config.altCat && workflowDocumentCategories(d.type).includes(config.altCat))
          );
          if (match) {
            const latestVersion = match.versions?.[0];
            latestDocUrl = latestVersion?.url || match.url || "";
            latestDocName = latestVersion?.fileName || match.fileName || "";
            latestDocDate = latestVersion?.createdAt || match.createdAt || "";
          }
          // Match back category for passport
          if (config.altCat === "passport_back") {
            const backMatch = linkedDocs.find(d => workflowDocumentCategories(d.type).includes("passport_back"));
            if (backMatch) {
              latestDocBackUrl = backMatch.versions?.[0]?.url || backMatch.url || "";
            }
          }
        }

        // If no linked doc on current record, find the newest non-trashed document in stageHistory.documents
        if (!latestDocUrl && file.stageHistory.documents?.length) {
          const matchingDocs = file.stageHistory.documents
            .filter(d => !d.trashedAt && (
              workflowDocumentCategories(d.type).includes(config.cat) ||
              (config.altCat && workflowDocumentCategories(d.type).includes(config.altCat))
            ))
            .sort((a, b) => (b.createdAt || "").localeCompare(a.createdAt || ""));

          if (matchingDocs[0]) {
            const latestVersion = matchingDocs[0].versions?.[0];
            latestDocUrl = latestVersion?.url || matchingDocs[0].url || "";
            latestDocName = latestVersion?.fileName || matchingDocs[0].fileName || "";
            latestDocDate = latestVersion?.createdAt || matchingDocs[0].createdAt || "";
          }

          if (id === "passport" && !latestDocBackUrl) {
            const backDoc = file.stageHistory.documents
              .filter(d => !d.trashedAt && workflowDocumentCategories(d.type).includes("passport_back"))
              .sort((a, b) => (b.createdAt || "").localeCompare(a.createdAt || ""))[0];
            if (backDoc) {
              latestDocBackUrl = backDoc.versions?.[0]?.url || backDoc.url || "";
            }
          }
        }
      }

      // 2. Check file.documents fallback
      if (!latestDocUrl && file.documents?.length) {
        const match = file.documents
          .filter(d => workflowDocumentCategories(d.type || "").includes(config.cat) ||
            (config.altCat && workflowDocumentCategories(d.type || "").includes(config.altCat)))
          .sort((a, b) => (b.createdAt || "").localeCompare(a.createdAt || ""))[0];
        if (match) {
          latestDocUrl = match.url || (match as any).fileUrl || (match as any).downloadUrl || "";
          latestDocName = match.fileName || "";
          latestDocDate = match.createdAt || "";
          latestDocSize = (match as any).sizeFormatted || "";
        }
      }

      // 3. Check attachedFiles state or file.attachedFiles
      if (!latestDocUrl) {
        const att = attachedFiles[config.cat] || (config.altCat ? attachedFiles[config.altCat] : undefined) ||
          file.attachedFiles?.[config.cat] || (config.altCat ? file.attachedFiles?.[config.altCat] : undefined);
        if (att?.url) {
          latestDocUrl = att.url;
          latestDocName = att.fileName || "";
          latestDocSize = att.size || "";
        }
      }

      // 4. Special fallback for passport scanUrl
      if (id === "passport") {
        if (!latestDocUrl) {
          latestDocUrl = file.passport?.scanUrl || passportPreviewUrl || "";
        }
        if (!latestDocBackUrl) {
          latestDocBackUrl = file.passport?.backScanUrl || passportBackPreviewUrl || attachedFiles["passport_back"]?.url || file.attachedFiles?.["passport_back"]?.url || "";
        }
      }

      if (latestDocUrl) {
        result[id] = {
          url: latestDocUrl,
          backUrl: latestDocBackUrl || undefined,
          fileName: latestDocName || `${config.cat} document`,
          uploadedAt: latestDocDate || undefined,
          size: latestDocSize || undefined,
        };
      }
    }

    return result;
  }, [file, attachedFiles, passportPreviewUrl, passportBackPreviewUrl]);

  useEffect(() => {
    const viewParam = searchParams.get("view");
    if (viewParam === "dossier" || viewParam === "ledger" || viewParam === "timeline") {
      setMainView(viewParam);
    } else if (viewParam === "pipeline") {
      setMainView("pipeline");
    }

    if (stageParam) {
      setMainView("pipeline");
      if (stageParam.toLowerCase() === "payment") {
        setActiveTab("Payment");
      } else {
        setActiveTab(stageParam);
      }
    } else if (file?.currentStage && !initialStageLoadedRef.current) {
      initialStageLoadedRef.current = true;
      if (file.currentStage === "First Payment" || file.currentStage === "Second Payment") {
        setActiveTab("Payment");
      } else {
        setActiveTab(file.currentStage);
      }
    }
  }, [stageParam, file?.currentStage, searchParams]);

  const activeRecordStage = stages.find(s => s.id === activeTab);
  const activeRecordKey = activeRecordStage?.code || activeTab;
  const stageHistory = file?.stageHistory;
  const hasStageHistory = Boolean(stageHistory);
  const editingThisStage = recordEditor?.stageKey === activeRecordKey;
  const newStageRecord = Boolean(editingThisStage && recordEditor?.isNew);
  // The form starts clean: saved information lives in the records table below it. "Edit" on a table row (recordId) loads that
  // record into the form; saving clears it again.
  const selectedStageRecord = newStageRecord || !(editingThisStage && recordEditor?.recordId) ? undefined : stageHistory?.records.find(r => r.stageKey === activeRecordKey && !r.trashedAt && r.id === recordEditor.recordId);
  const formRecordKey = `${activeRecordKey}:${newStageRecord ? `new-${recordEditor?.nonce}` : `${selectedStageRecord?.id || "empty"}:${selectedStageRecord?.revision || 0}`}:${formResetNonce}`;

  useEffect(() => {
    if (!stageHistory || !stageFormRef.current || mainView !== "pipeline") return;
    if (activeRecordKey === "PAYMENT") return;
    const record = selectedStageRecord;
    // All previous uploads remain in history; the editor uses only this attempt's files.
    const documents = stageHistory.documents.filter(d => record?.documentIds.includes(d.id) && !d.trashedAt);
    setDraftDocumentIds(documents.map(d => d.id));
    pendingUploadsRef.current = {};
    const selectedAttachments: Record<string, { url: string; fileName: string; size: string; documentId: string }> = {};
    for (const doc of documents) for (const category of workflowDocumentCategories(doc.type)) {
      if (!selectedAttachments[category]) selectedAttachments[category] = { url: doc.url, fileName: doc.fileName, size: "Attached", documentId: doc.id };
    }
    const stageCategories: Record<string, string[]> = { PASSPORT: ["passport", "passport_back"], MEDICAL: ["medical"], FIT_CARD: ["fit_card", "medical"], PCC: ["police", "pcc"], TAKAMUL: ["takamul"], MOFA: ["mofa"], VISA_STAMPING: ["visa", "evisa"], MANPOWER: ["manpower"], LABOR_APPROVAL: ["approval", "offer_letter"], FLIGHT: ["flight"] };
    const baseAttachments = Object.fromEntries(Object.entries(file?.attachedFiles || {}).filter(([category]) => !(stageCategories[activeRecordKey] || []).includes(category) && !category.startsWith(`custom_${activeRecordKey}_`)));
    setAttachedFiles({ ...baseAttachments, ...selectedAttachments });
    setPassportFile(null); setPassportBackFile(null); setOcrExtractedNotice(""); setMrzValidation(null);
    if (activeRecordKey === "PASSPORT") {
      const d = record?.data || {};
      setPassportNoVal(String(d.passportNumber || ""));
      setIssueDateVal(String(d.issueDate || "").slice(0, 10)); setExpiryDateVal(String(d.expiryDate || "").slice(0, 10));
      setVerificationStatusVal(String(d.verificationStatus || "Pending")); setPassportStatusVal(String(d.passportStatus || "Available"));
      setGivenNameVal(String(d.givenName || "")); setSurnameVal(String(d.surname || ""));
      setCandidateFullNameVal(String(d.fullName || (record ? file?.candidate.fullName : "") || "")); setDobVal(String(d.dob || "").slice(0, 10));
      setAgeVal(String(d.age || "")); setGenderVal(String(d.gender || "")); setNationalityVal(String(d.nationality || "BANGLADESHI"));
      setPlaceOfBirthVal(String(d.placeOfBirth || "")); setFatherNameVal(String(d.fatherName || "")); setMotherNameVal(String(d.motherName || ""));
      setNidVal(String(d.nid || "")); setPassportAddressVal(String(d.address || ""));
      setPassportPreviewUrl(selectedAttachments.passport?.url || ""); setPassportBackPreviewUrl(selectedAttachments.passport_back?.url || null);
    } else hydrateStageRecordForm(stageFormRef.current, record, newStageRecord || !record);
  // Rehydrate when the form identity changes (stage, record id/revision, reset) or when stage history first becomes
  // available; a plain refetch of the same record must not replace unsaved OCR/manual edits in the form.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [formRecordKey, mainView, activeRecordKey, hasStageHistory, file?.id]);

  // View-only users get inert step forms (nothing focusable, nothing to type into); the header "View Scan" buttons stay live.
  useEffect(() => {
    const root = stageFormRef.current;
    if (!root) return;
    root.querySelectorAll("form").forEach((form) => {
      if (canEditFile) form.removeAttribute("inert");
      else form.setAttribute("inert", "");
    });
  });

  async function handleHistoryMutation(payload: Record<string, unknown>) {
    if (!canEditFile || workflowOCRBusy || isScanningOCR || saving) throw new Error("Wait for pending work to finish, or check your edit permission.");
    setSaving(true);
    try {
      const response = await fetch(`/api/files/${file?.id || id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
      const json = await response.json();
      if (!response.ok) throw new Error(json.error?.message || "Could not update history.");
      if (!String(payload.action).endsWith("-stage-document")) setRecordEditor(null);
      if (payload.action === "trash-stage-record" || payload.action === "purge-stage-record") {
        // Reset drafts too: a deleted record must not leave a photo attached in the editor.
        setFormResetNonce(current => current + 1);
      }
      if (String(payload.action).startsWith("trash-stage-document") || String(payload.action).startsWith("purge-stage-document")) {
        setDraftDocumentIds(prev => prev.filter(docId => docId !== payload.documentId));
        setAttachedFiles(prev => Object.fromEntries(Object.entries(prev).filter(([, doc]) => doc.documentId !== payload.documentId)));
        const removed = stageHistory?.documents.find(d => d.id === payload.documentId);
        if (removed && /passport/i.test(removed.type)) {
          if (/back/i.test(removed.type)) { setPassportBackPreviewUrl(null); setPassportBackFile(null); }
          else { setPassportPreviewUrl(""); setPassportFile(null); }
        }
      }
      if (payload.action === "restore-stage-document" && selectedStageRecord?.documentIds.includes(String(payload.documentId))) {
        const doc = stageHistory?.documents.find(d => d.id === payload.documentId);
        if (doc) setAttachedFiles(prev => ({ ...prev, ...Object.fromEntries(workflowDocumentCategories(doc.type).map(category => [category, { url: doc.url, fileName: doc.fileName, size: "Attached", documentId: doc.id }])) }));
      }
      await query.refetch();
      toast.success(json.message || "History updated.");
    } finally { setSaving(false); }
  }

  const handleNewRecord = (customStageKey?: string) => {
    const key = customStageKey || activeRecordKey;
    if (key === "PAYMENT") return;
    setRecordEditor({ stageKey: key, recordId: undefined, isNew: true, nonce: Date.now() });
    stageFormRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  // Data-Driven Stage Completion Checker
  const isStageCompleted = (stageId: string): boolean => {
    if (!file) return false;
    const key = stages.find(stage => stage.id === stageId)?.code;
    if (key && file.stageHistory && (file.stageHistory.managedStages.includes(key) || file.stageHistory.records.some(r => r.stageKey === key))) {
      return recordCompleted(file.stageHistory.records.find(r => r.stageKey === key && r.isCurrent && !r.trashedAt));
    }
    switch (stageId) {
      case "Passport Entry":
        return Boolean(file.passport?.passportNumber || file.candidate?.passportNo);
      case "Medical":
        return Boolean(file.medical && file.medical.length > 0);
      case "Fit Card":
        return Boolean(
          (file.medical && file.medical.some((m) => {
            const meta = (m.metadata as any) || {};
            const st = (meta.fitCardStatus || m.result || "").toLowerCase();
            return !/pending|unfit|failed|hold/.test(st) && (meta.fitCardStatus || /fit|done|received|updated/.test(st));
          })) ||
          file.workflowEvents?.some((e) => e.stage === "FIT_CARD" && e.status !== "Rejected" && e.status !== "Pending")
        );
      case "Police Clearance":
        return Boolean(file.police && file.police.length > 0);
      case "Payment":
      case "First Payment":
      case "Second Payment":
        return Boolean(file.payments?.some(p => ["PAID", "PARTIAL"].includes(p.status) && Number(p.amount) > (p.refunds || []).filter(r => ["Refunded", "Completed"].includes(r.status)).reduce((sum, r) => sum + Number(r.amount), 0)));
      case "Takamul":
        return Boolean(file.takamul && file.takamul.length > 0);
      case "Mofa":
        return Boolean((file.mofa && file.mofa.length > 0) || (file.visas && file.visas.length > 0));
      case "Approval Application":
        return Boolean(file.visas && file.visas.length > 0);
      case "E-Visa Stamping":
        return Boolean(file.visas && file.visas.some((v) => v.visaNumber && v.status !== "Rejected"));
      case "Manpower":
        return Boolean(file.manpower && file.manpower.length > 0);
      case "Flight":
        return Boolean((file.flights && file.flights.length > 0) || file.status === "COMPLETED");
      default: {
        const customEvent = file.workflowEvents?.find(
          (e) => e.stage === stageId || e.stage === (stages.find((s) => s.id === stageId) as any)?.code
        );
        return Boolean(customEvent && customEvent.status !== "Rejected" && customEvent.status !== "Pending");
      }
    }
  };

  // A step with an uploaded document counts as done even while its verification is still pending.
  const stageDocumentCategories: Record<string, string[]> = {
    PASSPORT: ["passport", "passport_back"], MEDICAL: ["medical"], FIT_CARD: ["fit_card"], PCC: ["police", "pcc"], TAKAMUL: ["takamul"],
    MOFA: ["mofa"], VISA_STAMPING: ["visa", "evisa"], LABOR_APPROVAL: ["approval"], MANPOWER: ["manpower"], FLIGHT: ["flight"],
  };
  const stageUploadedDocuments = (stage: { code?: string }) => {
    const key = stage.code;
    const history = file?.stageHistory;
    if (!key || !history) return [];
    const recordDocIds = new Set(history.records.filter(r => r.stageKey === key && !r.trashedAt).flatMap(r => r.documentIds));
    return history.documents.filter(d => !d.trashedAt && (
      recordDocIds.has(d.id) ||
      workflowDocumentCategories(d.type).some(c => stageDocumentCategories[key]?.includes(c)) ||
      d.type.startsWith(`custom_${key}_`)
    ));
  };
  const stageHasUpload = (stage: { code?: string }) => stageUploadedDocuments(stage).length > 0;
  const isStageDone = (stage: { id: string; code?: string }) => isStageCompleted(stage.id) || stageHasUpload(stage);
  const completedCount = stages.filter((s) => isStageDone(s)).length;
  const progressPercent = Math.min(100, Math.round((completedCount / stages.length) * 100));
  const currentStageIndex = stages.findIndex((s) => s.id === file?.currentStage);

  // File Upload Helpers
  const handlePassportUpload = async (fileInput: File) => {
    if (!file) return;
    setIsScanningOCR(true);
    const toastId = toast.loading("Reading passport scan...");
    try {
      const downloadUrl = makeBlobUrl("passport", fileInput);
      const named = nameUpload(fileInput, "passport");
      pendingUploadsRef.current.passport = { file: named, docType: "Passport" };
      setAttachedFiles((prev) => ({
        ...prev,
        passport: { url: downloadUrl, fileName: named.name, size: (fileInput.size / (1024 * 1024)).toFixed(2) + " MB" },
      }));

      let ocrExtracted = false;
      try {
        const ocrForm = new FormData();
        ocrForm.set("file", fileInput);
        const ocrRes = await fetch("/api/ocr/passport", { method: "POST", body: ocrForm });
        const ocrJson = await ocrRes.json();
        if (ocrRes.ok && ocrJson.success && ocrJson.data) {
          const d = ocrJson.data;
          ocrExtracted = true;
          if (d.passportNo?.trim()) setPassportNoVal(d.passportNo.trim());
          if (d.issueDate && isValidISODate(d.issueDate)) setIssueDateVal(d.issueDate);
          if (d.expiryDate && isValidISODate(d.expiryDate)) setExpiryDateVal(d.expiryDate);
          if (d.fullName?.trim()) {
            setCandidateFullNameVal(d.fullName.trim());
          } else if (d.givenName?.trim() && d.surname?.trim()) {
            setCandidateFullNameVal(`${d.givenName.trim()} ${d.surname.trim()}`);
          }
          if (d.dob && isValidISODate(d.dob)) setDobVal(d.dob);
          if (d.sex?.trim()) setGenderVal(d.sex.trim());
          if (d.nid?.trim()) setNidVal(d.nid.trim());
          setPassportStatusVal("Verified");
          setOcrExtractedNotice(`✓ OCR Extracted: Passport (${d.passportNo || "—"}), Dates (${d.issueDate || "—"} to ${d.expiryDate || "—"}), Candidate: ${d.fullName || d.givenName || ""}`);
        }
      } catch (ocrErr) {
        console.warn("OCR background scan error:", ocrErr);
      }

      toast.success(
        ocrExtracted
          ? `Passport scan read & auto-filled via OCR! Review details and click Save.`
          : `Passport scan attached. Click Save to store it.`,
        { id: toastId, icon: "✨" }
      );
      await query.refetch();
    } catch (err: any) {
      toast.error(err.message || "Failed to upload passport scan", { id: toastId });
    } finally {
      setIsScanningOCR(false);
    }
  };

  const handleLocalFileUpload = async (category: string, fileInput: File) => {
    if (category === "passport") {
      await handlePassportUpload(fileInput);
      return;
    }
    if (!file) return;
    const categoryDocTypeMap: Record<string, string> = {
      medical: "Medical",
      mofa: "MOFA",
      pcc: "Police Clearance",
      police: "Police Clearance",
      payment: "Payment Voucher",
      approval: "Labor Approval",
      takamul: "Takamul",
      visa: "Visa",
      evisa: "E-Visa",
      manpower: "BMET Smart Card",
      flight: "Flight Ticket",
    };
    const docType = categoryDocTypeMap[category] || category;
    const sizeFormatted = (fileInput.size / (1024 * 1024)).toFixed(2) + " MB";

    const named = nameUpload(fileInput, category);
    pendingUploadsRef.current[category] = { file: named, docType };
    setAttachedFiles((prev) => ({
      ...prev,
      [category]: { url: makeBlobUrl(category, fileInput), fileName: named.name, size: sizeFormatted },
    }));
    toast.success(`${named.name} attached. Click Save to store it with this record.`);
  };

  const handleRemoveFile = async (category: string) => {
    const documentId = attachedFiles[category]?.documentId;
    if (documentId) {
      if (!(await confirmAction({
        title: "Delete this file?",
        message: "It will be removed from all records that use it. The stage records will remain available.",
        confirmLabel: "Delete file",
        tone: "danger",
      }))) return;
      try { await handleHistoryMutation({ action: "trash-stage-document", documentId }); }
      catch (error) { toast.error(error instanceof Error ? error.message : "Could not delete file."); }
    } else {
      delete pendingUploadsRef.current[category];
      setAttachedFiles(prev => { const next = { ...prev }; delete next[category]; return next; });
    }
  };

  async function handleStageUpdate(action: string, payload: Record<string, unknown>, skipOverpayCheck = false, skipSaveConfirm = false) {
    if (workflowOCRBusy) { toast.info("Wait for the document scan to finish before saving."); return; }
    if (!canEditFile || (action === "record-payment" && !allows("payment-collection", "create"))) {
      toast.error("Your role does not have permission for this action.");
      return;
    }
    const stageErrors = validateStagePayload(action, payload);
    if (action === "record-payment") {
      const wanted = textOf(payload.type).replace(/\s+/g, " ").toLowerCase();
      const clash = (file?.payments || []).some((p) => cleanPaymentType(p.type).replace(/\s+/g, " ").trim().toLowerCase() === wanted && !["CANCELLED", "VOID", "REFUNDED"].includes(String(p.status).toUpperCase()));
      if (wanted && clash) stageErrors.push(`A payment titled "${textOf(payload.type)}" already exists for this candidate. Use a different title (for example "Third Payment").`);
    }
    if (action === "update-custom-stage") {
      const data = (payload.formData || {}) as Record<string, unknown>;
      const ignored = new Set(["verificationStatus", "status", "biometricDone"]);
      const hasYesNoChoice = "biometricDone" in data; // Yes/No stages are valid without any text
      const hasContent = Object.entries(data).some(([key, value]) => !ignored.has(key) && String(value ?? "").trim() !== "");
      const stagePrefix = `custom_${String(payload.stageCode ?? "")}`;
      const hasFile = [...Object.keys(pendingUploadsRef.current), ...Object.keys(attachedFiles)].some((category) => category.startsWith(stagePrefix));
      if (!hasYesNoChoice && !hasContent && !hasFile) {
        stageErrors.push("The form is empty. Enter remarks, fill in the fields, or upload a document before saving.");
      }
      const remarks = String(data["remarks"] ?? "");
      if (remarks.length > 1000) stageErrors.push("Remarks cannot be longer than 1000 characters.");
    }
    if (stageErrors.length > 0) {
      toast.error(stageErrors.length === 1 ? stageErrors[0] : `Please fix ${stageErrors.length} problems:\n• ${stageErrors.join("\n• ")}`, { style: { whiteSpace: "pre-line" }, duration: 7000 });
      return;
    }
    if (action === "record-payment" && !skipOverpayCheck) {
      const entered = Number(payload.amount) || 0;
      if (entered > balanceRemaining) {
        setOverpayAlert({ entered, due: balanceRemaining, proceed: () => void handleStageUpdate(action, payload, true, true) });
        return;
      }
    }
    if (!skipSaveConfirm) {
      const stageTitles: Record<string, string> = {
        "update-passport": "Passport", "update-medical": "Medical", "update-fit-card": "Fit Card", "update-police": "Police Clearance",
        "record-payment": "Payment", "update-takamul": "Takamul", "update-mofa": "MOFA", "update-approval": "Labor Approval",
        "update-evisa": "E-Visa", "update-manpower": "Manpower / BMET", "book-flight": "Flight", "update-candidate-bio": "Candidate Information",
      };
      const title = action === "update-custom-stage" ? String(payload.stageName || "this stage") : stageTitles[action] || "this stage";
      setSaveConfirm({ title, proceed: () => void handleStageUpdate(action, payload, skipOverpayCheck, true) });
      return;
    }
    setSaving(true);
    try {
      const targetId = file?.id || id;
      // Upload the files chosen in this form now that the record is being saved.
      const uploadedIds: string[] = [];
      for (const [category, pending] of Object.entries(pendingUploadsRef.current)) {
        const docForm = new FormData();
        // Rename once more with the latest details (OCR may have filled the passport number after the file was chosen).
        const finalFile = renameUpload(pending.file, category, category.startsWith("passport") && candidateFullNameVal ? candidateFullNameVal : file?.candidate.fullName, passportNoVal || file?.candidate.passportNo || file?.passport?.passportNumber);
        docForm.set("file", finalFile);
        docForm.set("fileId", targetId);
        docForm.set("type", pending.docType);
        if (category.startsWith("passport")) {
          if (passportNoVal) docForm.set("number", passportNoVal);
          if (category === "passport" && expiryDateVal) docForm.set("expiryDate", expiryDateVal);
        }
        const docRes = await fetch("/api/documents", { method: "POST", body: docForm });
        const docJson = await docRes.json().catch(() => ({}));
        if (!docRes.ok || !docJson.data?.id) throw new Error(docJson.error?.message || (typeof docJson.error === "string" ? docJson.error : "") || `Could not upload ${pending.file.name}`);
        uploadedIds.push(docJson.data.id);
      }
      const editingRecordId = editingThisStage && recordEditor?.recordId ? recordEditor.recordId : undefined;
      const isEditMode = Boolean(editingRecordId);
      const res = await (action === "record-payment" ? paymentRequest : fetch)(`/api/files/${targetId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...(stageKeyFor(action, payload) && isEditMode ? selectedStageRecord?.data : {}),
          action, ...payload,
          ...(stageKeyFor(action, payload) ? {
            recordMode: isEditMode ? "edit" : "new",
            recordId: editingRecordId,
            recordVersion: isEditMode ? selectedStageRecord?.revision : undefined,
            documentIds: [...new Set([...draftDocumentIds, ...uploadedIds])],
          } : {}),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        const errorMsg = (typeof data.error === "object" ? data.error?.message : data.error) || data.message || "Update failed";
        throw new Error(errorMsg);
      }
      toast.success(data.message || "Stage updated successfully");
      pendingUploadsRef.current = {};
      if (stageKeyFor(action, payload)) { setRecordEditor(null); setFormResetNonce((n) => n + 1); }
      await queryClient.invalidateQueries({ queryKey: ["processing-file-detail", id] });
      if (file?.id && file.id !== id) {
        await queryClient.invalidateQueries({ queryKey: ["processing-file-detail", file.id] });
      }
      await queryClient.invalidateQueries({ queryKey: ["agent-candidate-dossier"] });
      await queryClient.invalidateQueries({ queryKey: ["agent-portal-data"] });
      await queryClient.invalidateQueries({ queryKey: ["agent-full-details"] });
      await queryClient.invalidateQueries({ queryKey: ["agent-candidates"] });
      await query.refetch();
      setTimeout(() => {
        document.querySelector(".workflow-record-history")?.scrollIntoView({ behavior: "smooth", block: "nearest" });
      }, 250);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Error saving stage");
    } finally {
      setSaving(false);
    }
  }

  async function handleHoldSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setActionLoading(true);
    const form = new FormData(e.currentTarget);
    try {
      const res = await fetch(`/api/files/${id}/hold`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          reason: form.get("reason"),
          note: form.get("note") || "Candidate file placed on hold",
          expectedRelease: form.get("expectedRelease") || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error?.message || data.message || "Failed to hold file");
      toast.success("File placed on HOLD successfully!");
      setShowHoldModal(false);
      void query.refetch();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not hold file");
    } finally {
      setActionLoading(false);
    }
  }

  async function handleReleaseHold() {
    if (!confirm("Are you sure you want to release this file from HOLD and resume processing?")) return;
    setActionLoading(true);
    try {
      const res = await fetch(`/api/files/${id}/hold`, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          reason: "Hold released by officer from workspace",
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error?.message || data.message || "Failed to release hold");
      toast.success("File released from HOLD successfully!");
      void query.refetch();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not release hold");
    } finally {
      setActionLoading(false);
    }
  }

  async function handleReturnSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setActionLoading(true);
    try {
      const netRefund = Math.max(0, totalPaid - deductionAmount);
      const res = await fetch(`/api/files/${id}/return`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          reason: "Candidate Cancelled Processing",
          note: "Candidate requested file return and refund calculation",
          financialImpact: netRefund,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error?.message || data.message || "Failed to return file");
      toast.success(`File marked as RETURNED! Net refund: ৳ ${netRefund.toLocaleString()}`);
      setShowReturnModal(false);
      void query.refetch();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not return file");
    } finally {
      setActionLoading(false);
    }
  }

  if (query.isLoading) {
    return (
      <div className="p-12 text-center">
        <p className="text-slate-500 font-semibold animate-pulse">Loading candidate 360° workspace...</p>
      </div>
    );
  }

  if (query.isError || !file) {
    return (
      <div className="p-8 text-center bg-rose-50 border border-rose-200 rounded-xl m-8">
        <p className="text-rose-600 font-bold mb-4">Could not load candidate processing file record.</p>
        <Link data-action-ui="neutral" data-action-size="compact" href="/module/call-center/work-call-list" className="button primary sm">
          <ArrowLeft size={14} /> Back to Office Operations Leads
        </Link>
      </div>
    );
  }

  const grossPackage = Number(file.grossPackage ?? file.contractPackage) || 0;
  const candidateDiscount = Number(file.discount || 0);
  const totalPackageCost = Number(file.packageCost ?? Math.max(0, grossPackage - candidateDiscount));
  const ledger = ledgerTotals(file.payments || [], totalPackageCost);
  const totalPaid = ledger.netPaid;
  const balanceRemaining = ledger.due;
  const advanceAmount = ledger.advance;

  // Suggest the first standard title that has not been used yet (titles must be unique per candidate).
  const usedPaymentTitles = new Set((file.payments || []).map((p) => cleanPaymentType(p.type).replace(/\s+/g, " ").trim().toLowerCase()));
  const nextPaymentTitle =
    ["First Payment Deposit", "Second Payment (Visa Fee)", "Third Payment (Manpower & BMET)", "Final Payment (Flight Clearance)"].find((t) => !usedPaymentTitles.has(t.toLowerCase())) ||
    `Payment ${(file.payments?.length || 0) + 1}`;

  const pendingDiscountRequest = (file.workflowEvents || []).find(
    (ev) => ev.stage === "DISCOUNT_REQUEST" && ev.status === "PENDING"
  );

  const openFileReceipt = (targetPayment?: any, isMasterOnly = false) => {
    if (!file) return;
    const payments = (file.payments || []).map(payment => ({ ...payment, type: cleanPaymentType(payment.type) }));
    const combinedList = buildPaymentReceipts(payments, {
      candidateName: file.candidate.fullName, candidateNo: file.candidate.candidateNo, fileNo: file.fileNo,
      passportNo: file.candidate.passportNo || file.passport?.passportNumber, phone: file.candidate.phone,
      dob: file.candidate.dob ? new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Dhaka" }).format(new Date(file.candidate.dob)) : undefined,
      country: file.country, profession: file.profession, agent: file.agent || "Direct Walk-in", company: file.company,
      totalPackage: totalPackageCost, grossPackage, discount: candidateDiscount,
      officerName: file.assignedTo?.name, collectorName: file.assignedTo?.name || "Accounts Department",
    });
    const match = targetPayment ? combinedList.findIndex(receipt => receipt.sourcePaymentId === targetPayment.id) : 0;
    const targetIdx = isMasterOnly ? 0 : Math.max(0, match);
    setActiveReceiptsList(combinedList);
    setActiveReceiptIndex(targetIdx);
    setActiveReceipt(combinedList[targetIdx]);
  };

  const initials = file.candidate.fullName
    .split(" ")
    .map((n) => n[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

  const phoneClean = file.candidate.phone.replace(/[^+\d]/g, "");

  const embassyRejections = (file.embassyBatchItems as any[])?.filter(
    (it: any) => it.status === "RETURNED" || it.status === "REJECTED"
  ) || [];
  const embassyRejectionCount = embassyRejections.length;

  const currentStageStep = stages.findIndex((s) => s.id === file.currentStage) + 1 || 1;
  const activeStageIndex = stages.findIndex((s) => s.id === activeTab);
  const prevStage = activeStageIndex > 0 ? stages[activeStageIndex - 1] : null;
  const nextStage = activeStageIndex < stages.length - 1 ? stages[activeStageIndex + 1] : null;

  const copyCandidateId = () => {
    navigator.clipboard.writeText(file.candidate.candidateNo);
    toast.success(`Copied Candidate ID ${file.candidate.candidateNo} to clipboard!`);
  };

  const handleCollectPaymentSubmit = async (e: React.FormEvent, skipOverpayCheck = false) => {
    e.preventDefault();
    if (!file || collectAmount <= 0) return;
    {
      const wanted = collectType.replace(/\s+/g, " ").trim().toLowerCase();
      const clash = (file.payments || []).some((p) => cleanPaymentType(p.type).replace(/\s+/g, " ").trim().toLowerCase() === wanted && !["CANCELLED", "VOID", "REFUNDED"].includes(String(p.status).toUpperCase()));
      if (clash) { toast.error(`A payment titled "${collectType}" already exists for this candidate. Use a different title.`); return; }
    }
    if (collectAmount > balanceRemaining && !skipOverpayCheck) {
      setOverpayAlert({ entered: Number(collectAmount), due: balanceRemaining, proceed: () => void handleCollectPaymentSubmit(e, true) });
      return;
    }
    setIsCollectingPayment(true);
    try {
      const generatedRef = collectRef || `REC-${Math.floor(100000 + Math.random() * 900000)}`;
      const res = await paymentRequest("/api/payment-collection", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fileId: file.id,
          candidateId: file.candidate.id,
          amount: Number(collectAmount),
          type: collectType,
          method: collectMethod,
          reference: generatedRef,
          notes: collectNotes,
        }),
      });
      const resJson = await res.json();
      if (!res.ok) throw new Error(resJson.error?.message || resJson.message || "Failed to record payment");

      toast.success(`Payment of ৳ ${Number(collectAmount).toLocaleString()} collected successfully!`);
      setShowCollectModal(false);

      await queryClient.invalidateQueries({ queryKey: ["processing-file", id] });
      await query.refetch();

      setActiveReceipt({
        receiptNo: resJson.data?.receipts?.[0]?.receiptNo || generatedRef,
        date: new Date().toLocaleDateString("en-GB"),
        candidateName: file.candidate.fullName,
        candidateNo: file.candidate.candidateNo,
        fileNo: file.fileNo,
        passportNo: file.candidate.passportNo || file.passport?.passportNumber,
        phone: file.candidate.phone,
        country: file.country,
        profession: file.profession,
        agent: file.agent || "Direct Walk-in",
        company: file.company || "Direct Sponsor",
        currentStage: file.currentStage || "Active",
        paymentType: collectType,
        paymentMethod: collectMethod,
        referenceNo: generatedRef,
        amount: Number(collectAmount),
        previouslyPaid: totalPaid,
        totalPaid: totalPaid + Number(collectAmount),
        totalPackage: totalPackageCost,
        officerName: "Counter Cashier",
        notes: collectNotes,
      });
    } catch (err: any) {
      toast.error(err.message || "Failed to collect payment");
    } finally {
      setIsCollectingPayment(false);
    }
  };

  const stageNavigation = (
    <div className="stage-nav-bar bg-white p-3.5 rounded-2xl border border-slate-200 shadow-xs flex items-center justify-between mt-4">
                  <div>
                    {prevStage ? (
                      <button data-action-ui="neutral" data-action-size="normal"
                        type="button"
                        onClick={() => setActiveTab(prevStage.id)}
                        className="stage-nav-btn prev"
                        title={`Go back to ${prevStage.label}`}
                      >
                        <ChevronLeft size={16} /> Previous: {prevStage.label}
                      </button>
                    ) : (
                      <span className="text-xs text-slate-400 font-semibold px-2">Initial Milestone</span>
                    )}
                  </div>

                  <div className="pipeline-stage-nav-active hidden sm:flex items-center gap-2 text-xs font-semibold text-slate-500">
                    <span>Active: <b className="text-slate-800">{stages[activeStageIndex]?.label || activeTab}</b></span>
                    <span>·</span>
                    <span>Step {activeStageIndex + 1} of {stages.length}</span>
                    {activeTab === "Flight" && <small>Final Departure Milestone</small>}
                  </div>

                  <div>
                    {nextStage ? (
                      <button data-action-ui="neutral" data-action-size="normal"
                        type="button"
                        onClick={() => setActiveTab(nextStage.id)}
                        className="stage-nav-btn next"
                        title={`Proceed to ${nextStage.label}`}
                      >
                        Next: {nextStage.label} <ChevronRight size={16} />
                      </button>
                    ) : (
                      <span className="text-xs text-emerald-700 font-bold bg-emerald-50 border border-emerald-200 px-3 py-1.5 rounded-lg flex items-center gap-1.5">
                        {activeTab === "Flight" ? "Final Step" : <><Check size={13} /> Final Departure Milestone</>}
                      </span>
                    )}
                  </div>
                </div>
  );

  return (
    <div className={`file-workspace-page workspace-design-page ${mainView === "pipeline" ? "pipeline-design-page" : ""}`}>
      <section className="print-report" aria-hidden="true">
        <h1>Candidate Statement</h1>
        <div className="print-report-meta">
          <span>Candidate No: <b>{file.candidate.candidateNo}</b></span>
          <span>File No: <b>{file.fileNo}</b></span>
          <span>Printed: {new Date().toLocaleString("en-GB")}</span>
        </div>

        <h2>Candidate Information</h2>
        <table className="kv">
          <tbody>
            <tr><th>Full Name</th><td>{file.candidate.fullName}</td><th>Phone</th><td>{file.candidate.phone || "-"}</td></tr>
            <tr><th>Passport No</th><td>{file.candidate.passportNo || file.passport?.passportNumber || "-"}</td><th>National ID</th><td>{file.candidate.nationalId || "-"}</td></tr>
            <tr><th>Destination</th><td>{file.country || "-"}</td><th>Profession</th><td>{file.profession || file.candidate.profession || "-"}</td></tr>
            <tr><th>Current Stage</th><td>{file.currentStage || "-"}</td><th>Status</th><td>{file.status || "-"}</td></tr>
            <tr><th>Agent / Referral</th><td>{file.agent || file.candidate.agentName || "Direct"}</td><th>Company / Sponsor</th><td>{file.company || file.companyRecord?.name || "-"}</td></tr>
            <tr><th>Branch Office</th><td colSpan={3}>{file.office?.name || "-"}</td></tr>
          </tbody>
        </table>

        <h2>Payment Summary</h2>
        <table className="kv">
          <tbody>
            <tr>
              <th>Package Rate</th><td>{grossPackage.toLocaleString()} BDT</td>
              <th>Discount</th><td>{candidateDiscount.toLocaleString()} BDT</td>
              <th>Net Package</th><td>{totalPackageCost.toLocaleString()} BDT</td>
            </tr>
            <tr>
              <th>Total Paid</th><td>{ledger.grossPaid.toLocaleString()} BDT</td>
              <th>Refunded</th><td>{ledger.refunded.toLocaleString()} BDT</td>
              <th>{advanceAmount > 0 ? "Advance Extra" : "Due Amount"}</th><td><b>{(advanceAmount > 0 ? advanceAmount : balanceRemaining).toLocaleString()} BDT</b></td>
            </tr>
          </tbody>
        </table>

        <h2>Payment Transactions</h2>
        <table>
          <thead>
            <tr><th>SL</th><th>Date</th><th>Receipt / Ref</th><th>Type</th><th>Method</th><th>Collected By</th><th className="num">Amount</th><th className="num">Refunded</th></tr>
          </thead>
          <tbody>
            {(file.payments || []).length === 0 ? (
              <tr><td colSpan={8}>No payment transactions recorded yet.</td></tr>
            ) : (
              (file.payments || []).map((p, idx) => (
                <tr key={p.id}>
                  <td>{idx + 1}</td>
                  <td>{new Date(p.collectedAt || p.createdAt).toLocaleDateString("en-GB")}</td>
                  <td>{p.referenceNo || p.reference || "-"}</td>
                  <td>{cleanPaymentType(p.type)}</td>
                  <td>{p.method || "-"}</td>
                  <td>{p.collector || "-"}</td>
                  <td className="num">{Number(p.amount).toLocaleString()}</td>
                  <td className="num">{(p.refunds || []).filter((r) => ["Refunded", "Completed"].includes(r.status)).reduce((sum, r) => sum + Number(r.amount), 0).toLocaleString()}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </section>

      <div className="pipeline-breadcrumb">DASHBOARD / CANDIDATES / {file.candidate.candidateNo}</div>

      {/* Incoming Transfer Banner */}
      {isPendingIncomingTransfer && file?.activeTransfer && !isAccountant && (
        <div style={{
          background: "#fffbeb",
          border: "2px solid #f59e0b",
          color: "#92400e",
          padding: "16px 20px",
          borderRadius: "12px",
          marginBottom: "18px",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          flexWrap: "wrap",
          gap: "14px",
          boxShadow: "0 4px 6px -1px rgba(245, 158, 11, 0.15)"
        }}>
          <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
            <span style={{ fontSize: "28px" }}>📥</span>
            <div>
              <h4 style={{ margin: "0 0 2px", fontSize: "15px", fontWeight: 800, color: "#92400e" }}>
                Incoming Candidate Transfer Pending Acceptance
              </h4>
              <p style={{ margin: 0, fontSize: "13px", color: "#b45309" }}>
                <strong>{file.activeTransfer.senderName}</strong> transferred this candidate dossier to your desk.
                {file.activeTransfer.reason && <> Note: &quot;{file.activeTransfer.reason}&quot;</>}
                <br />
                <span style={{ fontWeight: 700, color: "#78350f" }}>You must accept this transfer before you can edit or progress pipeline stages.</span>
              </p>
            </div>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
            <button
              data-action-ui="primary"
              data-action-size="normal"
              type="button"
              disabled={acceptingTransfer}
              onClick={handleAcceptTransfer}
              style={{
                background: "#16a34a",
                color: "#fff",
                fontWeight: 800,
                border: "none",
                padding: "8px 18px",
                borderRadius: "8px",
                cursor: "pointer",
                display: "inline-flex",
                alignItems: "center",
                gap: "6px",
              }}
            >
              <Check size={14} /> {acceptingTransfer ? "Accepting..." : "✓ Accept to My Desk"}
            </button>
            <button
              data-action-ui="neutral"
              data-action-size="normal"
              type="button"
              disabled={acceptingTransfer}
              onClick={() => setRejectingTransferPrompt(true)}
              style={{
                background: "#fee2e2",
                color: "#dc2626",
                border: "1px solid #fca5a5",
                fontWeight: 700,
                padding: "8px 14px",
                borderRadius: "8px",
                cursor: "pointer",
                display: "inline-flex",
                alignItems: "center",
                gap: "6px",
              }}
            >
              <XCircle size={14} /> Decline
            </button>
            <button
              data-action-ui="secondary"
              data-action-size="normal"
              type="button"
              onClick={() => setShowTransferHistory(true)}
              style={{
                background: "#fff",
                color: "#7c3aed",
                border: "1px solid #ddd6fe",
                fontWeight: 700,
                padding: "8px 14px",
                borderRadius: "8px",
                cursor: "pointer",
                display: "inline-flex",
                alignItems: "center",
                gap: "6px",
              }}
            >
              <Clock size={14} /> Transfer Log
            </button>
          </div>
        </div>
      )}

      {/* Outgoing Transfer Banner (Waiting for acceptance) */}
      {isPendingOutgoingTransfer && file?.activeTransfer && !isAccountant && (
        <div style={{
          background: "#fffbeb",
          border: "1.5px solid #fde68a",
          color: "#92400e",
          padding: "14px 18px",
          borderRadius: "10px",
          marginBottom: "16px",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          flexWrap: "wrap",
          gap: "12px",
          boxShadow: "0 1px 3px rgba(0,0,0,0.05)"
        }}>
          <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
            <span style={{ fontSize: "20px" }}>⏳</span>
            <div>
              <span style={{ fontSize: "14px", fontWeight: 800, color: "#92400e" }}>
                Transferred to {file.activeTransfer.recipientName || "Colleague"} (Not Accepted Yet)
              </span>
              <p style={{ margin: "2px 0 0", fontSize: "12.5px", color: "#b45309" }}>
                This file remains on your desk until accepted by {file.activeTransfer.recipientName}. You can cancel this transfer if needed.
              </p>
            </div>
          </div>
          <div style={{ display: "flex", gap: "8px" }}>
            <button
              data-action-ui="neutral"
              data-action-size="compact"
              type="button"
              disabled={cancellingTransfer}
              onClick={handleCancelTransfer}
              style={{
                background: "#fef2f2",
                color: "#dc2626",
                border: "1px solid #fecaca",
                fontWeight: 700,
                padding: "6px 14px",
                borderRadius: "8px",
                cursor: "pointer",
              }}
            >
              {cancellingTransfer ? "Cancelling..." : "Cancel Transfer"}
            </button>
            <button
              data-action-ui="secondary"
              data-action-size="compact"
              type="button"
              onClick={() => setShowTransferHistory(true)}
              style={{
                background: "#fff",
                color: "#7c3aed",
                border: "1px solid #ddd6fe",
                fontWeight: 700,
                padding: "6px 14px",
                borderRadius: "8px",
                cursor: "pointer",
              }}
            >
              Transfer Log
            </button>
          </div>
        </div>
      )}

      {isLockedByOtherOfficer && !isPendingIncomingTransfer && !isAccountant && (
        <div style={{
          background: "#fffbeb",
          border: "1px solid #fde68a",
          color: "#92400e",
          padding: "12px 18px",
          borderRadius: "8px",
          marginBottom: "16px",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          fontSize: "13px",
          fontWeight: 600,
          boxShadow: "0 1px 3px rgba(0,0,0,0.05)"
        }}>
          <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
            <span style={{ fontSize: "16px" }}>🔒</span>
            <span>Active Assignment Lock: This candidate file is currently handled by <strong>{file.assignedTo?.name || "another officer"}</strong>. You are in <strong>View-Only Mode</strong> to prevent conflicting changes.</span>
          </div>
        </div>
      )}

      {isUnassignedFile && !isAccountant && (
        <div style={{
          background: "#eff6ff",
          border: "1px solid #bfdbfe",
          color: "#1e40af",
          padding: "12px 18px",
          borderRadius: "8px",
          marginBottom: "16px",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          fontSize: "13px",
          fontWeight: 600,
          boxShadow: "0 1px 3px rgba(0,0,0,0.05)"
        }}>
          <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
            <span style={{ fontSize: "16px" }}>⚡</span>
            <span>Unassigned Pool File: This candidate file is open in the office pool and has not yet been assigned to any officer.</span>
          </div>
          <button
            data-action-ui="primary"
            data-action-size="normal"
            type="button"
            disabled={actionLoading}
            onClick={async () => {
              setActionLoading(true);
              try {
                const res = await fetch(`/api/files/${file.id}/claim`, { method: "POST" });
                const json = await res.json();
                if (!res.ok) throw new Error(json.error || "Failed to claim file");
                toast.success("File assigned to your desk!");
                query.refetch();
              } catch (e: any) {
                toast.error(e.message || "Failed to claim");
              } finally {
                setActionLoading(false);
              }
            }}
            style={{ borderRadius: "6px", fontWeight: 700, padding: "6px 14px", background: "#0284c7", color: "white", border: "none", cursor: "pointer" }}
          >
            Claim File to My Desk
          </button>
        </div>
      )}
      {/* 1. HERO CANDIDATE 360 COMMAND BAR */}
      <div className="candidate-hero-card">
        <div className="hero-top-row">
          <div className="hero-profile-info">
            <div
              className="hero-avatar"
              style={{
                cursor: "pointer",
                position: "relative",
                overflow: "hidden",
              }}
              onClick={() => setShowEditBioModal(true)}
              title="Click to edit candidate profile bio & photo"
            >
              {file.candidate.photo && !profilePhotoFailed ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={`/api/candidates/${file.candidate.id}/photo?v=${file.candidate.updatedAt ? new Date(file.candidate.updatedAt).getTime() : Date.now()}`}
                  alt={file.candidate.fullName}
                  onError={() => setProfilePhotoFailed(true)}
                  style={{ width: "100%", height: "100%", objectFit: "cover" }}
                />
              ) : (
                initials
              )}
              <div
                style={{
                  position: "absolute",
                  bottom: 0,
                  left: 0,
                  right: 0,
                  background: "rgba(15, 23, 42, 0.6)",
                  display: "grid",
                  placeItems: "center",
                  padding: "3px 0",
                }}
              >
                <Camera size={12} color="#fff" />
              </div>
            </div>

            <div className="hero-name-section">
              <h1>
                <span>{file.candidate.fullName}</span>
                {file.status === "REJECTED" || (file.currentStage && file.currentStage.toLowerCase().includes("reject")) ? (
                  <span
                    className="pipeline-file-status status-rejected"
                    style={{ background: "#fee2e2", color: "#dc2626", border: "1px solid #fca5a5", fontWeight: 800 }}
                  >
                    ✕ Embassy : Reject {embassyRejectionCount > 0 ? `(${embassyRejectionCount}x)` : ""}
                  </span>
                ) : (
                  <span className={`pipeline-file-status status-${file.status.toLowerCase()}`}>
                    {file.status === "COMPLETED" && "✓ "}{file.status}
                  </span>
                )}
                {embassyRejectionCount > 0 && file.status !== "REJECTED" && (
                  <span
                    style={{ fontSize: "11px", padding: "2px 8px", borderRadius: "12px", background: "#fef3c7", color: "#b45309", border: "1px solid #fde68a", fontWeight: 700 }}
                    title={`Candidate has ${embassyRejectionCount} previous Embassy rejection(s)`}
                  >
                    ⚠️ {embassyRejectionCount}x Prev. Embassy Reject
                  </span>
                )}
              </h1>

              <div className="hero-badges-row">
                <button data-action-ui="secondary" data-action-size="compact"
                  type="button"
                  onClick={copyCandidateId}
                  className="badge-file flex items-center gap-1.5 hover:bg-slate-800 transition-colors cursor-pointer"
                  title="Click to copy Candidate ID"
                >
                  <span>{file.candidate.candidateNo}</span>
                  <Copy size={11} className="opacity-70" />
                </button>
                <span className="badge-file bg-slate-100 text-slate-800 border border-slate-200 font-semibold">
                  {file.fileNo}
                </span>
                <span className="badge-country">
                  {getCountryFlagEmoji(undefined, file.country)} {file.country}
                </span>
                <span
                  className="badge-current-stage"
                  style={
                    file.currentStage && file.currentStage.toLowerCase().includes("reject")
                      ? { background: "#fef2f2", color: "#dc2626", borderColor: "#fecaca" }
                      : undefined
                  }
                >
                  <span aria-hidden="true">{file.currentStage.toLowerCase().includes("reject") ? "✕" : file.currentStage === "Flight" ? "✈" : "●"}</span>
                  Stage: <b>{file.currentStage}</b>
                </span>
                {file.agent && file.agent !== "Direct" && file.agent !== "Direct Office" ? (
                  <Link
                    href={file.agentRecord?.id ? `/agents/${file.agentRecord.id}` : `/module/agents/agent-list?q=${encodeURIComponent(file.agent)}`}
                    className="badge-country"
                    style={{ background: "#f5f3ff", color: "#6d28d9", borderColor: "#ddd6fe", textDecoration: "none", fontWeight: 700 }}
                    title="Click to view Agent Partner Profile"
                  >
                    {file.agentRecord?.name || file.agent}
                  </Link>
                ) : (
                  <span className="badge-country">
                    Direct Office
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Smart Quick Action Toolbar */}
          <div className="hero-actions">
            <a data-action-ui="secondary" data-action-size="normal"
              href={`tel:${phoneClean}`}
              className="profile-btn profile-btn-emerald-solid"
              title="Call Candidate Phone"
            >
              📞 Call Candidate
            </a>

            {phoneClean && (
              <a data-action-ui="secondary" data-action-size="normal"
                href={`https://wa.me/${whatsappDigits(phoneClean)}`}
                target="_blank"
                rel="noopener noreferrer"
                className="profile-btn profile-btn-emerald"
                title="Open WhatsApp Chat"
              >
                💬 WhatsApp
              </a>
            )}

            <button data-action-ui="secondary" data-action-size="normal"
              type="button"
              className="profile-btn profile-btn-blue"
              onClick={() => window.print()}
              title="Print candidate payment statement"
            >
              📄 Print Statement
            </button>

            <button data-action-ui="secondary" data-action-size="normal"
              type="button"
              className="profile-btn profile-btn-blue"
              onClick={() => openFileReceipt(undefined, true)}
              title="Print Official Master Money Receipt"
            >
              🖨 Print Receipt
            </button>

            {/* Counter cashier deposit: Accounts & Cashier, Super Administrator and Processing Officer */}
            {(isAccountant || isSuperAdmin || isProcessingManager) && (
              <button
                type="button"
                className="profile-btn"
                style={{
                  background: "#007aff",
                  color: "#ffffff",
                  border: "none",
                  fontWeight: 600,
                  fontSize: "12px",
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "6px",
                  boxShadow: "0 1px 3px rgba(0, 122, 255, 0.3)",
                  cursor: "pointer",
                  whiteSpace: "nowrap",
                  borderRadius: "15px",
                  padding: "0 14px",
                  height: "30px",
                }}
                onClick={() => {
                  setCollectAmount(balanceRemaining > 0 ? Math.min(balanceRemaining, 50000) : 50000);
                  setCollectType(totalPaid > 0 ? "Second Payment (Visa Fee)" : "First Payment (Medical Deposit)");
                  setCollectMethod("Cash at Office");
                  setCollectRef(`REC-${Math.floor(100000 + Math.random() * 900000)}`);
                  setCollectNotes("");
                  setShowCollectModal(true);
                }}
                title="Collect Payment from Candidate"
              >
                <CreditCard size={13} strokeWidth={2.2} />
                <span>Collect Payment</span>
              </button>
            )}

            {!isAccountant && (
              <>
                <button data-action-ui="secondary" data-action-size="normal"
                  type="button"
                  onClick={() => setShowEditBioModal(true)}
                  className="profile-btn profile-btn-neutral"
                  title="Edit Candidate Registration Details & Profile Photo"
                >
                  ✏ Edit Profile
                </button>

                <button data-action-ui="secondary" data-action-size="normal"
                  type="button"
                  onClick={() => setShowTransferHistory(true)}
                  className="profile-btn profile-btn-purple"
                  title="View Complete Candidate Transfer & Handover Log"
                  style={{ color: "#7c3aed", borderColor: "#ddd6fe" }}
                >
                  <Clock size={13} /> Transfer Log ({file.transferHistory?.length || 0})
                </button>
              </>
            )}

            {file.agent && file.agent !== "Direct" && file.agent !== "Direct Office" && (
              <Link data-action-ui="secondary" data-action-size="normal"
                href={file.agentRecord?.id ? `/agents/${file.agentRecord.id}` : `/module/agents/agent-list?q=${encodeURIComponent(file.agent)}`}
                className="profile-btn profile-btn-purple"
                title="Open Agent Partner Profile"
              >
                Agent Profile →
              </Link>
            )}

            {!isAccountant && (
              <>
                {file.status === "HOLD" ? (
                  <button data-action-ui="success" data-action-size="normal"
                    type="button"
                    className="profile-btn profile-btn-emerald"
                    disabled={!canEditFile || (!allows("exceptions", "hold") && !allows("exceptions", "reprocess"))}
                    onClick={handleReleaseHold}
                    title="Release File From Hold"
                  >
                    <Play size={14} /> Release Hold
                  </button>
                ) : (
                  <button data-action-ui="warning" data-action-size="normal"
                    type="button"
                    className="profile-btn profile-btn-amber"
                    disabled={!canEditFile || !allows("exceptions", "hold")}
                    onClick={() => setShowHoldModal(true)}
                    title="Put File On Hold"
                  >
                    ⏸ Hold File
                  </button>
                )}

                <button data-action-ui="danger" data-action-size="normal"
                  type="button"
                  className="profile-btn profile-btn-rose"
                  disabled={!canEditFile || !allows("exceptions", "return")}
                  onClick={() => setShowReturnModal(true)}
                  title="Process Candidate File Return & Refund"
                >
                  ↩ Return &amp; Refund
                </button>
              </>
            )}
          </div>
        </div>

        {/* Upgraded Candidate Vital Info Cards Grid */}
        <div className="vital-info-grid">
          {/* Card 1: Passport */}
          <div className="vital-card">
            <div className="vital-icon-wrap indigo">
              <FileText size={18} />
            </div>
            <div className="vital-body">
              <span className="vital-label">Passport Number</span>
              <div className="vital-passport-row">
                <span className="vital-value font-mono">
                  {file.candidate.passportNo || file.passport?.passportNumber || "Not recorded"}
                </span>
                {(attachedFiles["passport"] || file.passport?.passportNumber) && (
                  <button data-action-ui="secondary" data-action-size="icon"
                    type="button"
                    onClick={() =>
                      setActiveDoc({
                        candidateName: file.candidate.fullName,
                        passportNo: file.candidate.passportNo || file.passport?.passportNumber,
                        candidateNo: file.candidate.candidateNo,
                        country: file.country,
                        profession: file.profession,
                        company: file.company,
                        title: "Scanned Passport Copy",
                        category: "passport",
                        url: attachedFiles["passport"]?.url || passportPreviewUrl || file.passport?.scanUrl,
                        backUrl: attachedFiles["passport_back"]?.url || passportBackPreviewUrl || file.passport?.backScanUrl || undefined,
                        fileNumber: file.fileNo,
                        verifiedStatus: "Verified Valid",
                      })
                    }
                    className="vital-quick-preview-btn"
                    title="View Scanned Passport"
                  >
                    <Eye size={13} />
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Card 2: Profession / Trade */}
          <div className="vital-card">
            <div className="vital-icon-wrap blue">
              <Briefcase size={18} />
            </div>
            <div className="vital-body">
              <span className="vital-label">Profession / Trade</span>
              <span className="vital-value">{file.profession || "General Worker"}</span>
            </div>
          </div>

          {/* Card 3: Company / Sponsor */}
          <div className="vital-card">
            <div className="vital-icon-wrap emerald">
              <Building2 size={18} />
            </div>
            <div className="vital-body">
              <span className="vital-label">Company / Sponsor</span>
              <span className="vital-value">
                {file.company || (isDubai ? "Dubai Employer LLC" : "Saudi Binladen Group")}
              </span>
            </div>
          </div>

          {/* Card 4: Agent / Referral Partner */}
          <div className="vital-card">
            <div className="vital-icon-wrap purple">
              <Users size={18} />
            </div>
            <div className="vital-body">
              <span className="vital-label">Agent / Referral</span>
              <span className="vital-value">
                {file.agent && file.agent !== "Direct" && file.agent !== "Direct Office" ? (
                  <Link
                    href={file.agentRecord?.id ? `/agents/${file.agentRecord.id}` : `/module/agents/agent-list?q=${encodeURIComponent(file.agent)}`}
                    className="text-purple-700 hover:underline"
                  >
                    {file.agentRecord?.name || file.agent}
                  </Link>
                ) : (
                  "Direct Office"
                )}
              </span>
            </div>
          </div>

          {/* Card 5: Assigned Officer */}
          <div className="vital-card">
            <div className="vital-icon-wrap amber">
              <UserCheck size={18} />
            </div>
            <div className="vital-body">
              <span className="vital-label">Desk Officer</span>
              <span className="vital-value">{file.assignedTo?.name || "Senior Desk Officer"}</span>
            </div>
          </div>

          {/* Card 6: Branch Office */}
          <div className="vital-card">
            <div className="vital-icon-wrap slate">
              <MapPin size={18} />
            </div>
            <div className="vital-body">
              <span className="vital-label">Branch Office</span>
              <span className="vital-value">
                {typeof file.candidate.office === "object" ? (file.candidate.office?.name || "—") : (file.office?.name || "Dhaka Head Office")}
              </span>
            </div>
          </div>
        </div>


      </div>

      {!isAccountant && (
        <section className="pipeline-progress-card" aria-label="Recruitment Workflow Progress">
          <div className="pipeline-progress-header">
            <div>
              <h2>Stage {currentStageStep} of {stages.length}: {file.currentStage}</h2>
              <p>Recruitment Workflow Progress</p>
            </div>
            <span className="pipeline-progress-summary">
              ✓ {completedCount} of {stages.length} Milestones Done ({progressPercent}%)
            </span>
          </div>
          <div className="pipeline-progress-track" role="progressbar" aria-label="Workflow completion"
            aria-valuemin={0} aria-valuemax={100} aria-valuenow={progressPercent}>
            <div style={{ width: `${progressPercent}%` }} />
          </div>
          <div className="pipeline-steps">
            {stages.map((stage) => {
              const completed = isStageDone(stage);
              const uploadedOnly = completed && !isStageCompleted(stage.id);
              const selected = stage.id === activeTab;
              const current = stage.id === file.currentStage;
              const stageRecords = file.stageHistory?.records.filter(r => r.stageKey === stage.code && !r.trashedAt) || [];
              const currentRecord = stageRecords.find(r => r.isCurrent);
              const statusText = currentRecord ? recordStatus(currentRecord) : "";
              const countText = stageRecords.length === 1 ? "1 record" : `${stageRecords.length} records`;
              const historyText = stageRecords.length > 0 ? `${countText}${statusText ? ` · ${statusText}` : ""}` : "";
              const subtitleText = completed ? (uploadedOnly ? "✓ Document uploaded" : "✓ Completed") : current ? "● In Progress" : stage.subtitle;
              return (
                <button key={stage.id} type="button" aria-pressed={selected}
                  className={`pipeline-step ${completed ? "completed" : ""} ${selected ? "selected" : ""}`}
                  onClick={() => { setActiveTab(stage.id); setMainView("pipeline"); }}>
                  <span className="pipeline-step-top">
                    <span>STEP {stage.stepNo}</span>
                    <span className="pipeline-step-marker">
                      {selected && stage.id === "Flight" ? "✈" : completed ? "✓" : stage.stepNo}
                    </span>
                  </span>
                  <strong title={stage.label}>{stage.label}</strong>
                  <small title={subtitleText}>{subtitleText}</small>
                  {historyText && (
                    <small className="pipeline-step-meta" title={historyText}>
                      {historyText}
                    </small>
                  )}
                </button>
              );
            })}
          </div>
        </section>
      )}

      {/* 2. 360° WORKSPACE MAIN NAVIGATION SEGMENTED TABS */}
      <div className="workspace-view-tabs">
        {!isAccountant && (
          <button
            type="button"
            className={`view-tab-btn ${mainView === "pipeline" ? "active" : ""}`}
            onClick={() => setMainView("pipeline")}
          >
            <span className="pipeline-tab-symbol">{activeStageIndex+1}</span> Workflow Pipeline
            <span className={`text-[10px] px-2 py-0.5 rounded-full font-bold ${mainView === "pipeline" ? "bg-white/20 text-white" : "bg-slate-100 text-slate-600"}`}>
              Step {stages.findIndex((s) => s.id === activeTab) + 1}/{stages.length}
            </span>
          </button>
        )}
        <button
          type="button"
          className={`view-tab-btn ${mainView === "dossier" ? "active" : ""}`}
          onClick={() => setMainView("dossier")}
        >
          <span className="pipeline-tab-symbol">📋</span> 360° Candidate Dossier
          <span className={`text-[10px] px-2 py-0.5 rounded-full font-bold ${mainView === "dossier" ? "bg-white/20 text-white" : "bg-slate-100 text-slate-600"}`}>
            Profile &amp; files
          </span>
        </button>
        <button
          type="button"
          className={`view-tab-btn ${mainView === "ledger" ? "active" : ""}`}
          onClick={() => setMainView("ledger")}
        >
          <span className="pipeline-tab-symbol">৳</span> Financial Ledger
          <span className={`text-[10px] px-2 py-0.5 rounded-full font-bold ${mainView === "ledger" ? "bg-white/20 text-white" : "bg-emerald-50 text-emerald-700 border border-emerald-200"}`}>
            ৳ {totalPaid.toLocaleString()} Paid
          </span>
        </button>
        <button
          type="button"
          className={`view-tab-btn ${mainView === "timeline" ? "active" : ""}`}
          onClick={() => setMainView("timeline")}
        >
          <span className="pipeline-tab-symbol">🗒</span> Activity &amp; Notes
          {file.candidate.calls?.length ? (
            <span className={`text-[10px] px-2 py-0.5 rounded-full font-bold ${mainView === "timeline" ? "bg-white/20 text-white" : "bg-slate-100 text-slate-600"}`}>
              {file.candidate.calls.length} Logs
            </span>
          ) : null}
        </button>
      </div>

      {/* 3. MAIN CONTENT BODY BASED ON SELECTED VIEW */}
      {!isAccountant && mainView === "pipeline" && (
        <>
            {/* Two-Column Layout: Active Stage Form (Left) & Sticky Widgets (Right) */}
            <div className="file-main-grid">
              <div className="file-content-area">
                <div ref={stageFormRef} key={formRecordKey} className={canEditFile ? undefined : "stage-view-only"}>
                {!canEditFile && (
                  <div className="stage-view-only-notice" role="status">
                    <Lock size={14} aria-hidden="true" />
                    <span>View only. You can follow this candidate through the pipeline and open or download the scans, but not change this step.</span>
                  </div>
                )}
                {/* 1. Passport Form */}
                {activeTab === "Passport Entry" && (
                  <div className="stage-card">
                    <div className="stage-card-header">
                      <div style={{ minWidth: 0, flex: "1 1 auto" }}>
                        <h2>📘 1. Passport Entry &amp; Verification</h2>
                        <p>Verify candidate original passport, validity, and bio data accuracy.</p>
                      </div>
                      <div className="stage-card-header-actions" style={{ display: "flex", gap: "8px", alignItems: "center", justifyContent: "flex-end", flexShrink: 0, flexWrap: "nowrap", marginLeft: "auto" }}>
                        {canEditFile && (
                          <button
                            type="button"
                            className="history-new stage-new-record-btn"
                            disabled={saving || workflowOCRBusy || isScanningOCR}
                            onClick={() => handleNewRecord("PASSPORT")}
                          >
                            <Plus size={14} /> New Record
                          </button>
                        )}
                        <button data-action-ui="secondary" data-action-size="normal"
                          type="button"
                          className="payment-receipt-btn"
                          onClick={() =>
                            setActiveDoc({
                              candidateName: file.candidate.fullName,
                              passportNo: file.candidate.passportNo || file.passport?.passportNumber,
                              candidateNo: file.candidate.candidateNo,
                              country: file.country,
                              profession: file.profession,
                              company: file.company,
                              title: "Scanned Passport Copy",
                              category: "passport",
                              url: attachedFiles["passport"]?.url || passportPreviewUrl || file.passport?.scanUrl,
                              backUrl: attachedFiles["passport_back"]?.url || passportBackPreviewUrl || file.passport?.backScanUrl || undefined,
                              fileNumber: file.fileNo,
                              verifiedStatus: "Verified Valid",
                            })
                          }
                        >
                          <Eye size={14} /> View Passport Scan {(attachedFiles["passport"] || file.passport?.scanUrl || passportPreviewUrl) && "✓"}
                        </button>
                        {(passportBackPreviewUrl || attachedFiles["passport_back"]?.url) && (
                          <button data-action-ui="secondary" data-action-size="normal"
                            type="button"
                            className="payment-receipt-btn"
                            onClick={() =>
                              setActiveDoc({
                                candidateName: file.candidate.fullName,
                                passportNo: file.candidate.passportNo || file.passport?.passportNumber,
                                candidateNo: file.candidate.candidateNo,
                                country: file.country,
                                profession: file.profession,
                                company: file.company,
                                title: "Scanned Passport Copy (Back / Address Page)",
                                category: "passport_back",
                                url: attachedFiles["passport"]?.url || passportPreviewUrl || file.passport?.scanUrl,
                                backUrl: attachedFiles["passport_back"]?.url || passportBackPreviewUrl || file.passport?.backScanUrl || undefined,
                                fileNumber: file.fileNo,
                                verifiedStatus: "Verified Valid",
                              })
                            }
                          >
                            <Eye size={14} /> View Back Scan ✓
                          </button>
                        )}
                      </div>
                    </div>
                    <div className="stage-guidance-banner">
                      <Sparkles size={16} className="text-indigo-600 shrink-0" />
                      <span><b>Stage Information:</b> Enter or update candidate original passport details and save.</span>
                    </div>
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        void handleStageUpdate("update-passport", {
                          passportNumber: passportNoVal,
                          issueDate: issueDateVal,
                          expiryDate: expiryDateVal,
                          verificationStatus: verificationStatusVal,
                          passportStatus: passportStatusVal,
                          documentId: attachedFiles["passport"]?.documentId,
                          fullName: candidateFullNameVal,
                          givenName: givenNameVal,
                          surname: surnameVal,
                          dob: dobVal,
                          age: ageVal,
                          gender: genderVal,
                          nationality: nationalityVal,
                          placeOfBirth: placeOfBirthVal,
                          fatherName: fatherNameVal,
                          motherName: motherNameVal,
                          nid: nidVal,
                          address: passportAddressVal,
                        });
                      }}
                    >
                      <div className="passport-form-grid form-grid" style={{ marginTop: "14px" }}>
                        {/* Row 1: Upload Passport (spans 2) & Passport No (spans 1) */}
                        <div className="passport-upload-row">
                          <div className="passport-upload-header">
                            <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                              <span className="passport-upload-label">Upload Passport</span>
                              {(passportPreviewUrl || attachedFiles["passport"]?.url || file.passport?.scanUrl) && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setActiveDoc({
                                      candidateName: file.candidate.fullName,
                                      passportNo: file.candidate.passportNo || file.passport?.passportNumber,
                                      candidateNo: file.candidate.candidateNo,
                                      country: file.country,
                                      profession: file.profession,
                                      company: file.company,
                                      title: "Scanned Passport Copy",
                                      category: "passport",
                                      url: attachedFiles["passport"]?.url || passportPreviewUrl || file.passport?.scanUrl,
                                      backUrl: attachedFiles["passport_back"]?.url || passportBackPreviewUrl || file.passport?.backScanUrl || undefined,
                                      fileNumber: file.fileNo,
                                      verifiedStatus: "Verified Valid",
                                    })
                                  }
                                  style={{
                                    background: "#eaf2ff",
                                    border: "1px solid #bfdbfe",
                                    color: "#007aff",
                                    borderRadius: "6px",
                                    fontSize: "11px",
                                    fontWeight: 600,
                                    cursor: "pointer",
                                    padding: "1px 7px",
                                    display: "inline-flex",
                                    alignItems: "center",
                                    gap: "3px",
                                  }}
                                >
                                  <Eye size={11} /> View Scan
                                </button>
                              )}
                            </div>
                            {passportBackFile || passportBackPreviewUrl ? (
                              <span className="passport-back-status">
                                ✓ Back Page Added
                                {(passportBackPreviewUrl || attachedFiles["passport_back"]?.url) && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setActiveDoc({
                                        candidateName: file.candidate.fullName,
                                        passportNo: file.candidate.passportNo || file.passport?.passportNumber,
                                        candidateNo: file.candidate.candidateNo,
                                        country: file.country,
                                        profession: file.profession,
                                        company: file.company,
                                        title: "Scanned Passport Copy (Back / Address Page)",
                                        category: "passport_back",
                                        url: attachedFiles["passport"]?.url || passportPreviewUrl || file.passport?.scanUrl,
                                        backUrl: attachedFiles["passport_back"]?.url || passportBackPreviewUrl || file.passport?.backScanUrl || undefined,
                                        fileNumber: file.fileNo,
                                        verifiedStatus: "Verified Valid",
                                      })
                                    }
                                    style={{
                                      background: "transparent",
                                      border: "none",
                                      color: "#007aff",
                                      fontSize: "11px",
                                      fontWeight: 600,
                                      cursor: "pointer",
                                      padding: "0 4px",
                                      display: "inline-flex",
                                      alignItems: "center",
                                      gap: "3px",
                                      marginLeft: "4px",
                                    }}
                                  >
                                    <Eye size={11} /> View
                                  </button>
                                )}
                                <button
                                  type="button"
                                  className="passport-back-remove-btn"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setPassportBackFile(null);
                                    setPassportBackPreviewUrl(null);
                                  }}
                                  title="Remove back page"
                                >
                                  <X size={12} />
                                </button>
                              </span>
                            ) : (
                              <button
                                type="button"
                                className="passport-add-back-btn"
                                onClick={() => passportBackInputRef.current?.click()}
                              >
                                + Add Back / Address Page (Optional)
                              </button>
                            )}
                          </div>
                            <input
                              ref={passportInputRef}
                              type="file"
                              accept="application/pdf,image/jpeg,image/png,image/webp"
                              className="hidden"
                              style={{ display: "none" }}
                              onChange={handlePassportFileSelect}
                            />
                            <input
                              ref={passportBackInputRef}
                              type="file"
                              accept="application/pdf,image/jpeg,image/png,image/webp"
                              className="hidden"
                              style={{ display: "none" }}
                              onChange={handlePassportBackFileSelect}
                            />
                            <div
                              className="passport-upload-box"
                              onDragOver={(e) => e.preventDefault()}
                              onDrop={(e) => {
                                e.preventDefault();
                                const f = e.dataTransfer.files?.[0];
                                if (f) void handleDroppedFile(f, "front");
                              }}
                            >
                              <div
                                className="passport-file-display"
                                onClick={() => passportInputRef.current?.click()}
                                title={passportFile?.name || "Choose passport PDF or scan image"}
                              >
                                <Upload size={14} className="passport-file-icon" />
                                <span className="passport-file-text">
                                  {passportFile
                                    ? passportFile.name
                                    : (attachedFiles["passport"]?.fileName || (passportPreviewUrl ? "Physical Passport Scan Attached" : "Choose passport file (PDF, JPEG, PNG, WebP)..."))}
                                </span>
                              </div>
                              <button
                                type="button"
                                className="passport-ocr-btn"
                                onClick={() => triggerOCR()}
                                disabled={isScanningOCR || (!passportFile && !passportBackFile && !passportPreviewUrl)}
                              >
                                {isScanningOCR ? (
                                  <>
                                    <Loader2 size={15} className="animate-spin" />
                                    Scanning...
                                  </>
                                ) : (
                                  <>
                                    <ScanText size={15} />
                                    OCR
                                  </>
                                )}
                              </button>
                            </div>
                            <small className="candidate-create-hint">PDF, JPEG, PNG or WebP · maximum 10 MB. PDF OCR supports up to 2 pages.</small>
                          </div>

                          <label>
                            <div className="passport-label-header">
                              <span className="passport-field-title">
                                Passport No <span className="passport-req-text">(Required)</span>
                              </span>
                              {mrzValidation?.docNumberValid && (
                                <span className="passport-mrz-badge">
                                  ✓ Validated (MRZ)
                                </span>
                              )}
                            </div>
                            <input
                              name="passportNumber"
                              placeholder="AA0001618"
                              required
                              value={passportNoVal}
                              onChange={(e) => setPassportNoVal(e.target.value)}
                            />
                          </label>

                          {/* Row 2: Date of issue, Date of Expiry, Passport Status */}
                          <label>
                            <div className="passport-label-header">
                              <span className="passport-field-title">
                                Date of issue <span className="passport-opt-text">(Optional)</span>
                              </span>
                            </div>
                            <input
                              name="issueDate"
                              type="date"
                              value={issueDateVal}
                              onChange={(e) => setIssueDateVal(e.target.value)}
                            />
                          </label>
                          <label>
                            <div className="passport-label-header">
                              <span className="passport-field-title">
                                Date of Expiry <span className="passport-opt-text">(Optional)</span>
                              </span>
                              {mrzValidation?.expiryValid && (
                                <span className="passport-mrz-badge">
                                  ✓ Validated
                                </span>
                              )}
                            </div>
                            <input
                              name="expiryDate"
                              type="date"
                              value={expiryDateVal}
                              onChange={(e) => setExpiryDateVal(e.target.value)}
                            />
                          </label>
                          <label>
                            <div className="passport-label-header">
                              <span className="passport-field-title">Passport Status</span>
                            </div>
                            <input
                              type="text"
                              name="passportStatus"
                              placeholder="e.g. Available, Applied, Expired"
                              value={passportStatusVal}
                              onChange={(e) => setPassportStatusVal(e.target.value)}
                              list="passport-status-options"
                            />
                            <datalist id="passport-status-options">
                              <option value="Available" />
                              <option value="Applied" />
                              <option value="Not Available" />
                              <option value="Expired" />
                              <option value="Renewal Required" />
                            </datalist>
                          </label>

                          {/* Row 3: Given Name, Surname, Sex */}
                          <label>
                            <div className="passport-label-header">
                              <span className="passport-field-title">
                                Given Name <span className="passport-opt-text">(Optional)</span>
                              </span>
                            </div>
                            <input
                              name="givenName"
                              placeholder="e.g. FAIAZ ATIF"
                              value={givenNameVal}
                              onChange={(e) => handleGivenNameChange(e.target.value)}
                            />
                          </label>
                          <label>
                            <div className="passport-label-header">
                              <span className="passport-field-title">
                                Surname <span className="passport-req-text">(Required)</span>
                              </span>
                            </div>
                            <input
                              name="surname"
                              placeholder="e.g. QUAZI"
                              required
                              value={surnameVal}
                              onChange={(e) => handleSurnameChange(e.target.value)}
                            />
                          </label>
                          <label>
                            <div className="passport-label-header">
                              <span className="passport-field-title">
                                Sex <span className="passport-opt-text">(Optional)</span>
                              </span>
                            </div>
                            <input
                              type="text"
                              name="gender"
                              placeholder="e.g. Male, Female"
                              value={genderVal}
                              onChange={(e) => setGenderVal(e.target.value)}
                              list="gender-options"
                            />
                            <datalist id="gender-options">
                              <option value="Male" />
                              <option value="Female" />
                              <option value="Other" />
                            </datalist>
                          </label>

                          {/* Row 4: Date of Birth, Age, Nationality */}
                          <label>
                            <div className="passport-label-header">
                              <span className="passport-field-title">
                                Date of Birth <span className="passport-opt-text">(Optional)</span>
                              </span>
                              {mrzValidation?.dobValid && (
                                <span className="passport-mrz-badge">
                                  ✓ Validated
                                </span>
                              )}
                            </div>
                            <input
                              name="dob"
                              type="date"
                              value={dobVal}
                              onChange={(e) => handleDobChange(e.target.value)}
                            />
                          </label>
                          <label>
                            <div className="passport-label-header">
                              <span className="passport-field-title">Age</span>
                            </div>
                            <input
                              name="age"
                              placeholder="Auto-calculated"
                              readOnly
                              value={ageVal ? `${ageVal} Years` : ""}
                            />
                          </label>
                          <label>
                            <div className="passport-label-header">
                              <span className="passport-field-title">
                                Nationality <span className="passport-opt-text">(Optional)</span>
                              </span>
                            </div>
                            <input
                              name="nationality"
                              placeholder="e.g. BANGLADESHI"
                              value={nationalityVal}
                              onChange={(e) => setNationalityVal(e.target.value)}
                            />
                          </label>

                          {/* Row 5: Place of Birth, Father's Name, Mother's Name */}
                          <label>
                            <div className="passport-label-header">
                              <span className="passport-field-title">
                                Place of Birth <span className="passport-opt-text">(Optional)</span>
                              </span>
                            </div>
                            <input
                              name="placeOfBirth"
                              placeholder="e.g. RAJSHAHI"
                              value={placeOfBirthVal}
                              onChange={(e) => setPlaceOfBirthVal(e.target.value)}
                            />
                          </label>
                          <label>
                            <div className="passport-label-header">
                              <span className="passport-field-title">
                                Father's Name <span className="passport-opt-text">(Optional)</span>
                              </span>
                            </div>
                            <input
                              name="fatherName"
                              placeholder="eg Rahim"
                              value={fatherNameVal}
                              onChange={(e) => setFatherNameVal(e.target.value)}
                            />
                          </label>
                          <label>
                            <div className="passport-label-header">
                              <span className="passport-field-title">
                                Mother's Name <span className="passport-opt-text">(Optional)</span>
                              </span>
                            </div>
                            <input
                              name="motherName"
                              placeholder="eg Rohima"
                              value={motherNameVal}
                              onChange={(e) => setMotherNameVal(e.target.value)}
                            />
                          </label>

                          {/* Row 6: NID Number, Permanent Address */}
                          <label>
                            <div className="passport-label-header">
                              <span className="passport-field-title">
                                NID Number <span className="passport-opt-text">(Optional)</span>
                              </span>
                            </div>
                            <input
                              name="nid"
                              placeholder="0123456001"
                              value={nidVal}
                              onChange={(e) => setNidVal(e.target.value)}
                            />
                          </label>
                          <label className="passport-address-col" style={{ gridColumn: "span 2" }}>
                            <div className="passport-label-header">
                              <span className="passport-field-title">
                                Permanent Address as in Passport <span className="passport-opt-text">(Optional)</span>
                              </span>
                            </div>
                            <input
                              name="address"
                              placeholder="eg 123 Main Street, Dhaka, Bangladesh"
                              value={passportAddressVal}
                              onChange={(e) => setPassportAddressVal(e.target.value)}
                            />
                          </label>

                          {/* Row 7: Verification Status */}
                          <label className="passport-full-col" style={{ gridColumn: "1 / -1" }}>
                            <div className="passport-label-header">
                              <span className="passport-field-title">
                                Passport Verification Status <span className="passport-opt-text">(Physical Verification Verdict)</span>
                              </span>
                              <span style={{ fontSize: "11px", color: verificationStatusVal === "Verified" ? "#248a3d" : "#b45309", fontWeight: 600 }}>
                                {verificationStatusVal === "Verified" ? "✓ Verified & Original In Hand" : verificationStatusVal === "Pending" ? "● Pending Verification" : "✕ Defective / Expired"}
                              </span>
                            </div>
                            <select
                              name="verificationStatus"
                              aria-label="Passport Verification Status"
                              value={verificationStatusVal}
                              onChange={(e) => setVerificationStatusVal(e.target.value)}
                            >
                              <option value="Pending">Pending</option>
                              <option value="Verified">Verified</option>
                              <option value="Rejected">Rejected</option>
                              {verificationStatusVal && !["Pending", "Verified", "Rejected"].includes(verificationStatusVal) && (
                                <option value={verificationStatusVal}>{verificationStatusVal}</option>
                              )}
                            </select>
                          </label>

                          {ocrExtractedNotice && (
                            <div style={{
                              gridColumn: "1 / -1",
                              background: "#ecfdf5",
                              border: "1px solid #a7f3d0",
                              color: "#065f46",
                              borderRadius: "8px",
                              padding: "8px 12px",
                              fontSize: "12px",
                              display: "flex",
                              alignItems: "center",
                              gap: "8px",
                            }}>
                              <Sparkles size={15} className="text-emerald-600 shrink-0" />
                              <span>{ocrExtractedNotice}</span>
                            </div>
                          )}
                          {isScanningOCR && (
                            <div style={{
                              gridColumn: "1 / -1",
                              background: "#eff6ff",
                              border: "1px solid #bfdbfe",
                              color: "#1e40af",
                              borderRadius: "8px",
                              padding: "8px 12px",
                              fontSize: "12px",
                              display: "flex",
                              alignItems: "center",
                              gap: "8px",
                            }}>
                              <Loader2 size={15} className="animate-spin text-blue-600 shrink-0" />
                              <span>Scanning passport with OCR system and extracting biodata...</span>
                            </div>
                          )}
                        </div>

                      <div className="form-actions" style={{ marginTop: "20px" }}>
                        <button
                          data-action-ui="primary"
                          data-action-size="normal"
                          type="submit"
                          disabled={saving || isScanningOCR}
                          className="primary-action-btn"
                        >
                          {saving ? "Saving..." : newStageRecord ? "💾 Save New Passport Record" : Boolean(selectedStageRecord) ? "💾 Update Passport Information" : "💾 Save Passport Details"}
                        </button>
                      </div>
                    </form>
                  </div>
                )}

                {/* 2. Medical Form */}
                {activeTab === "Medical" && (
                  <div className="stage-card">
                    <div className="stage-card-header">
                      <div style={{ minWidth: 0, flex: "1 1 auto" }}>
                        <h2>Medical Center Information</h2>
                        <p>Record the medical center, report details, dates and fitness result from any medical report.</p>
                      </div>
                      <div className="stage-card-header-actions" style={{ display: "flex", gap: "8px", alignItems: "center", justifyContent: "flex-end", flexShrink: 0, flexWrap: "nowrap", marginLeft: "auto" }}>
                        {canEditFile && (
                          <button
                            type="button"
                            className="history-new stage-new-record-btn"
                            disabled={saving || workflowOCRBusy || isScanningOCR}
                            onClick={() => handleNewRecord("MEDICAL")}
                          >
                            <Plus size={14} /> New Record
                          </button>
                        )}
                        <button data-action-ui="secondary" data-action-size="normal"
                          type="button"
                          className="payment-receipt-btn"
                          onClick={() =>
                            setActiveDoc({
                              candidateName: file.candidate.fullName,
                              passportNo: file.candidate.passportNo || file.passport?.passportNumber,
                              candidateNo: file.candidate.candidateNo,
                              country: file.country,
                              profession: file.profession,
                              company: file.company,
                              title: "Medical Report",
                              category: "medical",
                              url: attachedFiles["medical"]?.url,
                              fileNumber: file.fileNo,
                              verifiedStatus: file.medical?.[0]?.result || "FIT",
                            })
                          }
                        >
                          <Eye size={14} /> View Medical Slip {attachedFiles["medical"] && "✓"}
                        </button>
                      </div>
                    </div>
                    <div className="stage-guidance-banner">
                      <Sparkles size={16} className="text-indigo-600 shrink-0" />
                      <span><b>Stage Information:</b> Upload a medical report for OCR or enter its details manually. Review the result before saving.</span>
                    </div>
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        const form = new FormData(e.currentTarget);
                        void handleStageUpdate("update-medical", {
                          centerName: form.get("centerName"),
                          nationality: form.get("nationality"),
                          centerCode: form.get("centerCode"),
                          reportNumber: form.get("reportNumber"),
                          reportDate: form.get("reportDate"),
                          result: form.get("result"),
                          testDate: form.get("testDate"),
                          expiryDate: form.get("expiryDate"),
                          remarks: form.get("remarks"),
                        });
                      }}
                    >
                      <div className="form-grid">
                        <label>
                          Nationality
                          <input
                            name="nationality"
                            placeholder="e.g. Bangladeshi"
                            maxLength={100}
                            defaultValue={String((file.medical?.[0]?.metadata as Record<string, any> | undefined)?.nationality || "")}
                          />
                        </label>
                        <label>
                          Medical Center
                          <input name="centerName" placeholder="Medical center or clinic name" defaultValue={file.medical?.[0]?.centerName || file.medical?.[0]?.center || ""} />
                        </label>
                        <label>
                          Center Code (Optional)
                          <input
                            name="centerCode"
                            placeholder="Center code, if printed"
                            defaultValue={String((file.medical?.[0]?.metadata as Record<string, any> | undefined)?.centerCode || "")}
                          />
                        </label>
                        <label>
                          Report / Registration No. (Optional)
                          <input name="reportNumber" maxLength={200} placeholder="Report, registration or certificate number" defaultValue={String((file.medical?.[0]?.metadata as Record<string, any> | undefined)?.reportNumber || "")} />
                        </label>
                        <label>
                          Examination / Test Date
                          <input
                            name="testDate"
                            type="date"
                            defaultValue={file.medical?.[0]?.testDate?.slice(0, 10) || ""}
                          />
                        </label>
                        <label>
                          Report / Approval Date (Optional)
                          <input name="reportDate" type="date" defaultValue={String((file.medical?.[0]?.metadata as Record<string, any> | undefined)?.reportDate || "").slice(0, 10)} />
                        </label>
                        <label>
                          Valid Until / Expiry Date (Optional)
                          <input
                            name="expiryDate"
                            type="date"
                            defaultValue={file.medical?.[0]?.expiryDate?.slice(0, 10) || ""}
                          />
                          <small style={{ color: "var(--muted)", fontWeight: 500 }}>
                            Use the date printed on the report, if available.
                          </small>
                        </label>
                        <label>
                          Fitness Result *
                          <select name="result" required defaultValue={file.medical?.[0]?.result || ""}>
                            <option value="">Select result</option>
                            <option value="FIT">FIT</option>
                            <option value="UNFIT">UNFIT</option>
                            <option value="IN_PROGRESS">Pending / In Progress</option>
                          </select>
                        </label>
                        <label style={{ gridColumn: "1 / -1" }}>
                          Remarks (Optional)
                          <textarea name="remarks" rows={2} placeholder="Any report notes or follow-up details" defaultValue={String((file.medical?.[0]?.metadata as Record<string, any> | undefined)?.remarks || "")} />
                        </label>
                        {/* Biometric & Checklist Strip from sidebar Medical page */}
                        <FileUploadField
                          fileId={file.id}
                          canScan={canEditFile && !workflowOCRBusy}
                          onScanBusy={setWorkflowOCRBusy}
                          label="Attach Medical Report (PDF or Image)"
                          category="medical"
                          attachedFile={attachedFiles["medical"]}
                          onFileSelect={(f) => handleLocalFileUpload("medical", f)}
                          onPreview={() =>
                            setActiveDoc({
                              candidateName: file.candidate.fullName,
                              passportNo: file.candidate.passportNo || file.passport?.passportNumber,
                              candidateNo: file.candidate.candidateNo,
                              country: file.country,
                              profession: file.profession,
                              company: file.company,
                              title: "Medical Report",
                              category: "medical",
                              url: attachedFiles["medical"]?.url,
                              fileNumber: file.fileNo,
                              verifiedStatus: file.medical?.[0]?.result || "Pending",
                            })
                          }
                          onRemove={() => handleRemoveFile("medical")}
                        />
                      </div>
                      <div className="form-actions">
                        <button data-action-ui="primary" data-action-size="normal" type="submit" disabled={saving || workflowOCRBusy} className="primary-action-btn">
                          {saving ? "Saving..." : newStageRecord ? "💾 Save New Medical Record" : Boolean(selectedStageRecord) ? "💾 Update Medical Information" : "💾 Save Medical Information"}
                        </button>
                      </div>
                    </form>
                  </div>
                )}

                {/* 2.1 Fit Card Form */}
                {activeTab === "Fit Card" && (() => {
                  const medMeta = (file.medical?.[0]?.metadata as Record<string, any>) || {};
                  return (
                    <div className="stage-card">
                      <div className="stage-card-header">
                        <div style={{ minWidth: 0, flex: "1 1 auto" }}>
                          <h2>🪪 2.1 Medical Fit Card Verification</h2>
                          <p>Upload candidate GCC GAMCA Medical Fit Card scan or document to verify this milestone.</p>
                        </div>
                        <div className="stage-card-header-actions" style={{ display: "flex", gap: "8px", alignItems: "center", justifyContent: "flex-end", flexShrink: 0, flexWrap: "nowrap", marginLeft: "auto" }}>
                          {canEditFile && (
                            <button
                              type="button"
                              className="history-new stage-new-record-btn"
                              disabled={saving || workflowOCRBusy || isScanningOCR}
                              onClick={() => handleNewRecord("FIT_CARD")}
                            >
                              <Plus size={14} /> New Record
                            </button>
                          )}
                          <button data-action-ui="secondary" data-action-size="normal"
                            type="button"
                            className="payment-receipt-btn"
                            onClick={() =>
                              setActiveDoc({
                                candidateName: file.candidate.fullName,
                                passportNo: file.candidate.passportNo || file.passport?.passportNumber,
                                candidateNo: file.candidate.candidateNo,
                                country: file.country,
                                profession: file.profession,
                                company: file.company,
                                title: "Medical Fit Card Certificate",
                                category: "fit_card",
                                url: attachedFiles["fit_card"]?.url || attachedFiles["medical"]?.url,
                                fileNumber: file.fileNo,
                                verifiedStatus: String(medMeta.fitCardStatus || "Fit Card Issued"),
                              })
                            }
                          >
                            <Eye size={14} /> View Fit Card Scan {attachedFiles["fit_card"] && "✓"}
                          </button>
                        </div>
                      </div>
                      <div className="stage-guidance-banner">
                        <Sparkles size={16} className="text-indigo-600 shrink-0" />
                        <span><b>Stage Information:</b> Upload candidate GCC GAMCA Medical Fit Card document to auto-fill details via OCR, or enter details below and save.</span>
                      </div>
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          const form = new FormData(e.currentTarget);
                          void handleStageUpdate("update-fit-card", {
                            fitCardNumber: form.get("fitCardNumber"),
                            centerName: form.get("centerName"),
                            fitCardStatus: form.get("fitCardStatus") || (attachedFiles["fit_card"] ? "Fit Card Issued" : "Received"),
                            fitCardOffice: form.get("fitCardOffice"),
                            fitCardUpdate: form.get("issueDate"),
                            expiryDate: form.get("expiryDate"),
                            remarks: form.get("remarks"),
                            hasPhysicalCard: true,
                            officeStatus: "Done",
                          });
                        }}
                      >
                        <div className="form-grid">
                          <label>
                            Fit Card / Certificate Number
                            <input
                              type="text"
                              name="fitCardNumber"
                              placeholder="e.g. FIT-891273 or Certificate No"
                              defaultValue={String(medMeta.fitCardNumber || "")}
                            />
                          </label>
                          <label>
                            Fit Card Status *
                            <input
                              type="text"
                              name="fitCardStatus"
                              placeholder="e.g. FIT, Received, Issued"
                              defaultValue={String(medMeta.fitCardStatus || "FIT")}
                              list="fit-card-status-options"
                              required
                            />
                            <datalist id="fit-card-status-options">
                              <option value="FIT" />
                              <option value="Fit Card Issued" />
                              <option value="Received" />
                              <option value="Delivered" />
                              <option value="In Process" />
                              <option value="Pending" />
                            </datalist>
                          </label>
                          <label>
                            Medical Center Name
                            <input
                              type="text"
                              name="centerName"
                              placeholder="e.g. Ibn Sina GCC Medical Center, Dhaka"
                              defaultValue={String(medMeta.centerName || file.medical?.[0]?.center || "Ibn Sina GCC Medical Center, Dhaka")}
                            />
                          </label>
                          <label>
                            Card Issue / Test Date
                            <input
                              type="date"
                              name="issueDate"
                              defaultValue={medMeta.fitCardUpdate ? String(medMeta.fitCardUpdate).slice(0, 10) : new Date().toISOString().slice(0, 10)}
                            />
                          </label>
                          <label>
                            Card Expiry Date
                            <input
                              type="date"
                              name="expiryDate"
                              defaultValue={medMeta.expiryDate ? String(medMeta.expiryDate).slice(0, 10) : new Date(Date.now() + 90 * 86400000).toISOString().slice(0, 10)}
                            />
                          </label>
                          <label>
                            Handling Office / Branch
                            <input
                              type="text"
                              name="fitCardOffice"
                              placeholder="e.g. Dhaka Main Office"
                              defaultValue={String(medMeta.fitCardOffice || file.office || "Dhaka Main Office")}
                            />
                          </label>
                          <label style={{ gridColumn: "1 / -1" }}>
                            Fit Card Officer Remarks
                            <input
                              type="text"
                              name="remarks"
                              defaultValue={String(medMeta.fitCardRemarks || medMeta.remarks || "")}
                              placeholder="Notes on fit card collection, medical center authorization, or delivery..."
                            />
                          </label>

                          <div style={{ gridColumn: "1 / -1" }}>
                            <FileUploadField
                              fileId={file.id}
                              canScan={canEditFile && !workflowOCRBusy}
                              onScanBusy={setWorkflowOCRBusy}
                              label="Upload Medical Fit Card Document (OCR Auto-fill)"
                              category="fit_card"
                              attachedFile={attachedFiles["fit_card"]}
                              onFileSelect={(f) => handleLocalFileUpload("fit_card", f)}
                              onPreview={() =>
                                setActiveDoc({
                                  candidateName: file.candidate.fullName,
                                  passportNo: file.candidate.passportNo || file.passport?.passportNumber,
                                  candidateNo: file.candidate.candidateNo,
                                  country: file.country,
                                  profession: file.profession,
                                  company: file.company,
                                  title: "Medical Fit Card Certificate",
                                  category: "fit_card",
                                  url: attachedFiles["fit_card"]?.url,
                                  fileNumber: file.fileNo,
                                  verifiedStatus: "FIT",
                                })
                              }
                              onRemove={() => handleRemoveFile("fit_card")}
                            />
                          </div>
                        </div>
                        <div className="form-actions" style={{ marginTop: "16px" }}>
                          <button data-action-ui="primary" data-action-size="normal" type="submit" disabled={saving || workflowOCRBusy} className="primary-action-btn">
                            {saving ? "Saving..." : newStageRecord ? "💾 Save New Fit Card Record" : Boolean(selectedStageRecord) ? "💾 Update Fit Card Information" : "💾 Save Fit Card Information"}
                          </button>
                        </div>
                      </form>
                    </div>
                  );
                })()}

                {/* 3. Police Clearance Form */}
                {activeTab === "Police Clearance" && (
                  <div className="stage-card">
                    <div className="stage-card-header">
                      <div style={{ minWidth: 0, flex: "1 1 auto" }}>
                        <h2>🛡️ 3. Police Clearance Certificate (PCC)</h2>
                        <p>Record Police Clearance application tracking, 180-day validity counter, and issuance.</p>
                      </div>
                      <div className="stage-card-header-actions" style={{ display: "flex", gap: "8px", alignItems: "center", justifyContent: "flex-end", flexShrink: 0, flexWrap: "nowrap", marginLeft: "auto" }}>
                        {canEditFile && (
                          <button
                            type="button"
                            className="history-new stage-new-record-btn"
                            disabled={saving || workflowOCRBusy || isScanningOCR}
                            onClick={() => handleNewRecord("PCC")}
                          >
                            <Plus size={14} /> New Record
                          </button>
                        )}
                        <button data-action-ui="neutral" data-action-size="normal"
                          type="button"
                          className="payment-receipt-btn"
                          onClick={() =>
                            setActiveDoc({
                              candidateName: file.candidate.fullName,
                              passportNo: file.candidate.passportNo || file.passport?.passportNumber,
                              candidateNo: file.candidate.candidateNo,
                              country: file.country,
                              profession: file.profession,
                              company: file.company,
                              title: "Police Clearance Certificate",
                              category: "police",
                              url: attachedFiles["police"]?.url,
                              fileNumber: file.fileNo,
                              verifiedStatus: "Clear / Verified",
                            })
                          }
                        >
                          <Eye size={14} /> View PCC Cert {attachedFiles["police"] && "✓"}
                        </button>
                      </div>
                    </div>
                    <div className="stage-guidance-banner">
                      <Sparkles size={16} className="text-indigo-600 shrink-0" />
                      <span><b>Stage Information:</b> Record Police Clearance (PCC) application reference, verification status, and save.</span>
                    </div>
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        const form = new FormData(e.currentTarget);
                        void handleStageUpdate("update-police", {
                          applicationNumber: form.get("applicationNumber"),
                          policeStation: form.get("policeStation"),
                          policeDistrict: form.get("policeDistrict"),
                          issueDate: form.get("issueDate"),
                          result: form.get("result"),
                          status: form.get("status"),
                        });
                      }}
                    >
                      <div className="form-grid">
                        <label>
                          Reference No. *
                          <input name="applicationNumber" placeholder="e.g. 1BNKDPQ" required />
                        </label>
                        <label>
                          Police Station
                          <input name="policeStation" placeholder="e.g. Bandar" />
                        </label>
                        <label>
                          Police District
                          <input name="policeDistrict" placeholder="e.g. Barishal" />
                        </label>
                        <label>
                          Issue Date
                          <input
                            name="issueDate"
                            type="date"
                          />
                        </label>
                        <label>
                          Verification Result
                          <input
                            type="text"
                            name="result"
                            placeholder="e.g. Clear / Verified, Pending"
                            defaultValue={file.police?.[0]?.result || "Clear / Verified"}
                            list="police-result-options"
                          />
                          <datalist id="police-result-options">
                            <option value="Clear / Verified" />
                            <option value="Pending" />
                          </datalist>
                        </label>
                        <FileUploadField
                          fileId={file.id}
                          canScan={canEditFile && !workflowOCRBusy}
                          onScanBusy={setWorkflowOCRBusy}
                          label="Attach Police Clearance Scanned Certificate (Optional)"
                          category="police"
                          attachedFile={attachedFiles["police"]}
                          onFileSelect={(f) => handleLocalFileUpload("police", f)}
                          onPreview={() =>
                            setActiveDoc({
                              candidateName: file.candidate.fullName,
                              passportNo: file.candidate.passportNo || file.passport?.passportNumber,
                              candidateNo: file.candidate.candidateNo,
                              country: file.country,
                              profession: file.profession,
                              company: file.company,
                              title: "Police Clearance Certificate",
                              category: "police",
                              url: attachedFiles["police"]?.url,
                              fileNumber: file.fileNo,
                              verifiedStatus: "Clear / Verified",
                            })
                          }
                          onRemove={() => handleRemoveFile("police")}
                        />
                      </div>
                      <div className="form-actions">
                        <button data-action-ui="primary" data-action-size="normal" type="submit" disabled={saving || workflowOCRBusy} className="primary-action-btn">
                          {saving ? "Saving..." : newStageRecord ? "💾 Save New Police Clearance" : isStageCompleted("Police Clearance") ? "💾 Update Police Clearance" : "💾 Save Police Clearance"}
                        </button>
                      </div>
                    </form>
                  </div>
                )}

                {/* 4. Unified Payment Deposits & Invoices Form */}
                {(activeTab === "Payment" || activeTab === "First Payment" || activeTab === "Second Payment") && (
                  <div className="stage-card">
                    <div className="stage-card-header">
                      <div>
                        <h2>💰 Candidate Payment Deposits &amp; Financial Receipts</h2>
                        <p>Record candidate payment installments with custom titles, optional deposit vouchers, and printable receipts.</p>
                      </div>
                      <button data-action-ui="secondary" data-action-size="normal"
                        type="button"
                        className="payment-receipt-btn"
                        onClick={() => openFileReceipt(undefined, true)}
                      >
                        <Printer size={14} /> 🖨️ Print Money Receipt
                      </button>
                    </div>
                    <div className="stage-guidance-banner">
                      <Sparkles size={16} className="text-indigo-600 shrink-0" />
                      <span><b>Stage Information:</b> Enter payment title, deposit amount, and save payment record. Uploading bank slip/voucher is optional.</span>
                    </div>

                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        const form = new FormData(e.currentTarget);
                        void handleStageUpdate("record-payment", {
                          type: form.get("type"),
                          amount: Number(form.get("amount")),
                          method: form.get("method"),
                          reference: form.get("reference"),
                          documentUrl: attachedFiles["payment"]?.url,
                          fileName: attachedFiles["payment"]?.fileName,
                        });
                      }}
                    >
                      <div className="form-grid">
                        <label>
                          Payment Title / Purpose *
                          <input
                            type="text"
                            name="type"
                            placeholder="e.g. First Payment Deposit, Second Payment (Visa)..."
                            defaultValue={nextPaymentTitle}
                            required
                          />
                        </label>

                        <label>
                          Deposit Amount (BDT) *
                          <input name="amount" type="number" defaultValue={file.payments && file.payments.length > 0 ? 150000 : 50000} required />
                        </label>

                        <label>
                          Payment Method
                          <select name="method" defaultValue="Cash at Office">
                            {PAYMENT_METHODS.map(method => <option key={method} value={method}>{method}</option>)}
                          </select>
                        </label>

                        <label>
                          Receipt / Reference No
                          <input name="reference" placeholder="REC-98231" defaultValue={`REC-${Date.now().toString().slice(-6)}`} />
                        </label>

                        <FileUploadField
                          fileId={file.id}
                          canScan={canEditFile && !workflowOCRBusy}
                          onScanBusy={setWorkflowOCRBusy}
                          label="Attach Bank Slip / Deposit Voucher (Optional)"
                          category="payment"
                          attachedFile={attachedFiles["payment"]}
                          onFileSelect={(f) => handleLocalFileUpload("payment", f)}
                          onPreview={() =>
                            setActiveDoc({
                              candidateName: file.candidate.fullName,
                              passportNo: file.candidate.passportNo || file.passport?.passportNumber,
                              candidateNo: file.candidate.candidateNo,
                              country: file.country,
                              profession: file.profession,
                              company: file.company,
                              title: "Payment Deposit Voucher Scan",
                              category: "payment",
                              url: attachedFiles["payment"]?.url,
                              fileNumber: file.fileNo,
                              verifiedStatus: "Deposited",
                            })
                          }
                          onRemove={() => handleRemoveFile("payment")}
                        />
                      </div>

                      <div className="form-actions">
                        <button data-action-ui="primary" data-action-size="normal" type="submit" disabled={saving || workflowOCRBusy} className="primary-action-btn">
                          {saving ? "Saving..." : isStageCompleted("Payment") ? "💾 Record Additional Payment" : "💾 Save Payment Deposit"}
                        </button>
                      </div>
                    </form>
                  </div>
                )}

                {/* 5. Takamul Form */}
                {activeTab === "Takamul" && (
                  <div className="stage-card">
                    <div className="stage-card-header">
                      <div style={{ minWidth: 0, flex: "1 1 auto" }}>
                        <h2>🏅 5. Saudi Takamul Skill Verification &amp; Certification</h2>
                        <p>Record Saudi SVP skill verification test schedule, center attendance, and certificate number.</p>
                      </div>
                      <div className="stage-card-header-actions" style={{ display: "flex", gap: "8px", alignItems: "center", justifyContent: "flex-end", flexShrink: 0, flexWrap: "nowrap", marginLeft: "auto" }}>
                        {canEditFile && (
                          <button
                            type="button"
                            className="history-new stage-new-record-btn"
                            disabled={saving || workflowOCRBusy || isScanningOCR}
                            onClick={() => handleNewRecord("TAKAMUL")}
                          >
                            <Plus size={14} /> New Record
                          </button>
                        )}
                        <button data-action-ui="secondary" data-action-size="normal"
                          type="button"
                          className="payment-receipt-btn"
                          onClick={() =>
                            setActiveDoc({
                              candidateName: file.candidate.fullName,
                              passportNo: file.candidate.passportNo || file.passport?.passportNumber,
                              candidateNo: file.candidate.candidateNo,
                              country: file.country,
                              profession: file.profession,
                              company: file.company,
                              title: "Takamul Skill Test Certificate",
                              category: "takamul",
                              url: attachedFiles["takamul"]?.url,
                              fileNumber: file.fileNo,
                              verifiedStatus: "Passed (Certificate Issued)",
                            })
                          }
                        >
                          <Eye size={14} /> View SVP Cert {attachedFiles["takamul"] && "✓"}
                        </button>
                      </div>
                    </div>
                    <div className="stage-guidance-banner">
                      <Sparkles size={16} className="text-indigo-600 shrink-0" />
                      <span><b>Stage Information:</b> Record Saudi Takamul SVP Skill Test certificate number and save.</span>
                    </div>
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        const form = new FormData(e.currentTarget);
                        void handleStageUpdate("update-takamul", {
                          registrationNumber: form.get("registrationNumber"),
                          certificateNumber: form.get("certificateNumber"),
                          centerDistrict: form.get("centerDistrict"),
                          takamulProfession: form.get("takamulProfession"),
                          occupation: form.get("takamulProfession"),
                          examDate: form.get("examDate"),
                          passingDate: form.get("examDate"),
                          expiryDate: form.get("expiryDate"),
                          expireDate: form.get("expiryDate"),
                          status: form.get("status") || "Present",
                          reportStatus: form.get("reportStatus"),
                        });
                      }}
                    >
                      <div className="form-grid">
                        <label>
                          Registration Number
                          <input
                            name="registrationNumber"
                            defaultValue={file.takamul?.[0]?.registrationNumber || `REG-TAK-${file.fileNo.slice(-6)}`}
                          />
                        </label>
                        <label>
                          Certificate Number *
                          <input
                            name="certificateNumber"
                            defaultValue={file.takamul?.[0]?.certificateNumber || `TAK-${file.fileNo.slice(-7)}`}
                            required
                          />
                        </label>
                        <label>
                          Occupation / Skill Trade *
                          <input
                            type="text"
                            name="takamulProfession"
                            placeholder="e.g. Electrician, Plumber, Welder, Mason"
                            defaultValue={file.takamul?.[0]?.takamulProfession || file.profession || file.candidate?.profession || "Electrician"}
                            list="takamul-occupation-options"
                            required
                          />
                          <datalist id="takamul-occupation-options">
                            <option value="Electrician" />
                            <option value="Plumber" />
                            <option value="Welder" />
                            <option value="Mason" />
                            <option value="Carpenter" />
                            <option value="Auto Mechanic" />
                            <option value="HVAC Technician" />
                            <option value="Pipe Fitter" />
                          </datalist>
                        </label>
                        <label>
                          Passing Date / Test Date
                          <input
                            name="examDate"
                            type="date"
                            defaultValue={file.takamul?.[0]?.examDate ? file.takamul[0].examDate.slice(0, 10) : new Date().toISOString().slice(0, 10)}
                          />
                        </label>
                        <label>
                          Expire Date (Certificate Validity)
                          <input
                            name="expiryDate"
                            type="date"
                            defaultValue={file.takamul?.[0]?.expiryDate ? file.takamul[0].expiryDate.slice(0, 10) : file.takamul?.[0]?.presentDate ? file.takamul[0].presentDate.slice(0, 10) : ""}
                          />
                        </label>
                        <label>
                          Takamul Center District
                          <input
                            type="text"
                            name="centerDistrict"
                            placeholder="e.g. Dhaka, Chattogram, Sylhet"
                            defaultValue={file.takamul?.[0]?.centerDistrict || "Dhaka"}
                            list="takamul-center-options"
                          />
                          <datalist id="takamul-center-options">
                            <option value="Dhaka" />
                            <option value="Chattogram" />
                            <option value="Sylhet" />
                          </datalist>
                        </label>
                        <label>
                          Takamul Result Status
                          <input
                            type="text"
                            name="reportStatus"
                            placeholder="e.g. Passed, Waiting for Result, Failed"
                            defaultValue={file.takamul?.[0]?.reportStatus || "Passed"}
                            list="takamul-status-options"
                          />
                          <datalist id="takamul-status-options">
                            <option value="Passed" />
                            <option value="Waiting for Result" />
                            <option value="Failed" />
                          </datalist>
                        </label>
                        <div className="doc-upload-section" style={{ gridColumn: "1 / -1", marginTop: "16px" }}>
                          <FileUploadField
                            fileId={file.id}
                            canScan={canEditFile && !workflowOCRBusy}
                            onScanBusy={setWorkflowOCRBusy}
                            label="Attach Saudi Takamul SVP Certificate Scan (Optional)"
                            category="takamul"
                            attachedFile={attachedFiles["takamul"]}
                            onFileSelect={(f) => handleLocalFileUpload("takamul", f)}
                            onPreview={() =>
                              setActiveDoc({
                                candidateName: file.candidate.fullName,
                                passportNo: file.candidate.passportNo || file.passport?.passportNumber,
                                candidateNo: file.candidate.candidateNo,
                                country: file.country,
                                profession: file.profession,
                                company: file.company,
                                title: "Takamul Skill Test Certificate",
                                category: "takamul",
                                url: attachedFiles["takamul"]?.url,
                                fileNumber: file.fileNo,
                                verifiedStatus: "Passed",
                              })
                            }
                            onRemove={() => handleRemoveFile("takamul")}
                          />
                        </div>
                      </div>
                      <div className="form-actions">
                        <button data-action-ui="primary" data-action-size="normal" type="submit" disabled={saving || workflowOCRBusy} className="primary-action-btn">
                          {saving ? "Saving..." : newStageRecord ? "💾 Save New Takamul Record" : isStageCompleted("Takamul") ? "💾 Update Takamul Certificate" : "💾 Save Takamul Skill Test"}
                        </button>
                      </div>
                    </form>
                  </div>
                )}

                {/* 6. Visa / MOFA Form */}
                {activeTab === "Mofa" && (
                  <div className="stage-card">
                    <div className="stage-card-header">
                      <div style={{ minWidth: 0, flex: "1 1 auto" }}>
                        <h2>🌐 Saudi MOFA Submission &amp; Authorization</h2>
                        <p>Record MOFA submissions, authorization details, and application status. Each submission keeps its own history.</p>
                      </div>
                      <div className="stage-card-header-actions" style={{ display: "flex", gap: "8px", alignItems: "center", justifyContent: "flex-end", flexShrink: 0, flexWrap: "nowrap", marginLeft: "auto" }}>
                        {canEditFile && (
                          <button
                            type="button"
                            className="history-new stage-new-record-btn"
                            disabled={saving || workflowOCRBusy || isScanningOCR}
                            onClick={() => handleNewRecord("MOFA")}
                          >
                            <Plus size={14} /> New Record
                          </button>
                        )}
                        <button data-action-ui="secondary" data-action-size="normal"
                          type="button"
                          className="payment-receipt-btn"
                          onClick={() =>
                            setActiveDoc({
                              candidateName: file.candidate.fullName,
                              passportNo: file.candidate.passportNo || file.passport?.passportNumber,
                              candidateNo: file.candidate.candidateNo,
                              country: file.country,
                              profession: file.profession,
                              company: file.company,
                              title: "Electronic Visa Stamped Copy",
                              category: "mofa",
                              url: attachedFiles["mofa"]?.url,
                              fileNumber: file.fileNo,
                              verifiedStatus: "Stamped & Issued",
                            })
                          }
                        >
                          <Eye size={14} /> View MOFA Document {attachedFiles["mofa"] && "✓"}
                        </button>
                      </div>
                    </div>
                    <div className="stage-guidance-banner">
                      <Sparkles size={16} className="text-indigo-600 shrink-0" />
                      <span><b>Stage Information:</b> Record the Saudi visa platform (MOFA) application details and save.</span>
                    </div>
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        const form = new FormData(e.currentTarget);
                        void handleStageUpdate("update-mofa", {
                          mofaNumber: form.get("mofaNumber"),
                          issueDate: form.get("issueDate"),
                          embassy: form.get("embassy"),
                          visaType: form.get("visaType"),
                          entries: form.get("entries"),
                          occupation: form.get("occupation"),
                          sponsorName: form.get("sponsorName"),
                          status: form.get("status"),
                        });
                      }}
                    >
                      <div className="form-grid">
                        <label>
                          Application Number *
                          <input name="mofaNumber" placeholder="e.g. E824828523" required />
                        </label>
                        <label>
                          Application Date
                          <input name="issueDate" type="date" />
                        </label>
                        <label>
                          Saudi Mission In
                          <input name="embassy" placeholder="e.g. Dhaka" />
                        </label>
                        <label>
                          Visa Type
                          <input name="visaType" placeholder="e.g. Work" />
                        </label>
                        <label>
                          Number of Entries
                          <input name="entries" placeholder="e.g. Single - 90 Day" />
                        </label>
                        <label>
                          Occupation
                          <input name="occupation" placeholder="e.g. Load and unload worker" />
                        </label>
                        <label>
                          Sponsor Name
                          <input name="sponsorName" placeholder="Sponsor / company name" />
                        </label>
                        <label>
                          Application Status
                          <input
                            type="text"
                            name="status"
                            required
                            placeholder="e.g. Submitted, Approved"
                            defaultValue={file.mofa?.[0]?.status || "Submitted"}
                            list="mofa-status-options"
                          />
                          <datalist id="mofa-status-options">
                            <option value="Submitted" />
                            <option value="Processing" />
                            <option value="Approved" />
                            <option value="Hold" />
                            <option value="Rejected" />
                          </datalist>
                        </label>
                        <FileUploadField
                          fileId={file.id}
                          canScan={canEditFile && !workflowOCRBusy}
                          onScanBusy={setWorkflowOCRBusy}
                          label="Attach MOFA Submission / Authorization Document"
                          category="mofa"
                          attachedFile={attachedFiles["mofa"]}
                          onFileSelect={(f) => handleLocalFileUpload("mofa", f)}
                          onPreview={() =>
                            setActiveDoc({
                              candidateName: file.candidate.fullName,
                              passportNo: file.candidate.passportNo || file.passport?.passportNumber,
                              candidateNo: file.candidate.candidateNo,
                              country: file.country,
                              profession: file.profession,
                              company: file.company,
                              title: "Embassy E-Visa Stamped Copy",
                              category: "mofa",
                              url: attachedFiles["mofa"]?.url,
                              fileNumber: file.fileNo,
                              verifiedStatus: "Stamped & Issued",
                            })
                          }
                          onRemove={() => handleRemoveFile("mofa")}
                        />
                      </div>
                      <div className="form-actions">
                        <button data-action-ui="primary" data-action-size="normal" type="submit" disabled={saving || workflowOCRBusy} className="primary-action-btn">
                          {saving ? "Saving..." : newStageRecord ? "💾 Save New MOFA Record" : Boolean(selectedStageRecord) ? "💾 Update MOFA Record" : "💾 Save MOFA Record"}
                        </button>
                      </div>
                    </form>
                  </div>
                )}

                
                {/* DUBAI 4: MOHRE Labor Approval & Offer Letter */}
                {activeTab === "Approval Application" && (
                  <div className="stage-card">
                    <div className="stage-card-header">
                      <div style={{ minWidth: 0, flex: "1 1 auto" }}>
                        <h2>🇦🇪 4. Dubai MOHRE Labor Approval &amp; Offer Letter</h2>
                        <p>Track Ministry of Human Resources and Emiratisation (MOHRE) approval and signed offer letter.</p>
                      </div>
                      <div className="stage-card-header-actions" style={{ display: "flex", gap: "8px", alignItems: "center", justifyContent: "flex-end", flexShrink: 0, flexWrap: "nowrap", marginLeft: "auto" }}>
                        {canEditFile && (
                          <button
                            type="button"
                            className="history-new stage-new-record-btn"
                            disabled={saving || workflowOCRBusy || isScanningOCR}
                            onClick={() => handleNewRecord("LABOR_APPROVAL")}
                          >
                            <Plus size={14} /> New Record
                          </button>
                        )}
                        <button data-action-ui="secondary" data-action-size="normal"
                          type="button"
                          className="payment-receipt-btn"
                          onClick={() =>
                            setActiveDoc({
                              candidateName: file.candidate.fullName,
                              passportNo: file.candidate.passportNo || file.passport?.passportNumber,
                              candidateNo: file.candidate.candidateNo,
                              country: file.country,
                              profession: file.profession,
                              company: file.company,
                              title: "MOHRE Labor Approval & Offer Letter",
                              category: "approval",
                              url: attachedFiles["approval"]?.url,
                              fileNumber: file.fileNo,
                              verifiedStatus: "Approved by MOHRE",
                            })
                          }
                        >
                          <Eye size={14} /> View Offer Letter {attachedFiles["approval"] && "✓"}
                        </button>
                      </div>
                    </div>
                    <div className="stage-guidance-banner">
                      <Sparkles size={16} className="text-indigo-600 shrink-0" />
                      <span><b>Stage Information:</b> Enter MOHRE approval application number, sign status, and save.</span>
                    </div>
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        const form = new FormData(e.currentTarget);
                        void handleStageUpdate("update-approval", {
                          applicationNo: form.get("applicationNo"),
                          laborCardNo: form.get("laborCardNo"),
                          offerLetterStatus: form.get("offerLetterStatus"),
                          approvalStatus: form.get("approvalStatus"),
                          remarks: form.get("remarks"),
                        });
                      }}
                    >
                      <div className="form-grid">
                        <label>
                          MOHRE Application No *
                          <input name="applicationNo" defaultValue={file.visas?.[0]?.visaNumber || `MB-${file.fileNo.replace(/[^0-9]/g, '') || Date.now().toString().slice(-6)}`} required />
                        </label>
                        <label>
                          Labor Approval Status *
                          <input
                            type="text"
                            name="approvalStatus"
                            placeholder="e.g. Approved, Under Process, Signed, Rejected"
                            defaultValue={file.visas?.[0]?.status || "Approved"}
                            list="labor-approval-options"
                          />
                          <datalist id="labor-approval-options">
                            <option value="Approved" />
                            <option value="Under Process" />
                            <option value="Signed" />
                            <option value="Rejected" />
                          </datalist>
                        </label>
                        <label>
                          Offer Letter Status
                          <input
                            type="text"
                            name="offerLetterStatus"
                            placeholder="e.g. Signed & Verified, Sent to Candidate, Awaiting Signature"
                            defaultValue="Signed & Verified"
                            list="offer-letter-options"
                          />
                          <datalist id="offer-letter-options">
                            <option value="Signed & Verified" />
                            <option value="Sent to Candidate" />
                            <option value="Awaiting Signature" />
                          </datalist>
                        </label>
                        <label>
                          Company / Sponsor Name
                          <input name="companyName" defaultValue={file.company || "Dubai Employer LLC"} />
                        </label>
                      </div>

                      <div className="doc-upload-section" style={{ marginTop: "20px" }}>
                        <FileUploadField
                          fileId={file.id}
                          canScan={canEditFile && !workflowOCRBusy}
                          onScanBusy={setWorkflowOCRBusy}
                          label="Attach MOHRE Offer Letter / Approval Scan (Optional)"
                          category="approval"
                          attachedFile={attachedFiles["approval"]}
                          onFileSelect={(f) => handleLocalFileUpload("approval", f)}
                          onPreview={() =>
                            setActiveDoc({
                              candidateName: file.candidate.fullName,
                              passportNo: file.candidate.passportNo || file.passport?.passportNumber,
                              candidateNo: file.candidate.candidateNo,
                              country: file.country,
                              profession: file.profession,
                              company: file.company,
                              title: "MOHRE Offer Letter Scan",
                              category: "approval",
                              url: attachedFiles["approval"]?.url,
                              fileNumber: file.fileNo,
                              verifiedStatus: "Approved",
                            })
                          }
                          onRemove={() => handleRemoveFile("approval")}
                        />
                      </div>

                      <div className="form-actions">
                        <button data-action-ui="primary" data-action-size="normal" type="submit" disabled={saving || workflowOCRBusy} className="primary-action-btn">
                          {saving ? "Saving..." : newStageRecord ? "💾 Save New Labor Approval" : isStageCompleted("Approval Application") ? "💾 Update Labor Approval" : "💾 Save Labor Approval"}
                        </button>
                      </div>
                    </form>
                  </div>
                )}

                {/* DUBAI & OTHER COUNTRY: E-Visa & Entry Permit Stamping */}
                {activeTab === "E-Visa Stamping" && (
                  <div className="stage-card">
                    <div className="stage-card-header">
                      <div style={{ minWidth: 0, flex: "1 1 auto" }}>
                        <h2>Visa Stamping &amp; Entry Permit</h2>
                        <p>Record the issued visa or entry permit number, validity, sponsor, and stamping status.</p>
                      </div>
                      <div className="stage-card-header-actions" style={{ display: "flex", gap: "8px", alignItems: "center", justifyContent: "flex-end", flexShrink: 0, flexWrap: "nowrap", marginLeft: "auto" }}>
                        {canEditFile && (
                          <button
                            type="button"
                            className="history-new stage-new-record-btn"
                            disabled={saving || workflowOCRBusy || isScanningOCR}
                            onClick={() => handleNewRecord("VISA_STAMPING")}
                          >
                            <Plus size={14} /> New Record
                          </button>
                        )}
                        <button data-action-ui="secondary" data-action-size="normal"
                          type="button"
                          className="payment-receipt-btn"
                          onClick={() =>
                            setActiveDoc({
                              candidateName: file.candidate.fullName,
                              passportNo: file.candidate.passportNo || file.passport?.passportNumber,
                              candidateNo: file.candidate.candidateNo,
                              country: file.country,
                              profession: file.profession,
                              company: file.company,
                              title: "Dubai Employment E-Visa Entry Permit",
                              category: "evisa",
                              url: attachedFiles["evisa"]?.url,
                              fileNumber: file.fileNo,
                              verifiedStatus: "E-Visa Done",
                            })
                          }
                        >
                          <Eye size={14} /> View E-Visa Permit {attachedFiles["evisa"] && "✓"}
                        </button>
                      </div>
                    </div>
                    <div className="stage-guidance-banner">
                      <Sparkles size={16} className="text-indigo-600 shrink-0" />
                      <span><b>Stage Information:</b> Enter visa or entry permit details and save.</span>
                    </div>
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        const form = new FormData(e.currentTarget);
                        void handleStageUpdate("update-evisa", {
                          visaNumber: form.get("visaNumber"),
                          uidNumber: form.get("uidNumber"),
                          sponsorName: form.get("sponsorName"),
                          issueDate: form.get("issueDate"),
                          expiryDate: form.get("expiryDate"),
                          visaStatus: form.get("visaStatus"),
                        });
                      }}
                    >
                      <div className="form-grid">
                        <label>
                          Visa / Entry Permit Number *
                          <input name="visaNumber" defaultValue={file.visas?.[0]?.visaNumber || `201/2026/${Date.now().toString().slice(-7)}`} required />
                        </label>
                        <label>
                          Unified Identification (UID) No
                          <input name="uidNumber" defaultValue={`UID-${Date.now().toString().slice(-8)}`} />
                        </label>
                        <label>
                          E-Visa Status *
                          <input
                            type="text"
                            name="visaStatus"
                            placeholder="e.g. Visa Done, E-Visa Stamped, E-Visa Hold, Processing"
                            defaultValue={file.visas?.[0]?.status || "Visa Done"}
                            list="visa-status-options"
                          />
                          <datalist id="visa-status-options">
                            <option value="Visa Done" />
                            <option value="E-Visa Stamped" />
                            <option value="E-Visa Hold" />
                            <option value="Processing" />
                          </datalist>
                        </label>
                        <label>
                          Issue Date
                          <input name="issueDate" type="date" defaultValue={new Date().toISOString().slice(0, 10)} />
                        </label>
                        <label>
                          Expiry Date (60-Day Entry Valid)
                          <input name="expiryDate" type="date" defaultValue={new Date(Date.now() + 60 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10)} />
                        </label>
                        <label>
                          Sponsor / Establishment Name
                          <input name="sponsorName" defaultValue={file.company || "Dubai Workforce Establishment"} />
                        </label>
                      </div>

                      <div className="doc-upload-section" style={{ marginTop: "20px" }}>
                        <FileUploadField
                          fileId={file.id}
                          canScan={canEditFile && !workflowOCRBusy}
                          onScanBusy={setWorkflowOCRBusy}
                          label="Attach Visa PDF / Entry Permit (Optional)"
                          category="evisa"
                          attachedFile={attachedFiles["evisa"]}
                          onFileSelect={(f) => handleLocalFileUpload("evisa", f)}
                          onPreview={() =>
                            setActiveDoc({
                              candidateName: file.candidate.fullName,
                              passportNo: file.candidate.passportNo || file.passport?.passportNumber,
                              candidateNo: file.candidate.candidateNo,
                              country: file.country,
                              profession: file.profession,
                              company: file.company,
                              title: "Dubai Employment E-Visa Entry Permit",
                              category: "evisa",
                              url: attachedFiles["evisa"]?.url,
                              fileNumber: file.fileNo,
                              verifiedStatus: "Visa Done",
                            })
                          }
                          onRemove={() => handleRemoveFile("evisa")}
                        />
                      </div>

                      <div className="form-actions pipeline-save-actions">
                        <button data-action-ui="primary" data-action-size="normal" type="submit" disabled={saving || workflowOCRBusy} className="primary-action-btn pipeline-save-action">
                          <Save aria-hidden="true" />
                          {saving ? "Saving..." : newStageRecord ? "Save New E-Visa Record" : Boolean(selectedStageRecord) ? "Update E-Visa Information" : "Save E-Visa Details"}
                        </button>
                      </div>
                    </form>
                  </div>
                )}

                {/* 8. Manpower Form */}
                {activeTab === "Manpower" && (
                  <div className="stage-card">
                    <div className="stage-card-header">
                      <div style={{ minWidth: 0, flex: "1 1 auto" }}>
                        <h2>📜 8. BMET Manpower Smart Card Clearance</h2>
                        <p>Submit candidate file for Bureau of Manpower, Employment and Training (BMET) Smart Card.</p>
                      </div>
                      <div className="stage-card-header-actions" style={{ display: "flex", gap: "8px", alignItems: "center", justifyContent: "flex-end", flexShrink: 0, flexWrap: "nowrap", marginLeft: "auto" }}>
                        {canEditFile && (
                          <button
                            type="button"
                            className="history-new stage-new-record-btn"
                            disabled={saving || workflowOCRBusy || isScanningOCR}
                            onClick={() => handleNewRecord("MANPOWER")}
                          >
                            <Plus size={14} /> New Record
                          </button>
                        )}
                        <button data-action-ui="neutral" data-action-size="normal"
                          type="button"
                          className="payment-receipt-btn"
                          onClick={() =>
                            setActiveDoc({
                              candidateName: file.candidate.fullName,
                              passportNo: file.candidate.passportNo || file.passport?.passportNumber,
                              candidateNo: file.candidate.candidateNo,
                              country: file.country,
                              profession: file.profession,
                              company: file.company,
                              title: "BMET Smart Card Clearance",
                              category: "manpower",
                              url: attachedFiles["manpower"]?.url,
                              fileNumber: file.fileNo,
                              verifiedStatus: "Cleared & Approved",
                            })
                          }
                        >
                          <Eye size={14} /> View Smart Card {attachedFiles["manpower"] && "✓"}
                        </button>
                      </div>
                    </div>
                    <div className="stage-guidance-banner">
                      <Sparkles size={16} className="text-indigo-600 shrink-0" />
                      <span><b>Stage Information:</b> Confirm BMET Manpower Smart Card clearance approval and save.</span>
                    </div>
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        const form = new FormData(e.currentTarget);
                        void handleStageUpdate("update-manpower", {
                          reference: form.get("reference"),
                          status: form.get("status"),
                          company: form.get("company"),
                          profession: form.get("profession"),
                        });
                      }}
                    >
                      <div className="form-grid">
                        <label>
                          BMET Smart Card Ref / Certificate *
                          <input
                            name="reference"
                            defaultValue={file.manpower?.[0]?.reference || `BMET-CARD-${file.fileNo.slice(-6)}`}
                            required
                          />
                        </label>
                        <label>
                          Clearing Status
                          <input
                            type="text"
                            name="status"
                            placeholder="e.g. Approved, Submitted, Pending"
                            defaultValue={file.manpower?.[0]?.status || "Approved"}
                            list="manpower-status-options"
                          />
                          <datalist id="manpower-status-options">
                            <option value="Approved" />
                            <option value="Submitted" />
                            <option value="Pending" />
                          </datalist>
                        </label>
                        <label>
                          Employer Company
                          <input name="company" defaultValue={file.company || "Saudi Binladen Group"} />
                        </label>
                        <label>
                          Approved Profession
                          <input name="profession" defaultValue={file.profession || "Electrician / Plumber"} />
                        </label>
                        <FileUploadField
                          fileId={file.id}
                          canScan={canEditFile && !workflowOCRBusy}
                          onScanBusy={setWorkflowOCRBusy}
                          label="Attach BMET Smart Card Scan Copy (Optional)"
                          category="manpower"
                          attachedFile={attachedFiles["manpower"]}
                          onFileSelect={(f) => handleLocalFileUpload("manpower", f)}
                          onPreview={() =>
                            setActiveDoc({
                              candidateName: file.candidate.fullName,
                              passportNo: file.candidate.passportNo || file.passport?.passportNumber,
                              candidateNo: file.candidate.candidateNo,
                              country: file.country,
                              profession: file.profession,
                              company: file.company,
                              title: "BMET Manpower Smart Card Copy",
                              category: "manpower",
                              url: attachedFiles["manpower"]?.url,
                              fileNumber: file.fileNo,
                              verifiedStatus: "Approved",
                            })
                          }
                          onRemove={() => handleRemoveFile("manpower")}
                        />
                      </div>
                      <div className="form-actions pipeline-save-actions">
                        <button data-action-ui="primary" data-action-size="normal" type="submit" disabled={saving || workflowOCRBusy} className="primary-action-btn pipeline-save-action">
                          <Save aria-hidden="true" />
                          {saving ? "Saving..." : newStageRecord ? "Save New Manpower Record" : isStageCompleted("Manpower") ? "Update Manpower Clearance" : "Save BMET Clearance"}
                        </button>
                      </div>
                    </form>
                  </div>
                )}

                {/* 9. Flight Form */}
                {activeTab === "Flight" && (
                  <div className="stage-card pipeline-flight-card">
                    <div className="stage-card-header">
                      <div style={{ minWidth: 0, flex: "1 1 auto" }}>
                        <h2>Flight Booking &amp; Candidate Departure</h2>
                        <p>Issue final flight e-ticket, departure schedule, and complete candidate deployment cycle.</p>
                      </div>
                      <div className="stage-card-header-actions" style={{ display: "flex", gap: "8px", alignItems: "center", justifyContent: "flex-end", flexShrink: 0, flexWrap: "nowrap", marginLeft: "auto" }}>
                        {canEditFile && (
                          <button
                            type="button"
                            className="history-new stage-new-record-btn"
                            disabled={saving || workflowOCRBusy || isScanningOCR}
                            onClick={() => handleNewRecord("FLIGHT")}
                          >
                            <Plus size={14} /> New Record
                          </button>
                        )}
                        <button data-action-ui="secondary" data-action-size="normal"
                          type="button"
                          className="payment-receipt-btn"
                          onClick={() =>
                            setActiveDoc({
                              candidateName: file.candidate.fullName,
                              passportNo: file.candidate.passportNo || file.passport?.passportNumber,
                              candidateNo: file.candidate.candidateNo,
                              country: file.country,
                              profession: file.profession,
                              company: file.company,
                              title: "Flight Air E-Ticket",
                              category: "flight",
                              url: attachedFiles["flight"]?.url,
                              fileNumber: file.fileNo,
                              verifiedStatus: "Confirmed / Booked",
                            })
                          }
                        >
                          View E-Ticket {attachedFiles["flight"] && "✓"}
                        </button>
                      </div>
                    </div>
                    <div className="stage-guidance-banner">
                      <span className="pipeline-info-symbol" aria-hidden="true">i</span>
                      <span>Stage Information: Issue flight ticket, set departure schedule, and save flight details.</span>
                    </div>
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        const form = new FormData(e.currentTarget);
                        void handleStageUpdate("book-flight", {
                          airline: form.get("airline"),
                          flightNumber: form.get("flightNumber"),
                          departureDate: form.get("departureDate"),
                          pnr: form.get("pnr"),
                          ticketNumber: form.get("ticketNumber"),
                          departureAirport: form.get("departureAirport"),
                          destination: form.get("destination"),
                          arrivalDate: form.get("arrivalDate"),
                          baggage: form.get("baggage"),
                          connections: form.get("connections"),
                          flightSegments: form.get("flightSegments"),
                        });
                      }}
                    >
                      <div className="pipeline-flight-sections">
                        <section className="pipeline-flight-section" aria-labelledby="flight-booking-heading">
                          <h3 id="flight-booking-heading">Booking details</h3>
                          <div className="form-grid pipeline-flight-booking-fields">
                            <label>Booking Reference / PNR
                              <input name="pnr" placeholder="Airline booking reference" />
                            </label>
                            <label>Ticket Number (Optional)
                              <input name="ticketNumber" placeholder="E-ticket number, if printed" />
                            </label>
                          </div>
                        </section>
                        <section className="pipeline-flight-section" aria-labelledby="flight-route-heading">
                          <h3 id="flight-route-heading">Route &amp; schedule</h3>
                          <FlightRouteFields key={formRecordKey} />
                          <p className="pipeline-flight-hint">Add every flight in travel order. Times are local to each airport.</p>
                        </section>
                        <section className="pipeline-flight-section" aria-labelledby="flight-additional-heading">
                          <h3 id="flight-additional-heading">Baggage</h3>
                          <div className="form-grid pipeline-flight-ticket-fields">
                            <label>Baggage (Optional)
                              <input name="baggage" placeholder="e.g. 30 kg" />
                            </label>
                          </div>
                        </section>
                        <section className="pipeline-flight-section" aria-labelledby="flight-ticket-heading">
                          <h3 id="flight-ticket-heading">E-ticket attachment</h3>
                          <div className="form-grid pipeline-flight-ticket-fields">
                            <FileUploadField
                              fileId={file.id}
                              canScan={canEditFile && !workflowOCRBusy}
                              onScanBusy={setWorkflowOCRBusy}
                              label="Attach Flight Air E-Ticket (Optional)"
                              category="flight"
                              attachedFile={attachedFiles["flight"]}
                              onFileSelect={(f) => handleLocalFileUpload("flight", f)}
                              onPreview={() =>
                                setActiveDoc({
                                  candidateName: file.candidate.fullName,
                                  passportNo: file.candidate.passportNo || file.passport?.passportNumber,
                                  candidateNo: file.candidate.candidateNo,
                                  country: file.country,
                                  profession: file.profession,
                                  company: file.company,
                                  title: "Flight Air E-Ticket",
                                  category: "flight",
                                  url: attachedFiles["flight"]?.url,
                                  fileNumber: file.fileNo,
                                  verifiedStatus: "Confirmed / Booked",
                                })
                              }
                              onRemove={() => handleRemoveFile("flight")}
                            />
                          </div>
                        </section>
                      </div>
                      <div className="form-actions">
                        <button data-action-ui="primary" data-action-size="normal" type="submit" disabled={saving || workflowOCRBusy} className="primary-action-btn">
                          {saving ? "Saving..." : newStageRecord ? "Save New Flight Record" : "Save Flight Details & Finalize"}
                        </button>
                      </div>
                      {stageNavigation}
                    </form>
                  </div>
                )}

                {/* 11. DYNAMIC CUSTOM STAGE PROCESSING PANEL */}
                {(() => {
                  const currentCustomStage = stages.find(
                    (s: any) => s.id === activeTab && s.isCustom
                  );
                  if (!currentCustomStage) return null;
                  const IconC = currentCustomStage.icon || FileText;
                  const fields: any[] = (currentCustomStage as any).fields || [];

                  // Extract latest saved custom stage data from file.workflowEvents
                  const customStageEvents = (file?.workflowEvents || []).filter(
                    (e: any) =>
                      e.stage === currentCustomStage.code ||
                      e.stage === currentCustomStage.id ||
                      e.stage === currentCustomStage.label
                  );
                  const latestCustomEvent = customStageEvents[0];
                  // Clean form unless a table row is being edited.
                  const savedCustomData = selectedStageRecord
                    ? ((selectedStageRecord.data?.formData as Record<string, any>) || (latestCustomEvent?.data as Record<string, any>) || {})
                    : {};

                  const isBiometric = /bio/i.test(currentCustomStage.code) || /bio/i.test(currentCustomStage.label);

                  if (isBiometric) {
                    return (
                      <BiometricStageCard
                        key={`${file.id}_${currentCustomStage.code}_${selectedStageRecord?.id || (newStageRecord ? "new" : "current")}`}
                        currentCustomStage={currentCustomStage}
                        stagesCount={stages.length}
                        file={file}
                        savedCustomData={savedCustomData}
                        latestCustomEvent={latestCustomEvent}
                        selectedStageRecord={selectedStageRecord}
                        newStageRecord={newStageRecord}
                        onNewRecord={() => handleNewRecord(currentCustomStage.code)}
                        attachedFile={attachedFiles[`custom_${currentCustomStage.code}_scan`]}
                        canEditFile={canEditFile}
                        workflowOCRBusy={workflowOCRBusy}
                        setWorkflowOCRBusy={setWorkflowOCRBusy}
                        onFileSelect={(f) => handleLocalFileUpload(`custom_${currentCustomStage.code}_scan`, f)}
                        onPreview={() =>
                          setActiveDoc({
                            candidateName: file.candidate.fullName,
                            title: `${currentCustomStage.label} Document`,
                            category: `custom_${currentCustomStage.code}_scan`,
                            url: attachedFiles[`custom_${currentCustomStage.code}_scan`]?.url,
                            fileNumber: file.fileNo,
                          })
                        }
                        onRemove={() => handleRemoveFile(`custom_${currentCustomStage.code}_scan`)}
                        handleStageUpdate={handleStageUpdate}
                        saving={saving}
                      />
                    );
                  }

                  const regularFields = fields.filter((f) => ["text", "number", "date", "select"].includes(f.type));
                  const textareaFields = fields.filter((f) => f.type === "textarea");
                  const fileFields = fields.filter((f) => f.type === "file");

                  return (
                    <div className="stage-card">
                      {/* Header */}
                      <div className="stage-card-header" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "12px" }}>
                        <div style={{ display: "flex", alignItems: "center", gap: "14px", minWidth: 0, flex: "1 1 auto" }}>
                          <div
                            style={{
                              width: "44px",
                              height: "44px",
                              borderRadius: "12px",
                              background: "linear-gradient(135deg, #f0edff 0%, #e0e7ff 100%)",
                              color: "#7258e8",
                              display: "flex",
                              alignItems: "center",
                              justifyContent: "center",
                              border: "1px solid #dcd5fb",
                              boxShadow: "0 2px 8px rgba(114, 88, 232, 0.12)",
                              flexShrink: 0,
                            }}
                          >
                            <IconC size={22} />
                          </div>
                          <div style={{ minWidth: 0 }}>
                            <div style={{ display: "flex", alignItems: "center", gap: "8px", marginBottom: "3px" }}>
                              <h2 style={{ margin: 0, fontSize: "18px", fontWeight: 800, color: "#0f172a" }}>
                                {currentCustomStage.stepNo}. {currentCustomStage.label}
                              </h2>
                              <span
                                style={{
                                  fontSize: "11px",
                                  fontWeight: 800,
                                  background: "#f0edff",
                                  color: "#7258e8",
                                  padding: "2px 8px",
                                  borderRadius: "6px",
                                  border: "1px solid #dcd5fb",
                                }}
                              >
                                Custom Stage
                              </span>
                            </div>
                            <p style={{ margin: 0, fontSize: "13px", color: "#64748b" }}>
                              {currentCustomStage.subtitle || "Processing milestone and candidate requirements."}
                            </p>
                          </div>
                        </div>

                        <div className="stage-card-header-actions" style={{ display: "flex", alignItems: "center", gap: "8px", flexShrink: 0, flexWrap: "nowrap", marginLeft: "auto", justifyContent: "flex-end" }}>
                          {canEditFile && (
                            <button
                              type="button"
                              className="history-new stage-new-record-btn"
                              disabled={saving || workflowOCRBusy || isScanningOCR}
                              onClick={() => handleNewRecord(currentCustomStage.code)}
                            >
                              <Plus size={14} /> New Record
                            </button>
                          )}
                          <span style={{ fontSize: "11.5px", fontWeight: 700, background: "#f8fafc", color: "#475569", border: "1px solid #e2e8f0", padding: "4px 10px", borderRadius: "8px" }}>
                            📌 Step #{currentCustomStage.stepNo} of {stages.length}
                          </span>
                        </div>
                      </div>

                      {/* Guidance Banner */}
                      <div className="stage-guidance-banner">
                        <Sparkles size={16} className="text-indigo-600 shrink-0" />
                        <span><b>Stage Information:</b> {currentCustomStage.description || "Enter and verify candidate custom milestone parameters and save."}</span>
                      </div>
                      <form
                        onSubmit={async (e) => {
                          e.preventDefault();
                          const form = new FormData(e.currentTarget);
                          const formDataObj: Record<string, any> = {};
                          form.forEach((value, key) => {
                            formDataObj[key] = value;
                          });
                          fields.forEach((fld: any) => {
                            formDataObj[fld.id] = form.get(`field_${fld.id}`) ?? form.get(fld.id) ?? "";
                            formDataObj[fld.label] = form.get(`field_${fld.id}`) ?? form.get(fld.id) ?? "";
                          });
                          formDataObj["verificationStatus"] = form.get("verificationStatus") || "Completed / Verified";

                          await handleStageUpdate("update-custom-stage", {
                            stageCode: currentCustomStage.code,
                            stageName: currentCustomStage.label,
                            verificationStatus: form.get("verificationStatus") || "Completed / Verified",
                            formData: formDataObj,
                          });
                        }}
                        style={{ display: "flex", flexDirection: "column", gap: "22px" }}
                      >
                        {/* 1. Main Form Fields Grid */}
                        {fields.length === 0 ? (
                          <div style={{ padding: "24px", background: "#f8fafc", borderRadius: "12px", border: "1px solid var(--line)" }}>
                            <label style={{ fontSize: "12px", fontWeight: 700, color: "var(--ink)", display: "block", marginBottom: "6px" }}>
                              Status / Milestone Remarks
                            </label>
                            <textarea
                              rows={3}
                              name="remarks"
                              defaultValue={savedCustomData["remarks"] || ""}
                              placeholder="Enter stage processing notes, reference numbers, or verification status..."
                              style={{ width: "100%", padding: "10px 14px", borderRadius: "8px", border: "1px solid var(--line)", background: "#ffffff" }}
                            />
                          </div>
                        ) : (
                          <>
                            {/* Regular Inputs (Text, Number, Date, Select) */}
                            {regularFields.length > 0 && (
                              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))", gap: "16px" }}>
                                {regularFields.map((fld: any) => {
                                  const savedVal = savedCustomData[`field_${fld.id}`] ?? savedCustomData[fld.id] ?? savedCustomData[fld.label] ?? "";
                                  return (
                                    <label key={fld.id} style={{ display: "flex", flexDirection: "column", gap: "6px", fontSize: "12px", fontWeight: 700, color: "#334155" }}>
                                      <span>
                                        {fld.type === "date" ? "📅 " : fld.type === "number" ? "🔢 " : fld.type === "select" ? "📋 " : "🔤 "}
                                        {fld.label} {fld.required && <span className="text-rose-500">*</span>}
                                      </span>
                                      {fld.type === "select" ? (
                                        (() => {
                                          const opts = (fld.options || "").split(",").map((o: string) => o.trim()).filter(Boolean);
                                          const current = String(savedVal ?? "");
                                          if (current && !opts.includes(current)) opts.push(current);
                                          return (
                                            <select
                                              name={`field_${fld.id}`}
                                              defaultValue={current}
                                              required={fld.required}
                                              style={{ height: "42px", borderRadius: "10px", border: "1px solid #cbd5e1", padding: "0 12px", background: "#f8fafc", fontSize: "13px" }}
                                            >
                                              <option value="">{fld.placeholder || `Select ${fld.label}...`}</option>
                                              {opts.map((opt: string) => (
                                                <option key={opt} value={opt}>{opt}</option>
                                              ))}
                                            </select>
                                          );
                                        })()
                                      ) : (
                                        <input
                                          type={fld.type === "number" ? "number" : fld.type === "date" ? "date" : "text"}
                                          name={`field_${fld.id}`}
                                          defaultValue={savedVal}
                                          placeholder={fld.placeholder || `Enter ${fld.label}...`}
                                          required={fld.required}
                                          style={{ height: "42px", borderRadius: "10px", border: "1px solid #cbd5e1", padding: "0 12px", background: "#f8fafc", fontSize: "13px" }}
                                        />
                                      )}
                                    </label>
                                  );
                                })}

                                {/* Verification Status select */}
                                <label style={{ display: "flex", flexDirection: "column", gap: "6px", fontSize: "12px", fontWeight: 700, color: "#334155" }}>
                                  <span>⚖️ Verification &amp; Processing Status</span>
                                  <input
                                    type="text"
                                    name="verificationStatus"
                                    defaultValue={savedCustomData["verificationStatus"] || latestCustomEvent?.status || "Completed / Verified"}
                                    placeholder="e.g. Completed / Verified, In Progress, Pending"
                                    list="custom-status-options"
                                    style={{ height: "42px", borderRadius: "10px", border: "1px solid #cbd5e1", padding: "0 12px", background: "#f8fafc", fontSize: "13px", fontWeight: 600 }}
                                  />
                                  <datalist id="custom-status-options">
                                    <option value="Completed / Verified" />
                                    <option value="In Progress" />
                                    <option value="Pending" />
                                    <option value="Rejected" />
                                  </datalist>
                                </label>
                              </div>
                            )}

                            {/* Textarea fields */}
                            {textareaFields.length > 0 && (
                              <div style={{ display: "flex", flexDirection: "column", gap: "14px" }}>
                                {textareaFields.map((fld: any) => {
                                  const savedVal = savedCustomData[`field_${fld.id}`] ?? savedCustomData[fld.id] ?? savedCustomData[fld.label] ?? "";
                                  return (
                                    <label key={fld.id} style={{ display: "flex", flexDirection: "column", gap: "6px", fontSize: "12px", fontWeight: 700, color: "#334155" }}>
                                      <span>
                                        📝 {fld.label} {fld.required && <span className="text-rose-500">*</span>}
                                      </span>
                                      <textarea
                                        rows={3}
                                        name={`field_${fld.id}`}
                                        defaultValue={savedVal}
                                        placeholder={fld.placeholder || `Enter ${fld.label} details...`}
                                        required={fld.required}
                                        style={{ width: "100%", padding: "12px 14px", borderRadius: "10px", border: "1px solid #cbd5e1", background: "#f8fafc", fontSize: "13px" }}
                                      />
                                    </label>
                                  );
                                })}
                              </div>
                            )}

                            {/* File Upload fields */}
                            {fileFields.length > 0 && (
                              <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
                                {fileFields.map((fld: any) => (
                                  <FileUploadField
                                    fileId={file.id}
                                    canScan={canEditFile && !workflowOCRBusy}
                                    onScanBusy={setWorkflowOCRBusy}
                                    key={fld.id}
                                    passportPhoto={isPassportPhotoStage(currentCustomStage)}
                                    label={fld.label || "Attach File / Document Scan"}
                                    category={`custom_${currentCustomStage.code}_${fld.id}`}
                                    attachedFile={attachedFiles[`custom_${currentCustomStage.code}_${fld.id}`]}
                                    onFileSelect={(f) => handleLocalFileUpload(`custom_${currentCustomStage.code}_${fld.id}`, f)}
                                    onPreview={() =>
                                      setActiveDoc({
                                        candidateName: file.candidate.fullName,
                                        passportNo: file.candidate.passportNo || file.passport?.passportNumber,
                                        candidateNo: file.candidate.candidateNo,
                                        country: file.country,
                                        profession: file.profession,
                                        company: file.company,
                                        title: `${fld.label} Scan`,
                                        category: `custom_${currentCustomStage.code}_${fld.id}`,
                                        url: attachedFiles[`custom_${currentCustomStage.code}_${fld.id}`]?.url,
                                        fileNumber: file.fileNo,
                                        verifiedStatus: "Attached Scan",
                                      })
                                    }
                                    onRemove={() => handleRemoveFile(`custom_${currentCustomStage.code}_${fld.id}`)}
                                  />
                                ))}
                              </div>
                            )}

                            {/* Fallback verification status if no regular fields */}
                            {regularFields.length === 0 && (
                              <div style={{ maxWidth: "320px" }}>
                                <label style={{ display: "flex", flexDirection: "column", gap: "6px", fontSize: "12px", fontWeight: 700, color: "#334155" }}>
                                  <span>⚖️ Verification &amp; Processing Status</span>
                                  <input
                                    type="text"
                                    name="verificationStatus"
                                    defaultValue={savedCustomData["verificationStatus"] || latestCustomEvent?.status || "Completed / Verified"}
                                    placeholder="e.g. Completed / Verified, In Progress, Pending"
                                    list="custom-status-options"
                                    style={{ height: "42px", borderRadius: "10px", border: "1px solid #cbd5e1", padding: "0 12px", background: "#f8fafc", fontSize: "13px", fontWeight: 600 }}
                                  />
                                  <datalist id="custom-status-options">
                                    <option value="Completed / Verified" />
                                    <option value="In Progress" />
                                    <option value="Pending" />
                                    <option value="Rejected" />
                                  </datalist>
                                </label>
                              </div>
                            )}
                          </>
                        )}

                        {fileFields.length === 0 && (
                          <FileUploadField
                            fileId={file.id}
                            canScan={canEditFile && !workflowOCRBusy}
                            onScanBusy={setWorkflowOCRBusy}
                            key={`custom_${currentCustomStage.code}_scan`}
                            passportPhoto={isPassportPhotoStage(currentCustomStage)}
                            label={isPassportPhotoStage(currentCustomStage) ? `Upload ${currentCustomStage.label}` : `Upload ${currentCustomStage.label} document for OCR`}
                            category={`custom_${currentCustomStage.code}_scan`}
                            attachedFile={attachedFiles[`custom_${currentCustomStage.code}_scan`]}
                            onFileSelect={(f) => handleLocalFileUpload(`custom_${currentCustomStage.code}_scan`, f)}
                            onPreview={() => setActiveDoc({
                              candidateName: file.candidate.fullName,
                              title: `${currentCustomStage.label} Document`,
                              category: `custom_${currentCustomStage.code}_scan`,
                              url: attachedFiles[`custom_${currentCustomStage.code}_scan`]?.url,
                              fileNumber: file.fileNo,
                            })}
                            onRemove={() => handleRemoveFile(`custom_${currentCustomStage.code}_scan`)}
                          />
                        )}

                        {/* Action Buttons */}
                        <div className="form-actions" style={{ margin: 0, paddingTop: "18px", borderTop: "1px solid #f1f5f9", display: "flex", justifyContent: "flex-end", gap: "10px" }}>
                          <button data-action-ui="primary" data-action-size="normal"
                            type="submit"
                            disabled={saving || workflowOCRBusy}
                            className="primary-action-btn"
                            style={{
                              background: "linear-gradient(135deg, #7258e8 0%, #5e43e2 100%)",
                              display: "inline-flex",
                              alignItems: "center",
                              gap: "8px",
                              padding: "0 22px",
                              height: "44px",
                              borderRadius: "10px",
                              fontWeight: 700,
                              boxShadow: "0 4px 14px rgba(114, 88, 232, 0.25)",
                            }}
                          >
                            <Save size={16} /> {saving ? "Saving..." : newStageRecord ? `Save New ${currentCustomStage.label} Record` : `Save ${currentCustomStage.label} Details`}
                          </button>
                        </div>
                      </form>
                    </div>
                  );
                })()}
                </div>

                {/* Record History Table positioned below section form */}
                {activeRecordKey === "PAYMENT" && <PaymentTransactionHistory payments={file.payments || []} documents={stageHistory?.documents ?? []} canRefund={allows("payment-collection", "refund")} onRefresh={() => query.refetch()} onReceipt={payment => openFileReceipt(payment)} />}
                {stageHistory && activeRecordStage && activeRecordKey !== "PAYMENT" && (
                  <WorkflowRecordHistory
                    key={activeRecordKey}
                    history={stageHistory}
                    stageKey={activeRecordKey}
                    stageName={activeRecordStage.label}
                    fields={activeRecordStage.fields}
                    selectedId={selectedStageRecord?.id}
                    isNew={newStageRecord}
                    canEdit={canEditFile}
                    canDelete={canEditFile && (allows("files", "delete") || allows(countryModule(file.country), "delete"))}
                    busy={saving || workflowOCRBusy || isScanningOCR}
                    onSelect={(record, isNew) => {
                      setRecordEditor({ stageKey: activeRecordKey, recordId: record?.id, isNew, nonce: Date.now() });
                      // Edit loads the record into the form above the table: bring the form into view.
                      if (record) setTimeout(() => stageFormRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }), 50);
                    }}
                    onMutate={handleHistoryMutation}
                    hideNewRecordButton={true}
                  />
                )}

                {activeTab !== "Flight" && stageNavigation}
              </div>

              {/* Right Column: Financial & Document Assistant Sidebar */}
              <div className="file-sidebar">
                {/* 1. Payment Ledger Card */}
                <div className="sidebar-widget-card pipeline-ledger-card">
                  <div className="pipeline-widget-header flex items-center justify-between mb-3">
                    <h3 className="m-0 flex items-center gap-2 text-sm font-bold text-slate-800 uppercase tracking-wider">
                      Financial Ledger
                    </h3>
                    <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
                      {canEditFile && (
                        isSuperAdmin ? (
                          <button
                            type="button"
                            onClick={handleOpenPackageModal}
                            className="profile-btn profile-btn-sm"
                            style={{
                              display: "inline-flex",
                              alignItems: "center",
                              gap: "4px",
                              padding: "3px 8px",
                              borderRadius: "6px",
                              fontSize: "11px",
                              fontWeight: 700,
                              background: "#eef2ff",
                              color: "#4338ca",
                              border: "1px solid #c7d2fe",
                              cursor: "pointer",
                            }}
                            title="Super Admin Direct Authority: Set custom contract package rate or discount"
                          >
                            <Edit2 size={11} /> Edit Package
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={handleOpenDiscountRequestModal}
                            className="profile-btn profile-btn-sm"
                            disabled={Boolean(pendingDiscountRequest)}
                            style={{
                              display: "inline-flex",
                              alignItems: "center",
                              gap: "4px",
                              padding: "3px 8px",
                              borderRadius: "6px",
                              fontSize: "11px",
                              fontWeight: 700,
                              background: pendingDiscountRequest ? "#fef3c7" : "#ecfdf5",
                              color: pendingDiscountRequest ? "#b45309" : "#047857",
                              border: pendingDiscountRequest ? "1px solid #fde68a" : "1px solid #a7f3d0",
                              cursor: pendingDiscountRequest ? "default" : "pointer",
                            }}
                            title={pendingDiscountRequest ? "Discount request is currently pending Super Admin review" : "Request candidate discount from Super Admin"}
                          >
                            {pendingDiscountRequest ? (
                              <>
                                <Clock size={11} /> Discount Pending (৳{Number(pendingDiscountRequest.data?.requestedDiscount || 0).toLocaleString()})
                              </>
                            ) : (
                              <>
                                <Tag size={11} /> Request Discount
                              </>
                            )}
                          </button>
                        )
                      )}
                      {canEditFile && allows("payment-collection", "create") && (
                        <button data-action-ui="primary" data-action-size="compact"
                          type="button"
                          onClick={() => setActiveTab("Payment")}
                          className="profile-btn profile-btn-sm profile-btn-purple"
                          title="Record a new payment deposit"
                        >
                          + Deposit
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Super Admin Approval Action Card for Pending Discount Request */}
                  {isSuperAdmin && pendingDiscountRequest && (
                    <section className="ledger-discount-card" aria-label="Pending discount request">
                      <div className="ledger-discount-top">
                        <span className="ledger-discount-icon"><Tag size={14} /></span>
                        <div className="ledger-discount-title">
                          <small>Discount request</small>
                          <b>৳{Number(pendingDiscountRequest.data?.requestedDiscount || 0).toLocaleString()} BDT</b>
                        </div>
                        <span className="ledger-discount-pending"><Clock size={10} /> Pending</span>
                      </div>
                      <p className="ledger-discount-by">
                        Requested by <b>{pendingDiscountRequest.completedBy || "Processing Officer"}</b>
                      </p>
                      {pendingDiscountRequest.data?.reason && String(pendingDiscountRequest.data.reason).replace(/[.\s]/g, "") !== "" && (
                        <blockquote className="ledger-discount-reason">{String(pendingDiscountRequest.data.reason)}</blockquote>
                      )}
                      <div className="ledger-discount-actions">
                        <button
                          type="button"
                          className="approve"
                          disabled={reviewingDiscount}
                          onClick={() => handleReviewDiscount(pendingDiscountRequest.id, "APPROVE")}
                        >
                          <Check size={13} /> Approve
                        </button>
                        <button
                          type="button"
                          className="reject"
                          disabled={reviewingDiscount}
                          onClick={() => handleReviewDiscount(pendingDiscountRequest.id, "REJECT")}
                        >
                          Reject
                        </button>
                      </div>
                    </section>
                  )}

                  {/* Officer Pending Request Banner */}
                  {!isSuperAdmin && pendingDiscountRequest && (
                    <section className="ledger-discount-card is-waiting" aria-label="Discount request awaiting approval">
                      <div className="ledger-discount-top">
                        <span className="ledger-discount-icon"><Clock size={14} /></span>
                        <div className="ledger-discount-title">
                          <small>Awaiting Super Admin approval</small>
                          <b>৳{Number(pendingDiscountRequest.data?.requestedDiscount || 0).toLocaleString()} BDT discount</b>
                        </div>
                        <button
                          type="button"
                          className="ledger-discount-cancel"
                          onClick={() => handleCancelDiscountRequest(pendingDiscountRequest.id)}
                          title="Cancel this pending discount request"
                        >
                          Cancel
                        </button>
                      </div>
                    </section>
                  )}

                  <div className="ledger-total-box">
                    <div className="pipeline-ledger-summary">
                      <span>NET AMOUNT PAID</span>
                      <strong>৳{totalPaid.toLocaleString()} BDT</strong>
                      <dl className="ledger-breakdown">
                        <div>
                          <dt>Current package</dt>
                          <dd>{file.packageTitle || "Standard package"}</dd>
                        </div>
                        <div>
                          <dt>Package rate</dt>
                          <dd>৳{grossPackage.toLocaleString()} BDT</dd>
                        </div>
                        <div>
                          <dt>Discount</dt>
                          <dd className={candidateDiscount > 0 ? "discount" : "muted"}>
                            {candidateDiscount > 0 ? `-৳${candidateDiscount.toLocaleString()} BDT` : "None"}
                          </dd>
                        </div>
                        <div className="net">
                          <dt>Net contract package</dt>
                          <dd>৳{totalPackageCost.toLocaleString()} BDT</dd>
                        </div>
                        {ledger.refunded > 0 && <div><dt>Completed refunds</dt><dd>৳{ledger.refunded.toLocaleString("en-BD")} BDT</dd></div>}
                        <div className="status">
                          <dt>{advanceAmount > 0 ? "Advance extra" : balanceRemaining > 0 ? "Remaining due" : "Payment status"}</dt>
                          <dd className={balanceRemaining > 0 ? "due" : "settled"}>
                            {advanceAmount > 0
                              ? `+৳${advanceAmount.toLocaleString()} BDT`
                              : balanceRemaining > 0
                                ? `৳${balanceRemaining.toLocaleString()} BDT`
                                : "Fully settled"}
                          </dd>
                        </div>
                      </dl>

                      {totalPackageCost > 0 && (
                        <div className="ledger-progress" role="progressbar" aria-label="Paid share of contract package" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.min(100, Math.round((totalPaid / totalPackageCost) * 100))}>
                          <i style={{ width: `${Math.min(100, (totalPaid / totalPackageCost) * 100)}%` }} />
                          <span>{Math.min(100, Math.round((totalPaid / totalPackageCost) * 100))}% paid</span>
                        </div>
                      )}

                      {/* Informational Works & Demands Quota Rate - Reference Only */}
                      {Boolean(file.demandQuotaRate || (file.demandRecord as any)?.visaRate) && (
                        <div style={{
                          marginTop: "8px",
                          padding: "6px 9px",
                          borderRadius: "7px",
                          background: "#f8fafc",
                          border: "1px dashed #cbd5e1",
                          fontSize: "10.5px",
                          color: "#475569",
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "space-between",
                        }}>
                          <span>📋 Quota Visa Rate (Demand Ref):</span>
                          <b style={{ color: "#1e293b" }}>
                            ৳{Number(file.demandQuotaRate || (file.demandRecord as any)?.visaRate || 0).toLocaleString()} BDT
                          </b>
                        </div>
                      )}
                    </div>
                    <span className="pipeline-ledger-dollar">$</span>
                  </div>

                  <div className="payments-list">
                    {file.payments?.length ? (
                      file.payments.slice(0, 4).map((p) => (
                        <div key={p.id} className="payment-item">
                          <div className="payment-item-main">
                            <div className="payment-item-top">
                              <b>{p.type}</b>

                            </div>
                            <small>
                              {new Date(p.createdAt).toLocaleDateString()} · {p.method || "Paid"}
                            </small>
                          </div>
                          <div className="pipeline-payment-actions"><span className="pay-amt">৳{Number(p.amount).toLocaleString()}</span>
                              <button data-action-ui="neutral" data-action-size="compact"
                                type="button"
                                className="profile-btn profile-btn-sm profile-btn-blue"
                                disabled={paymentAmounts(p).gross <= 0}
                                onClick={() => openFileReceipt(p)}
                              >
                                Print
                              </button>
                          </div>
                        </div>
                      ))
                    ) : (
                      <div className="ledger-empty">
                        <span aria-hidden="true">৳</span>
                        <b>No payments yet</b>
                        <small>Deposits recorded for this file will appear here.</small>
                      </div>
                    )}

                    {file.payments && file.payments.length > 4 && (
                      <button data-action-ui="secondary" data-action-size="normal"
                        type="button"
                        onClick={() => setMainView("ledger")}
                        className="ledger-view-all-btn"
                        title="View complete financial transaction list"
                      >
                        View all {file.payments.length} ledger transactions ➔
                      </button>
                    )}
                  </div>
                </div>

                {/* 2. Essential Document Vault Widget (Upgraded from Redundant Checklist) */}
                {(() => {
                  // Vault rows follow this country's configured pipeline (order and stages), not a fixed list.
                  const liveRecord = (stageKey: string): Record<string, any> | undefined => {
                    const records = (file.stageHistory?.records ?? []).filter((r) => r.stageKey === stageKey && !r.trashedAt);
                    return (records.find((r) => r.isCurrent) ?? records[0])?.data as Record<string, any> | undefined;
                  };
                  const vaultConfig: Record<string, { id: string; title: string; fallback: string; icon: typeof FileText; sub: (d: Record<string, any>) => string | undefined }> = {
                    PASSPORT: { id: "passport", title: "Passport Scan", fallback: "Original Passport", icon: FileText, sub: (d) => d.passportNumber || file.passport?.passportNumber },
                    MEDICAL: { id: "medical", title: "Medical Fitness Slip", fallback: "GAMCA / Fitness", icon: ShieldCheck, sub: (d) => (d.result ? `Result: ${String(d.result).replace(/_/g, " ")}` : undefined) },
                    PCC: { id: "pcc", title: "Police Clearance (PCC)", fallback: "Police Verification", icon: ShieldAlert, sub: (d) => (d.verificationResult || d.result ? `Result: ${d.verificationResult || d.result}` : undefined) },
                    TAKAMUL: { id: "takamul", title: "Takamul Certificate", fallback: "Skill Verification", icon: FileCheck, sub: (d) => d.certificateNumber || d.status },
                    MOFA: { id: "mofa", title: "MOFA Slip", fallback: "MOFA Approval", icon: Globe, sub: (d) => d.mofaNumber || d.visaNumber },
                    LABOR_APPROVAL: { id: "approval", title: "Labor Approval", fallback: "Approval Application", icon: FileCheck, sub: (d) => d.approvalNumber || d.approvalStatus },
                    VISA_STAMPING: { id: "visa", title: isDubai ? "Dubai E-Visa / Permit" : "E-Visa / Visa Stamp", fallback: "Embassy Stamping", icon: Globe, sub: (d) => d.visaNumber },
                    MANPOWER: { id: "manpower", title: "BMET Manpower Clearance", fallback: "Smart Card Clearance", icon: FileCheck, sub: (d) => d.reference },
                    FLIGHT: { id: "flight", title: "Flight E-Ticket", fallback: "Departure Ticket", icon: Plane, sub: (d) => d.ticketNo || d.pnr || d.airline },
                  };
                  const vaultItems = stages
                    .filter((stage) => stage.code && vaultConfig[stage.code])
                    .map((stage) => {
                      const config = vaultConfig[stage.code as string];
                      const data = liveRecord(stage.code as string);
                      const latestDoc = latestVaultDocs[config.id];
                      return {
                        id: config.id,
                        stageId: stage.id,
                        title: config.title,
                        sub: (data && config.sub(data)) || config.fallback,
                        icon: config.icon,
                        isReady: Boolean(latestDoc?.url),
                        latestDoc,
                      };
                    });

                  const readyCount = vaultItems.filter((d) => d.isReady).length;

                  return (
                    <div className="sidebar-widget-card pipeline-vault-card">
                      <div className="pipeline-widget-header flex items-center justify-between mb-3">
                        <h3 className="m-0 flex items-center gap-2 text-sm font-bold text-slate-800 uppercase tracking-wider">
                          Document Vault
                        </h3>
                        <span className="text-[11px] font-bold text-slate-500 bg-slate-100 px-2 py-0.5 rounded-full">
                          {readyCount}/{vaultItems.length} Ready
                        </span>
                      </div>

                      <div className="doc-vault-list">
                        {vaultItems.map((doc) => (
                          <div key={doc.id} className="doc-vault-item">
                            <div className="doc-vault-item-left">
                              <div className={`doc-vault-icon doc-tone-${doc.id} ${doc.isReady ? "ready" : ""}`}>
                                <span aria-hidden="true">{({ passport: "📄", medical: "🏥", pcc: "🛡", takamul: "🎓", mofa: "📋", approval: "📑", visa: "🛂", manpower: "✅", flight: "✈" } as Record<string, string>)[doc.id]}</span>
                              </div>
                              <div className="doc-vault-meta">
                                <span className="doc-vault-title">{doc.title}</span>
                                <span className="doc-vault-sub">{doc.sub}</span>
                              </div>
                            </div>
                            <div className="doc-vault-actions">
                              {doc.isReady ? (
                                <button data-action-ui="secondary" data-action-size="compact"
                                  type="button"
                                  className="profile-btn profile-btn-sm profile-btn-emerald"
                                  onClick={() =>
                                    setActiveDoc({
                                      candidateName: file.candidate.fullName,
                                      passportNo: file.candidate.passportNo || file.passport?.passportNumber,
                                      candidateNo: file.candidate.candidateNo,
                                      country: file.country,
                                      profession: file.profession,
                                      company: file.company,
                                      title: doc.title,
                                      category: doc.id,
                                      url: doc.latestDoc?.url,
                                      backUrl: doc.latestDoc?.backUrl,
                                      fileNumber: file.fileNo,
                                      uploadedAt: doc.latestDoc?.uploadedAt,
                                      verifiedStatus: "Document Verified",
                                    })
                                  }
                                  title="View Latest Document Scan"
                                >
                                  View
                                </button>
                              ) : (
                                <button data-action-ui="secondary" data-action-size="compact"
                                  type="button"
                                  className="profile-btn profile-btn-sm profile-btn-neutral"
                                  onClick={() => setActiveTab(doc.stageId)}
                                  title="Go to stage to upload file"
                                >
                                  + Attach
                                </button>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  );
                })()}

                {/* 3. Candidate Quick Contact Card */}
                <div className="sidebar-widget-card candidate-contacts-card">
                  <div className="widget-card-header">
                    <div className="pipeline-contacts-heading">
                      <h3 className="widget-card-title">
                        Candidate Contacts
                      </h3>
                      <span className="contact-status-pill">
                        Reachable
                      </span>
                    </div>
                    {/* Activity and Call Logs Navigation Button */}
                    <button data-action-ui="secondary" data-action-size="normal"
                      type="button"
                      onClick={() => setMainView("timeline")}
                      className="contacts-activity-btn"
                      title="View candidate activity history, notes, and call logs"
                    >
                      View Activity &amp; Call Logs →
                    </button>
                  </div>

                  <div className="candidate-contacts-body">
                    {/* Primary Phone */}
                    <div className="contact-row">
                      <div className="contact-icon phone">
                        <Phone size={15} />
                      </div>
                      <div className="contact-details">
                        <span className="contact-label">Primary Mobile</span>
                        <a href={`tel:${phoneClean}`} className="contact-value link" title="Click to call">
                          {file.candidate.phone}
                        </a>
                      </div>
                      <div className="contact-actions">
                        <a data-action-ui="secondary" data-action-size="compact" href={`tel:${phoneClean}`} className="contact-quick-btn call" title="Direct Phone Call">
                          <Phone size={12} /> Call
                        </a>
                        {phoneClean && (
                          <a data-action-ui="secondary" data-action-size="compact"
                            href={`https://wa.me/${whatsappDigits(phoneClean)}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="contact-quick-btn whatsapp"
                            title="Chat on WhatsApp"
                          >
                            <MessageCircle size={12} /> WA
                          </a>
                        )}
                      </div>
                    </div>

                    {/* District & Location */}
                    {(file.candidate.district || file.candidate.address) && (
                      <div className="contact-row">
                        <div className="contact-icon location">
                          <MapPin size={15} />
                        </div>
                        <div className="contact-details">
                          <span className="contact-label">Home District / Address</span>
                          <span className="contact-value" title={file.candidate.address || file.candidate.district}>
                            {file.candidate.district || ""}
                            {file.candidate.address ? (file.candidate.district ? ` (${file.candidate.address})` : file.candidate.address) : ""}
                          </span>
                        </div>
                      </div>
                    )}

                    {/* Email Address */}
                    {file.candidate.email && (
                      <div className="contact-row">
                        <div className="contact-icon email">
                          <Mail size={15} />
                        </div>
                        <div className="contact-details">
                          <span className="contact-label">Email Address</span>
                          <a href={`mailto:${file.candidate.email}`} className="contact-value link" title="Send email">
                            {file.candidate.email}
                          </a>
                        </div>
                      </div>
                    )}

                    {/* Identification ID */}
                    <div className="contact-row">
                      <div className="contact-icon profile">
                        <ShieldCheck size={15} />
                      </div>
                      <div className="contact-details">
                        <span className="contact-label">Candidate Registration ID</span>
                        <span className="contact-value font-mono">
                          {file.candidate.candidateNo}
                        </span>
                      </div>
                      <button data-action-ui="secondary" data-action-size="normal"
                        type="button"
                        onClick={copyCandidateId}
                        className="contact-quick-btn copy"
                        title="Copy Candidate ID"
                      >
                        <Copy size={11} /> Copy
                      </button>
                    </div>
                  </div>
                </div>

              </div>
            </div>
          </>
        )}

        {mainView === "dossier" && (
          <CandidateCompleteDossier
            file={file}
            history={stageHistory}
            stages={stages.map(stage => ({ ...stage, completed: isStageDone(stage), verified: isStageCompleted(stage.id), hasUpload: stageHasUpload(stage), current: stage.id === file.currentStage, documentIds: stageUploadedDocuments(stage).map(document => document.id) }))}
            packageCost={totalPackageCost}
            paid={totalPaid}
            due={balanceRemaining}
            onOpenStage={(id) => { setActiveTab(id); setMainView("pipeline"); }}
            onReceipt={(payment) => openFileReceipt(payment, !payment)}
            onViewDocument={(document) => setActiveDoc({
              candidateName: file.candidate.fullName,
              passportNo: file.candidate.passportNo || file.passport?.passportNumber,
              candidateNo: file.candidate.candidateNo,
              country: file.country,
              profession: file.profession,
              company: file.company,
              title: document.name,
              category: document.category,
              url: document.url,
              fileName: document.name,
              fileNumber: file.fileNo,
              uploadedAt: document.uploadedAt,
            })}
          />
        )}

        {/* VIEW 3: 📊 FINANCIAL LEDGER & MASTER INVOICES */}
        {mainView === "ledger" && (
          <div className="financial-master-view">
            {/* KPI Strip */}
            <div className="fin-kpi-grid">
              <div className="fin-kpi-card">
                <span>Total Contract Package</span>
                <b>৳ {totalPackageCost.toLocaleString()} BDT</b>
                <small className="text-slate-500">{file.country || "Overseas"} Employment</small>
              </div>
              <div className="fin-kpi-card highlight-green">
                <span>Total Deposited / Paid</span>
                <b className="text-emerald-600">৳ {totalPaid.toLocaleString()} BDT</b>
                <small className="text-emerald-700">✓ {Math.round((totalPaid / totalPackageCost) * 100)}% Cleared</small>
              </div>
              {advanceAmount > 0 ? (
                <div className="fin-kpi-card highlight-purple">
                  <span>Advance / Extra Deposited</span>
                  <b className="text-purple-700">+ ৳ {advanceAmount.toLocaleString()} BDT</b>
                  <small className="text-purple-600">✓ Advance Surplus (100% Settled)</small>
                </div>
              ) : (
                <div className="fin-kpi-card highlight-amber">
                  <span>Remaining Balance Due</span>
                  <b className={balanceRemaining > 0 ? "text-rose-600" : "text-emerald-600"}>
                    ৳ {balanceRemaining.toLocaleString()} BDT
                  </b>
                  <small className="text-slate-500">{balanceRemaining === 0 ? "Fully Paid (Zero Due)" : "Pending Final Settlement"}</small>
                </div>
              )}
            </div>

            {/* Master Payment Statement */}
            <section className="payment-history-card" aria-labelledby="payment-history-title">
              <div className="payment-history-header">
                <div>
                  <h3 id="payment-history-title">Complete Payment History</h3>
                  <p>All official transaction records with printable receipts.</p>
                </div>
                <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                  <button
                    type="button"
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: "6px",
                      padding: "8px 16px",
                      background: "#007aff",
                      color: "#ffffff",
                      border: "none",
                      borderRadius: "8px",
                      fontWeight: 700,
                      fontSize: "13px",
                      cursor: "pointer",
                      boxShadow: "0 1px 3px rgba(0, 122, 255, 0.3)",
                      whiteSpace: "nowrap",
                    }}
                    onClick={() => {
                      setCollectAmount(balanceRemaining > 0 ? Math.min(balanceRemaining, 50000) : 50000);
                      setCollectType(totalPaid > 0 ? "Second Payment (Visa Fee)" : "First Payment (Medical Deposit)");
                      setCollectMethod("Cash at Office");
                      setCollectRef(`REC-${Math.floor(100000 + Math.random() * 900000)}`);
                      setCollectNotes("");
                      setShowCollectModal(true);
                    }}
                  >
                    <CreditCard size={14} strokeWidth={2.2} /> Collect Payment
                  </button>
                  <button data-action-ui="neutral" data-action-size="normal"
                    type="button"
                    className="payment-history-master-btn"
                    onClick={() => openFileReceipt(undefined, true)}
                  >
                    <Printer size={15} /> Print Master Receipt
                  </button>
                </div>
              </div>

              <div className="payment-history-scroll" role="region" aria-label="Payment transactions" tabIndex={0}>
                <table className="payment-history-table">
                  <thead>
                    <tr>
                      <th scope="col">Date</th>
                      <th scope="col">Payment Type / Stage</th>
                      <th scope="col">Payment Method</th>
                      <th scope="col">Reference / Voucher No</th>
                      <th scope="col" className="payment-history-amount">Amount (BDT)</th>
                      <th scope="col" className="payment-history-action">Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {file.payments?.map((p) => (
                      <tr key={p.id}>
                        <td>{new Date(p.createdAt).toLocaleDateString("en-GB")}</td>
                        <td><b>{p.type}</b></td>
                        <td>{p.method || "Cash Deposit"}</td>
                        <td><code>{p.referenceNo || "REC-OFFICE"}</code></td>
                        <td className="payment-history-amount">৳ {Number(p.amount).toLocaleString()}</td>
                        <td className="payment-history-action">
                          <button data-action-ui="neutral" data-action-size="compact"
                            type="button"
                            className="payment-history-receipt-btn"
                            onClick={() => openFileReceipt(p)}
                          >
                            <Printer size={12} /> Print Receipt
                          </button>
                        </td>
                      </tr>
                    ))}
                    {!file.payments?.length && <tr><td colSpan={6} className="payment-history-empty">No payment transactions recorded yet.</td></tr>}
                  </tbody>
                </table>
              </div>
              <div className="payment-history-footer">
                <span>{file.payments?.length || 0} payment transactions</span>
                <span>Total Paid <b>৳ {totalPaid.toLocaleString()} BDT</b></span>
              </div>
            </section>
          </div>
        )}

        {/* VIEW 4: 💬 TIMELINE, NOTES & AUDIT TRAIL */}
        {mainView === "timeline" && (
          <div className="timeline-view-container activity-design-view" style={{ display: "flex", flexDirection: "column", gap: "20px" }}>
            {/* 1. INTERNAL OFFICER NOTES CARD */}
            <div
              className="activity-panel"
              style={{
                background: "#fff",
                border: "1px solid var(--line)",
                borderRadius: "16px",
                padding: "24px",
                boxShadow: "var(--shadow)",
              }}
            >
              {/* Header */}
              <div
                className="activity-panel-header"
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  paddingBottom: "16px",
                  borderBottom: "1px solid var(--line)",
                  marginBottom: "20px",
                  flexWrap: "wrap",
                  gap: "12px",
                }}
              >
                <div className="activity-heading-group" style={{ display: "flex", alignItems: "center", gap: "12px" }}>
                  <div
                    className="activity-heading-icon"
                    style={{
                      width: "40px",
                      height: "40px",
                      borderRadius: "10px",
                      background: "#f0edff",
                      color: "#7258e8",
                      display: "grid",
                      placeItems: "center",
                      flexShrink: 0,
                    }}
                  >
                    <MessageSquare size={20} />
                  </div>
                  <div>
                    <h3 style={{ fontSize: "16px", fontWeight: 800, color: "var(--ink)", margin: "0 0 3px 0", letterSpacing: "0.2px" }}>
                      Internal Officer Notes
                    </h3>
                    <p style={{ fontSize: "12px", color: "var(--muted)", margin: 0 }}>
                      Private remarks, operational follow-ups, and candidate milestone records visible to authorized officers.
                    </p>
                  </div>
                </div>

                <span
                  className="activity-note-count"
                  style={{
                    fontSize: "11px",
                    fontWeight: 700,
                    background: "#f0edff",
                    color: "#7258e8",
                    padding: "4px 12px",
                    borderRadius: "9999px",
                    border: "1px solid #dcd5fb",
                  }}
                >
                  {notesList.length} Note{notesList.length !== 1 ? "s" : ""} Recorded
                </span>
              </div>

              {/* Note Composer Box */}
              <div
                className="activity-note-composer"
                style={{
                  background: "#faf8ff",
                  border: "1px solid #dcd5fb",
                  borderRadius: "12px",
                  padding: "16px 18px",
                  marginBottom: "22px",
                }}
              >
                {/* Category Chip Selector */}
                <div className="activity-note-categories" style={{ display: "flex", alignItems: "center", gap: "6px", marginBottom: "12px", flexWrap: "wrap" }}>
                  <span style={{ fontSize: "11px", fontWeight: 700, color: "var(--muted)", textTransform: "uppercase", marginRight: "4px" }}>
                    Note Category:
                  </span>
                  {["General Note", "Follow-up", "Verification", "Urgent", "Payment", "Embassy"].map((tag) => {
                    const isSelected = noteTag === tag;
                    return (
                      <button
                        key={tag}
                        type="button"
                        onClick={() => setNoteTag(tag)}
                        className="activity-category-pill"
                        aria-pressed={isSelected}
                        style={{
                          padding: "4px 10px",
                          borderRadius: "6px",
                          fontSize: "11px",
                          fontWeight: isSelected ? 800 : 600,
                          background: isSelected ? "#7258e8" : "#fff",
                          color: isSelected ? "#fff" : "var(--muted)",
                          border: isSelected ? "1px solid #7258e8" : "1px solid var(--line)",
                          cursor: "pointer",
                          transition: "all 0.15s ease",
                        }}
                      >
                        {tag}
                      </button>
                    );
                  })}
                </div>

                {/* Input Fields: Title, Price & Description */}
                <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
                  <div className="activity-note-inputs" style={{ display: "grid", gridTemplateColumns: "1fr 180px", gap: "10px" }}>
                    <label className="activity-note-field">
                      <span className="activity-mobile-label">Title / Subject</span>
                    <input
                      type="text"
                      placeholder="Title / Subject (e.g. Visa Fee Agreement)..."
                      aria-label="Note title or subject"
                      value={noteTitle}
                      onChange={(e) => setNoteTitle(e.target.value)}
                      style={{
                        background: "#fff",
                        border: "1px solid #cbd5e1",
                        borderRadius: "8px",
                        padding: "8px 12px",
                        fontSize: "12.5px",
                        outline: "none",
                      }}
                    />
                    </label>
                    <label className="activity-note-field">
                      <span className="activity-mobile-label">Price Remark (BDT) <small>Optional</small></span>
                    <input
                      type="number"
                      placeholder="Price Remark ৳ (Opt)"
                      aria-label="Optional price remark in BDT"
                      value={notePrice}
                      onChange={(e) => setNotePrice(e.target.value)}
                      style={{
                        background: "#fff",
                        border: "1px solid #cbd5e1",
                        borderRadius: "8px",
                        padding: "8px 12px",
                        fontSize: "12.5px",
                        outline: "none",
                      }}
                    />
                    </label>
                  </div>

                  <div className="activity-note-body" style={{ display: "flex", gap: "10px", alignItems: "flex-start", flexWrap: "wrap" }}>
                    <label className="activity-note-field">
                      <span className="activity-mobile-label">Internal Remarks</span>
                    <textarea
                      rows={2}
                      placeholder="Type internal remarks, candidate feedback, or milestone updates..."
                      aria-label="Internal note remarks"
                      value={newNote}
                      onChange={(e) => setNewNote(e.target.value)}
                      style={{
                        flex: 1,
                        minWidth: "260px",
                        background: "#fff",
                        border: "1px solid #cbd5e1",
                        borderRadius: "10px",
                        padding: "10px 14px",
                        fontSize: "13px",
                        color: "var(--ink)",
                        outline: "none",
                        resize: "vertical",
                        fontFamily: "inherit",
                        lineHeight: "1.45",
                      }}
                    />
                    </label>
                    <button data-action-ui="primary" data-action-size="normal"
                      type="button"
                      disabled={submittingNote}
                      onClick={handleCreateFileNote}
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        gap: "6px",
                        padding: "10px 20px",
                        background: "#7258e8",
                        color: "#fff",
                        fontSize: "13px",
                        fontWeight: 700,
                        borderRadius: "10px",
                        border: "none",
                        cursor: "pointer",
                        boxShadow: "0 2px 8px rgba(114,88,232,0.3)",
                        height: "44px",
                      }}
                    >
                      <Send size={14} /> {submittingNote ? "Saving..." : "Add Note"}
                    </button>
                  </div>
                </div>

                <div className="activity-note-privacy" style={{ fontSize: "11px", color: "var(--muted)", marginTop: "8px", display: "flex", alignItems: "center", gap: "4px" }}>
                  <span>🔒 Internal notes are private and encrypted for officer &amp; admin access only.</span>
                </div>
              </div>

              {/* Notes Timeline Feed */}
              {(() => {
                const dbNotes = (file.workflowEvents || [])
                  .filter((w) => ["AGENT_NOTE", "CANDIDATE_NOTE", "OFFICE_NOTE"].includes(w.stage) || (w.data as any)?.title)
                  .map((w) => {
                    const d = (w.data as any) || {};
                    return {
                      id: w.id,
                      title: d.title || w.status || "Note",
                      text: d.description || (typeof d === "string" ? d : ""),
                      price: d.price || 0,
                      author: w.completedBy || "Officer Desk",
                      role: d.authorRole || (w.stage === "AGENT_NOTE" ? "Agent / Desk" : "Officer Desk"),
                      createdAt: new Date(w.createdAt).toLocaleDateString("en-GB") + ", " + new Date(w.createdAt).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" }),
                      tag: w.stage === "AGENT_NOTE" ? "Agent Note" : (d.tag || "Candidate Note"),
                      isDb: true,
                    };
                  });
                const combinedNotes = [...dbNotes, ...notesList];

                return (
                  <div className="activity-note-feed" style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
                    {combinedNotes.length === 0 ? (
                      <div className="activity-empty" style={{ textAlign: "center", padding: "24px 10px", color: "var(--muted)", fontSize: "13px" }}>
                        No internal officer or agent notes added yet for this candidate.
                      </div>
                    ) : (
                      combinedNotes.map((item) => (
                        <div
                          key={item.id}
                          className="activity-note-card"
                          style={{
                            display: "flex",
                            gap: "12px",
                            padding: "14px 16px",
                            borderRadius: "12px",
                            background: "#fafafd",
                            border: "1px solid var(--line)",
                            transition: "all 0.15s ease",
                          }}
                        >
                          {/* Avatar */}
                          <div
                            className="activity-note-avatar"
                            style={{
                              width: "34px",
                              height: "34px",
                              borderRadius: "8px",
                              background: "#f0edff",
                              color: "#7258e8",
                              display: "grid",
                              placeItems: "center",
                              fontSize: "12px",
                              fontWeight: 800,
                              flexShrink: 0,
                            }}
                          >
                            {item.author.slice(0, 2).toUpperCase()}
                          </div>

                          {/* Content */}
                          <div className="activity-note-content" style={{ flex: 1 }}>
                            <div className="activity-note-meta" style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "6px", flexWrap: "wrap", gap: "6px" }}>
                              <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                                <strong style={{ fontSize: "13px", color: "var(--ink)" }}>{item.author}</strong>
                                <span
                                  className="activity-role-badge"
                                  style={{
                                    fontSize: "10px",
                                    fontWeight: 700,
                                    background: item.role.includes("Admin") ? "#fef3c7" : "#ecfdf5",
                                    color: item.role.includes("Admin") ? "#b45309" : "#059669",
                                    padding: "2px 6px",
                                    borderRadius: "4px",
                                  }}
                                >
                                  {item.role}
                                </span>
                                <span
                                  className="activity-tag-badge"
                                  style={{
                                    fontSize: "10px",
                                    fontWeight: 700,
                                    background: "#f0edff",
                                    color: "#7258e8",
                                    padding: "2px 6px",
                                    borderRadius: "4px",
                                  }}
                                >
                                  🏷️ {item.tag}
                                </span>
                                {item.price > 0 && (
                                  <span
                                    className="activity-price-badge"
                                    style={{
                                      fontSize: "10px",
                                      fontWeight: 800,
                                      background: "#ecfdf5",
                                      color: "#059669",
                                      padding: "2px 6px",
                                      borderRadius: "4px",
                                    }}
                                  >
                                    💰 ৳ {item.price.toLocaleString()} BDT
                                  </span>
                                )}
                              </div>
                              <div className="activity-note-time" style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                                <span style={{ fontSize: "11px", color: "var(--muted)", display: "inline-flex", alignItems: "center", gap: "4px" }}>
                                  <Clock size={11} /> {item.createdAt}
                                </span>
                                <button data-action-ui="danger" data-action-size="icon"
                                  type="button"
                                  onClick={() => {
                                    if (item.isDb) {
                                      handleDeleteFileNote(item.id);
                                    } else {
                                      setNotesList(notesList.filter((n) => n.id !== item.id));
                                      toast.info("Officer note removed");
                                    }
                                  }}
                                  title="Delete Note"
                                  aria-label="Delete note"
                                  style={{
                                    background: "none",
                                    border: "none",
                                    color: "#94a3b8",
                                    cursor: "pointer",
                                    padding: "2px",
                                    display: "grid",
                                    placeItems: "center",
                                  }}
                                >
                                  <X size={13} />
                                </button>
                              </div>
                            </div>
                            {item.title && item.title !== "Note" && (
                              <b style={{ display: "block", fontSize: "12.5px", color: "var(--ink)", marginBottom: "2px" }}>
                                📌 {item.title}
                              </b>
                            )}
                            {item.text && (
                              <p style={{ fontSize: "13px", color: "#334155", lineHeight: "1.5", margin: 0 }}>
                                {item.text}
                              </p>
                            )}
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                );
              })()}
            </div>

            {/* 2. STAGE ACTIVITY & AUDIT TRAIL CARD */}
            <div
              className="activity-panel activity-audit-panel"
              style={{
                background: "#fff",
                border: "1px solid var(--line)",
                borderRadius: "16px",
                padding: "24px",
                boxShadow: "var(--shadow)",
              }}
            >
              <div className="activity-panel-header activity-heading-group" style={{ display: "flex", alignItems: "center", gap: "12px", marginBottom: "18px", paddingBottom: "14px", borderBottom: "1px solid var(--line)" }}>
                <div
                  className="activity-heading-icon"
                  style={{
                    width: "40px",
                    height: "40px",
                    borderRadius: "10px",
                    background: "#ecfdf5",
                    color: "#059669",
                    display: "grid",
                    placeItems: "center",
                    flexShrink: 0,
                  }}
                >
                  <History size={20} />
                </div>
                <div>
                  <h3 style={{ fontSize: "16px", fontWeight: 800, color: "var(--ink)", margin: "0 0 3px 0" }}>
                    Stage Activity &amp; Audit Trail
                  </h3>
                  <p style={{ fontSize: "12px", color: "var(--muted)", margin: 0 }}>
                    Automated system timeline tracking each dossier stage advancement and exception.
                  </p>
                </div>
              </div>

              <div className="activity-audit-list" style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
                <div className="activity-audit-item" style={{ padding: "14px 16px", background: "#fafafd", borderRadius: "12px", border: "1px solid var(--line)" }}>
                  <div style={{ display: "flex", justifyContent: "space-between", fontSize: "12px", fontWeight: 700, color: "var(--ink)" }}>
                    <span>🚀 Stage Advanced to: <strong style={{ color: "#7258e8" }}>{file.currentStage}</strong></span>
                    <span style={{ color: "var(--muted)", fontWeight: 500 }}>Just now</span>
                  </div>
                  <p style={{ fontSize: "12px", color: "var(--muted)", margin: "4px 0 0 0" }}>
                    Processed by {file.assignedTo?.name || "Senior Desk Officer"} · Dhaka Head Office
                  </p>
                </div>

                {file.holds?.map((h) => (
                  <div key={h.id} className="activity-audit-item activity-audit-hold" style={{ padding: "14px 16px", background: "#fffbeb", borderRadius: "12px", border: "1px solid #fde68a" }}>
                    <div style={{ display: "flex", justifyContent: "space-between", fontSize: "12px", fontWeight: 700, color: "#92400e" }}>
                      <span>⏸️ Placed on Hold: {h.reason}</span>
                      <span style={{ color: "#b45309", fontWeight: 500 }}>{new Date(h.createdAt).toLocaleDateString("en-GB")}</span>
                    </div>
                    <p style={{ fontSize: "12px", color: "#78350f", margin: "4px 0 0 0" }}>{h.note}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* EDIT CANDIDATE REGISTRATION BIO-DATA MODAL */}
        {showEditBioModal && (
          <div role="dialog" aria-modal="true" aria-label="👤 Edit Candidate Registration Bio-Data" className="master-modal-overlay"
            style={{
              position: "fixed",
              inset: 0,
              background: "rgba(15, 23, 42, 0.65)",
              backdropFilter: "blur(5px)",
              display: "grid",
              placeItems: "center",
              zIndex: 9999,
              padding: "20px",
            }}
            onClick={() => setShowEditBioModal(false)}
          >
            <div className="master-modal-card master-modal-inline-card master-modal-panel"
              style={{
                background: "#ffffff",
                borderRadius: "18px",
                maxWidth: "680px",
                width: "100%",
                maxHeight: "92vh",
                overflowY: "auto",
                padding: "24px 28px",
                boxShadow: "0 25px 60px rgba(0,0,0,0.3)",
                border: "1px solid #e2e8f0",
              }}
              onClick={(e) => e.stopPropagation()}
            >
              {/* Modal Header */}
              <div className="master-modal-header" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "18px", borderBottom: "1px solid #f1f5f9", paddingBottom: "12px" }}>
                <div>
                  <h3 style={{ fontSize: "17px", fontWeight: 800, margin: 0, color: "var(--ink)", display: "flex", alignItems: "center", gap: "8px" }}>
                    👤 Edit Candidate Registration Bio-Data
                  </h3>
                  <p style={{ fontSize: "12px", color: "var(--muted)", margin: "3px 0 0" }}>
                    Update primary registration profile, contact numbers, NID, DOB, trade &amp; assigned partner.
                  </p>
                </div>
                <button data-action-ui="neutral" data-action-size="icon" aria-label="Close dialog" className="master-modal-close"
                  type="button"
                  onClick={() => setShowEditBioModal(false)}
                  style={{ background: "none", border: "none", cursor: "pointer", color: "var(--muted)", padding: "4px" }}
                >
                  <X size={20} />
                </button>
              </div>

              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  setSavingBio(true);
                  const form = new FormData(e.currentTarget);
                  try {
                    await handleStageUpdate("update-candidate-bio", {
                      fullName: form.get("fullName"),
                      phone: form.get("phone"),
                      alternatePhone: form.get("alternatePhone"),
                      nationalId: form.get("nationalId"),
                      email: form.get("email"),
                      dob: form.get("dob"),
                      gender: form.get("gender"),
                      maritalStatus: form.get("maritalStatus"),
                      district: form.get("district"),
                      address: form.get("address"),
                      profession: form.get("profession"),
                      preferredCountry: form.get("country"),
                      agent: form.get("agent"),
                    });

                    if (bioPhotoFile) {
                      const photoForm = new FormData();
                      photoForm.set("file", bioPhotoFile);
                      const photoRes = await fetch(`/api/candidates/${file.candidate.id}/photo`, {
                        method: "POST",
                        body: photoForm,
                      });
                      if (!photoRes.ok) {
                        const errData = await photoRes.json();
                        toast.error(errData.error?.message || "Failed to update profile photo");
                      }
                    } else if (removeBioPhoto) {
                      await fetch(`/api/candidates/${file.candidate.id}/photo`, {
                        method: "DELETE",
                      });
                    }

                    setShowEditBioModal(false);
                    setBioPhotoFile(null);
                    setRemoveBioPhoto(false);
                    await queryClient.invalidateQueries({ queryKey: ["processing-file", fileId] });
                    await query.refetch();
                  } catch (err: any) {
                    toast.error(err.message || "Failed to update candidate details");
                  } finally {
                    setSavingBio(false);
                  }
                }}
                style={{ display: "flex", flexDirection: "column", gap: "14px" }}
              >
                <CandidateProfileImageField
                  candidateName={file.candidate.fullName}
                  imageUrl={file.candidate.photo ? `/api/candidates/${file.candidate.id}/photo?v=${file.candidate.updatedAt ? new Date(file.candidate.updatedAt).getTime() : Date.now()}` : null}
                  selectedFile={bioPhotoFile}
                  onFileChange={(f) => {
                    setBioPhotoFile(f);
                    if (f) setRemoveBioPhoto(false);
                  }}
                  removeRequested={removeBioPhoto}
                  onRemoveExisting={() => setRemoveBioPhoto(true)}
                  disabled={savingBio}
                  compact
                />

                {/* Row 1: Candidate ID (readonly) & Full Name */}
                <div style={{ display: "grid", gridTemplateColumns: "1fr 2fr", gap: "12px" }}>
                  <div>
                    <label style={{ display: "block", fontSize: "11.5px", fontWeight: 800, color: "var(--muted)", marginBottom: "4px" }}>
                      Candidate ID
                    </label>
                    <input
                      type="text"
                      defaultValue={file.candidate.candidateNo}
                      readOnly
                      style={{ width: "100%", height: "38px", padding: "0 10px", borderRadius: "8px", border: "1px solid #cbd5e1", fontSize: "13px", background: "#f1f5f9", fontFamily: "monospace", fontWeight: 700, color: "#475569", cursor: "not-allowed" }}
                    />
                  </div>
                  <div>
                    <label style={{ display: "block", fontSize: "11.5px", fontWeight: 800, color: "var(--ink)", marginBottom: "4px" }}>
                      Full Name *
                    </label>
                    <input
                      name="fullName"
                      defaultValue={file.candidate.fullName}
                      required
                      style={{ width: "100%", height: "38px", padding: "0 12px", borderRadius: "8px", border: "1px solid #cbd5e1", fontSize: "13px", outline: "none", fontWeight: 600 }}
                    />
                  </div>
                </div>

                {/* Row 2: Primary Phone & Alternate Phone */}
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "12px" }}>
                  <div>
                    <label style={{ display: "block", fontSize: "11.5px", fontWeight: 800, color: "var(--ink)", marginBottom: "4px" }}>
                      Primary Phone Number *
                    </label>
                    <input
                      name="phone"
                      defaultValue={file.candidate.phone}
                      required
                      placeholder="e.g. +8801700000000"
                      style={{ width: "100%", height: "38px", padding: "0 12px", borderRadius: "8px", border: "1px solid #cbd5e1", fontSize: "13px", outline: "none", fontWeight: 600 }}
                    />
                  </div>
                  <div>
                    <label style={{ display: "block", fontSize: "11.5px", fontWeight: 800, color: "var(--muted)", marginBottom: "4px" }}>
                      Alternate Phone / Emergency
                    </label>
                    <input
                      name="alternatePhone"
                      defaultValue={file.candidate.phones?.[0]?.phone || ""}
                      placeholder="e.g. +8801800000000"
                      style={{ width: "100%", height: "38px", padding: "0 12px", borderRadius: "8px", border: "1px solid #cbd5e1", fontSize: "13px", outline: "none" }}
                    />
                  </div>
                </div>

                {/* Row 3: National ID & Email Address */}
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "12px" }}>
                  <div>
                    <label style={{ display: "block", fontSize: "11.5px", fontWeight: 800, color: "var(--muted)", marginBottom: "4px" }}>
                      National ID (NID / Smart Card)
                    </label>
                    <input
                      name="nationalId"
                      defaultValue={file.candidate.nationalId || ""}
                      placeholder="e.g. 19961234567890"
                      style={{ width: "100%", height: "38px", padding: "0 12px", borderRadius: "8px", border: "1px solid #cbd5e1", fontSize: "13px", outline: "none" }}
                    />
                  </div>
                  <div>
                    <label style={{ display: "block", fontSize: "11.5px", fontWeight: 800, color: "var(--muted)", marginBottom: "4px" }}>
                      Email Address
                    </label>
                    <input
                      type="email"
                      name="email"
                      defaultValue={file.candidate.email || ""}
                      placeholder="e.g. candidate@gmail.com"
                      style={{ width: "100%", height: "38px", padding: "0 12px", borderRadius: "8px", border: "1px solid #cbd5e1", fontSize: "13px", outline: "none" }}
                    />
                  </div>
                </div>

                {/* Row 4: Date of Birth, Gender, Marital Status */}
                <div style={{ display: "grid", gridTemplateColumns: "1.2fr 1fr 1fr", gap: "12px" }}>
                  <div>
                    <label style={{ display: "block", fontSize: "11.5px", fontWeight: 800, color: "var(--muted)", marginBottom: "4px" }}>
                      Date of Birth
                    </label>
                    <input
                      type="date"
                      name="dob"
                      defaultValue={file.candidate.dob ? new Date(file.candidate.dob).toISOString().slice(0, 10) : ""}
                      style={{ width: "100%", height: "38px", padding: "0 10px", borderRadius: "8px", border: "1px solid #cbd5e1", fontSize: "13px", outline: "none" }}
                    />
                  </div>
                  <div>
                    <label style={{ display: "block", fontSize: "11.5px", fontWeight: 800, color: "var(--muted)", marginBottom: "4px" }}>
                      Gender
                    </label>
                    <select
                      name="gender"
                      defaultValue={file.candidate.gender || "Male"}
                      style={{ width: "100%", height: "38px", padding: "0 10px", borderRadius: "8px", border: "1px solid #cbd5e1", fontSize: "13px", outline: "none", background: "#fff" }}
                    >
                      <option value="Male">Male</option>
                      <option value="Female">Female</option>
                      <option value="Other">Other</option>
                    </select>
                  </div>
                  <div>
                    <label style={{ display: "block", fontSize: "11.5px", fontWeight: 800, color: "var(--muted)", marginBottom: "4px" }}>
                      Marital Status
                    </label>
                    <select
                      name="maritalStatus"
                      defaultValue={file.candidate.maritalStatus || "Single"}
                      style={{ width: "100%", height: "38px", padding: "0 10px", borderRadius: "8px", border: "1px solid #cbd5e1", fontSize: "13px", outline: "none", background: "#fff" }}
                    >
                      <option value="Single">Single</option>
                      <option value="Married">Married</option>
                      <option value="Divorced">Divorced</option>
                      <option value="Widowed">Widowed</option>
                    </select>
                  </div>
                </div>

                {/* Row 5: District / Hometown & Present Address */}
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1.5fr", gap: "12px" }}>
                  <div>
                    <label style={{ display: "block", fontSize: "11.5px", fontWeight: 800, color: "var(--muted)", marginBottom: "4px" }}>
                      District / Hometown
                    </label>
                    <input
                      name="district"
                      defaultValue={file.candidate.district || "Dhaka"}
                      placeholder="e.g. Brahmanbaria, Sylhet, Dhaka"
                      style={{ width: "100%", height: "38px", padding: "0 12px", borderRadius: "8px", border: "1px solid #cbd5e1", fontSize: "13px", outline: "none" }}
                    />
                  </div>
                  <div>
                    <label style={{ display: "block", fontSize: "11.5px", fontWeight: 800, color: "var(--muted)", marginBottom: "4px" }}>
                      Village / Present Address
                    </label>
                    <input
                      name="address"
                      defaultValue={file.candidate.address || ""}
                      placeholder="e.g. House 12, Road 4, Paltan, Dhaka"
                      style={{ width: "100%", height: "38px", padding: "0 12px", borderRadius: "8px", border: "1px solid #cbd5e1", fontSize: "13px", outline: "none" }}
                    />
                  </div>
                </div>

                {/* Row 6: Profession Category & Target Country */}
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "12px" }}>
                  <div>
                    <label style={{ display: "block", fontSize: "11.5px", fontWeight: 800, color: "var(--ink)", marginBottom: "4px" }}>
                      Profession / Applied Trade *
                    </label>
                    <input
                      name="profession"
                      defaultValue={file.profession || file.candidate.profession || "General Worker"}
                      required
                      placeholder="e.g. Driver, Electrician, Plumber"
                      style={{ width: "100%", height: "38px", padding: "0 12px", borderRadius: "8px", border: "1px solid #cbd5e1", fontSize: "13px", outline: "none", fontWeight: 600 }}
                    />
                  </div>
                  <div>
                    <label style={{ display: "block", fontSize: "11.5px", fontWeight: 800, color: "var(--ink)", marginBottom: "4px" }}>
                      Target Country / Destination *
                    </label>
                    <input
                      name="country"
                      defaultValue={file.country || file.candidate.preferredCountry || "Saudi Arabia"}
                      required
                      placeholder="e.g. Saudi Arabia, UAE, Qatar, Oman"
                      style={{ width: "100%", height: "38px", padding: "0 12px", borderRadius: "8px", border: "1px solid #cbd5e1", fontSize: "13px", outline: "none", fontWeight: 600 }}
                    />
                  </div>
                </div>

                {/* Row 7: Agent / Referral Partner */}
                <div>
                  <label style={{ display: "block", fontSize: "11.5px", fontWeight: 800, color: "var(--muted)", marginBottom: "4px" }}>
                    Agent / Referral Partner / Source
                  </label>
                  <input
                    name="agent"
                    defaultValue={file.agent || file.candidate.source || "Direct"}
                    placeholder="e.g. Brahmanbaria Talent Supply, Direct Office, AGT-105"
                    style={{ width: "100%", height: "38px", padding: "0 12px", borderRadius: "8px", border: "1px solid #cbd5e1", fontSize: "13px", outline: "none" }}
                  />
                  <small style={{ fontSize: "11px", color: "var(--muted)", display: "block", marginTop: "3px" }}>
                    Assigning or changing agent partner will automatically link the candidate file and ledger to their portal.
                  </small>
                </div>

                {/* Modal Buttons */}
                <div style={{ display: "flex", justifyContent: "flex-end", gap: "10px", marginTop: "8px", paddingTop: "14px", borderTop: "1px solid #f1f5f9" }}>
                  <button data-action-ui="neutral" data-action-size="normal"
                    type="button"
                    onClick={() => setShowEditBioModal(false)}
                    style={{ padding: "8px 18px", borderRadius: "8px", border: "1px solid #cbd5e1", background: "#fff", color: "var(--ink)", fontSize: "13px", fontWeight: 700, cursor: "pointer" }}
                  >
                    Cancel
                  </button>
                  <button data-action-ui="primary" data-action-size="normal" className="master-modal-primary"
                    type="submit"
                    disabled={savingBio}
                    style={{
                      padding: "8px 22px",
                      borderRadius: "8px",
                      border: "none",
                      background: "linear-gradient(135deg, #7c3aed 0%, #6d28d9 100%)",
                      color: "#fff",
                      fontSize: "13px",
                      fontWeight: 800,
                      cursor: "pointer",
                      boxShadow: "0 4px 12px rgba(124, 58, 237, 0.3)",
                    }}
                  >
                    {savingBio ? "Saving Changes..." : "💾 Save Registration Info"}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* HOLD FILE MODAL */}
        {showHoldModal && (
          <div role="dialog" aria-modal="true" aria-label="⏸️ Place File on Hold" className="profile-action-modal-overlay master-modal-overlay" onClick={() => setShowHoldModal(false)}>
            <div className="profile-action-modal master-modal-card" onClick={(e) => e.stopPropagation()}>
              <div className="modal-header-box master-modal-header">
                <h2>⏸️ Place File on Hold</h2>
                <button data-action-ui="warning" data-action-size="icon" aria-label="Close dialog"
                  type="button"
                  className="modal-close-btn"
                  onClick={() => setShowHoldModal(false)}
                >
                  ✕
                </button>
              </div>
              <form onSubmit={handleHoldSubmit}>
                <div className="modal-body-box">
                  <p>
                    Placing this file on hold will pause processing and move the candidate to the <b>Hold Files</b> queue.
                  </p>
                  <div className="modal-form-group">
                    <label>Reason for Hold *</label>
                    <select name="reason" required>
                      <option value="Medical Unfit / Investigation">Medical Unfit / Under Investigation</option>
                      <option value="Candidate Requested Pause">Candidate Requested Pause (Family/Personal)</option>
                      <option value="Document Missing / Delay">Document Missing / Verification Delay</option>
                      <option value="Police Clearance Pending">Police Clearance Pending</option>
                      <option value="Visa Issue / Embassy Delay">Visa Issue / Embassy Delay</option>
                      <option value="Other">Other</option>
                    </select>
                  </div>
                  <div className="modal-form-group">
                    <label>Expected Release Date</label>
                    <input
                      name="expectedRelease"
                      type="date"
                      defaultValue={new Date(Date.now() + 14 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10)}
                    />
                  </div>
                  <div className="modal-form-group">
                    <label>Officer Remarks / Note</label>
                    <textarea
                      name="note"
                      placeholder="Explain why this file is placed on hold..."
                      defaultValue="Medical verification pending. Candidate undergoing follow-up checkup."
                    />
                  </div>
                </div>
                <div className="modal-footer-box master-modal-footer">
                  <button data-action-ui="warning" data-action-size="normal"
                    type="button"
                    className="btn-modal-cancel"
                    onClick={() => setShowHoldModal(false)}
                  >
                    Cancel
                  </button>
                  <button data-action-ui="warning" data-action-size="normal"
                    type="submit"
                    disabled={actionLoading}
                    className="btn-modal-hold master-modal-warning"
                  >
                    {actionLoading ? "Holding..." : "Confirm & Place on Hold"}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* RETURN & REFUND FILE MODAL */}
        {showReturnModal && (
          <div role="dialog" aria-modal="true" aria-label="↩️ Return File & Refund Calculation" className="profile-action-modal-overlay master-modal-overlay" onClick={() => setShowReturnModal(false)}>
            <div className="profile-action-modal master-modal-card" onClick={(e) => e.stopPropagation()}>
              <div className="modal-header-box master-modal-header">
                <h2>↩️ Return File &amp; Refund Calculation</h2>
                <button data-action-ui="neutral" data-action-size="icon" aria-label="Close dialog"
                  type="button"
                  className="modal-close-btn"
                  onClick={() => setShowReturnModal(false)}
                >
                  ✕
                </button>
              </div>
              <form onSubmit={handleReturnSubmit}>
                <div className="modal-body-box">
                  <p>
                    Cancel candidate processing, calculate net refund after office deductions, and move file to <b>Returned Files</b>.
                  </p>
                  <div className="modal-form-group">
                    <label>Return Reason *</label>
                    <select name="reason" required>
                      <option value="Candidate Cancelled Processing">Candidate Cancelled (Does not want to go)</option>
                      <option value="Medical Unfit (Permanent)">Medical Unfit (Permanent GCC Unfit)</option>
                      <option value="Visa Rejected by Embassy">Visa Rejected / Refused by Embassy</option>
                      <option value="Emergency Family Issue">Emergency Family / Medical Issue</option>
                      <option value="Other">Other Reason</option>
                    </select>
                  </div>

                  {/* Financial Refund Calculation Breakdown */}
                  <div className="refund-calc-card">
                    <span className="calc-title">Refund Settlement Calculation</span>
                    <div className="calc-row">
                      <span>Total Deposited / Paid:</span>
                      <strong className="text-slate-800">৳ {totalPaid.toLocaleString()} BDT</strong>
                    </div>
                    <div className="calc-row">
                      <span>Office &amp; Processing Charge Deduction:</span>
                      <div className="calc-input-box">
                        <span>৳</span>
                        <input
                          type="number"
                          value={deductionAmount}
                          onChange={(e) => setDeductionAmount(Number(e.target.value) || 0)}
                        />
                      </div>
                    </div>
                    <div className="calc-row total">
                      <span>Net Candidate Refund:</span>
                      <strong>৳ {Math.max(0, totalPaid - deductionAmount).toLocaleString()} BDT</strong>
                    </div>
                  </div>

                  <div className="modal-form-group">
                    <label>Settlement Notes / Remarks</label>
                    <textarea
                      name="note"
                      placeholder="Details regarding the refund agreement, deductions, or slip..."
                      defaultValue="Candidate requested cancellation. Office deduction applied. Net balance to be refunded via accounts."
                    />
                  </div>
                </div>
                <div className="modal-footer-box master-modal-footer">
                  <button data-action-ui="neutral" data-action-size="normal"
                    type="button"
                    className="btn-modal-cancel"
                    onClick={() => setShowReturnModal(false)}
                  >
                    Cancel
                  </button>
                  <button data-action-ui="danger" data-action-size="normal"
                    type="submit"
                    disabled={actionLoading}
                    className="btn-modal-return master-modal-danger"
                  >
                    {actionLoading ? "Processing..." : `Approve Return & Refund ৳ ${Math.max(0, totalPaid - deductionAmount).toLocaleString()}`}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* CONTRACT PACKAGE & DISCOUNT MODAL */}
        {showPackageModal && (
          <div className="master-modal-overlay"
            role="dialog"
            aria-modal="true"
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
            onClick={() => setShowPackageModal(false)}
          >
            <div className="master-modal-card master-modal-inline-card master-modal-panel"
              style={{
                width: "100%",
                maxWidth: "520px",
                background: "#fff",
                borderRadius: "18px",
                boxShadow: "0 25px 50px -12px rgba(15, 23, 42, 0.3)",
                overflow: "hidden",
              }}
              onClick={(e) => e.stopPropagation()}
            >
              <div className="master-modal-header" style={{ padding: "18px 22px", borderBottom: "1px solid var(--line)", background: "#fafafd", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                  <Coins size={18} style={{ color: "#7258e8" }} />
                  <div>
                    <h3 style={{ margin: 0, fontSize: "16px", fontWeight: 800, color: "var(--ink)" }}>
                      Contract Package &amp; Discount
                    </h3>
                    <small style={{ color: "var(--muted)", fontSize: "11px" }}>
                      Candidate: <b>{file.candidate.fullName}</b> ({file.country})
                    </small>
                  </div>
                </div>
                <button data-action-ui="neutral" data-action-size="icon"
                  type="button"
                  onClick={() => setShowPackageModal(false)}
                  style={{ background: "transparent", border: "none", fontSize: "18px", color: "var(--muted)", cursor: "pointer" }}
                >
                  ✕
                </button>
              </div>

              <form onSubmit={handleSavePackage} style={{ padding: "20px", display: "flex", flexDirection: "column", gap: "16px" }}>
                {/* Country Preset Packages */}
                {countryPackagesList.length > 0 && (
                  <div>
                    <span style={{ fontSize: "11px", fontWeight: 800, color: "var(--muted)", textTransform: "uppercase", display: "block", marginBottom: "8px" }}>
                      🌍 Available {file.country} Packages (Click to select):
                    </span>
                    {(() => {
                      const cleanTitle = (pkgDraftTitle || "").trim().toLowerCase();
                      const currentPrice = Number(pkgDraftPackage) || 0;

                      let activePreset: any = null;
                      // 1. Match by specific title if candidate has a title
                      if (cleanTitle) {
                        activePreset = countryPackagesList.find(
                          (p) => p.name.trim().toLowerCase() === cleanTitle
                        );
                      }
                      // 2. If no title match, match by price AND isDefault (preferred)
                      if (!activePreset && currentPrice > 0) {
                        activePreset =
                          countryPackagesList.find(
                            (p) => Number(p.price) === currentPrice && p.isDefault
                          ) ||
                          countryPackagesList.find(
                            (p) => Number(p.price) === currentPrice
                          );
                      }
                      // 3. Fall back to the country's default package
                      if (!activePreset) {
                        activePreset =
                          selectPackageForCategory(countryPackagesList, file.profession || file.candidate.profession) ||
                          null;
                      }

                      return (
                        <div style={{ display: "flex", flexWrap: "wrap", gap: "8px" }}>
                          {countryPackagesList.map((pkg) => {
                            const isSelected = Boolean(activePreset && activePreset.id === pkg.id);
                            const isQuota = /works.*demand|quota/i.test(pkg.name) || /demand|quota/i.test(pkg.description || "");
                            return (
                              <button
                                key={pkg.id}
                                type="button"
                                onClick={() => handleSelectPackagePreset(pkg)}
                                style={{
                                  padding: "7px 14px",
                                  borderRadius: "10px",
                                  border: isSelected
                                    ? "2px solid #2563eb"
                                    : isQuota
                                    ? "1.5px dashed #a855f7"
                                    : "1px solid #cbd5e1",
                                  background: isSelected
                                    ? "linear-gradient(135deg, #2563eb 0%, #1d4ed8 100%)"
                                    : isQuota
                                    ? "#faf5ff"
                                    : "#ffffff",
                                  color: isSelected ? "#ffffff" : isQuota ? "#6b21a8" : "#1e293b",
                                  fontSize: "12px",
                                  fontWeight: isSelected ? 800 : 600,
                                  cursor: "pointer",
                                  display: "inline-flex",
                                  alignItems: "center",
                                  gap: "6px",
                                  boxShadow: isSelected
                                    ? "0 4px 14px rgba(37, 99, 235, 0.4)"
                                    : "0 1px 2px rgba(0,0,0,0.04)",
                                  transition: "all 0.15s ease-in-out",
                                  transform: isSelected ? "scale(1.02)" : "scale(1)",
                                }}
                              >
                                {isSelected ? (
                                  <Check size={14} style={{ color: "#ffffff", strokeWidth: 3 }} />
                                ) : isQuota ? (
                                  <span>📋</span>
                                ) : null}
                                <span>{pkg.name}</span>
                                <b
                                  style={{
                                    color: isSelected
                                      ? "#ffffff"
                                      : isQuota
                                      ? "#7c3aed"
                                      : "#059669",
                                    background: isSelected ? "rgba(255,255,255,0.22)" : "transparent",
                                    padding: isSelected ? "1px 6px" : "0",
                                    borderRadius: "4px",
                                  }}
                                >
                                  (৳{Number(pkg.price).toLocaleString()})
                                </b>
                                {pkg.isDefault && <span title="Default Baseline Package">⭐</span>}
                                {isSelected && (
                                  <span
                                    style={{
                                      fontSize: "10px",
                                      fontWeight: 800,
                                      background: "#ffffff",
                                      color: "#1d4ed8",
                                      padding: "1px 6px",
                                      borderRadius: "10px",
                                      marginLeft: "2px",
                                    }}
                                  >
                                    Active
                                  </span>
                                )}
                              </button>
                            );
                          })}
                        </div>
                      );
                    })()}
                  </div>
                )}

                {Boolean(file.demand || file.demandRecord || file.demandQuotaRate) && (
                  <div style={{ padding: "8px 12px", borderRadius: "8px", background: "#f5f3ff", border: "1px dashed #c4b5fd", fontSize: "11.5px", color: "#5b21b6", display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                    <span>📋 Assigned Demand: <b>{file.demandRecord?.title || file.demand || "Company Quota"}</b></span>
                    {Boolean(file.demandQuotaRate || (file.demandRecord as any)?.visaRate) && (
                      <span style={{ fontSize: "11px", color: "#6b7280" }}>
                        Ref Rate: ৳{Number(file.demandQuotaRate || (file.demandRecord as any)?.visaRate).toLocaleString()}
                      </span>
                    )}
                  </div>
                )}

                {/* Package Title / Name */}
                <div>
                  <label style={{ fontSize: "12px", fontWeight: 800, color: "var(--ink)", display: "block", marginBottom: "4px" }}>
                    Package Title / Name (Optional)
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. Standard Work Visa, Driver Package, etc."
                    value={pkgDraftTitle}
                    onChange={(e) => setPkgDraftTitle(e.target.value)}
                    style={{ width: "100%", padding: "9px 12px", borderRadius: "8px", border: "1px solid var(--line)", fontSize: "13px" }}
                  />
                </div>

                {/* Gross Package Price Input */}
                <div>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "4px" }}>
                    <label style={{ fontSize: "12px", fontWeight: 800, color: "var(--ink)", margin: 0 }}>
                      Contract Package Rate (Total Package BDT) <span style={{ color: "#dc2626" }}>*</span>
                    </label>
                    {!isSuperAdmin && (
                      <span style={{ fontSize: "10.5px", color: "#b45309", background: "#fef3c7", padding: "2px 6px", borderRadius: "4px", display: "inline-flex", alignItems: "center", gap: "3px", fontWeight: 700 }}>
                        <Lock size={10} /> Super Admin Only
                      </span>
                    )}
                  </div>
                  <input
                    type="number"
                    min="0"
                    step="1000"
                    required
                    disabled={!isSuperAdmin}
                    value={pkgDraftPackage || ""}
                    onChange={(e) => setPkgDraftPackage(Number(e.target.value) || 0)}
                    style={{
                      width: "100%",
                      padding: "9px 12px",
                      borderRadius: "8px",
                      border: "1px solid var(--line)",
                      fontSize: "14px",
                      fontWeight: 700,
                      background: !isSuperAdmin ? "#f8fafc" : "#fff",
                      cursor: !isSuperAdmin ? "not-allowed" : "text",
                    }}
                  />
                  {!isSuperAdmin && (
                    <small style={{ color: "#64748b", fontSize: "11px", display: "block", marginTop: "3px" }}>
                      🔒 Base contract rate is fixed and can only be modified by Super Administrator.
                    </small>
                  )}
                </div>

                {/* Special Discount Input */}
                <div>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "4px" }}>
                    <label style={{ fontSize: "12px", fontWeight: 800, color: "var(--ink)", margin: 0 }}>
                      Candidate / Agent Discount (Discount BDT)
                    </label>
                    {!isSuperAdmin && (
                      <span style={{ fontSize: "10.5px", color: "#b45309", background: "#fef3c7", padding: "2px 6px", borderRadius: "4px", display: "inline-flex", alignItems: "center", gap: "3px", fontWeight: 700 }}>
                        <Lock size={10} /> Super Admin Only
                      </span>
                    )}
                  </div>
                  <input
                    type="number"
                    min="0"
                    step="1000"
                    disabled={!isSuperAdmin}
                    value={pkgDraftDiscount || ""}
                    onChange={(e) => setPkgDraftDiscount(Number(e.target.value) || 0)}
                    placeholder="0"
                    style={{
                      width: "100%",
                      padding: "9px 12px",
                      borderRadius: "8px",
                      border: "1px solid var(--line)",
                      fontSize: "14px",
                      fontWeight: 700,
                      color: "#059669",
                      background: !isSuperAdmin ? "#f8fafc" : "#fff",
                      cursor: !isSuperAdmin ? "not-allowed" : "text",
                    }}
                  />
                  {isSuperAdmin ? (
                    <small style={{ color: "var(--muted)", fontSize: "11px", display: "block", marginTop: "3px" }}>
                      Direct discount authority. Deducted immediately from total contract package.
                    </small>
                  ) : (
                    <small style={{ color: "#64748b", fontSize: "11px", display: "block", marginTop: "3px" }}>
                      🔒 Direct discount entry is restricted. To apply a discount, please submit a discount request.
                    </small>
                  )}
                </div>

                {/* Complete Payment Breakdown Preview */}
                {(() => {
                  const gross = Number(pkgDraftPackage) || 0;
                  const discount = Number(pkgDraftDiscount) || 0;
                  const netPayable = Math.max(0, gross - discount);
                  const paid = totalPaid;
                  const due = Math.max(0, netPayable - paid);
                  const advance = Math.max(0, paid - netPayable);

                  return (
                    <div style={{ padding: "14px 16px", borderRadius: "12px", background: "#f8fafc", border: "1px solid #e2e8f0", fontSize: "12.5px", display: "flex", flexDirection: "column", gap: "7px" }}>
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                        <span style={{ color: "var(--muted)", fontWeight: 600 }}>Gross Package:</span>
                        <b style={{ color: "var(--ink)", fontSize: "13px" }}>৳{gross.toLocaleString()} BDT</b>
                      </div>

                      {discount > 0 && (
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", color: "#059669" }}>
                          <span style={{ fontWeight: 600 }}>Special Discount:</span>
                          <b style={{ fontSize: "13px" }}>- ৳{discount.toLocaleString()} BDT</b>
                        </div>
                      )}

                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", paddingTop: "8px", borderTop: "1px dashed #cbd5e1" }}>
                        <span style={{ fontWeight: 800, color: "var(--ink)" }}>Net Payable Package:</span>
                        <b style={{ fontWeight: 800, color: "#4338ca", fontSize: "14px" }}>
                          ৳{netPayable.toLocaleString()} BDT
                        </b>
                      </div>

                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", color: "#059669" }}>
                        <span style={{ fontWeight: 600 }}>Total Collected / Paid:</span>
                        <b style={{ fontWeight: 700 }}>৳{paid.toLocaleString()} BDT</b>
                      </div>

                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", paddingTop: "8px", borderTop: "1px solid #e2e8f0" }}>
                        {due > 0 ? (
                          <>
                            <span style={{ fontWeight: 800, color: "#dc2626" }}>Remaining Due:</span>
                            <b style={{ fontWeight: 800, color: "#dc2626", fontSize: "14px" }}>
                              ৳{due.toLocaleString()} BDT
                            </b>
                          </>
                        ) : advance > 0 ? (
                          <>
                            <span style={{ fontWeight: 800, color: "#7c3aed" }}>Advance / Extra Paid:</span>
                            <b style={{ fontWeight: 800, color: "#7c3aed", fontSize: "14px" }}>
                              + ৳{advance.toLocaleString()} BDT
                            </b>
                          </>
                        ) : (
                          <>
                            <span style={{ fontWeight: 800, color: "#16a34a" }}>Payment Status:</span>
                            <b style={{ fontWeight: 800, color: "#16a34a", fontSize: "13px" }}>
                              ✓ 100% Fully Settled (No Due Balance)
                            </b>
                          </>
                        )}
                      </div>
                    </div>
                  );
                })()}

                {/* Modal Actions */}
                <div style={{ display: "flex", justifyContent: "flex-end", gap: "10px", marginTop: "4px" }}>
                  <button
                    type="button"
                    data-action-ui="neutral"
                    data-action-size="normal"
                    onClick={() => setShowPackageModal(false)}
                  >
                    Close
                  </button>
                  {isSuperAdmin ? (
                    <button
                      type="submit"
                      disabled={savingPackage}
                      data-action-ui="primary"
                      data-action-size="normal"
                      style={{ background: "#7258e8", color: "#fff" }}
                    >
                      {savingPackage ? "Saving..." : "Save Package & Discount"}
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        setShowPackageModal(false);
                        handleOpenDiscountRequestModal();
                      }}
                      style={{
                        padding: "8px 16px",
                        borderRadius: "8px",
                        border: "none",
                        background: "#059669",
                        color: "#fff",
                        fontWeight: 700,
                        fontSize: "13px",
                        cursor: "pointer",
                        display: "flex",
                        alignItems: "center",
                        gap: "5px",
                      }}
                    >
                      <Tag size={13} /> Request Discount Instead
                    </button>
                  )}
                </div>
              </form>
            </div>
          </div>
        )}

        {/* REQUEST CANDIDATE DISCOUNT MODAL (Processing Officer -> Super Admin) */}
        {showDiscountRequestModal && (
          <div
            className="master-modal-overlay"
            role="dialog"
            aria-modal="true"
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
            onClick={() => setShowDiscountRequestModal(false)}
          >
            <div
              className="master-modal-card master-modal-inline-card master-modal-panel"
              style={{
                width: "100%",
                maxWidth: "500px",
                background: "#fff",
                borderRadius: "18px",
                boxShadow: "0 25px 50px -12px rgba(15, 23, 42, 0.3)",
                overflow: "hidden",
              }}
              onClick={(e) => e.stopPropagation()}
            >
              <div
                className="master-modal-header"
                style={{
                  padding: "18px 22px",
                  borderBottom: "1px solid var(--line)",
                  background: "#fafafd",
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                  <Tag size={18} style={{ color: "#059669" }} />
                  <div>
                    <h3 style={{ margin: 0, fontSize: "16px", fontWeight: 800, color: "var(--ink)" }}>
                      Request Candidate Discount
                    </h3>
                    <small style={{ color: "var(--muted)", fontSize: "11px" }}>
                      Submit special discount request to Super Admin for approval
                    </small>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setShowDiscountRequestModal(false)}
                  style={{ background: "transparent", border: "none", fontSize: "18px", color: "var(--muted)", cursor: "pointer" }}
                >
                  ✕
                </button>
              </div>

              <form onSubmit={handleSubmitDiscountRequest} style={{ padding: "20px", display: "flex", flexDirection: "column", gap: "16px" }}>
                {/* Candidate & Package Summary */}
                <div style={{ padding: "12px 14px", borderRadius: "10px", background: "#f8fafc", border: "1px solid #e2e8f0", fontSize: "12.5px" }}>
                  <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "4px" }}>
                    <span style={{ color: "var(--muted)" }}>Candidate:</span>
                    <b>{file.candidate.fullName} ({file.country})</b>
                  </div>
                  <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "4px" }}>
                    <span style={{ color: "var(--muted)" }}>Contract Package Rate:</span>
                    <b style={{ color: "#4338ca", display: "flex", alignItems: "center", gap: "4px" }}>
                      <Lock size={11} color="#6366f1" /> ৳{grossPackage.toLocaleString()} BDT
                    </b>
                  </div>
                  <div style={{ display: "flex", justifyContent: "space-between" }}>
                    <span style={{ color: "var(--muted)" }}>Current Discount:</span>
                    <b style={{ color: candidateDiscount > 0 ? "#059669" : "#64748b" }}>
                      {candidateDiscount > 0 ? `৳${candidateDiscount.toLocaleString()} BDT` : "None (৳0)"}
                    </b>
                  </div>
                </div>

                {/* Requested Discount Amount Input */}
                <div>
                  <label style={{ fontSize: "12px", fontWeight: 800, color: "var(--ink)", display: "block", marginBottom: "4px" }}>
                    Requested Discount Amount (BDT) <span style={{ color: "#dc2626" }}>*</span>
                  </label>
                  <input
                    type="number"
                    min="1000"
                    max={grossPackage || 500000}
                    step="1000"
                    required
                    value={discountRequestAmount}
                    onChange={(e) => setDiscountRequestAmount(Number(e.target.value) || "")}
                    placeholder="e.g. 20000"
                    style={{ width: "100%", padding: "10px 12px", borderRadius: "8px", border: "1px solid var(--line)", fontSize: "14px", fontWeight: 700, color: "#059669" }}
                  />
                  <small style={{ color: "var(--muted)", fontSize: "11px", display: "block", marginTop: "3px" }}>
                    Enter the amount in BDT to be deducted from the candidate's contract package.
                  </small>
                </div>

                {/* Reason / Justification */}
                <div>
                  <label style={{ fontSize: "12px", fontWeight: 800, color: "var(--ink)", display: "block", marginBottom: "4px" }}>
                    Reason / Justification for Super Admin <span style={{ color: "#dc2626" }}>*</span>
                  </label>
                  <textarea
                    required
                    rows={3}
                    value={discountRequestReason}
                    onChange={(e) => setDiscountRequestReason(e.target.value)}
                    placeholder="Explain why this discount is recommended (e.g. Agent special referral agreement, family poverty concession, full cash upfront agreement)..."
                    style={{ width: "100%", padding: "10px 12px", borderRadius: "8px", border: "1px solid var(--line)", fontSize: "12.5px", resize: "vertical" }}
                  />
                </div>

                {/* Live Calculation Preview */}
                {Number(discountRequestAmount) > 0 && (
                  <div style={{ padding: "12px 14px", borderRadius: "10px", background: "#f0fdf4", border: "1px solid #bbf7d0", fontSize: "12.5px", display: "flex", flexDirection: "column", gap: "6px" }}>
                    <div style={{ display: "flex", justifyContent: "space-between" }}>
                      <span style={{ color: "#166534" }}>Package Rate:</span>
                      <b>৳{grossPackage.toLocaleString()} BDT</b>
                    </div>
                    <div style={{ display: "flex", justifyContent: "space-between", color: "#059669" }}>
                      <span style={{ fontWeight: 600 }}>Proposed Discount:</span>
                      <b>- ৳{Number(discountRequestAmount).toLocaleString()} BDT</b>
                    </div>
                    <div style={{ display: "flex", justifyContent: "space-between", borderTop: "1px dashed #86efac", paddingTop: "6px", fontWeight: 800, color: "#166534" }}>
                      <span>New Net Payable (If Approved):</span>
                      <span style={{ fontSize: "13.5px" }}>৳{Math.max(0, grossPackage - Number(discountRequestAmount)).toLocaleString()} BDT</span>
                    </div>
                  </div>
                )}

                {/* Modal Buttons */}
                <div style={{ display: "flex", justifyContent: "flex-end", gap: "10px", marginTop: "6px" }}>
                  <button
                    type="button"
                    onClick={() => setShowDiscountRequestModal(false)}
                    style={{ padding: "9px 16px", borderRadius: "8px", border: "1px solid var(--line)", background: "#fff", color: "var(--ink)", fontWeight: 600, fontSize: "13px", cursor: "pointer" }}
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={submittingDiscountRequest || !discountRequestAmount || !discountRequestReason.trim()}
                    style={{
                      padding: "9px 20px",
                      borderRadius: "8px",
                      border: "none",
                      background: "#059669",
                      color: "#fff",
                      fontWeight: 700,
                      fontSize: "13px",
                      cursor: submittingDiscountRequest ? "not-allowed" : "pointer",
                      display: "flex",
                      alignItems: "center",
                      gap: "6px",
                    }}
                  >
                    {submittingDiscountRequest ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />}
                    Submit Discount Request
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* SAVE CONFIRMATION */}
        {saveConfirm && (
          <div
            role="alertdialog"
            aria-modal="true"
            aria-label="Confirm save"
            style={{ position: "fixed", inset: 0, zIndex: 100000, display: "grid", placeItems: "center", background: "rgba(15,23,42,0.55)", backdropFilter: "blur(3px)", padding: "20px" }}
            onClick={() => setSaveConfirm(null)}
          >
            <div style={{ background: "#fff", borderRadius: "16px", padding: "24px 26px", width: "100%", maxWidth: "420px", boxShadow: "0 24px 48px rgba(0,0,0,.3)" }} onClick={(e) => e.stopPropagation()}>
              <div style={{ display: "flex", alignItems: "center", gap: "12px", marginBottom: "10px" }}>
                <span style={{ width: "40px", height: "40px", borderRadius: "50%", background: "#eaf2ff", border: "1px solid #d0e2ff", display: "grid", placeItems: "center", fontSize: "18px" }}>💾</span>
                <h4 style={{ margin: 0, fontSize: "17px", fontWeight: 700, color: "#0f172a" }}>Save this information?</h4>
              </div>
              <p style={{ margin: 0, fontSize: "13.5px", lineHeight: 1.55, color: "#475569" }}>
                You are about to save the <b style={{ color: "#0f172a" }}>{saveConfirm.title}</b> details for this candidate. Please check that everything is correct before you continue.
              </p>
              <div style={{ display: "flex", justifyContent: "flex-end", gap: "10px", marginTop: "18px" }}>
                <button type="button" data-action-ui="neutral" data-action-size="normal" onClick={() => setSaveConfirm(null)}>Cancel</button>
                <button type="button" data-action-ui="primary" data-action-size="normal" onClick={() => { const go = saveConfirm.proceed; setSaveConfirm(null); go(); }}>OK, Save</button>
              </div>
            </div>
          </div>
        )}

        {/* OVERPAYMENT ALERT */}
        {overpayAlert && (
          <div
            role="alertdialog"
            aria-modal="true"
            aria-label="Payment is more than the due amount"
            style={{ position: "fixed", inset: 0, zIndex: 100000, display: "grid", placeItems: "center", background: "rgba(15,23,42,0.55)", backdropFilter: "blur(3px)", padding: "20px" }}
            onClick={() => setOverpayAlert(null)}
          >
            <div style={{ background: "#fff", borderRadius: "16px", padding: "24px 26px", width: "100%", maxWidth: "430px", boxShadow: "0 24px 48px rgba(0,0,0,.3)" }} onClick={(e) => e.stopPropagation()}>
              <div style={{ display: "flex", alignItems: "center", gap: "12px", marginBottom: "12px" }}>
                <span style={{ width: "40px", height: "40px", borderRadius: "50%", background: "#fffbeb", border: "1px solid #fde68a", display: "grid", placeItems: "center", fontSize: "20px" }}>⚠️</span>
                <h4 style={{ margin: 0, fontSize: "17px", fontWeight: 700, color: "#0f172a" }}>Payment is more than the due amount</h4>
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "1fr auto", rowGap: "6px", padding: "12px 14px", borderRadius: "10px", background: "#f8fafc", border: "1px solid #e2e8f0", fontSize: "13px", color: "#334155" }}>
                <span>Remaining due</span><b style={{ color: overpayAlert.due > 0 ? "#dc2626" : "#16a34a" }}>{overpayAlert.due > 0 ? `৳ ${overpayAlert.due.toLocaleString()}` : "None (fully paid)"}</b>
                <span>This payment</span><b>৳ {overpayAlert.entered.toLocaleString()}</b>
                <span style={{ color: "#b45309" }}>Extra (recorded as advance)</span><b style={{ color: "#b45309" }}>৳ {(overpayAlert.entered - overpayAlert.due).toLocaleString()}</b>
              </div>
              <p style={{ margin: "12px 0 0", fontSize: "12.5px", color: "#64748b" }}>Press OK to record this payment anyway, or Cancel to change the amount.</p>
              <div style={{ display: "flex", justifyContent: "flex-end", gap: "10px", marginTop: "18px" }}>
                <button type="button" data-action-ui="neutral" data-action-size="normal" onClick={() => setOverpayAlert(null)}>Cancel</button>
                <button type="button" data-action-ui="primary" data-action-size="normal" onClick={() => { const go = overpayAlert.proceed; setOverpayAlert(null); go(); }}>OK</button>
              </div>
            </div>
          </div>
        )}

        {/* COUNTER CASHIER COLLECT PAYMENT MODAL */}
        {showCollectModal && file && (
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Counter Cashier Deposit & Money Receipt"
            style={{
              position: "fixed",
              inset: 0,
              background: "rgba(15, 23, 42, 0.65)",
              backdropFilter: "blur(4px)",
              zIndex: 9999,
              display: "grid",
              placeItems: "center",
              padding: "20px",
              overflowY: "auto",
            }}
            onClick={() => !isCollectingPayment && setShowCollectModal(false)}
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
                    <h3 style={{ margin: 0, fontSize: "18px", fontWeight: 700, color: "#0f172a" }}>
                      Counter Cashier Deposit &amp; Money Receipt
                    </h3>
                  </div>
                  <p style={{ margin: "4px 0 0", fontSize: "12px", color: "var(--muted)" }}>
                    Candidate: <b>{file.candidate.fullName}</b> ({file.candidate.candidateNo}) · Passport: <b>{file.candidate.passportNo || file.passport?.passportNumber || "—"}</b>
                  </p>
                </div>
                <button
                  type="button"
                  disabled={isCollectingPayment}
                  onClick={() => setShowCollectModal(false)}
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
                  <small style={{ color: "var(--muted)", display: "block", fontSize: "11px", fontWeight: 600 }}>Total Package</small>
                  <b style={{ fontSize: "14px", color: "#1e293b" }}>৳ {totalPackageCost.toLocaleString()}</b>
                </div>
                <div>
                  <small style={{ color: "var(--muted)", display: "block", fontSize: "11px", fontWeight: 600 }}>Already Paid</small>
                  <b style={{ fontSize: "14px", color: "#16a34a" }}>৳ {totalPaid.toLocaleString()}</b>
                </div>
                <div>
                  <small style={{ color: "var(--muted)", display: "block", fontSize: "11px", fontWeight: 600 }}>Outstanding Due</small>
                  <b style={{ fontSize: "14px", color: balanceRemaining > 0 ? "#dc2626" : "#64748b" }}>
                    ৳ {balanceRemaining.toLocaleString()}
                  </b>
                </div>
              </div>

              {/* Deposit Form */}
              <form onSubmit={handleCollectPaymentSubmit} style={{ display: "flex", flexDirection: "column", gap: "14px" }}>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "12px" }}>
                  <div>
                    <label style={{ display: "block", fontSize: "12px", fontWeight: 700, marginBottom: "4px", color: "#334155" }}>
                      Collection Amount (BDT) *
                    </label>
                    <input
                      type="number"
                      min={1}
                      required
                      value={collectAmount || ""}
                      onChange={(e) => setCollectAmount(Number(e.target.value))}
                      style={{
                        width: "100%",
                        padding: "8px 12px",
                        borderRadius: "8px",
                        border: "1px solid #cbd5e1",
                        fontSize: "14px",
                        fontWeight: 700,
                        color: "#0f172a",
                      }}
                    />
                  </div>
                  <div>
                    <label style={{ display: "block", fontSize: "12px", fontWeight: 700, marginBottom: "4px", color: "#334155" }}>
                      Payment Method *
                    </label>
                    <select
                      value={collectMethod}
                      onChange={(e) => setCollectMethod(e.target.value)}
                      style={{
                        width: "100%",
                        padding: "8px 12px",
                        borderRadius: "8px",
                        border: "1px solid #cbd5e1",
                        fontSize: "13px",
                        fontWeight: 600,
                        background: "#fff",
                      }}
                    >
                      {PAYMENT_METHODS.map(method => <option key={method} value={method}>{method}</option>)}
                    </select>
                  </div>
                </div>

                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "12px" }}>
                  <div>
                    <label style={{ display: "block", fontSize: "12px", fontWeight: 700, marginBottom: "4px", color: "#334155" }}>
                      Payment Type / Purpose *
                    </label>
                    <select
                      value={collectType}
                      onChange={(e) => setCollectType(e.target.value)}
                      style={{
                        width: "100%",
                        padding: "8px 12px",
                        borderRadius: "8px",
                        border: "1px solid #cbd5e1",
                        fontSize: "13px",
                        fontWeight: 600,
                        background: "#fff",
                      }}
                    >
                      <option value="First Payment (Medical Deposit)">First Payment (Medical Deposit)</option>
                      <option value="Takamul Skill Processing Fee">Takamul Skill Processing Fee</option>
                      <option value="Second Payment (Visa Stamping)">Second Payment (Visa Stamping)</option>
                      <option value="Third Payment (Manpower Clearance)">Third Payment (Manpower Clearance)</option>
                      <option value="Final Settlement (Flight Ticket)">Final Settlement (Flight Ticket)</option>
                      <option value="Miscellaneous Advance Deposit">Miscellaneous Advance Deposit</option>
                    </select>
                  </div>
                  <div>
                    <label style={{ display: "block", fontSize: "12px", fontWeight: 700, marginBottom: "4px", color: "#334155" }}>
                      Receipt / Voucher Ref
                    </label>
                    <input
                      type="text"
                      value={collectRef}
                      onChange={(e) => setCollectRef(e.target.value)}
                      placeholder="e.g. REC-582910"
                      style={{
                        width: "100%",
                        padding: "8px 12px",
                        borderRadius: "8px",
                        border: "1px solid #cbd5e1",
                        fontSize: "13px",
                      }}
                    />
                  </div>
                </div>

                <div>
                  <label style={{ display: "block", fontSize: "12px", fontWeight: 700, marginBottom: "4px", color: "#334155" }}>
                    Internal Cashier Note (Optional)
                  </label>
                  <input
                    type="text"
                    value={collectNotes}
                    onChange={(e) => setCollectNotes(e.target.value)}
                    placeholder="e.g. Received full cash at Dhaka counter desk"
                    style={{
                      width: "100%",
                      padding: "8px 12px",
                      borderRadius: "8px",
                      border: "1px solid #cbd5e1",
                      fontSize: "13px",
                    }}
                  />
                </div>

                <div style={{ display: "flex", justifyContent: "flex-end", gap: "10px", marginTop: "10px" }}>
                  <button
                    type="button"
                    disabled={isCollectingPayment}
                    onClick={() => setShowCollectModal(false)}
                    style={{
                      padding: "8px 18px",
                      borderRadius: "8px",
                      border: "1px solid #cbd5e1",
                      background: "#fff",
                      color: "#475569",
                      fontWeight: 700,
                      cursor: "pointer",
                    }}
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={isCollectingPayment || collectAmount <= 0}
                    style={{
                      padding: "8px 22px",
                      borderRadius: "8px",
                      border: "none",
                      background: "#007aff",
                      color: "#fff",
                      fontWeight: 700,
                      cursor: "pointer",
                      boxShadow: "0 2px 6px rgba(0, 122, 255, 0.35)",
                    }}
                  >
                    {isCollectingPayment ? "Processing..." : "✓ Confirm Deposit & Print Receipt"}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* MONEY RECEIPT MODAL */}
        {activeReceipt && (
          <MoneyReceiptModal
            receipt={activeReceipt}
            receipts={activeReceiptsList}
            initialIndex={activeReceiptIndex}
            onClose={() => {
              setActiveReceipt(null);
              setActiveReceiptsList([]);
            }}
          />
        )}

        {/* DOCUMENT VIEWER MODAL */}
        {activeDoc && (() => {
          // The stage form is cleared after each save, so fall back to the latest file uploaded for this step.
          const live = attachedFiles[activeDoc.category];
          const wanted = activeDoc.category === "fit_card" ? ["fit_card", "medical"] : [activeDoc.category];
          const stored = !activeDoc.url && !live?.url
            ? (file?.stageHistory?.documents ?? [])
                .filter((d) => !d.trashedAt && d.url && workflowDocumentCategories(d.type).some((c) => wanted.includes(c)))
                .sort((x, y) => String(y.createdAt).localeCompare(String(x.createdAt)))[0]
            : undefined;
          const url = activeDoc.url || live?.url || stored?.url;
          const fileName = activeDoc.fileName ?? live?.fileName ?? stored?.fileName;
          const pdf = activeDoc.fileType === "pdf" || /\.pdf$/i.test(fileName || "") || /pdf/i.test(stored?.versions?.[stored.versions.length - 1]?.mimeType || "");
          return (
            <DocumentViewerModal
              key={`${activeDoc.category}:${url || "none"}`}
              doc={{ ...activeDoc, url, fileName, fileType: pdf ? "pdf" : activeDoc.fileType }}
              onClose={() => setActiveDoc(null)}
              onAttachFile={(cat, fileData) => {
                setAttachedFiles((prev) => ({ ...prev, [cat]: fileData }));
                toast.success(`Physical file attached successfully!`);
              }}
            />
          );
        })()}

        {/* TRANSFER HISTORY MODAL */}
        <TransferHistoryModal
          isOpen={showTransferHistory}
          onClose={() => setShowTransferHistory(false)}
          candidateName={file.candidate?.fullName}
          candidateNo={file.candidate?.candidateNo}
          fileNo={file.fileNo}
          fileId={file.id}
          candidateId={file.candidate?.id}
          initialHistory={file.transferHistory}
        />

        {/* DECLINE TRANSFER PROMPT MODAL */}
        {rejectingTransferPrompt && file.activeTransfer && (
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
            onClick={() => !rejectingTransfer && setRejectingTransferPrompt(false)}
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
                    From: {file.activeTransfer.senderName} • File: {file.fileNo}
                  </p>
                </div>
              </div>
              <div style={{ padding: "20px 24px", display: "flex", flexDirection: "column", gap: "12px" }}>
                <p style={{ margin: 0, fontSize: "13px", color: "#475569" }}>
                  Declining this transfer will return this candidate dossier to <b>{file.activeTransfer.senderName}</b>&apos;s desk and record your decline in the transfer log.
                </p>
                <div>
                  <label style={{ display: "block", fontSize: "12px", fontWeight: 700, color: "#334155", marginBottom: "6px" }}>
                    Reason for declining (optional):
                  </label>
                  <textarea
                    value={rejectReason}
                    onChange={(e) => setRejectReason(e.target.value)}
                    placeholder="e.g. Workload capacity reached, trade mismatch..."
                    rows={3}
                    style={{ width: "100%", padding: "10px 12px", borderRadius: "8px", border: "1px solid #cbd5e1", fontSize: "13px" }}
                  />
                </div>
              </div>
              <div style={{ padding: "14px 24px", borderTop: "1px solid #e2e8f0", background: "#f8fafc", display: "flex", justifyContent: "flex-end", gap: "10px" }}>
                <button
                  type="button"
                  onClick={() => setRejectingTransferPrompt(false)}
                  disabled={rejectingTransfer}
                  style={{ padding: "8px 16px", borderRadius: "8px", border: "1px solid #cbd5e1", background: "#fff", color: "#475569", fontWeight: 700, fontSize: "12.5px", cursor: "pointer" }}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleConfirmReject}
                  disabled={rejectingTransfer}
                  style={{ padding: "8px 18px", borderRadius: "8px", border: "none", background: "#dc2626", color: "#fff", fontWeight: 700, fontSize: "12.5px", cursor: "pointer" }}
                >
                  {rejectingTransfer ? "Declining..." : "Confirm Decline"}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
  );
}
