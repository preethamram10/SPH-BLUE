import { NextResponse } from "next/server";
import { staffLeaveService } from "@spiritualhomeo/database";
import { sendFcmNotification } from "@/lib/fcm";

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const body = await req.json().catch(() => ({}));
    const reviewedBy = body.reviewedBy || "Admin";
    const revokeReason = body.revokeReason || "Revoked by administration";

    const result = await staffLeaveService.revokeLeave(id, reviewedBy, revokeReason);
    if (!result.success) {
      return NextResponse.json(
        { success: false, error: result.error || "Unable to revoke leave." },
        { status: 400 }
      );
    }

    const targetLeave = result.revokedRecord || result.leave;
    if (targetLeave) {
      sendFcmNotification({
        title: "Leave Revoked ✓",
        body: `Your approved leave (${targetLeave.fromDate} to ${targetLeave.toDate}) has been revoked by ${reviewedBy}. You can now punch in/out.`,
        roles: ["STAFF", "DOCTOR", "RECEPTION", "TELECALLER"],
        userIds: [targetLeave.staffId],
        includeAllBranchesForRoles: [],
        data: {
          type: "STAFF_LEAVE_REVOKED",
          leaveId: String(targetLeave.id || id),
          staffId: String(targetLeave.staffId || ""),
        },
      }).catch(() => {});
    }

    return NextResponse.json({
      success: true,
      leave: result.leave,
      revokedRecord: result.revokedRecord,
    });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err.message || "Failed to revoke leave" },
      { status: 500 }
    );
  }
}
