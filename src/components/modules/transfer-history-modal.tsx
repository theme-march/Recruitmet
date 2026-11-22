"use client";

import React, { useEffect, useState } from "react";
import { RefreshCcw, ArrowRight, Clock, UserCheck, X, CheckCircle2, XCircle, AlertCircle, ShieldAlert } from "lucide-react";
import type { TransferRecord } from "@/features/transfers/service";

interface TransferHistoryModalProps {
  isOpen: boolean;
  onClose: () => void;
  candidateName?: string;
  candidateNo?: string;
  fileNo?: string | null;
  fileId?: string | null;
  candidateId?: string | null;
  initialHistory?: TransferRecord[] | null;
}

export function TransferHistoryModal({
  isOpen,
  onClose,
  candidateName = "Candidate",
  candidateNo,
  fileNo,
  fileId,
  candidateId,
  initialHistory,
}: TransferHistoryModalProps) {
  const [history, setHistory] = useState<TransferRecord[]>(initialHistory || []);
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  const fetchHistory = async () => {
    if (!fileId && !candidateId) return;
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (fileId) params.set("fileId", fileId);
      if (candidateId) params.set("candidateId", candidateId);

      const res = await fetch(`/api/transfers?${params.toString()}`);
      if (!res.ok) throw new Error("Failed to load transfer history");
      const json = await res.json();
      setHistory(json.data || []);
    } catch (err: any) {
      setError(err.message || "Failed to load transfer history");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (isOpen) {
      if (!initialHistory || initialHistory.length === 0) {
        void fetchHistory();
      } else {
        setHistory(initialHistory);
      }
    }
  }, [isOpen, fileId, candidateId]);

  if (!isOpen) return null;

  const formatDate = (iso?: string | null) => {
    if (!iso) return "—";
    try {
      const d = new Date(iso);
      if (isNaN(d.getTime())) return iso;
      return d.toLocaleString("en-GB", {
        day: "2-digit",
        month: "short",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      });
    } catch {
      return iso;
    }
  };

  return (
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
      onClick={onClose}
    >
      <div
        style={{
          background: "#ffffff",
          borderRadius: "16px",
          width: "100%",
          maxWidth: "680px",
          maxHeight: "88vh",
          display: "flex",
          flexDirection: "column",
          boxShadow: "0 25px 50px -12px rgba(0, 0, 0, 0.25)",
          border: "1px solid #e2e8f0",
          overflow: "hidden",
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Header */}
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
          <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
            <div
              style={{
                width: "40px",
                height: "40px",
                borderRadius: "10px",
                background: "#7c3aed",
                color: "#fff",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                fontSize: "18px",
              }}
            >
              📜
            </div>
            <div>
              <h3 style={{ margin: 0, fontSize: "16px", fontWeight: 800, color: "#0f172a" }}>
                Candidate Transfer History &amp; Handover Log
              </h3>
              <p style={{ margin: "2px 0 0", fontSize: "12px", color: "#64748b" }}>
                <b>{candidateName}</b> {fileNo ? `• File: ${fileNo}` : ""} {candidateNo ? `• Candidate: ${candidateNo}` : ""}
              </p>
            </div>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
            <button
              type="button"
              onClick={fetchHistory}
              title="Refresh log"
              style={{
                background: "transparent",
                border: "1px solid #cbd5e1",
                padding: "6px 10px",
                borderRadius: "8px",
                cursor: "pointer",
                color: "#475569",
                display: "flex",
                alignItems: "center",
                gap: "4px",
                fontSize: "12px",
              }}
            >
              <RefreshCcw size={12} className={loading ? "spin" : ""} /> Refresh
            </button>
            <button
              type="button"
              onClick={onClose}
              style={{
                background: "transparent",
                border: "none",
                cursor: "pointer",
                color: "#94a3b8",
                padding: "4px",
                borderRadius: "6px",
              }}
            >
              <X size={20} />
            </button>
          </div>
        </div>

        {/* Modal Body */}
        <div style={{ padding: "20px 24px", overflowY: "auto", flex: 1 }}>
          {loading && history.length === 0 && (
            <div style={{ textAlign: "center", padding: "40px 0", color: "#64748b" }}>
              <RefreshCcw size={24} className="spin" style={{ margin: "0 auto 10px" }} />
              <p style={{ fontSize: "13px" }}>Loading complete transfer records...</p>
            </div>
          )}

          {error && (
            <div
              style={{
                padding: "12px 16px",
                background: "#fef2f2",
                border: "1px solid #fecaca",
                borderRadius: "8px",
                color: "#991b1b",
                fontSize: "13px",
                display: "flex",
                alignItems: "center",
                gap: "8px",
                marginBottom: "16px",
              }}
            >
              <AlertCircle size={16} /> {error}
            </div>
          )}

          {!loading && history.length === 0 && !error && (
            <div style={{ textAlign: "center", padding: "48px 16px", color: "#64748b" }}>
              <div style={{ fontSize: "36px", marginBottom: "8px" }}>📋</div>
              <h4 style={{ margin: 0, fontSize: "15px", fontWeight: 700, color: "#1e293b" }}>
                No Desk Transfers Recorded Yet
              </h4>
              <p style={{ margin: "6px auto 0", fontSize: "13px", color: "#64748b", maxWidth: "380px" }}>
                This candidate file has not been transferred between Processing Managers or unassigned pool yet. Every transfer will be permanently logged here.
              </p>
            </div>
          )}

          {history.length > 0 && (
            <div style={{ position: "relative" }}>
              <div
                style={{
                  position: "absolute",
                  left: "19px",
                  top: "16px",
                  bottom: "20px",
                  width: "2px",
                  background: "#e2e8f0",
                }}
              />

              <div style={{ display: "flex", flexDirection: "column", gap: "20px" }}>
                {history.map((record, index) => {
                  const isPending = record.status === "PENDING";
                  const isAccepted = record.status === "ACCEPTED";
                  const isRejected = record.status === "REJECTED";
                  const isCancelled = record.status === "CANCELLED";

                  const badgeBg = isAccepted
                    ? "#ecfdf5"
                    : isPending
                    ? "#fffbeb"
                    : isRejected
                    ? "#fef2f2"
                    : "#f1f5f9";
                  const badgeColor = isAccepted
                    ? "#065f46"
                    : isPending
                    ? "#92400e"
                    : isRejected
                    ? "#991b1b"
                    : "#475569";
                  const badgeBorder = isAccepted
                    ? "#a7f3d0"
                    : isPending
                    ? "#fde68a"
                    : isRejected
                    ? "#fecaca"
                    : "#cbd5e1";

                  const iconColor = isAccepted
                    ? "#10b981"
                    : isPending
                    ? "#f59e0b"
                    : isRejected
                    ? "#ef4444"
                    : "#94a3b8";

                  return (
                    <div
                      key={record.id || index}
                      style={{
                        position: "relative",
                        display: "flex",
                        gap: "16px",
                      }}
                    >
                      {/* Timeline Node */}
                      <div
                        style={{
                          width: "40px",
                          height: "40px",
                          borderRadius: "50%",
                          background: "#fff",
                          border: `2.5px solid ${iconColor}`,
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "center",
                          flexShrink: 0,
                          zIndex: 2,
                          boxShadow: "0 2px 4px rgba(0,0,0,0.05)",
                        }}
                      >
                        {isAccepted ? (
                          <CheckCircle2 size={18} color="#10b981" />
                        ) : isPending ? (
                          <Clock size={18} color="#f59e0b" />
                        ) : isRejected ? (
                          <XCircle size={18} color="#ef4444" />
                        ) : (
                          <ShieldAlert size={18} color="#94a3b8" />
                        )}
                      </div>

                      {/* Content Card */}
                      <div
                        style={{
                          flex: 1,
                          background: "#ffffff",
                          border: `1px solid ${isPending ? "#fde68a" : "#e2e8f0"}`,
                          borderRadius: "12px",
                          padding: "16px",
                          boxShadow: isPending
                            ? "0 4px 6px -1px rgba(245, 158, 11, 0.1)"
                            : "0 1px 3px rgba(0,0,0,0.05)",
                        }}
                      >
                        {/* Header Row */}
                        <div
                          style={{
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "space-between",
                            flexWrap: "wrap",
                            gap: "8px",
                            marginBottom: "10px",
                          }}
                        >
                          <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                            <span
                              style={{
                                fontSize: "11px",
                                fontWeight: 800,
                                textTransform: "uppercase",
                                padding: "2px 8px",
                                borderRadius: "6px",
                                background: badgeBg,
                                color: badgeColor,
                                border: `1px solid ${badgeBorder}`,
                              }}
                            >
                              {isAccepted && "✓ ACCEPTED & ASSIGNED"}
                              {isPending && "⏳ PENDING ACCEPTANCE (NOT ACCEPTED YET)"}
                              {isRejected && "✕ DECLINED / REJECTED"}
                              {isCancelled && "⊘ CANCELLED BY SENDER"}
                            </span>
                            <span style={{ fontSize: "11px", color: "#94a3b8" }}>
                              Transfer #{history.length - index}
                            </span>
                          </div>
                          <span style={{ fontSize: "11px", color: "#64748b", fontWeight: 600 }}>
                            {formatDate(record.createdAt)}
                          </span>
                        </div>

                        {/* Handover Direction */}
                        <div
                          style={{
                            display: "flex",
                            alignItems: "center",
                            gap: "10px",
                            fontSize: "13px",
                            fontWeight: 700,
                            color: "#1e293b",
                            background: "#f8fafc",
                            padding: "8px 12px",
                            borderRadius: "8px",
                            border: "1px solid #f1f5f9",
                            marginBottom: "10px",
                          }}
                        >
                          <span style={{ color: "#334155" }}>
                            📤 From: <b>{record.senderName}</b>
                          </span>
                          <ArrowRight size={14} color="#94a3b8" />
                          <span style={{ color: record.isPool ? "#b45309" : "#1d4ed8" }}>
                            📥 To: <b>{record.recipientName || "Unassigned Pool"}</b>
                          </span>
                        </div>

                        {/* Reason / Note */}
                        {record.reason && (
                          <div style={{ fontSize: "12.5px", color: "#475569", marginBottom: "8px" }}>
                            <span style={{ fontWeight: 600, color: "#334155" }}>Transfer Note:</span>{" "}
                            &quot;{record.reason}&quot;
                          </div>
                        )}

                        {/* Response / Resolution Info */}
                        {record.respondedAt && (
                          <div
                            style={{
                              marginTop: "8px",
                              paddingTop: "8px",
                              borderTop: "1px dashed #e2e8f0",
                              fontSize: "11.5px",
                              color: "#64748b",
                            }}
                          >
                            {isAccepted && (
                              <span style={{ color: "#059669", fontWeight: 600 }}>
                                ✓ Accepted by {record.respondedByName || record.recipientName} on{" "}
                                {formatDate(record.respondedAt)}
                              </span>
                            )}
                            {isRejected && (
                              <div style={{ color: "#dc2626" }}>
                                <b>✕ Declined by {record.respondedByName || record.recipientName}</b> on{" "}
                                {formatDate(record.respondedAt)}
                                {record.responseNote && (
                                  <div style={{ marginTop: "2px", fontStyle: "italic" }}>
                                    Reason: &quot;{record.responseNote}&quot;
                                  </div>
                                )}
                              </div>
                            )}
                            {isCancelled && (
                              <span style={{ color: "#64748b" }}>
                                ⊘ Cancelled by {record.respondedByName || record.senderName} on{" "}
                                {formatDate(record.respondedAt)}
                              </span>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Modal Footer */}
        <div
          style={{
            padding: "14px 24px",
            borderTop: "1px solid #e2e8f0",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            background: "#f8fafc",
          }}
        >
          <div style={{ fontSize: "12px", color: "#64748b" }}>
            Total transfers recorded: <b>{history.length}</b>
          </div>
          <button
            type="button"
            onClick={onClose}
            style={{
              padding: "7px 18px",
              borderRadius: "8px",
              background: "#0f172a",
              color: "#fff",
              border: "none",
              fontSize: "12.5px",
              fontWeight: 700,
              cursor: "pointer",
            }}
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
