"use client";

import React, { useState, useEffect } from "react";
import { X, Info, Calendar, Clock, Edit3, CheckCircle2, History } from "lucide-react";

export const STANDARD_CALL_OUTCOMES = [
  "Interested",
  "Callback",
  "Not Interested",
  "No Response",
  "Switched Off / Busy",
  "Other",
];

function formatDateDMY(raw?: string): string {
  const s = String(raw || "").trim();
  if (!s) return "—";
  const iso = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (iso) return `${iso[3]}/${iso[2]}/${iso[1]}`;
  const dmy = s.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})/);
  if (dmy) {
    const dd = dmy[1].padStart(2, "0");
    const mm = dmy[2].padStart(2, "0");
    const yy = dmy[3].length === 2 ? `20${dmy[3]}` : dmy[3];
    return `${dd}/${mm}/${yy}`;
  }
  const dt = new Date(s);
  if (!isNaN(dt.getTime())) {
    return dt.toLocaleString("en-GB", {
      timeZone: "Asia/Kolkata",
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      hour12: true,
    });
  }
  return s;
}

function toInputYMD(raw?: string): string {
  const s = String(raw || "").trim();
  if (!s) return "";
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  const dmy = s.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})/);
  if (dmy) {
    const dd = dmy[1].padStart(2, "0");
    const mm = dmy[2].padStart(2, "0");
    const yy = dmy[3].length === 2 ? `20${dmy[3]}` : dmy[3];
    return `${yy}-${mm}-${dd}`;
  }
  return "";
}

export function CallLogHistoryModal({
  log,
  onClose,
}: {
  log: any | null;
  onClose: () => void;
}) {
  if (!log) return null;

  const historyList: any[] =
    Array.isArray(log.updateHistory) && log.updateHistory.length > 0
      ? log.updateHistory
      : [
          {
            updatedAt: log.createdAt || log.dateTime,
            updatedBy: log.agentName || "Telecaller",
            callOutcome: log.callOutcome,
            followUpDate: log.followUpDate,
            followUpTime: log.followUpTime,
            notes: log.notes,
          },
        ];

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-lg overflow-hidden animate-in fade-in zoom-in-95 duration-150">
        <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between bg-slate-50/70">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-sky-100 text-[#0284c7] flex items-center justify-center">
              <Info className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-extrabold text-slate-900">Call Update History</h3>
              <p className="text-[11px] text-slate-500 font-medium">
                {log.patientName} • {log.phone} • {log.branch || "Clinic"}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 max-h-[65vh] overflow-y-auto space-y-3">
          <div className="p-3 rounded-xl bg-sky-50/70 border border-sky-200/70 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div>
              <span className="text-[10px] font-bold uppercase text-sky-700 block">Current Outcome</span>
              <span className="font-extrabold text-slate-900">{log.callOutcome || "—"}</span>
            </div>
            <div>
              <span className="text-[10px] font-bold uppercase text-sky-700 block">Follow-up Date</span>
              <span className="font-bold text-slate-900">
                {log.followUpDate ? formatDateDMY(log.followUpDate) : "Not set"}
                {log.followUpTime ? ` (${log.followUpTime})` : ""}
              </span>
            </div>
            <div>
              <span className="text-[10px] font-bold uppercase text-sky-700 block">Agent</span>
              <span className="font-bold text-slate-900">{log.agentName || "Telecaller"}</span>
            </div>
          </div>

          <div className="flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-slate-500 pt-1">
            <History className="w-3.5 h-3.5 text-[#0284c7]" />
            <span>Timeline ({historyList.length})</span>
          </div>

          <div className="space-y-2.5">
            {historyList.map((entry, idx) => (
              <div
                key={idx}
                className="p-3 rounded-xl border border-slate-200 bg-slate-50/60 space-y-1.5"
              >
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <span className="px-2 py-0.5 rounded-full text-[10.5px] font-extrabold bg-white border border-slate-200 text-slate-800">
                    {entry.callOutcome || "Updated"}
                  </span>
                  <span className="text-[10.5px] text-slate-500 font-medium">
                    {formatDateDMY(entry.updatedAt)} • By <strong className="text-slate-700">{entry.updatedBy || "Telecaller"}</strong>
                  </span>
                </div>
                {entry.followUpDate && (
                  <div className="text-[11px] font-semibold text-sky-700 flex items-center gap-1">
                    <Calendar className="w-3 h-3" />
                    <span>
                      Follow-up: {formatDateDMY(entry.followUpDate)}
                      {entry.followUpTime ? ` at ${entry.followUpTime}` : ""}
                    </span>
                  </div>
                )}
                <p className="text-xs text-slate-700 leading-relaxed">{entry.notes || "—"}</p>
              </div>
            ))}
          </div>
        </div>

        <div className="px-5 py-3 border-t border-slate-100 bg-slate-50/60 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 rounded-xl bg-slate-900 text-white text-xs font-bold hover:bg-slate-800 cursor-pointer"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}

export function CallLogUpdateModal({
  log,
  updatedByName,
  onClose,
  onUpdated,
}: {
  log: any | null;
  updatedByName?: string;
  onClose: () => void;
  onUpdated: (updatedLog: any) => void;
}) {
  const [outcome, setOutcome] = useState("Interested");
  const [customOutcome, setCustomOutcome] = useState("");
  const [followUpDate, setFollowUpDate] = useState("");
  const [followUpTime, setFollowUpTime] = useState("");
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!log) return;
    const rawOutcome = String(log.callOutcome || "Interested").trim();
    const matchedStandard = STANDARD_CALL_OUTCOMES.find(
      (o) => o.toLowerCase() === rawOutcome.toLowerCase() || (o === "Callback" && rawOutcome.toLowerCase().includes("callback"))
    );
    if (matchedStandard && matchedStandard !== "Other") {
      setOutcome(matchedStandard);
      setCustomOutcome("");
    } else {
      setOutcome("Other");
      setCustomOutcome(rawOutcome === "Other" ? "" : rawOutcome);
    }
    setFollowUpDate(toInputYMD(log.followUpDate));
    setFollowUpTime(log.followUpTime || "");
    setNotes(log.notes || "");
  }, [log]);

  if (!log) return null;

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const finalOutcome = outcome === "Other" ? customOutcome.trim() : outcome;
    if (!finalOutcome) {
      alert("Please select or specify a Call Outcome.");
      return;
    }
    setSaving(true);
    try {
      const res = await fetch("/api/telecaller/call-logs", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: log.id,
          callOutcome: finalOutcome,
          followUpDate: outcome === "Not Interested" ? "" : followUpDate,
          followUpTime: outcome === "Not Interested" ? "" : followUpTime,
          notes: notes.trim(),
          updatedBy: updatedByName || log.agentName || "Telecaller",
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        alert(data.error || "Failed to update call status.");
        return;
      }
      onUpdated(data.log);
      onClose();
    } catch (err: any) {
      alert(err.message || "Network error updating call status.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden animate-in fade-in zoom-in-95 duration-150">
        <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between bg-slate-50/70">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-emerald-100 text-emerald-700 flex items-center justify-center">
              <Edit3 className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-extrabold text-slate-900">Update Call Status</h3>
              <p className="text-[11px] text-slate-500 font-medium">
                {log.patientName} • {log.phone}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSave} className="p-5 space-y-4 text-xs">
          <div>
            <label className="block font-bold text-slate-700 mb-1.5">
              Call Outcome <span className="text-rose-500">*</span>
            </label>
            <select
              required
              value={outcome}
              onChange={(e) => setOutcome(e.target.value)}
              className="w-full px-3 py-2.5 rounded-xl border border-slate-200 bg-slate-50 font-bold text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#0284c7]/20 focus:border-[#0284c7]"
            >
              {STANDARD_CALL_OUTCOMES.map((oc) => (
                <option key={oc} value={oc}>
                  {oc}
                </option>
              ))}
            </select>
          </div>

          {outcome === "Other" && (
            <div>
              <label className="block font-bold text-slate-700 mb-1.5">
                Specify Other Outcome <span className="text-rose-500">*</span>
              </label>
              <input
                type="text"
                required
                value={customOutcome}
                onChange={(e) => setCustomOutcome(e.target.value)}
                placeholder="Enter custom call outcome..."
                className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 font-semibold text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#0284c7]/20 focus:border-[#0284c7]"
              />
            </div>
          )}

          {outcome !== "Not Interested" && (
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block font-bold text-slate-700 mb-1.5 flex items-center gap-1">
                  <Calendar className="w-3.5 h-3.5 text-[#0284c7]" />
                  <span>Follow-up Date (Calendar)</span>
                </label>
                <input
                  type="date"
                  value={followUpDate}
                  onChange={(e) => setFollowUpDate(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 font-bold text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#0284c7]/20 focus:border-[#0284c7]"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1.5 flex items-center gap-1">
                  <Clock className="w-3.5 h-3.5 text-[#0284c7]" />
                  <span>Follow-up Time</span>
                </label>
                <input
                  type="time"
                  value={followUpTime}
                  onChange={(e) => setFollowUpTime(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 font-bold text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#0284c7]/20 focus:border-[#0284c7]"
                />
              </div>
            </div>
          )}

          <div>
            <label className="block font-bold text-slate-700 mb-1.5">
              Call Discussion &amp; Outcome Notes
            </label>
            <textarea
              rows={3}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Enter updated discussion & outcome notes..."
              className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 font-medium text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#0284c7]/20 focus:border-[#0284c7]"
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl border border-slate-200 text-slate-600 font-bold hover:bg-slate-50 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 rounded-xl bg-[#0284c7] hover:bg-[#0369a1] text-white font-bold flex items-center gap-1.5 shadow-sm disabled:opacity-50 cursor-pointer"
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>{saving ? "Saving..." : "Save Update"}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
