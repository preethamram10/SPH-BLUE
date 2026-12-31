"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  Globe,
  Search,
  RefreshCw,
  CalendarCheck,
  Phone,
  Clock,
  CheckCircle2,
  UserPlus,
  X,
  Stethoscope,
  Building2,
  Sparkles,
  Trash2,
} from "lucide-react";

interface WebsiteEnquiry {
  id: string;
  patientName: string;
  phone: string;
  branch: string;
  doctorId?: string;
  doctorName?: string;
  appointmentDate: string;
  timeSlot?: string;
  consultationMode?: string;
  diseases?: string;
  notes?: string;
  source: string;
  status: "ENQUIRY" | "BOOKED" | "CANCELLED";
  bookedAppointmentId?: string;
  bookedRegistrationId?: string;
  bookedBy?: string;
  bookedByRole?: string;
  bookedAt?: string;
  createdAt: string;
}

interface WebsiteEnquiriesViewProps {
  role: "RECEPTION" | "ADMIN" | "HR";
}

const SOURCE_OPTIONS = [
  "Website",
  "Google",
  "Walk-in",
  "Referral",
  "Facebook",
  "Instagram",
  "Youtube",
  "Practo",
  "Other",
];

function formatDateDDMMYYYY(raw?: string): string {
  if (!raw) return "-";
  const clean = raw.split("T")[0].replace(/\//g, "-");
  const p = clean.split("-");
  if (p.length === 3 && p[0].length === 4) {
    return `${p[2].padStart(2, "0")}/${p[1].padStart(2, "0")}/${p[0]}`;
  }
  if (p.length === 3 && p[2].length === 4) {
    return `${p[0].padStart(2, "0")}/${p[1].padStart(2, "0")}/${p[2]}`;
  }
  return clean;
}

function formatCreatedAt(iso?: string): string {
  if (!iso) return "-";
  try {
    return new Date(iso).toLocaleString("en-IN", {
      timeZone: "Asia/Kolkata",
      day: "2-digit",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
      hour12: true,
    });
  } catch {
    return iso;
  }
}

export default function WebsiteEnquiriesView({ role }: WebsiteEnquiriesViewProps) {
  const [enquiries, setEnquiries] = useState<WebsiteEnquiry[]>([]);
  const [counts, setCounts] = useState({ all: 0, enquiry: 0, booked: 0 });
  const [loading, setLoading] = useState(true);
  const [statusTab, setStatusTab] = useState<"ENQUIRY" | "BOOKED" | "ALL">("ENQUIRY");
  const [period, setPeriod] = useState<"this_month" | "last_month" | "all">("this_month");
  const [search, setSearch] = useState("");
  const [branchFilter, setBranchFilter] = useState("ALL");
  const [receptionBranch, setReceptionBranch] = useState("");
  const [branches, setBranches] = useState<Array<{ id: string; name: string }>>([]);

  // Fetch & Book Modal State
  const [bookingEnquiry, setBookingEnquiry] = useState<WebsiteEnquiry | null>(null);
  const [fetchingPatient, setFetchingPatient] = useState(false);
  const [matchedProfiles, setMatchedProfiles] = useState<any[]>([]);
  const [selectedRegId, setSelectedRegId] = useState<string>("");
  const [formName, setFormName] = useState("");
  const [formPhone, setFormPhone] = useState("");
  const [formBranch, setFormBranch] = useState("");
  const [formMode, setFormMode] = useState("In-Clinic");
  const [formDate, setFormDate] = useState("");
  const [formDoctorId, setFormDoctorId] = useState("");
  const [formDoctorName, setFormDoctorName] = useState("");
  const [formSlot, setFormSlot] = useState("");
  const [formDiseases, setFormDiseases] = useState("");
  const [formSource, setFormSource] = useState("Website");
  const [availableDoctors, setAvailableDoctors] = useState<Array<{ id: string; name: string }>>([]);
  const [availableSlots, setAvailableSlots] = useState<Array<{ time: string; available: boolean }>>([]);
  const [loadingSlots, setLoadingSlots] = useState(false);
  const [submittingBook, setSubmittingBook] = useState(false);
  const [bookError, setBookError] = useState("");

  useEffect(() => {
    if (role === "RECEPTION") {
      try {
        const b = localStorage.getItem("branch_name") || "KPHB Branch";
        setReceptionBranch(b);
        setBranchFilter(b);
      } catch {
        setReceptionBranch("KPHB Branch");
        setBranchFilter("KPHB Branch");
      }
    }
    fetch("/api/branches")
      .then((r) => r.json())
      .then((d) => {
        const rows = Array.isArray(d?.data) ? d.data : Array.isArray(d?.branches) ? d.branches : [];
        setBranches(rows.map((b: any) => ({ id: b.id, name: b.name })));
      })
      .catch(() => {});
  }, [role]);

  const fetchEnquiries = useCallback(async () => {
    setLoading(true);
    try {
      const effectiveBranch = role === "RECEPTION" ? receptionBranch || branchFilter : branchFilter;
      const params = new URLSearchParams();
      if (effectiveBranch && effectiveBranch !== "ALL") params.set("branch", effectiveBranch);
      params.set("status", statusTab);
      params.set("period", period);
      if (search.trim()) params.set("search", search.trim());

      const res = await fetch(`/api/website-enquiries?${params.toString()}`, { cache: "no-store" });
      const data = await res.json();
      if (data?.success) {
        setEnquiries(Array.isArray(data.enquiries) ? data.enquiries : []);
        if (data.counts) setCounts(data.counts);
      }
    } catch (err) {
      console.error("Failed to fetch website enquiries:", err);
    } finally {
      setLoading(false);
    }
  }, [role, receptionBranch, branchFilter, statusTab, period, search]);

  useEffect(() => {
    if (role === "RECEPTION" && !receptionBranch) return;
    fetchEnquiries();
  }, [fetchEnquiries, role, receptionBranch]);

  const handleFetchPatientByPhone = async (phoneVal: string) => {
    const clean = phoneVal.replace(/\D/g, "").slice(-10);
    if (clean.length < 10) {
      setMatchedProfiles([]);
      return;
    }
    setFetchingPatient(true);
    try {
      const res = await fetch(`/api/reception/patients/by-phone?phone=${clean}`);
      const data = await res.json();
      const profiles = Array.isArray(data?.patients) ? data.patients : Array.isArray(data?.profiles) ? data.profiles : [];
      setMatchedProfiles(profiles);
      if (profiles.length === 1) {
        setSelectedRegId(profiles[0].regId || profiles[0].registrationId || "");
      } else {
        setSelectedRegId("");
      }
    } catch {
      setMatchedProfiles([]);
    } finally {
      setFetchingPatient(false);
    }
  };

  const loadDoctorsForBooking = useCallback(async (branchVal: string, dateVal: string, modeVal: string) => {
    try {
      const params = new URLSearchParams({ action: "meta" });
      if (branchVal) params.set("branch", branchVal);
      if (dateVal) params.set("date", dateVal);
      if (modeVal) params.set("mode", modeVal);
      const res = await fetch(`/api/public/website-booking?${params.toString()}`);
      const data = await res.json();
      const docs = Array.isArray(data?.doctors) ? data.doctors : [];
      setAvailableDoctors(docs);
      return docs as Array<{ id: string; name: string }>;
    } catch {
      setAvailableDoctors([]);
      return [];
    }
  }, []);

  const loadSlotsForBooking = useCallback(async (branchVal: string, dateVal: string, docId: string, modeVal: string) => {
    if (!dateVal || !docId) {
      setAvailableSlots([]);
      return;
    }
    setLoadingSlots(true);
    try {
      const params = new URLSearchParams({
        action: "slots",
        branch: branchVal,
        date: dateVal,
        doctorId: docId,
        mode: modeVal,
      });
      const res = await fetch(`/api/public/website-booking?${params.toString()}`);
      const data = await res.json();
      setAvailableSlots(Array.isArray(data?.slots) ? data.slots : []);
    } catch {
      setAvailableSlots([]);
    } finally {
      setLoadingSlots(false);
    }
  }, []);

  const openBookModal = async (enq: WebsiteEnquiry) => {
    setBookingEnquiry(enq);
    setBookError("");
    setFormName(enq.patientName || "");
    setFormPhone(enq.phone || "");
    setFormBranch(enq.branch || receptionBranch || "KPHB Branch");
    setFormMode(enq.consultationMode || "In-Clinic");
    const ymdDate = enq.appointmentDate ? enq.appointmentDate.split("T")[0] : new Date().toISOString().split("T")[0];
    setFormDate(ymdDate);
    setFormDiseases(enq.diseases || "");
    setFormSource(enq.source || "Website");
    setFormSlot(enq.timeSlot || "");
    setSelectedRegId("");

    handleFetchPatientByPhone(enq.phone || "");
    const docs = await loadDoctorsForBooking(enq.branch || receptionBranch, ymdDate, enq.consultationMode || "In-Clinic");
    const chosenDoc = docs.find((d) => d.id === enq.doctorId) || docs[0];
    if (chosenDoc) {
      setFormDoctorId(chosenDoc.id);
      setFormDoctorName(chosenDoc.name);
      loadSlotsForBooking(enq.branch || receptionBranch, ymdDate, chosenDoc.id, enq.consultationMode || "In-Clinic");
    } else {
      setFormDoctorId(enq.doctorId || "");
      setFormDoctorName(enq.doctorName || "");
    }
  };

  const handleConfirmBooking = async () => {
    if (!bookingEnquiry) return;
    if (!formName.trim() || !formPhone.trim() || !formDate || !formSlot) {
      setBookError("Please enter Name, Mobile, Date, and select a Time Slot.");
      return;
    }
    setSubmittingBook(true);
    setBookError("");
    try {
      let staffName = role === "ADMIN" ? "Admin" : role === "HR" ? "HR" : "Reception";
      try {
        staffName = localStorage.getItem("staff_name") || localStorage.getItem("user_name") || staffName;
      } catch {}

      const res = await fetch("/api/website-enquiries", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          enquiryId: bookingEnquiry.id,
          patientName: formName.trim(),
          phoneNumber: formPhone.trim(),
          registrationId: selectedRegId || undefined,
          branch: formBranch,
          consultationMode: formMode,
          appointmentDate: formDate,
          selectedTimeSlot: formSlot,
          selectedDoctor: formDoctorId || "doc-1",
          doctorName: formDoctorName || "Consultant Doctor",
          diseases: formDiseases.trim(),
          marketingSource: formSource || "Website",
          bookedBy: staffName,
          bookedByRole: role,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data?.success) {
        setBookError(data?.error || "Failed to book appointment.");
        return;
      }
      setBookingEnquiry(null);
      fetchEnquiries();
    } catch (err: any) {
      setBookError(err?.message || "Network error while booking.");
    } finally {
      setSubmittingBook(false);
    }
  };

  const canDelete = role === "ADMIN" || role === "HR";

  const handleDeleteEnquiry = async (e: WebsiteEnquiry) => {
    if (!canDelete) return;
    if (!window.confirm(`Delete website booking/enquiry for ${e.patientName} (${e.phone})?`)) return;
    try {
      const res = await fetch(`/api/website-enquiries?id=${encodeURIComponent(e.id)}`, {
        method: "DELETE",
      });
      const data = await res.json();
      if (data?.success) {
        fetchEnquiries();
      } else {
        alert(data?.error || "Failed to delete enquiry");
      }
    } catch {
      alert("Network error while deleting enquiry.");
    }
  };

  const title = role === "RECEPTION" ? "Web Appointments" : "Website Bookings & Enquiries";
  const subtitle =
    role === "RECEPTION"
      ? `${receptionBranch || "Branch"} • Fetch patient ID & convert website enquiries into clinic appointments`
      : "Track WordPress website enquiries, conversions, and book appointments across branches";

  return (
    <div className="p-4 md:p-6 space-y-4 max-w-7xl mx-auto">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white p-4 rounded-2xl border border-slate-200 shadow-xs">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-sky-50 border border-sky-200 flex items-center justify-center text-sky-600 shrink-0">
            <Globe className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-lg font-black text-slate-900">{title}</h1>
            <p className="text-xs font-semibold text-slate-500">{subtitle}</p>
          </div>
        </div>
        <button
          type="button"
          onClick={fetchEnquiries}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-sky-50 hover:bg-sky-100 text-sky-700 border border-sky-200 text-xs font-extrabold cursor-pointer self-start sm:self-auto"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
          <span>Refresh</span>
        </button>
      </div>

      {/* Filters & Tabs */}
      <div className="bg-white p-3.5 rounded-2xl border border-slate-200 shadow-xs space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          {/* Status Tabs */}
          <div className="flex items-center gap-1.5 bg-slate-100 p-1 rounded-xl">
            <button
              type="button"
              onClick={() => setStatusTab("ENQUIRY")}
              className={`px-3 py-1.5 rounded-lg text-xs font-extrabold cursor-pointer transition ${
                statusTab === "ENQUIRY" ? "bg-amber-500 text-white shadow-xs" : "text-slate-600 hover:text-slate-900"
              }`}
            >
              Enquiries ({counts.enquiry})
            </button>
            <button
              type="button"
              onClick={() => setStatusTab("BOOKED")}
              className={`px-3 py-1.5 rounded-lg text-xs font-extrabold cursor-pointer transition ${
                statusTab === "BOOKED" ? "bg-emerald-600 text-white shadow-xs" : "text-slate-600 hover:text-slate-900"
              }`}
            >
              Booked ({counts.booked})
            </button>
            <button
              type="button"
              onClick={() => setStatusTab("ALL")}
              className={`px-3 py-1.5 rounded-lg text-xs font-extrabold cursor-pointer transition ${
                statusTab === "ALL" ? "bg-sky-600 text-white shadow-xs" : "text-slate-600 hover:text-slate-900"
              }`}
            >
              All ({counts.all})
            </button>
          </div>

          {/* Period Filter */}
          <div className="flex items-center gap-1.5 bg-slate-100 p-1 rounded-xl">
            {(
              [
                { id: "this_month", label: "This Month" },
                { id: "last_month", label: "Last Month" },
                { id: "all", label: "All Time" },
              ] as const
            ).map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => setPeriod(p.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-extrabold cursor-pointer transition ${
                  period === p.id ? "bg-white text-slate-900 shadow-xs" : "text-slate-600 hover:text-slate-900"
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>
        </div>

        {/* Search & Branch */}
        <div className="flex flex-col sm:flex-row gap-2.5">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search patient name, mobile, doctor, concern, SPH ID..."
              className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-xs font-bold text-slate-800 focus:outline-none focus:ring-2 focus:ring-sky-500/30"
            />
          </div>
          {role !== "RECEPTION" && (
            <select
              value={branchFilter}
              onChange={(e) => setBranchFilter(e.target.value)}
              className="px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-xs font-bold text-slate-800 focus:outline-none"
            >
              <option value="ALL">All Branches</option>
              {branches.map((b) => (
                <option key={b.id} value={b.name}>
                  {b.name}
                </option>
              ))}
            </select>
          )}
        </div>
      </div>

      {/* Table */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
        {loading ? (
          <div className="p-10 text-center text-xs font-bold text-slate-500">Loading website bookings...</div>
        ) : enquiries.length === 0 ? (
          <div className="p-10 text-center space-y-2">
            <Globe className="w-8 h-8 text-slate-300 mx-auto" />
            <p className="text-sm font-bold text-slate-700">No website {statusTab.toLowerCase()} records found</p>
            <p className="text-xs text-slate-400">New submissions from your WordPress booking form will appear here automatically.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-500 uppercase font-extrabold text-[10.5px] border-b border-slate-200">
                <tr>
                  <th className="py-3 px-4">Enquired On</th>
                  <th className="py-3 px-4">Patient &amp; Mobile</th>
                  <th className="py-3 px-4">Branch &amp; Mode</th>
                  <th className="py-3 px-4">Preferred Slot &amp; Doctor</th>
                  <th className="py-3 px-4">Source</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {enquiries.map((e) => (
                  <tr key={e.id} className="hover:bg-slate-50/70 transition">
                    <td className="py-3 px-4 text-[11px] font-semibold text-slate-600 whitespace-nowrap">
                      {formatCreatedAt(e.createdAt)}
                    </td>
                    <td className="py-3 px-4">
                      <div className="font-extrabold text-slate-900">{e.patientName}</div>
                      <div className="text-[11px] font-bold text-sky-700 flex items-center gap-1 mt-0.5">
                        <Phone className="w-3 h-3" />
                        <span>{e.phone}</span>
                      </div>
                      {e.diseases && (
                        <div className="text-[10.5px] text-slate-500 mt-0.5 truncate max-w-[200px]">
                          {e.diseases}
                        </div>
                      )}
                    </td>
                    <td className="py-3 px-4">
                      <div className="font-bold text-slate-800">{e.branch}</div>
                      <span className="inline-block mt-0.5 px-2 py-0.5 rounded bg-slate-100 text-slate-600 text-[10px] font-bold">
                        {e.consultationMode || "In-Clinic"}
                      </span>
                    </td>
                    <td className="py-3 px-4">
                      <div className="font-bold text-slate-800">
                        {formatDateDDMMYYYY(e.appointmentDate)} {e.timeSlot ? `• ${e.timeSlot}` : ""}
                      </div>
                      <div className="text-[11px] text-slate-500 font-semibold mt-0.5">
                        {e.doctorName || "Any Available Doctor"}
                      </div>
                    </td>
                    <td className="py-3 px-4">
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-sky-50 text-sky-700 border border-sky-200 text-[10px] font-extrabold">
                        <Globe className="w-2.5 h-2.5" />
                        {e.source || "Website"}
                      </span>
                    </td>
                    <td className="py-3 px-4">
                      {e.status === "BOOKED" ? (
                        <div>
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-extrabold">
                            <CheckCircle2 className="w-2.5 h-2.5" />
                            BOOKED
                          </span>
                          {e.bookedRegistrationId && (
                            <div className="text-[10px] font-extrabold text-slate-700 mt-0.5">
                              {e.bookedRegistrationId}
                            </div>
                          )}
                          {e.bookedBy && (
                            <div className="text-[10px] text-slate-400">by {e.bookedBy}</div>
                          )}
                        </div>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-50 text-amber-700 border border-amber-200 text-[10px] font-extrabold">
                          <Clock className="w-2.5 h-2.5" />
                          ENQUIRY
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-4 text-right">
                      <div className="inline-flex items-center justify-end gap-1.5">
                        {e.status === "ENQUIRY" ? (
                          <button
                            type="button"
                            onClick={() => openBookModal(e)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-[11px] font-extrabold cursor-pointer shadow-xs"
                          >
                            <CalendarCheck className="w-3.5 h-3.5" />
                            <span>Fetch &amp; Book</span>
                          </button>
                        ) : (
                          <span className="text-[11px] font-bold text-emerald-600">Converted ✓</span>
                        )}
                        {canDelete && (
                          <button
                            type="button"
                            onClick={() => handleDeleteEnquiry(e)}
                            title="Delete Website Booking"
                            className="p-1.5 rounded-lg bg-red-50 hover:bg-red-100 text-red-600 border border-red-200 cursor-pointer transition"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Fetch & Book Appointment Modal */}
      {bookingEnquiry && (
        <div className="fixed inset-0 z-50 bg-slate-900/55 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-lg max-h-[90vh] overflow-y-auto p-5 space-y-4">
            <div className="flex items-start justify-between gap-2 border-b border-slate-100 pb-3">
              <div>
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-sky-50 text-sky-700 text-[10px] font-extrabold border border-sky-200 mb-1">
                  <Globe className="w-3 h-3" /> Website Enquiry → Book Appointment
                </span>
                <h3 className="text-base font-black text-slate-900">Fetch Patient ID &amp; Book</h3>
              </div>
              <button
                type="button"
                onClick={() => setBookingEnquiry(null)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Fetch Existing Patient Profiles by Mobile */}
            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-extrabold text-slate-700">
                  Patient Registration ID (Fetch by Mobile)
                </span>
                <button
                  type="button"
                  onClick={() => handleFetchPatientByPhone(formPhone)}
                  disabled={fetchingPatient}
                  className="px-2.5 py-1 rounded-lg bg-sky-600 text-white text-[10.5px] font-extrabold cursor-pointer disabled:opacity-60"
                >
                  {fetchingPatient ? "Fetching..." : "Fetch ID"}
                </button>
              </div>

              {matchedProfiles.length > 0 ? (
                <div className="space-y-1.5">
                  {matchedProfiles.map((p) => {
                    const reg = p.regId || p.registrationId || "";
                    const active = selectedRegId === reg;
                    return (
                      <button
                        key={p.id || reg}
                        type="button"
                        onClick={() => {
                          setSelectedRegId(reg);
                          if (p.name) setFormName(p.name);
                        }}
                        className={`w-full text-left px-3 py-2 rounded-lg border text-xs font-bold flex items-center justify-between cursor-pointer ${
                          active
                            ? "bg-emerald-50 border-emerald-400 text-emerald-900"
                            : "bg-white border-slate-200 text-slate-700 hover:bg-slate-50"
                        }`}
                      >
                        <span>
                          {p.name} • <span className="text-sky-700">{reg}</span>
                        </span>
                        <span className="text-[10px] font-extrabold">
                          {active ? "Selected ✓" : "Use ID"}
                        </span>
                      </button>
                    );
                  })}
                  <button
                    type="button"
                    onClick={() => setSelectedRegId("")}
                    className={`w-full text-left px-3 py-1.5 rounded-lg border text-[11px] font-bold flex items-center gap-1.5 cursor-pointer ${
                      !selectedRegId
                        ? "bg-sky-50 border-sky-400 text-sky-900"
                        : "bg-white border-slate-200 text-slate-600"
                    }`}
                  >
                    <UserPlus className="w-3.5 h-3.5" />
                    <span>New Patient Profile (Auto-generate SPH ID)</span>
                  </button>
                </div>
              ) : (
                <div className="text-[11px] font-semibold text-emerald-700 flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>No existing SPH ID found — a new ID will be generated on booking.</span>
                </div>
              )}
            </div>

            {/* Form Fields */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-extrabold text-slate-600 mb-1">Patient Name</label>
                <input
                  type="text"
                  value={formName}
                  onChange={(e) => setFormName(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs font-bold text-slate-900"
                />
              </div>
              <div>
                <label className="block text-[11px] font-extrabold text-slate-600 mb-1">Mobile Number</label>
                <input
                  type="text"
                  value={formPhone}
                  onChange={(e) => setFormPhone(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs font-bold text-slate-900"
                />
              </div>

              <div>
                <label className="block text-[11px] font-extrabold text-slate-600 mb-1">
                  <Building2 className="w-3 h-3 inline mr-1" />Branch
                </label>
                <select
                  value={formBranch}
                  disabled={role === "RECEPTION"}
                  onChange={async (e) => {
                    const nb = e.target.value;
                    setFormBranch(nb);
                    const docs = await loadDoctorsForBooking(nb, formDate, formMode);
                    const doc = docs[0];
                    if (doc) {
                      setFormDoctorId(doc.id);
                      setFormDoctorName(doc.name);
                      loadSlotsForBooking(nb, formDate, doc.id, formMode);
                    }
                  }}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs font-bold text-slate-900 disabled:bg-slate-100"
                >
                  {branches.map((b) => (
                    <option key={b.id} value={b.name}>
                      {b.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-extrabold text-slate-600 mb-1">Source (Default Website)</label>
                <select
                  value={formSource}
                  onChange={(e) => setFormSource(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-sky-300 bg-sky-50/50 text-xs font-extrabold text-sky-900"
                >
                  {SOURCE_OPTIONS.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-extrabold text-slate-600 mb-1">Consultation Mode</label>
                <select
                  value={formMode}
                  onChange={async (e) => {
                    const nm = e.target.value;
                    setFormMode(nm);
                    const docs = await loadDoctorsForBooking(formBranch, formDate, nm);
                    const doc = docs.find((d) => d.id === formDoctorId) || docs[0];
                    if (doc) {
                      setFormDoctorId(doc.id);
                      setFormDoctorName(doc.name);
                      loadSlotsForBooking(formBranch, formDate, doc.id, nm);
                    }
                  }}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs font-bold text-slate-900"
                >
                  <option value="In-Clinic">In-Clinic</option>
                  <option value="Online">Online</option>
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-extrabold text-slate-600 mb-1">Appointment Date</label>
                <input
                  type="date"
                  value={formDate}
                  onChange={async (e) => {
                    const nd = e.target.value;
                    setFormDate(nd);
                    const docs = await loadDoctorsForBooking(formBranch, nd, formMode);
                    const doc = docs.find((d) => d.id === formDoctorId) || docs[0];
                    if (doc) {
                      setFormDoctorId(doc.id);
                      setFormDoctorName(doc.name);
                      loadSlotsForBooking(formBranch, nd, doc.id, formMode);
                    }
                  }}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs font-bold text-slate-900"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-[11px] font-extrabold text-slate-600 mb-1">
                  <Stethoscope className="w-3 h-3 inline mr-1" />Doctor
                </label>
                <select
                  value={formDoctorId}
                  onChange={(e) => {
                    const doc = availableDoctors.find((d) => d.id === e.target.value);
                    setFormDoctorId(e.target.value);
                    setFormDoctorName(doc?.name || "");
                    loadSlotsForBooking(formBranch, formDate, e.target.value, formMode);
                  }}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs font-bold text-slate-900"
                >
                  {availableDoctors.length === 0 && formDoctorId && (
                    <option value={formDoctorId}>{formDoctorName || "Doctor"}</option>
                  )}
                  {availableDoctors.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="sm:col-span-2">
                <label className="block text-[11px] font-extrabold text-slate-600 mb-1">
                  15-Min Time Slot {loadingSlots ? "(Loading...)" : ""}
                </label>
                {availableSlots.length > 0 ? (
                  <div className="grid grid-cols-4 gap-1.5 max-h-32 overflow-y-auto p-1 border border-slate-200 rounded-lg">
                    {availableSlots.map((s) => (
                      <button
                        key={s.time}
                        type="button"
                        disabled={!s.available}
                        onClick={() => setFormSlot(s.time)}
                        className={`py-1.5 px-1 rounded text-[10.5px] font-extrabold cursor-pointer ${
                          formSlot === s.time
                            ? "bg-sky-600 text-white"
                            : s.available
                              ? "bg-slate-100 text-slate-800 hover:bg-sky-50"
                              : "bg-slate-50 text-slate-300 line-through cursor-not-allowed"
                        }`}
                      >
                        {s.time}
                      </button>
                    ))}
                  </div>
                ) : (
                  <input
                    type="text"
                    value={formSlot}
                    onChange={(e) => setFormSlot(e.target.value)}
                    placeholder="e.g. 10:30 AM"
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs font-bold text-slate-900"
                  />
                )}
              </div>

              <div className="sm:col-span-2">
                <label className="block text-[11px] font-extrabold text-slate-600 mb-1">Concern / Disease</label>
                <input
                  type="text"
                  value={formDiseases}
                  onChange={(e) => setFormDiseases(e.target.value)}
                  placeholder="Optional concern..."
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs font-bold text-slate-900"
                />
              </div>
            </div>

            {bookError && (
              <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-xs font-bold">
                {bookError}
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setBookingEnquiry(null)}
                className="px-4 py-2 rounded-xl border border-slate-300 text-slate-700 text-xs font-bold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={submittingBook}
                onClick={handleConfirmBooking}
                className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold cursor-pointer disabled:opacity-60"
              >
                {submittingBook ? "Booking..." : "Confirm & Book Appointment"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
