"use client";

import React from "react";
import {
  PATIENT_SOURCE_OPTIONS,
  SourceLogItem,
  formatSourceRoleLabel,
  isStaffSourceLocked,
} from "@/utils/sourceLog";

interface PatientSourceCellProps {
  regId: string;
  phone: string;
  patientName: string;
  source?: string;
  sourceLogs?: SourceLogItem[];
  sourceLockedForStaff?: boolean;
  role: "RECEPTION" | "HR" | "ADMIN";
  onUpdated: (next: {
    source: string;
    sourceLogs?: SourceLogItem[];
    sourceLockedForStaff?: boolean;
  }) => void;
}

export default function PatientSourceCell({
  regId,
  phone,
  patientName,
  source,
  sourceLogs = [],
  sourceLockedForStaff = false,
  role,
  onUpdated,
}: PatientSourceCellProps) {
  const currentSource = source || "Walk-in";
  const locked =
    role !== "ADMIN" &&
    isStaffSourceLocked({ sourceLockedForStaff, sourceLogs });

  const handleChange = async (nextSource: string) => {
    if (nextSource === currentSource) return;
    onUpdated({ source: nextSource, sourceLogs, sourceLockedForStaff });
    try {
      const staffName =
        (typeof window !== "undefined" && localStorage.getItem("staff_name")) ||
        undefined;
      const res = await fetch("/api/reception/appointments", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "UPDATE_SOURCE",
          regId,
          phone,
          patientName,
          source: nextSource,
          changedByRole: role,
          changedByName: staffName,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        onUpdated({
          source: currentSource,
          sourceLogs: data.sourceLogs || sourceLogs,
          sourceLockedForStaff: Boolean(data.locked || data.sourceLockedForStaff),
        });
        if (data?.error) alert(data.error);
      } else {
        onUpdated({
          source: nextSource,
          sourceLogs: Array.isArray(data.sourceLogs) ? data.sourceLogs : sourceLogs,
          sourceLockedForStaff: Boolean(data.sourceLockedForStaff),
        });
      }
    } catch {
      onUpdated({ source: currentSource, sourceLogs, sourceLockedForStaff });
    }
  };

  return (
    <div className="space-y-1.5">
      <div className="flex items-center gap-1.5">
        <select
          value={currentSource}
          disabled={locked}
          title={
            locked
              ? "Locked: Source can only be changed once by Reception/HR. Contact Admin."
              : "Change patient source"
          }
          onChange={(e) => handleChange(e.target.value)}
          className={`px-2 py-1 rounded-lg text-[11px] font-bold border focus:outline-none focus:ring-2 focus:ring-sky-500 ${
            locked
              ? "bg-slate-100 text-slate-500 border-slate-200 cursor-not-allowed opacity-80"
              : "bg-slate-100 text-slate-800 border-slate-200 cursor-pointer"
          }`}
        >
          {[
            ...PATIENT_SOURCE_OPTIONS,
            ...(currentSource && !PATIENT_SOURCE_OPTIONS.includes(currentSource)
              ? [currentSource]
              : []),
          ].map((src) => (
            <option key={src} value={src}>
              {src}
            </option>
          ))}
        </select>
        {locked && (
          <span className="px-1.5 py-0.5 rounded bg-amber-50 border border-amber-200 text-[9.5px] font-bold text-amber-700 whitespace-nowrap">
            Locked
          </span>
        )}
      </div>

      {sourceLogs.length > 0 && (
        <div className="space-y-1">
          {sourceLogs.map((log) => (
            <div
              key={log.id}
              className="text-[10px] leading-tight text-slate-500 bg-slate-50 border border-slate-200/70 rounded px-1.5 py-1"
            >
              <span className="font-bold text-slate-700">
                {log.previousSource} → {log.newSource}
              </span>{" "}
              <span className="font-semibold text-[#0284c7]">
                by {formatSourceRoleLabel(log.changedByRole)}
              </span>
              <div className="text-[9.5px] text-slate-400">
                {log.displayDateTime}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

