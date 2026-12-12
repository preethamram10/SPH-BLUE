import { NextRequest, NextResponse } from "next/server";
import { extractClientIp, verifyReceptionGeoOrIp } from "@/lib/receptionGeo";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const {
      phone,
      branchId,
      branchName,
      platform = "STAFF_APP",
      lat,
      lng,
      mocked,
    } = body || {};

    const clientIp = extractClientIp(req);
    const result = await verifyReceptionGeoOrIp({
      phone,
      branchId,
      branchName,
      platform: platform === "WEB" ? "WEB" : "STAFF_APP",
      lat: typeof lat === "number" ? lat : undefined,
      lng: typeof lng === "number" ? lng : undefined,
      mocked: Boolean(mocked),
      clientIp,
    });

    if (!result.allowed) {
      return NextResponse.json(
        { success: false, ...result },
        { status: 403 }
      );
    }

    return NextResponse.json({ success: true, ...result });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || "Failed to verify location" },
      { status: 500 }
    );
  }
}
