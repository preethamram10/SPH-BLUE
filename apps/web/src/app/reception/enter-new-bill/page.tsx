"use client";

import React, { useState, useEffect, useCallback } from "react";
import ReceptionSidebar from "@/components/reception/ReceptionSidebar";
import {
  Receipt,
  Phone,
  Calendar,
  Clock,
  Stethoscope,
  Plus,
  Trash2,
  Printer,
  Share2,
  X,
  UserCheck,
  Loader2,
  FileText,
  CheckCircle2,
  CreditCard,
  Pill,
} from "lucide-react";

interface ProfileMatch {
  id?: string;
  regId: string;
  name: string;
  phone: string;
  branch?: string;
}

interface MedicineRow {
  id: string;
  name: string;
  type: string;
  timing: string;
  amount: number;
}

interface ManualBillRecord {
  id: string;
  invoiceId: string;
  patientName: string;
  registrationId: string;
  phone: string;
  branch: string;
  doctorName: string;
  appointmentDate: string;
  timeSlot: string;
  billType: "consultation" | "medicine" | "consult_and_med" | "acute";
  consultationFee: number;
  medicineFee: number;
  discount?: number;
  medicineDuration: string;
  medicinesList: MedicineRow[];
  totalAmount: number;
  paymentMethod: string;
  createdBy: string;
  createdAt: string;
}

const DURATION_OPTIONS = ["1 Month", "2 Months", "3 Months", "4 Months", "6 Months"];
const PAYMENT_MODES = ["Cash", "Counter UPI", "UPI / QR Code", "Card", "Split", "Free", "Acute"];
const MEDICINE_TYPE_OPTIONS = [
  "Pills",
  "Drops",
  "Dilution",
  "Reserve",
  "Syrup",
  "Powder",
  "Tablet",
  "Ointment",
  "Oil",
  "Kit",
  "Other",
];
const TIMING_OPTIONS = [
  "M - N - N",
  "M - A - N",
  "M - N",
  "1 - 0 - 1",
  "1 - 1 - 1",
  "Reserve",
  "M only",
  "N only",
  "SOS",
  "M - A",
  "A - N",
];

function formatDDMMYYYY(ymd: string): string {
  const s = String(ymd || "").trim().split("T")[0];
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return m ? `${m[3]}-${m[2]}-${m[1]}` : s;
}

function AnalogClockPickerModal({
  isOpen,
  initialTime,
  onClose,
  onSelect,
}: {
  isOpen: boolean;
  initialTime: string;
  onClose: () => void;
  onSelect: (formatted: string) => void;
}) {
  const [mode, setMode] = useState<"hour" | "minute">("hour");
  const [hour, setHour] = useState<number>(10);
  const [minute, setMinute] = useState<number>(0);
  const [ampm, setAmpm] = useState<"AM" | "PM">("AM");

  useEffect(() => {
    if (!isOpen) return;
    setMode("hour");
    const m = initialTime.match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/i);
    if (m) {
      setHour(Math.min(12, Math.max(1, parseInt(m[1], 10) || 10)));
      setMinute(Math.min(59, Math.max(0, parseInt(m[2], 10) || 0)));
      setAmpm(m[3].toUpperCase() === "PM" ? "PM" : "AM");
    }
  }, [isOpen, initialTime]);

  if (!isOpen) return null;

  const hours = [12, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];
  const minutes = [0, 5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55];
  const dialValues = mode === "hour" ? hours : minutes;
  const activeVal = mode === "hour" ? hour : minute;
  const angleDeg = mode === "hour" ? (hour % 12) * 30 : minute * 6;
  const formatted = `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")} ${ampm}`;

  return (
    <div className="fixed inset-0 z-[60] bg-slate-900/50 flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl shadow-xl border border-slate-200 w-full max-w-xs p-5 space-y-4">
        <div className="flex items-center justify-between">
          <span className="text-xs font-extrabold uppercase tracking-wider text-slate-500">
            Select Appointment Time
          </span>
          <button type="button" onClick={onClose} className="text-slate-400 hover:text-slate-700 cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex items-center justify-center gap-2 bg-sky-50 border border-sky-200 rounded-xl py-2.5 px-3">
          <button
            type="button"
            onClick={() => setMode("hour")}
            className={`text-2xl font-black px-2 py-0.5 rounded-lg cursor-pointer ${
              mode === "hour" ? "bg-[#0284c7] text-white" : "text-slate-800"
            }`}
          >
            {String(hour).padStart(2, "0")}
          </button>
          <span className="text-2xl font-black text-slate-500">:</span>
          <button
            type="button"
            onClick={() => setMode("minute")}
            className={`text-2xl font-black px-2 py-0.5 rounded-lg cursor-pointer ${
              mode === "minute" ? "bg-[#0284c7] text-white" : "text-slate-800"
            }`}
          >
            {String(minute).padStart(2, "0")}
          </button>
          <div className="flex flex-col gap-1 ml-2">
            {(["AM", "PM"] as const).map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => setAmpm(p)}
                className={`px-2 py-0.5 rounded text-[10px] font-black cursor-pointer ${
                  ampm === p ? "bg-[#0284c7] text-white" : "bg-white text-slate-600 border border-slate-200"
                }`}
              >
                {p}
              </button>
            ))}
          </div>
        </div>

        <div className="relative w-56 h-56 mx-auto rounded-full bg-slate-100 border border-slate-200 flex items-center justify-center">
          <div
            className="absolute bottom-1/2 left-1/2 w-0.5 h-20 bg-[#0284c7] origin-bottom transition-transform duration-150"
            style={{ transform: `translateX(-50%) rotate(${angleDeg}deg)` }}
          />
          <div className="w-2.5 h-2.5 rounded-full bg-[#0284c7] z-10" />

          {dialValues.map((val, idx) => {
            const rad = ((idx * 30 - 90) * Math.PI) / 180;
            const r = 86;
            const x = 112 + r * Math.cos(rad);
            const y = 112 + r * Math.sin(rad);
            const isSelected = activeVal === val;
            return (
              <button
                key={val}
                type="button"
                onClick={() => {
                  if (mode === "hour") {
                    setHour(val);
                    setMode("minute");
                  } else {
                    setMinute(val);
                  }
                }}
                style={{ left: `${x - 16}px`, top: `${y - 16}px` }}
                className={`absolute w-8 h-8 rounded-full text-xs font-extrabold flex items-center justify-center transition-colors cursor-pointer ${
                  isSelected
                    ? "bg-[#0284c7] text-white shadow"
                    : "text-slate-700 hover:bg-sky-100"
                }`}
              >
                {mode === "minute" ? String(val).padStart(2, "0") : val}
              </button>
            );
          })}
        </div>

        <div className="flex items-center justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={onClose}
            className="px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-bold text-slate-600 cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => {
              onSelect(formatted);
              onClose();
            }}
            className="px-4 py-1.5 rounded-lg bg-[#0284c7] text-white text-xs font-bold cursor-pointer"
          >
            Set {formatted}
          </button>
        </div>
      </div>
    </div>
  );
}

export default function ReceptionEnterNewBillPage() {
  const [branchName, setBranchName] = useState("Clinic Branch");
  const [createdBy, setCreatedBy] = useState("Reception");
  const [doctors, setDoctors] = useState<string[]>([]);

  // Modal visibility (Default screen shows Created Bills list directly!)
  const [createModalOpen, setCreateModalOpen] = useState(false);

  // Form fields
  const [phone, setPhone] = useState("");
  const [patientName, setPatientName] = useState("");
  const [registrationId, setRegistrationId] = useState("");
  const [appointmentDate, setAppointmentDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [timeSlot, setTimeSlot] = useState("10:00 AM");
  const [doctorName, setDoctorName] = useState("");
  const [billType, setBillType] = useState<"consultation" | "medicine" | "consult_and_med">("consult_and_med");
  const [combinedFee, setCombinedFee] = useState<string>("");
  const [consultationFee, setConsultationFee] = useState<string>("");
  const [medicineFee, setMedicineFee] = useState<string>("");
  const [showMedicineDetails, setShowMedicineDetails] = useState<boolean>(false);
  const [discount, setDiscount] = useState<string>("");
  const [medicineDuration, setMedicineDuration] = useState<string>("");
  const [medicinesList, setMedicinesList] = useState<MedicineRow[]>([]);
  const [paymentMethod, setPaymentMethod] = useState<string>("Cash");

  // Modals & Lookup
  const [profilePopupOpen, setProfilePopupOpen] = useState(false);
  const [matchingProfiles, setMatchingProfiles] = useState<ProfileMatch[]>([]);
  const [lookingUpPhone, setLookingUpPhone] = useState(false);
  const [clockOpen, setClockOpen] = useState(false);
  const [activeInvoice, setActiveInvoice] = useState<ManualBillRecord | null>(null);
  const [saving, setSaving] = useState(false);

  // 3-Month Created Bills List
  const [historyRecords, setHistoryRecords] = useState<ManualBillRecord[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(true);

  const loadHistory = useCallback(async (branch: string) => {
    setLoadingHistory(true);
    try {
      const qs = branch && branch !== "Clinic Branch" ? `?branch=${encodeURIComponent(branch)}` : "";
      const res = await fetch(`/api/reception/manual-bills${qs}`);
      const data = await res.json();
      if (data?.success && Array.isArray(data.records)) {
        setHistoryRecords(data.records);
      }
    } catch {}
    finally {
      setLoadingHistory(false);
    }
  }, []);

  useEffect(() => {
    const savedBranch =
      localStorage.getItem("branch_name") ||
      localStorage.getItem("user_branch") ||
      "Clinic Branch";
    const savedUser = localStorage.getItem("user_name") || "Reception";
    setBranchName(savedBranch);
    setCreatedBy(savedUser);
    loadHistory(savedBranch);

    fetch("/api/admin/employees?category=DOCTOR")
      .then((r) => r.json())
      .then((data) => {
        const list = Array.isArray(data) ? data : data?.employees || [];
        const names = list
          .filter((e: any) => !e.isDeleted && e.name)
          .map((e: any) => String(e.name).trim());
        setDoctors(names);
      })
      .catch(() => {});
  }, [loadHistory]);

  const resetForm = () => {
    setPhone("");
    setPatientName("");
    setRegistrationId("");
    setAppointmentDate(new Date().toISOString().slice(0, 10));
    setTimeSlot("10:00 AM");
    setDoctorName("");
    setBillType("consult_and_med");
    setCombinedFee("");
    setConsultationFee("");
    setMedicineFee("");
    setShowMedicineDetails(false);
    setDiscount("");
    setMedicineDuration("");
    setMedicinesList([]);
    setPaymentMethod("Cash");
  };

  const handleLookupPhone = async (digits: string) => {
    const clean = digits.replace(/\D/g, "").slice(-10);
    if (clean.length !== 10) return;
    setLookingUpPhone(true);
    try {
      const res = await fetch(`/api/reception/patients/by-phone?phone=${encodeURIComponent(clean)}`);
      const data = await res.json();
      const list: ProfileMatch[] = Array.isArray(data?.profiles)
        ? data.profiles
        : Array.isArray(data?.patients)
        ? data.patients
        : [];
      if (list.length > 0) {
        setMatchingProfiles(list);
        setProfilePopupOpen(true);
      }
    } catch {}
    finally {
      setLookingUpPhone(false);
    }
  };

  const handleAddMedicineRow = () => {
    setShowMedicineDetails(true);
    setMedicinesList((prev) => [
      ...prev,
      { id: `med-${Date.now()}-${prev.length}`, name: "", type: "Pills", timing: "M - N - N", amount: 0 },
    ]);
  };

  const handleUpdateMedicine = (id: string, field: keyof MedicineRow, value: any) => {
    setMedicinesList((prev) => {
      const next = prev.map((m) => (m.id === id ? { ...m, [field]: value } : m));
      if (field === "amount") {
        const sum = next.reduce((acc, item) => acc + (Number(item.amount) || 0), 0);
        if (sum > 0) {
          if (billType === "consult_and_med") setCombinedFee(String(sum));
          else setMedicineFee(String(sum));
        }
      }
      return next;
    });
  };

  const handleRemoveMedicine = (id: string) => {
    setMedicinesList((prev) => {
      const next = prev.filter((m) => m.id !== id);
      const sum = next.reduce((acc, item) => acc + (Number(item.amount) || 0), 0);
      if (sum > 0) {
        if (billType === "consult_and_med") setCombinedFee(String(sum));
        else setMedicineFee(String(sum));
      }
      return next;
    });
  };

  const cFee = billType === "consultation" ? Number(consultationFee) || 0 : 0;
  const mFee =
    billType === "consult_and_med"
      ? Number(combinedFee) || 0
      : billType === "medicine"
      ? Number(medicineFee) || 0
      : 0;
  const disc = Number(discount) || 0;
  const totalAmount = Math.max(0, cFee + mFee - disc);

  const handleGenerateInvoice = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanPhone = phone.replace(/\D/g, "").slice(-10);
    if (cleanPhone.length !== 10 || !patientName.trim() || !doctorName.trim()) {
      alert("Please enter a valid 10-digit mobile number, patient name, and select a doctor.");
      return;
    }

    setSaving(true);
    try {
      const payload = {
        invoiceId: `INV-M-${Date.now().toString().slice(-6)}`,
        patientName: patientName.trim(),
        registrationId: registrationId.trim(),
        phone: cleanPhone,
        branch: branchName,
        doctorName: doctorName || "Consultant Doctor",
        appointmentDate: formatDDMMYYYY(appointmentDate),
        timeSlot,
        billType,
        consultationFee: cFee,
        medicineFee: mFee,
        discount: disc,
        medicineDuration: billType === "consultation" ? "" : medicineDuration,
        medicinesList:
          billType === "consultation"
            ? []
            : medicinesList.filter((m) => m.name.trim().length > 0),
        totalAmount,
        paymentMethod,
        createdBy,
      };

      const res = await fetch("/api/reception/manual-bills", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (data?.success && data.record) {
        setCreateModalOpen(false);
        setActiveInvoice(data.record);
        setHistoryRecords((prev) => [data.record, ...prev]);
        resetForm();
      } else {
        alert(data?.error || "Failed to generate invoice.");
      }
    } catch {
      alert("Network error while generating invoice.");
    } finally {
      setSaving(false);
    }
  };

  const handleShareWhatsApp = (inv: ManualBillRecord) => {
    const lines = [
      `*Spiritual Homeopathy Clinic (${inv.branch})*`,
      `Invoice #: ${inv.invoiceId}`,
      `Patient: ${inv.patientName}${inv.registrationId ? ` (Reg ID: ${inv.registrationId})` : ""}`,
      `Doctor: ${inv.doctorName}`,
      `Schedule: ${inv.appointmentDate} at ${inv.timeSlot}`,
      inv.consultationFee > 0 ? `Consultation Fee: ₹${inv.consultationFee}` : "",
      inv.medicineFee > 0
        ? `Medicine Fee${inv.medicineDuration ? ` (${inv.medicineDuration})` : ""}: ₹${inv.medicineFee}`
        : "",
      inv.discount && inv.discount > 0 ? `Discount: -₹${inv.discount}` : "",
      `*Total Paid: ₹${inv.totalAmount}* (${inv.paymentMethod})`,
    ]
      .filter(Boolean)
      .join("\n");
    const waPhone = inv.phone.length === 10 ? `91${inv.phone}` : inv.phone;
    window.open(`https://wa.me/${waPhone}?text=${encodeURIComponent(lines)}`, "_blank");
  };

  return (
    <div className="flex h-screen bg-[#f8fafc] text-slate-800 overflow-hidden">
      <ReceptionSidebar activePage="enter-new-bill" />

      <div className="flex-1 flex flex-col min-w-0 h-full overflow-y-auto">
        <header className="sticky top-0 z-10 bg-white border-b border-slate-200 px-6 py-4 flex items-center justify-between shadow-2xs">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-sky-50 border border-sky-200 flex items-center justify-center text-[#0284c7]">
              <Receipt className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-lg font-extrabold text-slate-900">Enter New Bill</h1>
              <p className="text-xs text-slate-500 font-medium">
                Replacement invoices created in the last 3 months ({historyRecords.length})
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              resetForm();
              setCreateModalOpen(true);
            }}
            className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#0284c7] hover:bg-[#0369a1] text-white text-xs font-extrabold shadow-xs transition-colors cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Create New Bill</span>
          </button>
        </header>

        {/* Direct 3-Month Created Manual Bills List */}
        <main className="flex-1 p-6 max-w-6xl w-full mx-auto">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between">
              <div>
                <h2 className="text-sm font-extrabold text-slate-900">Created Bills Log (Last 3 Months)</h2>
                <p className="text-[11px] text-slate-500">
                  Entries automatically disappear after 3 months. Does not affect clinic revenue.
                </p>
              </div>
              <span className="px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-700 text-xs font-bold">
                {historyRecords.length} Records
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 text-[10px] font-extrabold text-slate-500 uppercase tracking-wider">
                  <tr>
                    <th className="px-5 py-3">Patient Name</th>
                    <th className="px-5 py-3">Mobile Number</th>
                    <th className="px-5 py-3">Created On</th>
                    <th className="px-5 py-3">Created By</th>
                    <th className="px-5 py-3">Amount</th>
                    <th className="px-5 py-3 text-right">Invoice</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {loadingHistory ? (
                    <tr>
                      <td colSpan={6} className="px-5 py-12 text-center text-slate-400">
                        <Loader2 className="w-5 h-5 animate-spin mx-auto mb-1 text-[#0284c7]" />
                        Loading created bills...
                      </td>
                    </tr>
                  ) : historyRecords.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-5 py-14 text-center text-slate-400 space-y-2">
                        <Receipt className="w-8 h-8 text-slate-300 mx-auto" />
                        <p className="font-bold text-slate-700 text-sm">No manual bills created yet</p>
                        <p className="text-xs text-slate-400">Click &quot;+ Create New Bill&quot; to generate a replacement invoice.</p>
                      </td>
                    </tr>
                  ) : (
                    historyRecords.map((rec) => (
                      <tr key={rec.id} className="hover:bg-slate-50/70">
                        <td className="px-5 py-3">
                          <div className="font-bold text-slate-900">{rec.patientName}</div>
                          {rec.registrationId && (
                            <div className="text-[10px] font-bold text-[#0284c7]">{rec.registrationId}</div>
                          )}
                        </td>
                        <td className="px-5 py-3 font-semibold text-slate-700">{rec.phone}</td>
                        <td className="px-5 py-3 text-slate-600 font-medium">
                          {formatDDMMYYYY(rec.createdAt)} {rec.createdAt.slice(11, 16)}
                        </td>
                        <td className="px-5 py-3 text-slate-700 font-semibold">{rec.createdBy}</td>
                        <td className="px-5 py-3 font-extrabold text-emerald-600">₹{rec.totalAmount}</td>
                        <td className="px-5 py-3 text-right">
                          <button
                            type="button"
                            onClick={() => setActiveInvoice(rec)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-sky-50 text-[#0284c7] border border-sky-200 font-bold text-[11px] hover:bg-sky-100 cursor-pointer"
                          >
                            <Receipt className="w-3 h-3" />
                            <span>View / Share</span>
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </main>
      </div>

      {/* Collect-Fee Style Create New Bill Modal */}
      {createModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-3xl max-h-[92vh] flex flex-col overflow-hidden">
            {/* Modal Header */}
            <div className="px-6 py-4 bg-gradient-to-r from-[#0284c7] to-[#0369a1] text-white flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl bg-white/15 flex items-center justify-center">
                  <Receipt className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-sm font-black">Collect Fee &amp; Generate Bill</h2>
                  <p className="text-[11px] text-sky-100">
                    {branchName} • Replacement invoice (does not affect clinic revenue)
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setCreateModalOpen(false)}
                className="p-1.5 rounded-lg hover:bg-white/15 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleGenerateInvoice} className="flex-1 overflow-y-auto p-6 space-y-5">
              {/* 1. Patient & Schedule Card */}
              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-3">
                <div className="text-[11px] font-black uppercase tracking-wider text-slate-500">
                  1. Patient &amp; Appointment Details
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">Mobile Number *</label>
                    <div className="flex gap-1.5">
                      <div className="relative flex-1">
                        <Phone className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                        <input
                          type="tel"
                          maxLength={10}
                          value={phone}
                          onChange={(e) => {
                            const v = e.target.value.replace(/\D/g, "").slice(0, 10);
                            setPhone(v);
                            if (v.length === 10) handleLookupPhone(v);
                          }}
                          placeholder="10-digit mobile"
                          className="w-full pl-8 pr-2 py-2 bg-white border border-slate-200 rounded-lg text-xs font-bold focus:outline-none focus:border-[#0284c7]"
                          required
                        />
                      </div>
                      <button
                        type="button"
                        onClick={() => handleLookupPhone(phone)}
                        disabled={lookingUpPhone || phone.length < 10}
                        className="px-2.5 py-2 rounded-lg bg-sky-100 text-[#0284c7] text-[11px] font-extrabold hover:bg-sky-200 disabled:opacity-50 cursor-pointer"
                      >
                        {lookingUpPhone ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : "Find"}
                      </button>
                    </div>
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">Patient Name *</label>
                    <input
                      type="text"
                      value={patientName}
                      onChange={(e) => setPatientName(e.target.value)}
                      placeholder="Patient name"
                      className="w-full px-3 py-2 bg-white border border-slate-200 rounded-lg text-xs font-bold focus:outline-none focus:border-[#0284c7]"
                      required
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">Patient Reg ID</label>
                    <input
                      type="text"
                      value={registrationId}
                      onChange={(e) => setRegistrationId(e.target.value)}
                      placeholder="e.g. SPH-KPB-0001"
                      className="w-full px-3 py-2 bg-white border border-slate-200 rounded-lg text-xs font-bold focus:outline-none focus:border-[#0284c7]"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">Appointment Date</label>
                    <div className="relative">
                      <Calendar className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                      <input
                        type="date"
                        value={appointmentDate}
                        onChange={(e) => setAppointmentDate(e.target.value)}
                        className="w-full pl-8 pr-2 py-2 bg-white border border-slate-200 rounded-lg text-xs font-bold focus:outline-none focus:border-[#0284c7]"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">Appointment Time</label>
                    <button
                      type="button"
                      onClick={() => setClockOpen(true)}
                      className="w-full flex items-center justify-between px-3 py-2 bg-white border border-slate-200 rounded-lg text-xs font-bold text-slate-800 hover:border-[#0284c7] cursor-pointer"
                    >
                      <span className="flex items-center gap-1.5">
                        <Clock className="w-3.5 h-3.5 text-[#0284c7]" />
                        {timeSlot}
                      </span>
                      <span className="text-[10px] text-[#0284c7] font-extrabold">Clock</span>
                    </button>
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">Select Doctor *</label>
                    <div className="relative">
                      <Stethoscope className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                      <select
                        value={doctorName}
                        onChange={(e) => setDoctorName(e.target.value)}
                        required
                        className="w-full pl-8 pr-2 py-2 bg-white border border-slate-200 rounded-lg text-xs font-bold focus:outline-none focus:border-[#0284c7]"
                      >
                        <option value="">Select a Doctor</option>
                        {doctors.map((d) => (
                          <option key={d} value={d}>
                            {d}
                          </option>
                        ))}
                        {doctorName && !doctors.includes(doctorName) && (
                          <option value={doctorName}>{doctorName}</option>
                        )}
                      </select>
                    </div>
                  </div>
                </div>
              </div>

              {/* 2. Collect Fee 3-Tab Layout (Matching Screenshot) */}
              <div className="space-y-3">
                <div className="grid grid-cols-3 gap-2">
                  {[
                    { key: "consultation" as const, label: "Consultation" },
                    { key: "consult_and_med" as const, label: "Consultation & Medicine" },
                    { key: "medicine" as const, label: "Prescribed Medicines" },
                  ].map((opt) => (
                    <button
                      key={opt.key}
                      type="button"
                      onClick={() => setBillType(opt.key)}
                      className={`py-2.5 px-3 rounded-xl text-xs font-extrabold border-2 transition-all cursor-pointer text-center ${
                        billType === opt.key
                          ? "bg-sky-50 text-[#0284c7] border-[#0284c7] shadow-2xs"
                          : "bg-white text-slate-700 border-slate-200 hover:bg-slate-50"
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>

                {/* Combined / Single Fee Card */}
                <div className="rounded-2xl border border-sky-200 bg-white p-4 space-y-3 shadow-2xs">
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <div className="w-6 h-6 rounded-full bg-[#0284c7] text-white flex items-center justify-center shrink-0">
                        <CheckCircle2 className="w-4 h-4" />
                      </div>
                      <div>
                        <div className="text-sm font-extrabold text-slate-900">
                          {billType === "consultation"
                            ? "Consultation Fee"
                            : billType === "consult_and_med"
                            ? "Consultation & Medicine Fee"
                            : "Prescribed Medicines"}
                        </div>
                        <div className="text-[11px] text-slate-500 font-medium">
                          {billType === "consultation"
                            ? "Doctor Consultation Fee"
                            : billType === "consult_and_med"
                            ? "Combined Doctor Consultation & Prescribed Remedies Fee"
                            : "Prescribed Remedies / Pharmacy Fee"}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-300 bg-white w-32">
                      <span className="text-xs font-extrabold text-[#0284c7]">₹</span>
                      <input
                        type="number"
                        min={0}
                        value={
                          billType === "consultation"
                            ? consultationFee
                            : billType === "consult_and_med"
                            ? combinedFee
                            : medicineFee
                        }
                        onChange={(e) => {
                          if (billType === "consultation") setConsultationFee(e.target.value);
                          else if (billType === "consult_and_med") setCombinedFee(e.target.value);
                          else setMedicineFee(e.target.value);
                        }}
                        placeholder="0"
                        className="w-full text-right text-sm font-black text-slate-900 focus:outline-none"
                      />
                    </div>
                  </div>

                  {billType !== "consultation" && (
                    <div className="pt-3 border-t border-slate-100 space-y-2.5">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-extrabold text-slate-800">Prescribed Medicines</span>
                        <button
                          type="button"
                          onClick={handleAddMedicineRow}
                          className="flex items-center gap-1 px-3 py-1 rounded-lg bg-white border border-sky-200 text-[#0284c7] text-xs font-extrabold hover:bg-sky-50 cursor-pointer"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span>Add Medicine</span>
                        </button>
                      </div>

                      <div className="flex flex-wrap gap-1.5">
                        {DURATION_OPTIONS.map((dur) => (
                          <button
                            key={dur}
                            type="button"
                            onClick={() => setMedicineDuration((prev) => (prev === dur ? "" : dur))}
                            className={`px-3 py-1 rounded-lg text-xs font-bold border cursor-pointer ${
                              medicineDuration === dur
                                ? "bg-[#0284c7] text-white border-[#0284c7]"
                                : "bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100"
                            }`}
                          >
                            {dur}
                          </button>
                        ))}
                        <button
                          type="button"
                          onClick={() =>
                            setMedicineDuration((prev) =>
                              prev === "Custom Date" || /^\d{2}-\d{2}-\d{4}$/.test(prev || "")
                                ? ""
                                : "Custom Date"
                            )
                          }
                          className={`px-3 py-1 rounded-lg text-xs font-bold border cursor-pointer ${
                            medicineDuration === "Custom Date" ||
                            /^\d{2}-\d{2}-\d{4}$/.test(medicineDuration || "")
                              ? "bg-[#0284c7] text-white border-[#0284c7]"
                              : "bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100"
                          }`}
                        >
                          {/^\d{2}-\d{2}-\d{4}$/.test(medicineDuration || "")
                            ? `Custom: ${medicineDuration}`
                            : "Custom Date"}
                        </button>
                      </div>
                      {(medicineDuration === "Custom Date" ||
                        /^\d{2}-\d{2}-\d{4}$/.test(medicineDuration || "")) && (
                        <div className="mt-1.5">
                          <input
                            type="date"
                            value={
                              /^\d{2}-\d{2}-\d{4}$/.test(medicineDuration || "")
                                ? `${medicineDuration.slice(6, 10)}-${medicineDuration.slice(3, 5)}-${medicineDuration.slice(0, 2)}`
                                : ""
                            }
                            onChange={(e) => {
                              const v = e.target.value;
                              if (v && /^\d{4}-\d{2}-\d{2}$/.test(v)) {
                                setMedicineDuration(`${v.slice(8, 10)}-${v.slice(5, 7)}-${v.slice(0, 4)}`);
                              }
                            }}
                            className="px-3 py-1.5 rounded-lg border border-sky-300 bg-white text-xs font-bold text-slate-800"
                          />
                        </div>
                      )}

                      <div className="flex items-center justify-between pt-1">
                        <span className="text-[11px] text-slate-500 font-medium">
                          {medicinesList.length > 0
                            ? `${medicinesList.length} medicine item(s) added`
                            : "Standard prescription remedies"}
                        </span>
                        <button
                          type="button"
                          onClick={() => setShowMedicineDetails((prev) => !prev)}
                          className="text-xs font-extrabold text-[#0284c7] hover:underline cursor-pointer"
                        >
                          {showMedicineDetails ? "Hide Details ▴" : "View Details ▾"}
                        </button>
                      </div>

                      {showMedicineDetails && medicinesList.length > 0 && (
                        <div className="space-y-2 pt-1">
                          {medicinesList.map((med, idx) => (
                            <div key={med.id} className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center bg-slate-50 p-2 rounded-xl border border-slate-200">
                              <input
                                type="text"
                                value={med.name}
                                onChange={(e) => handleUpdateMedicine(med.id, "name", e.target.value)}
                                placeholder={`Medicine #${idx + 1} name`}
                                className="sm:col-span-5 px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg text-xs font-semibold"
                              />
                              <select
                                value={med.type}
                                onChange={(e) => handleUpdateMedicine(med.id, "type", e.target.value)}
                                className="sm:col-span-3 px-2.5 py-1.5 border border-slate-200 rounded-lg text-xs font-semibold bg-white"
                              >
                                {MEDICINE_TYPE_OPTIONS.map((t) => (
                                  <option key={t} value={t}>
                                    {t}
                                  </option>
                                ))}
                              </select>
                              <select
                                value={med.timing}
                                onChange={(e) => handleUpdateMedicine(med.id, "timing", e.target.value)}
                                className="sm:col-span-2 px-2 py-1.5 border border-slate-200 rounded-lg text-xs font-semibold bg-white"
                              >
                                {TIMING_OPTIONS.map((tm) => (
                                  <option key={tm} value={tm}>
                                    {tm}
                                  </option>
                                ))}
                              </select>
                              <div className="sm:col-span-2 flex items-center gap-1">
                                <input
                                  type="number"
                                  value={med.amount || ""}
                                  onChange={(e) => handleUpdateMedicine(med.id, "amount", Number(e.target.value) || 0)}
                                  placeholder="₹"
                                  className="w-full px-2 py-1.5 bg-white border border-slate-200 rounded-lg text-xs font-bold"
                                />
                                <button
                                  type="button"
                                  onClick={() => handleRemoveMedicine(med.id)}
                                  className="p-1.5 text-rose-500 hover:text-rose-700 cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {/* Optional Discount */}
                <div className="flex items-center justify-end gap-2">
                  <span className="text-[11px] font-bold text-slate-500">Discount (₹):</span>
                  <input
                    type="number"
                    min={0}
                    value={discount}
                    onChange={(e) => setDiscount(e.target.value)}
                    placeholder="0"
                    className="w-24 px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg text-xs font-bold text-rose-600 text-right"
                  />
                </div>
              </div>

              {/* 5. Payment Method */}
              <div className="space-y-2">
                <div className="flex items-center gap-1.5 text-[11px] font-black uppercase tracking-wider text-slate-500">
                  <CreditCard className="w-3.5 h-3.5" />
                  <span>5. Payment Method</span>
                </div>
                <div className="flex flex-wrap gap-2">
                  {PAYMENT_MODES.map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setPaymentMethod(m)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-bold border cursor-pointer ${
                        paymentMethod === m
                          ? "bg-slate-900 text-white border-slate-900"
                          : "bg-white text-slate-700 border-slate-200 hover:bg-slate-50"
                      }`}
                    >
                      {m}
                    </button>
                  ))}
                </div>
              </div>

              {/* Sticky Footer */}
              <div className="flex items-center justify-between pt-4 border-t border-slate-200">
                <div>
                  <span className="text-[11px] font-bold text-slate-500 block">Total Invoice Amount</span>
                  <span className="text-xl font-black text-emerald-600">₹{totalAmount.toLocaleString("en-IN")}</span>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setCreateModalOpen(false)}
                    className="px-4 py-2.5 rounded-xl border border-slate-200 text-xs font-bold text-slate-600 cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={saving}
                    className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#0284c7] hover:bg-[#0369a1] text-white text-xs font-extrabold shadow-xs cursor-pointer disabled:opacity-50"
                  >
                    {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <FileText className="w-4 h-4" />}
                    <span>Generate Invoice</span>
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Matching Profiles Popup */}
      {profilePopupOpen && (
        <div className="fixed inset-0 z-[60] bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xl w-full max-w-md p-5 space-y-3">
            <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
              <div className="flex items-center gap-2 font-extrabold text-slate-900 text-sm">
                <UserCheck className="w-4 h-4 text-[#0284c7]" />
                <span>Select Patient Profile ({matchingProfiles.length})</span>
              </div>
              <button
                type="button"
                onClick={() => setProfilePopupOpen(false)}
                className="text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-2 max-h-72 overflow-y-auto">
              {matchingProfiles.map((p, idx) => (
                <button
                  key={p.regId || idx}
                  type="button"
                  onClick={() => {
                    setPatientName(p.name || "");
                    setRegistrationId(p.regId || "");
                    setProfilePopupOpen(false);
                  }}
                  className="w-full text-left p-3 rounded-xl border border-slate-200 hover:border-[#0284c7] hover:bg-sky-50/50 transition-colors cursor-pointer"
                >
                  <div className="font-extrabold text-slate-900 text-xs">{p.name}</div>
                  <div className="text-[11px] font-bold text-[#0284c7] mt-0.5">
                    {p.regId} • {p.branch || branchName}
                  </div>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Analog Clock Time Picker */}
      <AnalogClockPickerModal
        isOpen={clockOpen}
        initialTime={timeSlot}
        onClose={() => setClockOpen(false)}
        onSelect={(t) => setTimeSlot(t)}
      />

      {/* Invoice Preview & Share Modal */}
      {activeInvoice && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-lg overflow-hidden">
            <div className="px-5 py-3.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between print:hidden">
              <div className="flex items-center gap-2 text-emerald-700 font-extrabold text-xs">
                <CheckCircle2 className="w-4 h-4" />
                <span>Invoice Ready ({activeInvoice.invoiceId})</span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleShareWhatsApp(activeInvoice)}
                  className="flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-bold cursor-pointer"
                >
                  <Share2 className="w-3.5 h-3.5" />
                  <span>Share</span>
                </button>
                <button
                  type="button"
                  onClick={() => window.open(`/api/reception/manual-bills/pdf?id=${encodeURIComponent(activeInvoice.id)}`, "_blank")}
                  className="flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#0284c7] text-white text-xs font-bold cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>Print / PDF</span>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveInvoice(null)}
                  className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="p-6 space-y-5 text-xs">
              <div className="flex items-start justify-between border-b border-slate-200 pb-4">
                <div>
                  <h3 className="text-base font-black text-slate-900">SPIRITUAL HOMEOPATHY</h3>
                  <p className="text-[11px] text-slate-500 font-semibold">{activeInvoice.branch}</p>
                </div>
                <div className="text-right">
                  <div className="text-[10px] font-extrabold text-slate-400 uppercase">INVOICE #</div>
                  <div className="font-mono font-black text-slate-900">{activeInvoice.invoiceId}</div>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <div className="text-[10px] font-extrabold uppercase text-slate-400">PATIENT NAME</div>
                  <div className="font-extrabold text-slate-900 text-sm">{activeInvoice.patientName}</div>
                  {activeInvoice.registrationId && (
                    <div className="text-[11px] font-bold text-[#0284c7] mt-0.5">
                      Reg ID: {activeInvoice.registrationId}
                    </div>
                  )}
                </div>
                <div>
                  <div className="text-[10px] font-extrabold uppercase text-slate-400">PHONE NUMBER</div>
                  <div className="font-extrabold text-slate-900">+91 {activeInvoice.phone}</div>
                </div>
                <div>
                  <div className="text-[10px] font-extrabold uppercase text-slate-400">CONSULTANT DOCTOR</div>
                  <div className="font-extrabold text-slate-900">{activeInvoice.doctorName}</div>
                </div>
                <div>
                  <div className="text-[10px] font-extrabold uppercase text-slate-400">APPOINTMENT SCHEDULE</div>
                  <div className="font-extrabold text-slate-900">
                    {activeInvoice.appointmentDate} at {activeInvoice.timeSlot}
                  </div>
                </div>
              </div>

              <div className="border border-slate-200 rounded-xl overflow-hidden">
                <table className="w-full text-xs">
                  <thead className="bg-slate-50 border-b border-slate-200 text-[10px] font-extrabold text-slate-500 uppercase">
                    <tr>
                      <th className="px-4 py-2 text-left">Description</th>
                      <th className="px-4 py-2 text-right">Amount</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {activeInvoice.consultationFee > 0 && (
                      <tr>
                        <td className="px-4 py-2.5 font-semibold text-slate-700">Consultation Fee</td>
                        <td className="px-4 py-2.5 text-right font-bold">₹{activeInvoice.consultationFee}</td>
                      </tr>
                    )}
                    {activeInvoice.medicineFee > 0 && (
                      <tr>
                        <td className="px-4 py-2.5 font-semibold text-slate-700">
                          Prescribed Medicines
                          {activeInvoice.medicineDuration ? ` (${activeInvoice.medicineDuration})` : ""}
                        </td>
                        <td className="px-4 py-2.5 text-right font-bold">₹{activeInvoice.medicineFee}</td>
                      </tr>
                    )}
                    {activeInvoice.medicinesList.map((m) => (
                      <tr key={m.id} className="bg-slate-50/50">
                        <td className="px-4 py-1.5 text-[11px] text-slate-600 pl-6">
                          • {m.name} ({m.type}, {m.timing})
                        </td>
                        <td className="px-4 py-1.5 text-right text-[11px] text-slate-600">
                          {m.amount > 0 ? `₹${m.amount}` : "—"}
                        </td>
                      </tr>
                    ))}
                    {!!activeInvoice.discount && activeInvoice.discount > 0 && (
                      <tr>
                        <td className="px-4 py-2 font-semibold text-rose-600">Discount</td>
                        <td className="px-4 py-2 text-right font-bold text-rose-600">-₹{activeInvoice.discount}</td>
                      </tr>
                    )}
                  </tbody>
                  <tfoot className="bg-emerald-50/60 border-t border-slate-200">
                    <tr>
                      <td className="px-4 py-2.5 font-black text-slate-900">
                        Total Paid ({activeInvoice.paymentMethod})
                      </td>
                      <td className="px-4 py-2.5 text-right font-black text-emerald-700 text-sm">
                        ₹{activeInvoice.totalAmount}
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
