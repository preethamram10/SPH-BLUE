"use client";

import React, { useEffect, useState, useCallback } from "react";
import { Activity, CheckCircle2, RefreshCw, Send } from "lucide-react";
import TelecallerSidebar from "@/components/telecaller/TelecallerSidebar";

function getTodayYMD() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export default function TelecallerDailyActivitiesPage() {
  const [staffId, setStaffId] = useState("");
  const [staffName, setStaffName] = useState("Telecaller");
  const [branch, setBranch] = useState("KPHB Branch");
  const [date, setDate] = useState(getTodayYMD());

  const [totalCalls, setTotalCalls] = useState("0");
  const [followUps, setFollowUps] = useState("0");
  const [contacts, setContacts] = useState("0");
  const [gReviews, setGReviews] = useState("0");
  const [videoReviews, setVideoReviews] = useState("0");
  const [workNotes, setWorkNotes] = useState("");

  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    try {
      setStaffId(localStorage.getItem("telecaller_id") || "");
      setStaffName(
        localStorage.getItem("telecaller_name") ||
          localStorage.getItem("user_name") ||
          "Telecaller"
      );
      setBranch(
        localStorage.getItem("branch_name") ||
          localStorage.getItem("user_assigned_branch") ||
          "KPHB Branch"
      );
    } catch {}
  }, []);

  const fetchDailyWork = useCallback(async () => {
    if (!staffId) return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(
        `/api/staff/daily-work?staffId=${encodeURIComponent(staffId)}&date=${encodeURIComponent(date)}`,
        { cache: "no-store" }
      );
      const data = await res.json();
      const rec = data?.report || data?.record || (Array.isArray(data?.reports) ? data.reports[0] : null);
      if (rec) {
        setTotalCalls(String(rec.totalCalls ?? 0));
        setFollowUps(String(rec.followUps ?? 0));
        setContacts(String(rec.contacts ?? 0));
        setGReviews(String(rec.gReviews ?? 0));
        setVideoReviews(String(rec.videoReviews ?? 0));
        setWorkNotes(String(rec.workNotes ?? rec.digitalWork ?? ""));
      }
    } catch (e: any) {
      setError(e?.message || "Failed to load daily activities");
    } finally {
      setLoading(false);
    }
  }, [staffId, date]);

  useEffect(() => {
    fetchDailyWork();
  }, [fetchDailyWork]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!staffId) {
      setError("Telecaller ID not found. Please sign in again.");
      return;
    }
    setSaving(true);
    setError(null);
    setMessage(null);
    try {
      const res = await fetch("/api/staff/daily-work/submit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          staffId,
          staffName,
          branch,
          date,
          totalCalls: Number(totalCalls) || 0,
          followUps: Number(followUps) || 0,
          contacts: Number(contacts) || 0,
          gReviews: Number(gReviews) || 0,
          videoReviews: Number(videoReviews) || 0,
          digitalWork: workNotes.trim(),
          workNotes: workNotes.trim(),
        }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setMessage("Daily activities report submitted successfully!");
      } else {
        setError(data.error || "Failed to submit daily activities");
      }
    } catch (e: any) {
      setError(e?.message || "Failed to submit daily activities");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="flex h-screen bg-[#f8fafc] text-slate-800 overflow-hidden font-sans">
      <TelecallerSidebar activeTab="daily_activities" />

      <main className="flex-1 flex flex-col min-w-0 h-full overflow-y-auto">
        <header className="sticky top-0 z-10 bg-white border-b border-slate-200 px-6 py-4 shadow-2xs flex items-center justify-between flex-wrap gap-3">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-sky-50 text-[#0284c7] border border-sky-200 flex items-center justify-center">
              <Activity className="w-4 h-4" />
            </div>
            <div>
              <h1 className="text-base font-extrabold text-slate-900">Daily Activities</h1>
              <p className="text-[11.5px] text-slate-500">
                Submit your daily telecaller calls, follow-ups & activity report
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <input
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-bold text-slate-800"
            />
            <button
              type="button"
              onClick={fetchDailyWork}
              disabled={loading}
              className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-bold text-slate-700 flex items-center gap-1.5 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin text-sky-600" : ""}`} />
              <span>Refresh</span>
            </button>
          </div>
        </header>

        <div className="p-6 max-w-3xl w-full mx-auto space-y-4">
          {message && (
            <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-bold flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>{message}</span>
            </div>
          )}
          {error && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-bold">
              {error}
            </div>
          )}

          <form
            onSubmit={handleSubmit}
            className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs space-y-4"
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              <div>
                <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1">
                  Total Calls
                </label>
                <input
                  type="number"
                  min={0}
                  value={totalCalls}
                  onChange={(e) => setTotalCalls(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-sm font-bold text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-sky-500/20"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1">
                  Follow-ups Done
                </label>
                <input
                  type="number"
                  min={0}
                  value={followUps}
                  onChange={(e) => setFollowUps(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-sm font-bold text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-sky-500/20"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1">
                  New Contacts
                </label>
                <input
                  type="number"
                  min={0}
                  value={contacts}
                  onChange={(e) => setContacts(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-sm font-bold text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-sky-500/20"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1">
                  Google Reviews
                </label>
                <input
                  type="number"
                  min={0}
                  value={gReviews}
                  onChange={(e) => setGReviews(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-sm font-bold text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-sky-500/20"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1">
                  Video Reviews
                </label>
                <input
                  type="number"
                  min={0}
                  value={videoReviews}
                  onChange={(e) => setVideoReviews(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-sm font-bold text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-sky-500/20"
                />
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1">
                Activity Notes / Summary
              </label>
              <textarea
                rows={4}
                value={workNotes}
                onChange={(e) => setWorkNotes(e.target.value)}
                placeholder="Write summary of today's calls, bookings, and pending follow-ups..."
                className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-xs font-medium text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-sky-500/20"
              />
            </div>

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={saving}
                className="px-5 py-2.5 rounded-xl bg-[#0284c7] hover:bg-[#0369a1] text-white text-xs font-extrabold flex items-center gap-2 shadow-xs cursor-pointer disabled:opacity-60"
              >
                <Send className="w-3.5 h-3.5" />
                <span>{saving ? "Submitting..." : "Submit Daily Activity"}</span>
              </button>
            </div>
          </form>
        </div>
      </main>
    </div>
  );
}
