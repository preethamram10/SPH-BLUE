import { NextRequest, NextResponse } from "next/server";
import { verifyOtpForPhone } from "@/lib/otpStore";
import { extractClientIp, verifyReceptionGeoOrIp } from "@/lib/receptionGeo";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const phone = String(body?.phone || "").trim();
    const otp = String(body?.otp || "").trim();
    const role = String(body?.role || "").toUpperCase();
    const platform = body?.platform === "STAFF_APP" ? "STAFF_APP" : "WEB";

    if (role === "RECEPTION") {
      const clientIp = extractClientIp(req);
      const geoResult = await verifyReceptionGeoOrIp({
        phone,
        branchId: body?.branchId,
        branchName: body?.branchName,
        platform,
        lat: typeof body?.lat === "number" ? body.lat : undefined,
        lng: typeof body?.lng === "number" ? body.lng : undefined,
        mocked: Boolean(body?.mocked),
        clientIp,
      });
      if (!geoResult.allowed) {
        return NextResponse.json(
          {
            success: false,
            code: geoResult.code,
            error: geoResult.error || "Location or Wi-Fi not authorized for Reception login.",
          },
          { status: 403 }
        );
      }
    }

    const result = verifyOtpForPhone(phone, otp);
    if (!result.valid) {
      return NextResponse.json(
        { success: false, error: result.error || "Invalid or expired OTP." },
        { status: 400 }
      );
    }

    return NextResponse.json({
      success: true,
      message: "OTP verified successfully.",
    });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || "Failed to verify OTP" },
      { status: 500 }
    );
  }
}
