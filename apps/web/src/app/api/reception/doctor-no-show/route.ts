import { NextRequest, NextResponse } from "next/server";
import { doctorNoShowService, doctorScheduleService, employeeService } from "@spiritualhomeo/database";
import { sendFcmNotification } from "@/lib/fcm";

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const branch = searchParams.get("branch") || undefined;
    const date = searchParams.get("date") || undefined;

    const noShows = await doctorNoShowService.getAllNoShows(branch, date);

    const isSpecificBranch = branch && branch.toUpperCase() !== "ALL" && branch.toLowerCase() !== "all branches";

    // If branch is provided and specific, fetch doctors configured specifically for this branch
    let doctors: any[] = [];
    if (isSpecificBranch) {
      doctors = await doctorNoShowService.getDoctorsAvailableForBranch(branch);
      // Fallback: If no doctors are mapped yet in master doctor timings, load all doctor employees
      if (doctors.length === 0) {
        const allDocEmployees = await employeeService.getAllEmployees("DOCTOR");
        doctors = allDocEmployees.map((e) => ({
          doctorId: e.id,
          doctorName: e.name,
          phone: e.phone,
          scheduledDays: ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat"],
          scheduleSummary: "All Days (General Timings)",
          days: {},
        }));
      }
    } else {
      const allDocEmployees = await employeeService.getAllEmployees("DOCTOR");
      doctors = allDocEmployees.map((e) => ({
        doctorId: e.id,
        doctorName: e.name,
        phone: e.phone,
        scheduledDays: ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat"],
        scheduleSummary: "All Branches",
        days: {},
      }));
    }

    return NextResponse.json({
      success: true,
      noShows,
      doctors,
    });
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: error.message || "Failed to fetch doctor no-shows" },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const {
      doctorId,
      doctorName,
      branch,
      type,
      startDate,
      endDate,
      halfDayType,
      startTime,
      endTime,
      reason,
    } = body;

    if (!doctorId || !doctorName || !branch || !type || !startDate) {
      return NextResponse.json(
        { success: false, error: "Missing required fields (doctorId, doctorName, branch, type, startDate)" },
        { status: 400 }
      );
    }

    const record = await doctorNoShowService.addNoShow({
      doctorId,
      doctorName,
      branch,
      type,
      startDate,
      endDate: endDate || startDate,
      halfDayType: type === "HALF_DAY" ? halfDayType || "FIRST_HALF" : undefined,
      startTime: type === "SPECIFIC_TIME" ? startTime : undefined,
      endTime: type === "SPECIFIC_TIME" ? endTime : undefined,
      reason: reason || "",
    });

    sendFcmNotification({
      title: "Doctor No-Show Marked",
      body: `Dr. ${doctorName} (${branch}) marked ${type} no-show for ${startDate}`,
      roles: ["RECEPTION", "HR", "ADMIN"],
      branch,
      includeAllBranchesForRoles: ["HR", "ADMIN"],
      data: { type: "DOCTOR_NO_SHOW", doctorId: String(doctorId), branch: String(branch) },
    }).catch(() => {});

    return NextResponse.json({ success: true, record });
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: error.message || "Failed to save doctor no-show record" },
      { status: 500 }
    );
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const id = searchParams.get("id");
    if (!id) {
      return NextResponse.json(
        { success: false, error: "Record ID is required" },
        { status: 400 }
      );
    }

    await doctorNoShowService.deleteNoShow(id);
    return NextResponse.json({ success: true, message: "Doctor no-show removed" });
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: error.message || "Failed to delete doctor no-show" },
      { status: 500 }
    );
  }
}

