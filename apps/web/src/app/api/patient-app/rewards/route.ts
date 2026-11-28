import { NextRequest, NextResponse } from "next/server";
import { rewardsService } from "@spiritualhomeo/database";
import { verifyPatientAppToken } from "@/lib/patient-auth";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const authHeader = req.headers.get("authorization") || "";
    const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
    const decoded = verifyPatientAppToken(token);

    const phoneParam = req.nextUrl.searchParams.get("phone") || decoded?.phone || "";
    const nameParam = req.nextUrl.searchParams.get("name") || decoded?.name || undefined;
    const regParam = req.nextUrl.searchParams.get("registrationId") || undefined;

    const wallet = await rewardsService.getWalletByPhone(phoneParam, nameParam, regParam);
    return NextResponse.json({ success: true, wallet });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err.message || "Failed to load patient rewards" },
      { status: 500 }
    );
  }
}
