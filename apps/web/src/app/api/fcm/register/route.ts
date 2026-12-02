import { NextRequest, NextResponse } from "next/server";
import { fcmTokenService } from "@spiritualhomeo/database";
import { isFcmConfigured } from "@/lib/fcm";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const status = isFcmConfigured();
    const tokens = await fcmTokenService.getTokensByFilter({
      roles: ["STAFF", "RECEPTION", "HR", "ADMIN", "TELECALLER", "DOCTOR"],
      includeAllBranchesForRoles: ["HR", "ADMIN", "STAFF", "RECEPTION", "TELECALLER", "DOCTOR"],
    });
    return NextResponse.json({
      success: true,
      fcmConfigured: status.configured,
      projectId: status.projectId || null,
      registeredDeviceCount: tokens.length,
    });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { token, userId, role, branch, name, phone } = body || {};

    if (!token || typeof token !== "string") {
      return NextResponse.json({ success: false, error: "FCM token is required" }, { status: 400 });
    }

    const record = await fcmTokenService.registerToken({
      token,
      userId,
      role: role || "STAFF",
      branch: branch || "",
      name: name || "",
      phone: phone || "",
    });

    return NextResponse.json({ success: true, record });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err.message || "Failed to register FCM token" },
      { status: 500 }
    );
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    const token = body?.token || new URL(req.url).searchParams.get("token") || "";
    if (token) {
      await fcmTokenService.removeToken(token);
    }
    return NextResponse.json({ success: true });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err.message || "Failed to remove FCM token" },
      { status: 500 }
    );
  }
}

