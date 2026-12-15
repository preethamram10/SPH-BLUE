import { NextRequest, NextResponse } from "next/server";
import { telecallerCallLogService } from "@spiritualhomeo/database";

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const search = searchParams.get("search") || undefined;
    const branch = searchParams.get("branch") || undefined;
    const outcome = searchParams.get("outcome") || undefined;
    const telecallerId = searchParams.get("telecallerId") || undefined;
    const pageParam = searchParams.get("page");
    const limitParam = searchParams.get("limit");

    const allLogs = await telecallerCallLogService.getAllLogs({
      search,
      branch,
      outcome,
      telecallerId,
    });
    const stats = await telecallerCallLogService.getStats();

    if (pageParam || limitParam) {
      const limit = Math.min(100, Math.max(1, parseInt(limitParam || "26", 10) || 26));
      const total = allLogs.length;
      const totalPages = Math.max(1, Math.ceil(total / limit));
      const page = Math.min(totalPages, Math.max(1, parseInt(pageParam || "1", 10) || 1));
      const start = (page - 1) * limit;
      return NextResponse.json({
        success: true,
        logs: allLogs.slice(start, start + limit),
        total,
        page,
        limit,
        totalPages,
        stats,
      });
    }

    return NextResponse.json({
      success: true,
      logs: allLogs,
      total: allLogs.length,
      stats,
    });
  } catch (error: any) {
    console.error("GET telecaller call logs error:", error);
    return NextResponse.json(
      { success: false, error: error.message || "Failed to fetch call logs" },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const {
      patientName,
      phone,
      branch,
      dateTime,
      callOutcome,
      followUpDate,
      followUpTime,
      notes,
      agentName,
      telecallerId,
    } = body;

    if (!patientName || !phone) {
      return NextResponse.json(
        { success: false, error: "Patient Name and Mobile Number are required." },
        { status: 400 }
      );
    }

    const cleanPhone = String(phone).replace(/\D/g, "");
    if (cleanPhone.length < 10) {
      return NextResponse.json(
        { success: false, error: "Please enter a valid 10-digit mobile number." },
        { status: 400 }
      );
    }

    const created = await telecallerCallLogService.createLog({
      patientName: String(patientName).trim(),
      phone: cleanPhone,
      branch: branch || "KPHB Branch",
      dateTime: dateTime || new Date().toLocaleString("en-IN", { dateStyle: "short", timeStyle: "short" }),
      callOutcome: callOutcome || "Interested",
      followUpDate: followUpDate ? String(followUpDate).trim() : undefined,
      followUpTime: followUpTime ? String(followUpTime).trim() : undefined,
      notes: notes ? String(notes).trim() : "No conversation notes logged.",
      agentName: agentName ? String(agentName).trim() : "Telecaller Desk",
      telecallerId: telecallerId || "TC01",
    });

    return NextResponse.json({
      success: true,
      message: "Call update logged successfully",
      log: created,
    });
  } catch (error: any) {
    console.error("POST telecaller call log error:", error);
    return NextResponse.json(
      { success: false, error: error.message || "Failed to save call log" },
      { status: 500 }
    );
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const body = await req.json();
    const { id, callOutcome, followUpDate, followUpTime, notes, updatedBy } = body;

    if (!id || !callOutcome) {
      return NextResponse.json(
        { success: false, error: "Call log ID and Call Outcome are required." },
        { status: 400 }
      );
    }

    const updated = await telecallerCallLogService.updateLog(String(id), {
      callOutcome: String(callOutcome).trim(),
      followUpDate: followUpDate !== undefined ? String(followUpDate).trim() : undefined,
      followUpTime: followUpTime !== undefined ? String(followUpTime).trim() : undefined,
      notes: notes !== undefined ? String(notes).trim() : undefined,
      updatedBy: updatedBy ? String(updatedBy).trim() : undefined,
    });

    if (!updated) {
      return NextResponse.json(
        { success: false, error: "Call log not found." },
        { status: 404 }
      );
    }

    const stats = await telecallerCallLogService.getStats();
    return NextResponse.json({
      success: true,
      message: "Call update saved successfully",
      log: updated,
      stats,
    });
  } catch (error: any) {
    console.error("PATCH telecaller call log error:", error);
    return NextResponse.json(
      { success: false, error: error.message || "Failed to update call log" },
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
        { success: false, error: "Call log ID is required for deletion." },
        { status: 400 }
      );
    }
    const success = await telecallerCallLogService.deleteLog(id);
    const stats = await telecallerCallLogService.getStats();
    return NextResponse.json({
      success,
      message: success ? "Call log deleted successfully" : "Call log not found",
      stats,
    });
  } catch (error: any) {
    console.error("DELETE telecaller call log error:", error);
    return NextResponse.json(
      { success: false, error: error.message || "Failed to delete call log" },
      { status: 500 }
    );
  }
}

