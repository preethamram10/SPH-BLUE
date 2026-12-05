import { NextRequest, NextResponse } from "next/server";
import { notificationService } from "@spiritualhomeo/database";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const role = searchParams.get("role") || "";
    const branch = searchParams.get("branch") || "";
    const userId = searchParams.get("userId") || "";
    const readerKey = searchParams.get("readerKey") || userId || role || "STAFF";

    const result = await notificationService.getLatestNotifications({
      role,
      branch,
      userId,
      readerKey,
      limit: 10,
    });

    return NextResponse.json({
      success: true,
      notifications: result.notifications,
      unreadCount: result.unreadCount,
    });
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: error.message || "Failed to load notifications" },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { action, id, readerKey, role, branch, userId } = body || {};
    const key = readerKey || userId || role || "STAFF";

    if (action === "mark_read" && id) {
      await notificationService.markAsRead(String(id), String(key));
    } else if (action === "mark_all_read") {
      await notificationService.markAllAsRead(String(key), { role, branch, userId });
    } else {
      return NextResponse.json({ success: false, error: "Invalid action" }, { status: 400 });
    }

    const result = await notificationService.getLatestNotifications({
      role,
      branch,
      userId,
      readerKey: String(key),
      limit: 10,
    });

    return NextResponse.json({
      success: true,
      notifications: result.notifications,
      unreadCount: result.unreadCount,
    });
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: error.message || "Failed to update notifications" },
      { status: 500 }
    );
  }
}
