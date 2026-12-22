import { NextRequest, NextResponse } from "next/server";
import { patientService } from "@spiritualhomeo/database";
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
      return NextResponse.json({ success: true, profiles: [] });
    }

    const profiles = await patientService.getProfilesByPhone(clean10);

    return NextResponse.json({
      success: true,
      profiles: profiles.map((p) => {
        const srcInfo = patientService.resolveNextAppointmentSourceForProfile(p.regId, p);
        return {
          id: p.id,
          registrationId: p.regId,
          patientName: p.name,
          phone: p.phone,
          branch: p.branch,
          diseases: p.diseases || "",
          appointmentCount: p.appointmentCount || 0,
          lastVisit: p.lastVisit,
          marketingSource: srcInfo.nextAppointmentSource || p.marketingSource || "",
          preserveOriginalSource: srcInfo.preserveOriginalSource,
          isFirstConsultation: srcInfo.preserveOriginalSource,
        };
      }),
    });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err.message || "Failed to fetch patient profiles" },
      { status: 500 }
    );
  }
}
