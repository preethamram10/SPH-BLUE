import { NextRequest, NextResponse } from "next/server";
import { crmLeadsService, branchService } from "@spiritualhomeo/database";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const source = searchParams.get("source") || "ALL";
    const status = searchParams.get("status") || "ALL";
    const branch = searchParams.get("branch") || "ALL";
    const search = searchParams.get("search") || "";

    const [allLeads, filteredLeads, branches] = await Promise.all([
      crmLeadsService.getLeads(),
      crmLeadsService.getLeads({ source, status, branch, search }),
      branchService.getAllBranches().catch(() => []),
    ]);

    const stats = {
      total: allLeads.length,
      newCount: allLeads.filter((l) => l.status === "NEW").length,
      contactedCount: allLeads.filter((l) => l.status === "CONTACTED").length,
      interestedCount: allLeads.filter((l) => l.status === "INTERESTED").length,
      bookedCount: allLeads.filter((l) => l.status === "BOOKED").length,
      facebookCount: allLeads.filter((l) => l.source === "Facebook").length,
      instagramCount: allLeads.filter((l) => l.source === "Instagram").length,
    };

    return NextResponse.json({
      success: true,
      leads: filteredLeads,
      stats,
      branches: ["All Branches", ...branches.map((b) => b.name).filter(Boolean)],
    });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err.message || "Failed to load CRM leads" },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { name, phone, email, source, branch, condition, notes, pageName } = body;
    if (!name || !phone) {
      return NextResponse.json(
        { success: false, error: "Name and phone are required." },
        { status: 400 }
      );
    }
    const result = await crmLeadsService.upsertLead({
      source: source || "Manual",
      name,
      phone,
      email,
      branch,
      condition,
      notes,
      pageName,
    });
    return NextResponse.json({ success: true, ...result });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err.message || "Failed to create lead" },
      { status: 500 }
    );
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const body = await req.json();
    const { id, status, branch, notes, assignedToId, assignedToName, condition } = body;
    if (!id) {
      return NextResponse.json({ success: false, error: "Lead ID is required." }, { status: 400 });
    }
    const updated = await crmLeadsService.updateLead(id, {
      ...(status !== undefined ? { status } : {}),
      ...(branch !== undefined ? { branch } : {}),
      ...(notes !== undefined ? { notes } : {}),
      ...(assignedToId !== undefined ? { assignedToId } : {}),
      ...(assignedToName !== undefined ? { assignedToName } : {}),
      ...(condition !== undefined ? { condition } : {}),
    });
    if (!updated) {
      return NextResponse.json({ success: false, error: "Lead not found." }, { status: 404 });
    }
    return NextResponse.json({ success: true, lead: updated });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err.message || "Failed to update lead" },
      { status: 500 }
    );
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const id = searchParams.get("id") || "";
    if (!id) {
      return NextResponse.json({ success: false, error: "Lead ID is required." }, { status: 400 });
    }
    const ok = await crmLeadsService.deleteLead(id);
    return NextResponse.json({ success: ok });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err.message || "Failed to delete lead" },
      { status: 500 }
    );
  }
}

