import { withApiAccess } from "@/lib/api-access";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/session";
import { officeScope } from "@/lib/authorization";
import { toAppRole } from "@/lib/roles";
import { NextResponse } from "next/server";

async function GETHandler(req: Request) {
  try {
    const session = await getSession();
    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { searchParams } = new URL(req.url);
    const q = (searchParams.get("q") || "").toLowerCase().trim();
    const docType = searchParams.get("docType") || "ALL";
    const urgency = searchParams.get("urgency") || "ALL";

    const roleName = session.user.role?.name || "";
    const appRole = toAppRole(roleName);
    const isSuperAdmin = appRole === "SUPER_ADMIN";
    const isProcessingOfficer = appRole === "PROCESSING_OFFICER";

    const scope = isSuperAdmin
      ? {}
      : isProcessingOfficer
        ? { ...officeScope(session), assignedToId: session.userId }
        : officeScope(session);

    const files = await prisma.processingFile.findMany({
      where: scope,
      include: {
        candidate: {
          select: {
            id: true,
            fullName: true,
            candidateNo: true,
            phone: true,
            passportNo: true,
            source: true,
            profession: true,
          },
        },
        passport: {
          select: {
            id: true,
            passportNumber: true,
            expiryDate: true,
            issueDate: true,
            verificationStatus: true,
          },
        },
        medical: {
          select: {
            id: true,
            result: true,
            expiryDate: true,
            testDate: true,
            center: true,
          },
          orderBy: { createdAt: "desc" },
          take: 1,
        },
        visas: {
          select: {
            id: true,
            visaNumber: true,
            status: true,
            expiryDate: true,
            issueDate: true,
          },
          orderBy: { createdAt: "desc" },
          take: 1,
        },
        police: {
          select: {
            id: true,
            applicationNumber: true,
            status: true,
            issueDate: true,
            expiryDate: true,
          },
          orderBy: { createdAt: "desc" },
          take: 1,
        },
        manpower: {
          select: {
            id: true,
            reference: true,
            status: true,
            approvedAt: true,
          },
          orderBy: { createdAt: "desc" },
          take: 1,
        },
      },
      orderBy: { createdAt: "desc" },
    });

    const now = Date.now();
    const items: Array<{
      id: string;
      candidateId: string;
      fileId: string;
      fullName: string;
      candidateNo: string;
      fileNo: string;
      phone: string;
      country: string;
      agent: string;
      docType: "Passport" | "GAMCA Medical" | "Stamped Visa" | "Police Clearance (PCC)";
      docRef: string;
      expiryDate: string;
      daysLeft: number;
      urgency: "EXPIRED" | "CRITICAL" | "WARNING" | "SAFE";
      actionRequired: string;
    }> = [];

    for (const f of files) {
      const c = f.candidate;
      if (!c) continue;

      const fileNo = f.fileNo;
      const phone = c.phone || "N/A";
      const country = f.country || "General";
      const agent = f.agent || c.source || "Direct Walk-in";

      // 1. Passport
      const ppNum = f.passport?.passportNumber || c.passportNo;
      const ppExp = f.passport?.expiryDate;
      if (ppNum && ppExp) {
        const expTime = new Date(ppExp).getTime();
        const days = Math.ceil((expTime - now) / (1000 * 60 * 60 * 24));
        let urg: "EXPIRED" | "CRITICAL" | "WARNING" | "SAFE" = "SAFE";
        let action = "Passport validity is healthy (> 9 months) & flight ready.";
        if (days < 0) {
          urg = "EXPIRED";
          action = "Passport expired! Candidate must apply for emergency passport re-issue.";
        } else if (days <= 180) {
          urg = "CRITICAL";
          action = "Under 6 Months! Visa stamping & BMET clearance blocked. Candidate must renew urgently.";
        } else if (days <= 270) {
          urg = "WARNING";
          action = "Approaching 6-month threshold. Advise candidate to renew soon.";
        }

        items.push({
          id: `pass-${f.id}`,
          candidateId: c.id,
          fileId: f.id,
          fullName: c.fullName,
          candidateNo: c.candidateNo,
          fileNo,
          phone,
          country,
          agent,
          docType: "Passport",
          docRef: ppNum,
          expiryDate: new Date(ppExp).toISOString(),
          daysLeft: days,
          urgency: urg,
          actionRequired: action,
        });
      }

      // 2. Medical (GAMCA)
      const med = f.medical[0];
      if (med?.expiryDate) {
        const expTime = new Date(med.expiryDate).getTime();
        const days = Math.ceil((expTime - now) / (1000 * 60 * 60 * 24));
        let urg: "EXPIRED" | "CRITICAL" | "WARNING" | "SAFE" = "SAFE";
        let action = "GAMCA medical fitness certificate is valid.";
        if (days < 0) {
          urg = "EXPIRED";
          action = "Medical validity expired! Candidate must re-take GCC medical checkup.";
        } else if (days <= 15) {
          urg = "CRITICAL";
          action = "Medical expiring in < 15 days! Expedite visa stamping immediately.";
        } else if (days <= 30) {
          urg = "WARNING";
          action = "Medical validity under 30 days. Priority processing recommended.";
        }

        items.push({
          id: `med-${f.id}`,
          candidateId: c.id,
          fileId: f.id,
          fullName: c.fullName,
          candidateNo: c.candidateNo,
          fileNo,
          phone,
          country,
          agent,
          docType: "GAMCA Medical",
          docRef: `FIT-${fileNo}`,
          expiryDate: new Date(med.expiryDate).toISOString(),
          daysLeft: days,
          urgency: urg,
          actionRequired: action,
        });
      }

      // 3. Stamped Visa
      const visa = f.visas[0];
      if (visa?.expiryDate) {
        const expTime = new Date(visa.expiryDate).getTime();
        const days = Math.ceil((expTime - now) / (1000 * 60 * 60 * 24));
        let urg: "EXPIRED" | "CRITICAL" | "WARNING" | "SAFE" = "SAFE";
        let action = "Visa validity active for flight deployment.";
        if (days < 0) {
          urg = "EXPIRED";
          action = "Entry permit / Visa expired! Extension or re-validation required.";
        } else if (days <= 15) {
          urg = "CRITICAL";
          action = "Visa expiring in < 15 days! Book flight departure immediately.";
        } else if (days <= 30) {
          urg = "WARNING";
          action = "Visa expiring soon. Complete BMET clearance and ticketing.";
        }

        items.push({
          id: `visa-${f.id}`,
          candidateId: c.id,
          fileId: f.id,
          fullName: c.fullName,
          candidateNo: c.candidateNo,
          fileNo,
          phone,
          country,
          agent,
          docType: "Stamped Visa",
          docRef: visa.visaNumber ? `VISA-${visa.visaNumber}` : `VISA-${fileNo}`,
          expiryDate: new Date(visa.expiryDate).toISOString(),
          daysLeft: days,
          urgency: urg,
          actionRequired: action,
        });
      }

      // 4. Police Clearance
      const police = f.police[0];
      const pccDate = police?.expiryDate || (police?.issueDate ? new Date(new Date(police.issueDate).getTime() + 180 * 86400000) : null);
      if (pccDate) {
        const expTime = new Date(pccDate).getTime();
        const days = Math.ceil((expTime - now) / (1000 * 60 * 60 * 24));
        let urg: "EXPIRED" | "CRITICAL" | "WARNING" | "SAFE" = "SAFE";
        let action = "Police clearance certificate is valid.";
        if (days < 0) {
          urg = "EXPIRED";
          action = "Police clearance expired! New certificate required from police headquarters.";
        } else if (days <= 15) {
          urg = "CRITICAL";
          action = "PCC expiring in < 15 days! Urgent embassy submission required.";
        } else if (days <= 30) {
          urg = "WARNING";
          action = "PCC expiring in under 30 days.";
        }

        items.push({
          id: `police-${f.id}`,
          candidateId: c.id,
          fileId: f.id,
          fullName: c.fullName,
          candidateNo: c.candidateNo,
          fileNo,
          phone,
          country,
          agent,
          docType: "Police Clearance (PCC)",
          docRef: police.applicationNumber ? `PCC-${police.applicationNumber}` : `PCC-${fileNo}`,
          expiryDate: new Date(pccDate).toISOString(),
          daysLeft: days,
          urgency: urg,
          actionRequired: action,
        });
      }
    }

    // Sort by daysLeft (most overdue first)
    items.sort((a, b) => a.daysLeft - b.daysLeft);

    const counts = {
      expired: items.filter((i) => i.urgency === "EXPIRED").length,
      critical: items.filter((i) => i.urgency === "CRITICAL").length,
      warning: items.filter((i) => i.urgency === "WARNING").length,
      safe: items.filter((i) => i.urgency === "SAFE").length,
      total: items.length,
    };

    const filtered = items.filter((item) => {
      if (docType !== "ALL" && item.docType !== docType) return false;
      if (urgency !== "ALL" && item.urgency !== urgency) return false;
      if (q) {
        const match = [
          item.fullName,
          item.fileNo,
          item.phone,
          item.docRef,
          item.country,
          item.agent,
        ].some((v) => v.toLowerCase().includes(q));
        if (!match) return false;
      }
      return true;
    });

    return NextResponse.json({
      data: filtered,
      counts,
    });
  } catch (error) {
    console.error("Error fetching expiry tracker:", error);
    return NextResponse.json({ error: "Failed to load expiry data" }, { status: 500 });
  }
}

export const GET = withApiAccess("expiry-tracker", GETHandler);
