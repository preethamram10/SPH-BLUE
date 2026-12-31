import { NextResponse } from "next/server";
import { staffAttendanceService, staffLeaveService, branchHolidayService } from "@spiritualhomeo/database";
import { uploadAttendancePhotoToS3 } from "@/utils/s3Upload";
import { sendFcmNotification } from "@/lib/fcm";

function parseTime12hToMinutes(tStr?: string): number | null {
  const s = String(tStr || "").trim().toUpperCase();
  const m = s.match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/);
  if (!m) return null;
  let hh = parseInt(m[1], 10);
  const mm = parseInt(m[2], 10);
  if (m[3] === "PM" && hh !== 12) hh += 12;
  if (m[3] === "AM" && hh === 12) hh = 0;
  return hh * 60 + mm;
}

function getCurrentISTMinutes(): number {
  const nowIst = new Date(Date.now() + 5.5 * 60 * 60 * 1000);
  return nowIst.getUTCHours() * 60 + nowIst.getUTCMinutes();
}

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const {
      staffId,
      staffName,
      branch,
      type,
      photo,
      location,
      coords,
      shift,
      leaveId,
      leaveType,
      permissionFromTime,
      permissionToTime,
    } = body;

    if (!staffId || !type || !photo) {
      return NextResponse.json(
        { error: "Staff ID, punch type (in/out), and selfie photo are required." },
        { status: 400 }
      );
    }

    const holidayCheck = await branchHolidayService.isBranchHoliday(
      branch || "KPHB Branch",
      undefined,
      String(staffId)
    );
    if (holidayCheck.isHoliday) {
      return NextResponse.json(
        {
          error: `Today is marked as a Free Holiday (${holidayCheck.reason || "Holiday"}). Punch In/Out is disabled and no pay will be cut.`,
          isBranchHoliday: true,
          holidayReason: holidayCheck.reason,
        },
        { status: 403 }
      );
    }

    const activeLeave = await staffLeaveService.hasApprovedLeaveOnDate(String(staffId));
    if (activeLeave) {
      return NextResponse.json(
        {
          error:
            "You are on approved leave today. Punch In/Out is disabled. Please contact Administration (Admin / HR) to revoke your leave.",
          onApprovedLeave: true,
        },
        { status: 403 }
      );
    }

    const approvedPermissionToday = await staffLeaveService
      .getApprovedPermissionOnDate(String(staffId))
      .catch(() => null);
    const isPunchInReq = String(type || "").toLowerCase().includes("in");
    if (
      isPunchInReq &&
      approvedPermissionToday &&
      approvedPermissionToday.halfDaySlot === "Morning Half" &&
      approvedPermissionToday.permissionToTime
    ) {
      const upToMins = parseTime12hToMinutes(approvedPermissionToday.permissionToTime);
      const nowMins = getCurrentISTMinutes();
      if (upToMins !== null && nowMins < upToMins && !body.confirmEarlyHalfDayLogin) {
        return NextResponse.json(
          {
            requiresEarlyHalfDayConfirm: true,
            leaveUpToTime: approvedPermissionToday.permissionToTime,
            halfDaySlot: approvedPermissionToday.halfDaySlot,
            error: `Your Morning Half leave is up to ${approvedPermissionToday.permissionToTime}. Do you want to login now?`,
          },
          { status: 409 }
        );
      }
    }

    // Upload selfie strictly to AWS S3 using dedicated attendance credentials (no VPS fallback)
    let finalPhotoUrl = photo;
    if (typeof photo === "string" && photo.startsWith("data:image")) {
      try {
        finalPhotoUrl = await uploadAttendancePhotoToS3(photo, staffId, type);
      } catch (s3Err: any) {
        console.error("AWS S3 attendance selfie upload failed:", s3Err);
        return NextResponse.json(
          { error: s3Err?.message || "Failed to upload attendance selfie to AWS S3." },
          { status: 500 }
        );
      }
    }

    let resolvedLocation = String(location || "").trim();
    if (
      (!resolvedLocation || resolvedLocation === "Clinic Location" || resolvedLocation.startsWith("GPS:")) &&
      coords &&
      typeof coords.lat === "number" &&
      typeof coords.lng === "number"
    ) {
      try {
        const geoRes = await fetch(
          `https://nominatim.openstreetmap.org/reverse?format=json&lat=${coords.lat}&lon=${coords.lng}&addressdetails=1`,
          {
            headers: { "User-Agent": "SpiritualHomeopathyWeb/1.0" },
            signal: AbortSignal.timeout(2500),
          }
        );
        if (geoRes.ok) {
          const geoData = await geoRes.json();
          const addr = geoData.address || {};
          const parts = [
            addr.road || addr.neighbourhood || addr.suburb,
            addr.suburb && addr.suburb !== addr.neighbourhood ? addr.suburb : addr.city_district,
            addr.city || addr.town || addr.village,
          ].filter(Boolean);
          const place =
            parts.length > 0
              ? Array.from(new Set(parts)).slice(0, 3).join(", ")
              : geoData.display_name?.split(",").slice(0, 3).join(",").trim();
          if (place) {
            resolvedLocation = `${place} (${coords.lat.toFixed(5)}, ${coords.lng.toFixed(5)})`;
          }
        }
      } catch {}
    }

    const record = await staffAttendanceService.recordPunch({
      staffId,
      staffName: staffName || "Staff Member",
      branch: branch || "KPHB Branch",
      type,
      photo: finalPhotoUrl,
      location: resolvedLocation || "Clinic Location",
      coords,
      shift,
      leaveId: leaveId || approvedPermissionToday?.id,
      leaveType: leaveType || approvedPermissionToday?.leaveType,
      permissionFromTime: permissionFromTime || approvedPermissionToday?.permissionFromTime,
      permissionToTime: permissionToTime || approvedPermissionToday?.permissionToTime,
    });

    const isPunchIn = String(type || "").toUpperCase().includes("IN");
    sendFcmNotification({
      title: isPunchIn ? "Staff Punch-In ✓" : "Staff Punch-Out ✓",
      body: `${staffName || "Staff Member"} (${branch || "Clinic"}) ${isPunchIn ? "punched in" : "punched out"}`,
      roles: ["HR"],
      userIds: [staffId],
      includeAllBranchesForRoles: ["HR"],
      data: { type: "STAFF_ATTENDANCE", staffId: String(staffId), punchType: String(type) },
    }).catch(() => {});

    return NextResponse.json(record);
  } catch (err: any) {
    console.error("Attendance punch error:", err);
    return NextResponse.json(
      { error: err.message || "Failed to record punch" },
      { status: 500 }
    );
  }
}

