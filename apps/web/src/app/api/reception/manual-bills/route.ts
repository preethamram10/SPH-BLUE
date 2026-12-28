import { NextRequest, NextResponse } from "next/server";
import fs from "fs";
import path from "path";
import { matchBranch } from "@spiritualhomeo/database";

export const dynamic = "force-dynamic";

export interface ManualBillRecord {
  id: string;
  invoiceId: string;
  patientName: string;
  registrationId: string;
  phone: string;
  branch: string;
  doctorName: string;
  appointmentDate: string;
  timeSlot: string;
  billType: "consultation" | "medicine" | "consult_and_med" | "acute" | "package";
  consultationFee: number;
  medicineFee: number;
  dietPlanFee?: number;
  discount?: number;
  medicineDuration: string;
  medicinesList: Array<{ id: string; name: string; type: string; timing: string; amount: number }>;
  totalAmount: number;
  paymentMethod: string;
  createdBy: string;
  createdAt: string;
}

const NINETY_DAYS_MS = 90 * 24 * 60 * 60 * 1000;

function getStorePath(): string {
  const cwd = process.cwd();
  const candidates = [
    path.join(cwd, "apps", "web", ".cache"),
    path.join(cwd, ".cache"),
  ];
  for (const dir of candidates) {
    if (fs.existsSync(dir)) {
      return path.join(dir, "manual_bills_store.json");
    }
  }
  const fallbackDir = path.join(cwd, ".cache");
  fs.mkdirSync(fallbackDir, { recursive: true });
  return path.join(fallbackDir, "manual_bills_store.json");
}

function readAndPruneStore(): ManualBillRecord[] {
  const filePath = getStorePath();
  let list: ManualBillRecord[] = [];
  if (fs.existsSync(filePath)) {
    try {
      const raw = fs.readFileSync(filePath, "utf8");
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) list = parsed;
    } catch {
      list = [];
    }
  }
  const cutoff = Date.now() - NINETY_DAYS_MS;
  const pruned = list.filter((item) => {
    const ts = new Date(item.createdAt || "").getTime();
    return !isNaN(ts) && ts >= cutoff;
  });
  if (pruned.length !== list.length) {
    try {
      fs.writeFileSync(filePath, JSON.stringify(pruned, null, 2), "utf8");
    } catch {}
  }
  return pruned;
}

function writeStore(list: ManualBillRecord[]): void {
  const filePath = getStorePath();
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, JSON.stringify(list, null, 2), "utf8");
}

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const branch = (searchParams.get("branch") || "").trim();

    let records = readAndPruneStore();
    if (branch && branch.toUpperCase() !== "ALL" && branch !== "All Branches") {
      records = records.filter((r) => matchBranch(r.branch, branch));
    }

    records.sort((a, b) => String(b.createdAt || "").localeCompare(String(a.createdAt || "")));

    return NextResponse.json({
      success: true,
      records,
    });
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: error.message || "Failed to load manual bills" },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const patientName = String(body.patientName || "").trim();
    const phone = String(body.phone || "").replace(/\D/g, "").slice(-10);

    if (!patientName || !phone) {
      return NextResponse.json(
        { success: false, error: "Patient name and mobile number are required." },
        { status: 400 }
      );
    }

    const now = new Date();
    const record: ManualBillRecord = {
      id: `MB-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      invoiceId: String(body.invoiceId || `INV-M-${Date.now().toString().slice(-6)}`),
      patientName,
      registrationId: String(body.registrationId || "").trim(),
      phone,
      branch: String(body.branch || "Clinic Branch").trim(),
      doctorName: String(body.doctorName || "Consultant Doctor").trim(),
      appointmentDate: String(body.appointmentDate || "").trim(),
      timeSlot: String(body.timeSlot || "").trim(),
      billType: body.billType || "consult_and_med",
      consultationFee: Number(body.consultationFee) || 0,
      medicineFee: Number(body.medicineFee) || 0,
      dietPlanFee: Number(body.dietPlanFee) || 0,
      discount: Number(body.discount) || 0,
      medicineDuration: String(body.medicineDuration || "").trim(),
      medicinesList: Array.isArray(body.medicinesList) ? body.medicinesList : [],
      totalAmount: Number(body.totalAmount) || 0,
      paymentMethod: String(body.paymentMethod || "CASH").trim(),
      createdBy: String(body.createdBy || "Reception").trim(),
      createdAt: now.toISOString(),
    };

    const existing = readAndPruneStore();
    const next = [record, ...existing];
    writeStore(next);

    return NextResponse.json({
      success: true,
      record,
    });
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: error.message || "Failed to save manual bill" },
      { status: 500 }
    );
  }
}
