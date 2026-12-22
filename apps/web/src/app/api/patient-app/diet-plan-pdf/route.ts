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

interface DayDietRow {
  day: number;
  breakfast: string;
  lunch: string;
  snacks: string;
  dinner: string;
}

function parseDietPlanForPdf(planText: string): {
  optedFocus: string;
  summaryLines: string[];
  days: DayDietRow[];
} {
  if (!planText || !planText.trim()) return { optedFocus: "", summaryLines: [], days: [] };
  const days: DayDietRow[] = [];
  const regex =
    /\[?DAY\s*(\d+)\]?:?\s*[\r\n]+\s*(?:[•*-]\s*)?Breakfast:[ \t]*([^\r\n]*)[\r\n]+\s*(?:[•*-]\s*)?Lunch:[ \t]*([^\r\n]*)[\r\n]+\s*(?:[•*-]\s*)?Snacks:[ \t]*([^\r\n]*)[\r\n]+\s*(?:[•*-]\s*)?Dinner:[ \t]*([^\r\n]*)/gi;
  let match: RegExpExecArray | null;
  let firstDayIndex = planText.length;
  while ((match = regex.exec(planText)) !== null) {
    if (match.index < firstDayIndex) firstDayIndex = match.index;
    const dayNum = parseInt(match[1], 10);
    if (!Number.isNaN(dayNum)) {
      days.push({
        day: dayNum,
        breakfast: match[2].trim(),
        lunch: match[3].trim(),
        snacks: match[4].trim(),
        dinner: match[5].trim(),
      });
    }
  }
  const headerText = planText.slice(0, firstDayIndex).trim();
  let optedFocus = "";
  const summaryLines: string[] = [];
  if (headerText) {
    let skipSection = false;
    for (const raw of headerText.split(/\r?\n/)) {
      const l = raw.trim();
      if (!l || /^[=-]+$/.test(l)) continue;
      if (/SPIRITUAL HOMEOPATHY CLINICS - PERSONALIZED 30-DAY DIET PLAN/i.test(l)) continue;
      if (/^PATIENT DETAILS:/i.test(l)) continue;
      if (/^•\s*(Patient Name|Reg ID|Age|Height|Weight|Calculated BMI|Healthy Ideal Weight|Prescribed Diet Plan Fee):/i.test(l)) continue;
      if (/CRITICAL 30-MINUTE DIGESTION RULE|^1\.\s*FOODS TO CONSUME|^2\.\s*FOODS TO STRICTLY AVOID|^3\.\s*MORNING & BEDTIME|^4\.\s*PERSONALIZED 30-DAY DAILY MEAL TABLE/i.test(l)) {
        skipSection = true;
        continue;
      }
      const focusMatch = l.match(/Clinical Focus & Deficiencies:\s*(.+)/i);
      if (focusMatch) {
        optedFocus = focusMatch[1].trim();
        continue;
      }
      if (skipSection) continue;
      summaryLines.push(l);
    }
  }
  return {
    optedFocus,
    summaryLines,
    days: days.sort((a, b) => a.day - b.day),
  };
}

function wrapCell(text: string, maxChars = 22): string[] {
  const clean = String(text || "-").trim() || "-";
  const out: string[] = [];
  let remaining = clean;
  while (remaining.length > maxChars) {
    let cut = remaining.lastIndexOf(" ", maxChars);
    if (cut < 8) cut = maxChars;
    out.push(remaining.slice(0, cut).trim());
    remaining = remaining.slice(cut).trim();
  }
  if (remaining) out.push(remaining);
  return out.length > 0 ? out : ["-"];
}

function buildDietPlanPdfBuffer(appt: any): Buffer {
  const { optedFocus, summaryLines, days } = parseDietPlanForPdf(appt.dietPlan || "");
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
    text(495, 790, `Page ${pageNum}`, 9, false);

    ops.push("0.08 0.12 0.20 rg");
    if (pageNum === 1) {
      text(42, 748, `Patient: ${appt.patientName || "Patient"} (${appt.registrationId || "-"})`, 11, true);
      text(42, 733, `Doctor: ${appt.doctorName || "Clinic Specialist"}   |   Branch: ${appt.branch || "Clinic"}`, 9.5, false);
      const problemStr = appt.diseases ? `Problem: ${appt.diseases}   |   ` : "";
      text(42, 718, `${problemStr}Date: ${appt.appointmentDate || "-"}`, 9.5, false);
      ops.push("0.88 0.91 0.94 RG 0.8 w 36 708 m 559 708 l S");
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
  let y = 692;

  if (optedFocus) {
    currentOps.push("0.06 0.09 0.16 rg");
    currentOps.push(`BT /F2 10.5 Tf 40.0 ${y.toFixed(1)} Td (${escPdf(optedFocus)}) Tj ET`);
    y -= 16;
  }

  const wrappedSummary = summaryLines.flatMap((s) => wrapLines(s, 88));
  for (const line of wrappedSummary) {
    if (y < 90) {
      pagesOps.push(currentOps);
      pageNum += 1;
      currentOps = startPage(pageNum);
      y = 748;
    }
    if (!line) {
      y -= 5;
      continue;
    }
    const isHeading = /^\d+\.\s+/.test(line) || line.endsWith(":");
    currentOps.push("0.12 0.16 0.23 rg");
    currentOps.push(
      `BT /${isHeading ? "F2" : "F1"} ${isHeading ? 9.2 : 8.5} Tf 40.0 ${y.toFixed(1)} Td (${escPdf(line)}) Tj ET`
    );
    y -= isHeading ? 13 : 11;
  }
  if (optedFocus || wrappedSummary.length > 0) y -= 6;

  if (days.length > 0) {
    const cols = [
      { label: "Day", x: 36, w: 45 },
      { label: "Breakfast", x: 81, w: 119.5 },
      { label: "Lunch", x: 200.5, w: 119.5 },
      { label: "Snacks", x: 320, w: 119.5 },
      { label: "Dinner", x: 439.5, w: 119.5 },
    ];
    const tableX = 36;
    const tableW = 523;

    const drawTableHeader = () => {
      const hdrH = 20;
      currentOps.push("0.945 0.961 0.976 rg 36 " + (y - hdrH).toFixed(1) + " 523 " + hdrH + " re f");
      currentOps.push("0.79 0.83 0.88 RG 0.6 w 36 " + (y - hdrH).toFixed(1) + " 523 " + hdrH + " re S");
      for (let c = 1; c < cols.length; c++) {
        currentOps.push(`${cols[c].x.toFixed(1)} ${y.toFixed(1)} m ${cols[c].x.toFixed(1)} ${(y - hdrH).toFixed(1)} l S`);
      }
      currentOps.push("0.06 0.09 0.16 rg");
      for (const col of cols) {
        currentOps.push(
          `BT /F2 8.8 Tf ${(col.x + 5).toFixed(1)} ${(y - 13.5).toFixed(1)} Td (${escPdf(col.label)}) Tj ET`
        );
      }
      y -= hdrH;
    };

    if (y < 110) {
      pagesOps.push(currentOps);
      pageNum += 1;
      currentOps = startPage(pageNum);
      y = 748;
    }
    drawTableHeader();

    for (let rIdx = 0; rIdx < days.length; rIdx++) {
      const row = days[rIdx];
      const cellLines = [
        [`Day ${row.day}`],
        wrapCell(row.breakfast, 22),
        wrapCell(row.lunch, 22),
        wrapCell(row.snacks, 22),
        wrapCell(row.dinner, 22),
      ];
      const maxLines = Math.max(...cellLines.map((l) => l.length));
      const rowH = Math.max(20, maxLines * 10.5 + 8);

      if (y - rowH < 70) {
        pagesOps.push(currentOps);
        pageNum += 1;
        currentOps = startPage(pageNum);
        y = 748;
        drawTableHeader();
      }

      if (rIdx % 2 === 1) {
        currentOps.push(`0.973 0.980 0.988 rg ${tableX} ${(y - rowH).toFixed(1)} ${tableW} ${rowH.toFixed(1)} re f`);
      }
      currentOps.push(`0.85 0.88 0.92 RG 0.5 w ${tableX} ${(y - rowH).toFixed(1)} ${tableW} ${rowH.toFixed(1)} re S`);
      for (let c = 1; c < cols.length; c++) {
        currentOps.push(`${cols[c].x.toFixed(1)} ${y.toFixed(1)} m ${cols[c].x.toFixed(1)} ${(y - rowH).toFixed(1)} l S`);
      }

      for (let c = 0; c < cols.length; c++) {
        const isDayCol = c === 0;
        currentOps.push(isDayCol ? "0.01 0.41 0.63 rg" : "0.20 0.25 0.33 rg");
        const linesInCell = cellLines[c];
        for (let li = 0; li < linesInCell.length; li++) {
          const ty = y - 12 - li * 10.5;
          currentOps.push(
            `BT /${isDayCol ? "F2" : "F1"} 8.0 Tf ${(cols[c].x + 5).toFixed(1)} ${ty.toFixed(1)} Td (${escPdf(linesInCell[li])}) Tj ET`
          );
        }
      }
      y -= rowH;
    }
  } else {
    const lines = wrapLines(appt.dietPlan || "", 86);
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
      const isHeading = line === line.toUpperCase() || line.endsWith(":");
      currentOps.push(
        `BT /${isHeading ? "F2" : "F1"} ${isHeading ? 10 : 9.2} Tf 42.0 ${y.toFixed(1)} Td (${escPdf(line)}) Tj ET`
      );
      y -= isHeading ? 15 : 13;
    }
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
