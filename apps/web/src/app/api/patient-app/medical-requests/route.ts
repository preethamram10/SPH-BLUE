import { NextRequest, NextResponse } from "next/server";
import { medicineRequestService } from "@spiritualhomeo/database";
import { verifyPatientAppToken } from "@/lib/patient-auth";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const authHeader = req.headers.get("authorization") || "";
    const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
    const decoded = verifyPatientAppToken(token);

    const phoneParam = req.nextUrl.searchParams.get("phone") || decoded?.phone || "";
    const clean10 = phoneParam.replace(/\D/g, "").slice(-10);

    if (clean10.length !== 10) {
      return NextResponse.json({ success: true, requests: [] });
    }

    const all = await medicineRequestService.getAllRequests();
    const mine = all.filter(
      (r) => String(r.phone || "").replace(/\D/g, "").slice(-10) === clean10
    );

    return NextResponse.json({ success: true, requests: mine });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err.message || "Failed to fetch medical requests" },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const {
      patientName,
      phone,
      branchName,
      appointmentId,
      registrationId,
      deliveryAddress,
      notes,
      medicines,
    } = body;

    const cleanName = String(patientName || "").trim();
    const cleanPhone = String(phone || "").replace(/\D/g, "").slice(-10);
    if (!cleanName) {
      return NextResponse.json({ success: false, error: "Patient name is required." }, { status: 400 });
    }
    if (cleanPhone.length !== 10) {
      return NextResponse.json(
        { success: false, error: "Valid 10-digit mobile number is required." },
        { status: 400 }
      );
    }

    const validMeds = Array.isArray(medicines)
      ? medicines.filter((m: any) => m && m.name && String(m.name).trim().length > 0)
      : [];

    const created = await medicineRequestService.createRequest({
      patientName: cleanName,
      phone: cleanPhone,
      gender: "Mr.",
      branchName: String(branchName || "KPHB Branch").trim(),
      duration: "",
      totalAmount: 0,
      medicines: validMeds,
      deliveryAddress: deliveryAddress ? String(deliveryAddress).trim() : undefined,
      notes: notes ? String(notes).trim() : undefined,
      source: "PATIENT_APP",
      appointmentId: appointmentId ? String(appointmentId) : undefined,
      registrationId: registrationId ? String(registrationId) : undefined,
      status: "pending",
    });

    return NextResponse.json({ success: true, request: created });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err.message || "Failed to submit medical request" },
      { status: 400 }
    );
  }
}
