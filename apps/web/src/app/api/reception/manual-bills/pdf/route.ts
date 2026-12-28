import { NextRequest, NextResponse } from "next/server";
import fs from "fs";
import path from "path";
import { buildInvoicePDFBlob } from "@/utils/generateInvoicePDF";

export const dynamic = "force-dynamic";

function findStorePath(): string | null {
  const cwd = process.cwd();
  const candidates = [
    path.join(cwd, "apps", "web", ".cache", "manual_bills_store.json"),
    path.join(cwd, ".cache", "manual_bills_store.json"),
  ];
  for (const p of candidates) {
    if (fs.existsSync(p)) return p;
  }
  return null;
}

export async function GET(req: NextRequest) {
  try {
    const id = req.nextUrl.searchParams.get("id")?.trim();
    const download = req.nextUrl.searchParams.get("download") === "1";
    if (!id) {
      return NextResponse.json({ success: false, error: "Bill ID is required" }, { status: 400 });
    }

    const storePath = findStorePath();
    if (!storePath) {
      return NextResponse.json({ success: false, error: "Manual bill not found" }, { status: 404 });
    }

    const list = JSON.parse(fs.readFileSync(storePath, "utf8"));
    const bill = Array.isArray(list) ? list.find((r: any) => r.id === id || r.invoiceId === id) : null;
    if (!bill) {
      return NextResponse.json({ success: false, error: "Manual bill not found" }, { status: 404 });
    }

    const pdfBlob = buildInvoicePDFBlob({
      invoiceId: bill.invoiceId,
      patientName: bill.registrationId
        ? `${bill.patientName} (${bill.registrationId})`
        : bill.patientName,
      phone: bill.phone,
      doctorName: bill.doctorName,
      branch: bill.branch,
      appointmentDate: bill.appointmentDate,
      timeSlot: bill.timeSlot,
      totalPaid: bill.totalAmount,
      totalAmountDue: bill.totalAmount,
      paymentMode: bill.paymentMethod,
      paymentMethod: bill.paymentMethod,
      consultationFee: bill.consultationFee,
      medicineFee: bill.medicineFee,
      medicineDuration: bill.medicineDuration,
      medicinesList: bill.medicinesList,
      discount: bill.discount || 0,
      paidAt: bill.createdAt,
    });

    const buffer = Buffer.from(await pdfBlob.arrayBuffer());
    const fileName = `Invoice_${bill.invoiceId || bill.id}.pdf`;

    return new NextResponse(buffer, {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `${download ? "attachment" : "inline"}; filename="${fileName}"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err.message || "Failed to generate invoice PDF" },
      { status: 500 }
    );
  }
}
