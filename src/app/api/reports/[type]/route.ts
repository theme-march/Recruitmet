import { loadGeneralSettings } from "@/lib/settings-server";
import { withApiAccess } from "@/lib/api-access";
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import { getSession } from "@/lib/session";
import { can } from "@/lib/authorization";
import { AppError, errorResponse } from "@/lib/errors";
import { reportSummary } from "@/features/reports/service";

const cell = (x: unknown) => `"${String(x ?? "").replaceAll('"', '""')}"`;

async function GETHandler(
  request: Request,
  { params }: { params: Promise<{ type: string }> }
) {
  try {
    const session = await getSession();
    if (!session) {
      throw new AppError("UNAUTHORIZED", "Sign in is required.", 401);
    }

    const { type } = await params;
    const url = new URL(request.url);
    const format = url.searchParams.get("format") || "json";
    const from = url.searchParams.get("from");
    const to = url.searchParams.get("to");
    const country = url.searchParams.get("country") || undefined;

    const report = await reportSummary(
      {
        type,
        country,
        from: from ? new Date(from) : undefined,
        to: to ? new Date(to) : undefined,
      },
      session
    );

    if (format === "json") {
      return Response.json({ data: report });
    }

    if (!(await can(session, "reports", "Export"))) {
      throw new AppError("FORBIDDEN", "Export permission is required.", 403);
    }

    if (format === "csv") {
      const rows = [
        ["Metric", "Value"],
        ...Object.entries(report.totals),
        ...Object.entries(report.filesByStatus).map(([k, v]) => [`File status: ${k}`, v]),
        ...Object.entries(report.filesByCountry).map(([k, v]) => [`Country: ${k}`, v]),
      ];
      return new Response(rows.map((x) => x.map(cell).join(",")).join("\r\n"), {
        headers: {
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition": `attachment; filename=${type}-report.csv`,
        },
      });
    }

    if (format === "pdf") {
      const pdf = await PDFDocument.create();
      const page = pdf.addPage([595, 842]);
      const font = await pdf.embedFont(StandardFonts.Helvetica);
      const bold = await pdf.embedFont(StandardFonts.HelveticaBold);

      page.drawText(`${(await loadGeneralSettings()).companyName.replace(/[^\x20-\x7E]/g, "")} - Management Report`, {
        x: 45,
        y: 790,
        size: 18,
        font: bold,
        color: rgb(0.16, 0.13, 0.25),
      });

      page.drawText(`Report: ${type} | Generated: ${report.generatedAt}`, {
        x: 45,
        y: 765,
        size: 9,
        font,
      });

      let y = 725;
      for (const [k, v] of Object.entries(report.totals)) {
        page.drawText(k.replace(/([A-Z])/g, " $1"), { x: 55, y, size: 11, font });
        page.drawText(String(v), { x: 360, y, size: 11, font: bold });
        y -= 26;
      }

      y -= 10;
      page.drawText("Files by country", { x: 45, y, size: 13, font: bold });
      y -= 25;
      for (const [k, v] of Object.entries(report.filesByCountry)) {
        page.drawText(k, { x: 55, y, size: 10, font });
        page.drawText(String(v), { x: 360, y, size: 10, font: bold });
        y -= 20;
      }

      page.drawText("Permission-aware report generated from live MySQL data.", {
        x: 45,
        y: 40,
        size: 8,
        font,
        color: rgb(0.4, 0.4, 0.45),
      });

      return new Response((await pdf.save()) as BodyInit, {
        headers: {
          "Content-Type": "application/pdf",
          "Content-Disposition": `attachment; filename=${type}-report.pdf`,
          "Cache-Control": "private, no-store",
        },
      });
    }

    throw new AppError("FORMAT_INVALID", "Supported formats are json, csv and pdf.", 422);
  } catch (error) {
    return errorResponse(error);
  }
}

export const GET = withApiAccess("reports/[type]", GETHandler);
