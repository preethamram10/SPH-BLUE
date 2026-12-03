import { NextResponse } from "next/server";
import { appointmentService, normalizeDateStr } from "@spiritualhomeo/database";
import { sendFcmNotification } from "@/lib/fcm";

export const dynamic = "force-dynamic";

declare global {
  // eslint-disable-next-line no-var
  var __sphFollowUpReminderSent: Set<string> | undefined;
}

export async function GET() {
  try {
    if (!global.__sphFollowUpReminderSent) {
      global.__sphFollowUpReminderSent = new Set<string>();
    }

    // Compute target date = 3 days from today in IST (YYYY-MM-DD)
    const nowIst = new Date(Date.now() + 5.5 * 60 * 60 * 1000);
    const targetIst = new Date(nowIst.getTime() + 3 * 24 * 60 * 60 * 1000);
    const targetYMD = targetIst.toISOString().slice(0, 10);

    const allAppts = await appointmentService.getAppointments(undefined, undefined, undefined, false, false);
    let sentCount = 0;

    for (const appt of allAppts) {
      if (appt.isDeleted || !appt.followUpDate || !appt.phone) continue;
      if ((appt as any).isFollowUpBooked || (appt as any).followUpBookedAppointmentId) continue;

      const fuYMD = normalizeDateStr(appt.followUpDate);
      if (fuYMD !== targetYMD) continue;

      const dedupKey = `${appt.id}:${targetYMD}`;
      if (global.__sphFollowUpReminderSent.has(dedupKey)) continue;

      const res = await sendFcmNotification({
        title: "Follow-Up Reminder (In 3 Days)",
        body: `Hi ${appt.patientName || "Patient"}, your follow-up visit is due on ${appt.followUpDate}. Book your slot in the Spiritual Homeopathy app!`,
        roles: ["PATIENT"],
        phones: [appt.phone],
        includeAllBranchesForRoles: [],
        data: { type: "FOLLOW_UP_REMINDER", appointmentId: String(appt.id || "") },
      });

      if (res.sent > 0) {
        global.__sphFollowUpReminderSent.add(dedupKey);
        sentCount += res.sent;
      }
    }

    return NextResponse.json({
      success: true,
      targetFollowUpDate: targetYMD,
      remindersSent: sentCount,
    });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err.message || "Failed to process follow-up reminders" },
      { status: 500 }
    );
  }
}
