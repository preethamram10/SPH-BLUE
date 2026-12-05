import { NextRequest, NextResponse } from "next/server";
import { appointmentService } from "@spiritualhomeo/database";
import { getBranchPhone } from "@/app/reception/medical-requests/pdf/generateMedicineRequestPDF";

export const dynamic = "force-dynamic";

function escPdf(str: string): string {
  return String(str || "")
    .replace(/₹/g, "Rs. ")
    .replace(/•/g, "- ")
    .replace(/✖/g, "[Avoid] ")
    .replace(/⭐/g, "* ")
    .replace(/✓/g, "[OK]")
    .replace(/[–—]/g, "-")
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'")
    .replace(/²/g, "^2")
    .replace(/→/g, "->")
    .replace(/[^\x20-\x7E]/g, "")
    .replace(/\\/g, "\\\\")
    .replace(/\(/g, "\\(")
    .replace(/\)/g, "\\)");
}

function wrapLines(text: string, maxChars = 88): string[] {
  const out: string[] = [];
  for (const rawLine of String(text || "").split(/\r?\n/)) {
    const trimmed = rawLine.trim();
    if (!trimmed) {
      out.push("");
      continue;
    }
    let remaining = trimmed;
    while (remaining.length > maxChars) {
      let cut = remaining.lastIndexOf(" ", maxChars);
      if (cut < 20) cut = maxChars;
      out.push(remaining.slice(0, cut).trim());
      remaining = remaining.slice(cut).trim();
    }
    if (remaining) out.push(remaining);
  }
  return out;
}

function buildDietPlanPdfBuffer(appt: any): Buffer {
  const lines = wrapLines(appt.dietPlan || "", 86);
  const pagesOps: string[][] = [];

  const startPage = (pageNum: number) => {
    const ops: string[] = [];
    const text = (x: number, y: number, str: string, size = 10, bold = false) => {
      const f = bold ? "F2" : "F1";
      ops.push(`BT /${f} ${size} Tf ${x.toFixed(1)} ${y.toFixed(1)} Td (${escPdf(str)}) Tj ET`);
    };

    ops.push("0.114 0.557 0.804 rg 36 770 523 48 re f");
    ops.push("1 1 1 rg");
    text(50, 790, "SPIRITUAL HOMEOPATHY - PERSONALIZED DIET PLAN", 13, true);
    text(455, 790, `Page ${pageNum}`, 9, false);

    ops.push("0.08 0.12 0.20 rg");
    if (pageNum === 1) {
      text(42, 746, `Patient: ${appt.patientName || "Patient"} (${appt.registrationId || "-"})`, 11, true);
      text(42, 730, `Doctor: ${appt.doctorName || "Clinic Specialist"}   |   Branch: ${appt.branch || "Clinic"}`, 9.5, false);
      text(42, 714, `Date: ${appt.appointmentDate || "-"}`, 9.5, false);
      ops.push("0.88 0.91 0.94 RG 0.8 w 40 704 m 555 704 l S");
    }

    const branchPhone = getBranchPhone(appt.branch || "");
    ops.push("0.40 0.64 0.05 rg 36 32 523 28 re f");
    ops.push("1 1 1 rg");
    text(46, 42, `Reception: ${branchPhone}   |   spiritualhomeoclinic.com   |   ${appt.branch || "Clinic"}`, 8.5, true);
    ops.push("0.12 0.16 0.23 rg");
    return ops;
  };

  let pageNum = 1;
  let currentOps = startPage(pageNum);
  let y = 686;

  for (const line of lines) {
    if (y < 76) {
      pagesOps.push(currentOps);
      pageNum += 1;
      currentOps = startPage(pageNum);
      y = 746;
    }
    if (line === "") {
      y -= 8;
      continue;
    }
    const isHeading =
      line === line.toUpperCase() ||
      line.endsWith(":") ||
      /^day\s*\d+/i.test(line) ||
      line.startsWith("===");
    currentOps.push(
      `BT /${isHeading ? "F2" : "F1"} ${isHeading ? 10 : 9.2} Tf 42.0 ${y.toFixed(1)} Td (${escPdf(line)}) Tj ET`
    );
    y -= isHeading ? 15 : 13;
  }
  pagesOps.push(currentOps);

  const objects: string[] = [];
  const pageObjIds: number[] = [];
  let nextObjId = 5; // 1: Catalog, 2: Pages, 3: F1, 4: F2

  const pageEntries: { pageId: number; contentId: number; stream: string }[] = [];
  for (const ops of pagesOps) {
    const pageId = nextObjId++;
    const contentId = nextObjId++;
    pageObjIds.push(pageId);
    pageEntries.push({ pageId, contentId, stream: ops.join("\n") });
  }

  objects.push("1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj\n");
  objects.push(`2 0 obj << /Type /Pages /Kids [${pageObjIds.map((id) => `${id} 0 R`).join(" ")}] /Count ${pageObjIds.length} >> endobj\n`);
  objects.push("3 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> endobj\n");
  objects.push("4 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >> endobj\n");

  for (const pe of pageEntries) {
    objects.push(
      `${pe.pageId} 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents ${pe.contentId} 0 R /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> >> endobj\n`
    );
    objects.push(
      `${pe.contentId} 0 obj << /Length ${Buffer.byteLength(pe.stream, "utf8")} >> stream\n${pe.stream}\nendstream endobj\n`
    );
  }

  let pdf = "%PDF-1.4\n";
  const offsets: number[] = [0];
  for (const obj of objects) {
    offsets.push(Buffer.byteLength(pdf, "utf8"));
    pdf += obj;
  }
  const xrefOffset = Buffer.byteLength(pdf, "utf8");
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i <= objects.length; i++) {
    pdf += `${String(offsets[i]).padStart(10, "0")} 00000 n \n`;
  }
  pdf += `trailer << /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`;
  return Buffer.from(pdf, "utf8");
}

export async function GET(req: NextRequest) {
  try {
    const id = req.nextUrl.searchParams.get("id")?.trim();
    const download = req.nextUrl.searchParams.get("download") === "1";
    if (!id) {
      return NextResponse.json({ success: false, error: "Appointment ID is required" }, { status: 400 });
    }

    const appt = await appointmentService.getAppointmentById(id);
    if (!appt || !appt.dietPlan || !appt.isFeeCollected || String(appt.status).toUpperCase() !== "COMPLETED") {
      return NextResponse.json(
        { success: false, error: "Paid diet plan not found for this appointment." },
        { status: 404 }
      );
    }

    const buffer = buildDietPlanPdfBuffer(appt);
    const fileName = `DietPlan_${appt.registrationId || appt.patientName || appt.id}.pdf`.replace(/\s+/g, "_");

    return new NextResponse(new Uint8Array(buffer), {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `${download ? "attachment" : "inline"}; filename="${fileName}"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err.message || "Failed to generate diet plan PDF" },
      { status: 500 }
    );
  }
}
