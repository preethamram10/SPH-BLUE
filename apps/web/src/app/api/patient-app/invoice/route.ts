import { NextRequest, NextResponse } from "next/server";
import { appointmentService } from "@spiritualhomeo/database";
import { buildInvoicePDFBlob } from "@/utils/generateInvoicePDF";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const id = req.nextUrl.searchParams.get("id")?.trim();
    const download = req.nextUrl.searchParams.get("download") === "1";
    if (!id) {
      return NextResponse.json({ success: false, error: "Appointment ID is required" }, { status: 400 });
    }

    const appt = await appointmentService.getAppointmentById(id);
    if (!appt) {
      return NextResponse.json({ success: false, error: "Appointment not found" }, { status: 404 });
    }

    const pdfBlob = buildInvoicePDFBlob(appt as any);
    const buffer = Buffer.from(await pdfBlob.arrayBuffer());
    const fileName = `Invoice_${(appt as any).invoiceId || appt.token || appt.id}.pdf`;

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
