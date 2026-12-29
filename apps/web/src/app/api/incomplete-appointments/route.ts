import { NextRequest, NextResponse } from "next/server";
import { appointmentService, branchService } from "@spiritualhomeo/database";
import { getSessionFromRequest } from "@/lib/auth";

export const dynamic = "force-dynamic";

const STARTING_STAGE_STATUSES = new Set(["WAITING", "SCHEDULED"]);

function parseApptDateToYMD(raw?: string): string | null {
  const s = String(raw || "").trim();
  if (!s) return null;
  // DD-MM-YYYY or DD/MM/YYYY
  const dmy = s.match(/^(\d{2})[-/](\d{2})[-/](\d{4})$/);
  if (dmy) {
    return `${dmy[3]}-${dmy[2]}-${dmy[1]}`;
  }
  // YYYY-MM-DD
  const ymd = s.match(/^(\d{4})[-/](\d{2})[-/](\d{2})/);
  if (ymd) {
    return `${ymd[1]}-${ymd[2]}-${ymd[3]}`;
  }
  return null;
}

function toYMD(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function resolveDateRange(period: string, fromDate?: string, toDate?: string): { from?: string; to?: string } {
  const now = new Date();
  const p = (period || "this_month").toLowerCase();

  if (p === "all") return {};
  if (p === "today") {
    const t = toYMD(now);
    return { from: t, to: t };
  }
  if (p === "this_month") {
    const start = new Date(now.getFullYear(), now.getMonth(), 1);
    const end = new Date(now.getFullYear(), now.getMonth() + 1, 0);
    return { from: toYMD(start), to: toYMD(end) };
  }
  if (p === "last_2_months") {
    const start = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    const end = new Date(now.getFullYear(), now.getMonth() + 1, 0);
    return { from: toYMD(start), to: toYMD(end) };
  }
  if (p === "last_3_months") {
    const start = new Date(now.getFullYear(), now.getMonth() - 2, 1);
    const end = new Date(now.getFullYear(), now.getMonth() + 1, 0);
    return { from: toYMD(start), to: toYMD(end) };
  }
  if (p === "custom") {
    return {
      from: fromDate && /^\d{4}-\d{2}-\d{2}$/.test(fromDate) ? fromDate : undefined,
      to: toDate && /^\d{4}-\d{2}-\d{2}$/.test(toDate) ? toDate : undefined,
    };
  }
  return {};
}

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const session = getSessionFromRequest(req);
    const sessionRole = session ? String(session.role || "").toUpperCase() : "";
    const role = (
      sessionRole === "ADMIN" || sessionRole === "HR" || sessionRole === "RECEPTION"
        ? sessionRole
        : searchParams.get("role") || "RECEPTION"
    ).toUpperCase();
    const rawBranch = (searchParams.get("branch") || "").trim();
    const period = (searchParams.get("period") || "this_month").trim();
    const fromDateParam = (searchParams.get("fromDate") || "").trim();
    const toDateParam = (searchParams.get("toDate") || "").trim();
    const search = (searchParams.get("search") || "").trim().toLowerCase();
    const exportAll = searchParams.get("exportAll") === "true";

    const page = Math.max(1, parseInt(searchParams.get("page") || "1", 10) || 1);
    const pageSize = Math.min(100, Math.max(1, parseInt(searchParams.get("pageSize") || "25", 10) || 25));

    // Reception is strictly scoped to its own branch
    const isBranchLocked = role === "RECEPTION";
    const effectiveBranch =
      isBranchLocked
        ? rawBranch
        : !rawBranch || rawBranch === "ALL" || rawBranch === "All Branches"
          ? undefined
          : rawBranch;

    if (isBranchLocked && !effectiveBranch) {
      return NextResponse.json(
        { success: false, error: "Branch is required for Reception." },
        { status: 400 }
      );
    }

    const [allAppointments, branchesList] = await Promise.all([
      appointmentService.getAppointments(effectiveBranch),
      branchService.getAllBranches().catch(() => []),
    ]);

    const { from, to } = resolveDateRange(period, fromDateParam, toDateParam);
    const todayIST = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Kolkata",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(new Date());

    const filtered = (allAppointments || []).filter((a: any) => {
      if (a.isDeleted || a.isHistorical) return false;
      const st = String(a.status || "").toUpperCase();
      if (!STARTING_STAGE_STATUSES.has(st)) return false;

      if (effectiveBranch) {
        const b = String(a.branch || "").trim().toLowerCase();
        if (b !== effectiveBranch.toLowerCase()) return false;
      }

      const ymd = parseApptDateToYMD(a.appointmentDate) || parseApptDateToYMD(a.createdAt);
      // Exclude future upcoming appointments (and exclude today's active appointments unless "today" filter is explicitly selected)
      if (!ymd || ymd > todayIST) return false;
      if (period.toLowerCase() !== "today" && ymd === todayIST) return false;

      if (from || to) {
        if (from && ymd < from) return false;
        if (to && ymd > to) return false;
      }

      if (search) {
        const haystack = [
          a.patientName,
          a.phone,
          a.registrationId,
          a.token,
          a.doctorName,
          a.branch,
          a.diseases,
        ]
          .filter(Boolean)
          .join(" ")
          .toLowerCase();
        if (!haystack.includes(search)) return false;
      }

      return true;
    });

    // Sort newest appointmentDate first, then createdAt descending
    filtered.sort((a: any, b: any) => {
      const da = parseApptDateToYMD(a.appointmentDate) || "";
      const db = parseApptDateToYMD(b.appointmentDate) || "";
      if (db !== da) return db.localeCompare(da);
      return String(b.createdAt || "").localeCompare(String(a.createdAt || ""));
    });

    const totalCount = filtered.length;
    const totalPages = Math.max(1, Math.ceil(totalCount / pageSize));
    const safePage = Math.min(page, totalPages);
    const items = exportAll
      ? filtered
      : filtered.slice((safePage - 1) * pageSize, safePage * pageSize);

    const branchNames = Array.isArray(branchesList)
      ? branchesList.map((b: any) => b.name).filter(Boolean)
      : [];

    return NextResponse.json({
      success: true,
      appointments: items,
      totalCount,
      page: safePage,
      pageSize,
      totalPages,
      appliedRange: { from: from || null, to: to || null },
      branches: branchNames,
    });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err.message || "Failed to load incomplete appointments" },
      { status: 500 }
    );
  }
}
