"use client";

import React, { useEffect, useState } from "react";
import { Gift, Save, Search, Ticket, Users } from "lucide-react";

interface PatientRewardSummary {
  phone: string;
  patientName: string;
  registrationId: string;
  walletCode: string;
  activePoints: number;
}

export default function RewardsManagementView() {
  const [pointsPerAppointment, setPointsPerAppointment] = useState("100");
  const [patients, setPatients] = useState<PatientRewardSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [search, setSearch] = useState("");

  const loadData = async () => {
    try {
      setLoading(true);
      const res = await fetch("/api/admin/rewards");
      const data = await res.json();
      if (data.success) {
        setPointsPerAppointment(String(data.pointsPerAppointment ?? 100));
        setPatients(Array.isArray(data.patients) ? data.patients : []);
      }
    } catch (e) {
      console.error("Failed to load rewards:", e);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const num = Number(pointsPerAppointment);
    if (isNaN(num) || num < 0) {
      alert("Please enter a valid reward points number.");
      return;
    }
    try {
      setSaving(true);
      const res = await fetch("/api/admin/rewards", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pointsPerAppointment: num }),
      });
      const data = await res.json();
      if (data.success) {
        alert(`Saved! Patient App bookings will earn ${data.pointsPerAppointment} points upon completion.`);
      } else {
        alert(data.error || "Failed to save reward points");
      }
    } catch (err: any) {
      alert(err.message || "Network error");
    } finally {
      setSaving(false);
    }
  };

  const filtered = patients.filter((p) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      p.patientName.toLowerCase().includes(q) ||
      p.phone.includes(q) ||
      p.walletCode.toLowerCase().includes(q) ||
      p.registrationId.toLowerCase().includes(q)
    );
  });

  return (
    <main className="flex-1 flex flex-col min-w-0 h-full overflow-y-auto">
      <header className="sticky top-0 z-10 bg-white border-b border-slate-200 px-7 py-4 shadow-xs">
        <div className="flex items-center justify-between flex-wrap gap-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-amber-50 border border-amber-200 flex items-center justify-center text-amber-600">
              <Gift className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-base font-extrabold text-slate-900">
                Patient App Rewards &amp; Wallet Points
              </h1>
              <p className="text-[11.5px] text-slate-500">
                Exclusive to Patient App bookings • Credited only after consultation is Completed • Expires in 4 months
              </p>
            </div>
          </div>
        </div>
      </header>

      <div className="p-7 max-w-6xl space-y-6">
        {/* Configure Points Per Appointment */}
        <form
          onSubmit={handleSave}
          className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs flex flex-wrap items-end justify-between gap-4"
        >
          <div className="space-y-1.5 flex-1 min-w-[260px]">
            <label className="block text-xs font-extrabold text-slate-800">
              Reward Points Per Completed Patient App Appointment
            </label>
            <p className="text-[11px] text-slate-500">
              Patients who book via the Patient App receive these points automatically once their visit is marked Completed (valid for 4 months).
            </p>
            <input
              type="number"
              min={0}
              value={pointsPerAppointment}
              onChange={(e) => setPointsPerAppointment(e.target.value)}
              className="w-full max-w-xs px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm font-black text-amber-700 focus:outline-none focus:ring-2 focus:ring-amber-500"
            />
          </div>

          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#0284c7] hover:bg-[#0369a1] text-white text-xs font-extrabold shadow-xs cursor-pointer disabled:opacity-50"
          >
            <Save className="w-4 h-4" />
            <span>{saving ? "Saving..." : "Save Points"}</span>
          </button>
        </form>

        {/* Patient Reward Points Table */}
        <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between flex-wrap gap-3">
            <div className="flex items-center gap-2">
              <Users className="w-4 h-4 text-[#0284c7]" />
              <h2 className="text-sm font-extrabold text-slate-900">
                Patient Reward Balances ({filtered.length})
              </h2>
            </div>

            <div className="relative w-full sm:w-64">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="Search name, phone, wallet code..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="w-full pl-8 pr-3 py-1.5 rounded-xl border border-slate-200 text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-sky-500"
              />
            </div>
          </div>

          {loading ? (
            <div className="py-12 text-center text-xs font-bold text-slate-400">
              Loading patient rewards...
            </div>
          ) : filtered.length === 0 ? (
            <div className="py-12 text-center text-xs font-semibold text-slate-400">
              No patient reward wallets found yet.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-[10.5px] font-extrabold uppercase text-slate-500">
                    <th className="py-3 px-4">Patient Name</th>
                    <th className="py-3 px-4">Mobile</th>
                    <th className="py-3 px-4">Patient ID</th>
                    <th className="py-3 px-4">Wallet Code</th>
                    <th className="py-3 px-4 text-right">Reward Points</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filtered.map((p) => (
                    <tr key={p.phone} className="hover:bg-slate-50/70">
                      <td className="py-3 px-4 font-bold text-slate-900">{p.patientName}</td>
                      <td className="py-3 px-4 text-slate-600">+91 {p.phone}</td>
                      <td className="py-3 px-4 font-mono text-slate-500">
                        {p.registrationId || "—"}
                      </td>
                      <td className="py-3 px-4">
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-lg bg-slate-100 border border-slate-200 font-mono font-extrabold text-slate-800">
                          <Ticket className="w-3 h-3 text-amber-600" />
                          {p.walletCode}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right font-black text-amber-700 text-sm">
                        {p.activePoints}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </main>
  );
}
