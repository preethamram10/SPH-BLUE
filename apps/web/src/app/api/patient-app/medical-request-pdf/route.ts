import { NextRequest, NextResponse } from "next/server";
import { medicineRequestService } from "@spiritualhomeo/database";
import { getBranchPhone } from "@/app/reception/medical-requests/pdf/generateMedicineRequestPDF";

export const dynamic = "force-dynamic";

function escPdf(str: string): string {
  return String(str || "")
    .replace(/[^\x20-\x7E]/g, " ")
    .replace(/\\/g, "\\\\")
    .replace(/\(/g, "\\(")
    .replace(/\)/g, "\\)");
}

function buildMedicalRequestPdfBuffer(reqItem: any): Buffer {
  const ops: string[] = [];
  const text = (x: number, y: number, str: string, size = 10, bold = false) => {
    const f = bold ? "F2" : "F1";
    ops.push(`BT /${f} ${size} Tf ${x.toFixed(1)} ${y.toFixed(1)} Td (${escPdf(str)}) Tj ET`);
  };

  // Top Blue Header
  ops.push("0.114 0.557 0.804 rg 36 770 523 48 re f");
  ops.push("1 1 1 rg");
  text(50, 790, "SPIRITUAL HOMEOPATHY CLINICS", 14, true);
  text(415, 790, "spiritualhomeoclinic.com", 9, false);

  // Title & Date
  ops.push("0.08 0.12 0.20 rg");
  text(200, 742, "MEDICAL REQUEST CERTIFICATE", 13, true);
  text(440, 756, `Date: ${new Date().toLocaleDateString("en-GB")}`, 9, true);
  text(42, 756, `Req ID: ${reqItem.requestId || reqItem.id}`, 9, true);

  // Patient Details
  ops.push("0.88 0.91 0.94 RG 0.8 w 40 726 m 555 726 l S");
  const patTitle = `${reqItem.gender || "Mr."} ${reqItem.patientName || "Patient"}`.trim();
  text(42, 704, `Patient: ${patTitle}${reqItem.age ? ` (${reqItem.age} yrs)` : ""}`, 11, true);
  text(42, 686, `Mobile: +91 ${reqItem.phone || "-"}`, 10, false);
  text(300, 686, `Branch: ${reqItem.branchName || "Clinic"}`, 10, false);
  text(42, 668, `Course Duration: ${reqItem.duration || "-"}`, 10, true);
  text(300, 668, `Total Medicine Fee: Rs. ${Number(reqItem.totalAmount || 0).toFixed(2)}`, 10, true);

  let y = 636;
  ops.push("0.114 0.557 0.804 rg");
  text(42, y, "PRESCRIBED MEDICINES", 11, true);
  y -= 16;
  ops.push("0.94 0.96 0.98 rg 40 " + (y - 6) + " 515 18 re f");
  ops.push("0.15 0.20 0.28 rg");
  text(46, y, "#", 9, true);
  text(75, y, "Remedy Name", 9, true);
  text(310, y, "Type", 9, true);
  text(390, y, "Timing", 9, true);
  text(495, y, "Amt", 9, true);
  y -= 20;

  const meds = Array.isArray(reqItem.medicines) ? reqItem.medicines : [];
  if (meds.length === 0) {
    text(46, y, "No medicines listed.", 9, false);
    y -= 18;
  } else {
    meds.forEach((m: any, idx: number) => {
      if (y < 90) return;
      text(46, y, String(idx + 1), 9, false);
      text(75, y, String(m.name || "-").slice(0, 38), 9, true);
      text(310, y, String(m.type || "Pills").slice(0, 14), 9, false);
      text(390, y, String(m.timing || "-").slice(0, 18), 9, false);
      text(495, y, m.amount ? `Rs.${m.amount}` : "-", 9, false);
      y -= 18;
    });
  }

  if (reqItem.notes && y > 100) {
    y -= 10;
    text(42, y, `Notes: ${String(reqItem.notes).slice(0, 90)}`, 9, false);
  }

  // Footer
  const branchPhone = reqItem.receptionPhone || getBranchPhone(reqItem.branchName || "");
  ops.push("0.40 0.64 0.05 rg 36 32 523 30 re f");
  ops.push("1 1 1 rg");
  text(46, 43, `Reception: ${branchPhone}   |   support@spiritualhomeo.com   |   ${reqItem.branchName || "Clinic"}`, 9, true);

  const stream = ops.join("\n");
  const objects = [
    "1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj\n",
    "2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj\n",
    "3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R /F2 6 0 R >> >> >> endobj\n",
    `4 0 obj << /Length ${Buffer.byteLength(stream, "utf8")} >> stream\n${stream}\nendstream endobj\n`,
    "5 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> endobj\n",
    "6 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >> endobj\n",
  ];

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
      return NextResponse.json({ success: false, error: "Request ID is required" }, { status: 400 });
    }

    const all = await medicineRequestService.getAllRequests();
    const found = all.find((r) => r.id === id || r.requestId === id);
    if (!found) {
      return NextResponse.json({ success: false, error: "Medical request not found" }, { status: 404 });
    }

    const buffer = buildMedicalRequestPdfBuffer(found);
    const fileName = `MedicalRequest_${found.requestId || found.id}.pdf`;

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
      { success: false, error: err.message || "Failed to generate medical request PDF" },
      { status: 500 }
    );
  }
}
