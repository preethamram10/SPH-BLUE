import { NextRequest, NextResponse } from "next/server";
import { rewardsService } from "@spiritualhomeo/database";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const overview = await rewardsService.getAdminOverview();
    return NextResponse.json({ success: true, ...overview });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err.message || "Failed to load rewards overview" },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const points = Number(body.pointsPerAppointment);
    if (isNaN(points) || points < 0) {
      return NextResponse.json(
        { success: false, error: "Please enter a valid non-negative points value." },
        { status: 400 }
      );
    }
    const updated = await rewardsService.setPointsPerAppointment(points);
    return NextResponse.json({ success: true, ...updated });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err.message || "Failed to update reward settings" },
      { status: 500 }
    );
  }
}
