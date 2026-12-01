"use client";

import React, { useState, useEffect } from "react";
import { Phone, X, AlertCircle, CheckCircle2 } from "lucide-react";
import { PhoneLogItem } from "@/utils/sourceLog";

interface ChangeMobileModalProps {
  isOpen: boolean;
  regId: string;
  patientName: string;
  currentPhone: string;
  role?: "RECEPTION" | "HR" | "ADMIN";
  onClose: () => void;
  onSuccess: (newPhone: string, phoneLogs?: PhoneLogItem[]) => void;
}

export default function ChangeMobileModal({
  isOpen,
  regId,
  patientName,
  currentPhone,
  role,
  onClose,
  onSuccess,
}: ChangeMobileModalProps) {
  const [newPhone, setNewPhone] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (isOpen) {
      setNewPhone("");
      setError("");
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const cleanOld = String(currentPhone || "").replace(/\D/g, "").slice(-10);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const digits = newPhone.replace(/\D/g, "").slice(-10);
    if (digits.length !== 10) {
      setError("Please enter a valid 10-digit mobile number.");
      return;
    }
    if (digits === cleanOld) {
      setError("New mobile number must be different from the current number.");
      return;
    }

    try {
      setSaving(true);
      setError("");
      const staffRole =
        role ||
        (typeof window !== "undefined" && localStorage.getItem("staff_role")) ||
        "RECEPTION";
      const staffName =
        (typeof window !== "undefined" && localStorage.getItem("staff_name")) ||
        undefined;
      const res = await fetch("/api/reception/patients/manage", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "UPDATE_PHONE",
          regId,
          newPhone: digits,
          oldPhone: cleanOld,
          patientName,
          changedByRole: staffRole,
          changedByName: staffName,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        setError(data?.error || "Failed to update mobile number.");
        return;
      }
      onSuccess(digits, Array.isArray(data.phoneLogs) ? data.phoneLogs : undefined);
      onClose();
    } catch (err: any) {
      setError(err?.message || "Network error updating mobile number.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-2xl bg-white border border-slate-200 shadow-xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between bg-slate-50/70">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-sky-100 text-[#0284c7] flex items-center justify-center">
              <Phone className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-extrabold text-slate-900">Change Mobile Number</h3>
              <p className="text-[11px] font-semibold text-slate-500">
                {patientName} • ID: {regId}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/70 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-[11px] text-amber-800 font-medium leading-relaxed">
            Old number (<strong>{cleanOld ? `+91 ${cleanOld}` : "N/A"}</strong>) will be disconnected from{" "}
            <strong>{regId}</strong>. The Patient ID, prescriptions, and all history will continue under the new mobile number.
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1.5">
              New 10-Digit Mobile Number *
            </label>
            <div className="flex items-center rounded-xl border border-slate-300 bg-white focus-within:border-[#0284c7] focus-within:ring-2 focus-within:ring-sky-500/20 overflow-hidden">
              <span className="px-3 py-2.5 bg-slate-50 border-r border-slate-200 text-xs font-bold text-slate-500">
                +91
              </span>
              <input
                type="tel"
                maxLength={10}
                value={newPhone}
                onChange={(e) => setNewPhone(e.target.value.replace(/\D/g, "").slice(0, 10))}
                placeholder="Enter 10-digit mobile number"
                className="w-full px-3 py-2.5 text-sm font-bold text-slate-900 outline-none"
                autoFocus
              />
            </div>
          </div>

          {error && (
            <div className="flex items-center gap-2 p-2.5 rounded-lg bg-red-50 border border-red-200 text-xs font-semibold text-red-700">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl text-xs font-bold text-slate-600 bg-slate-100 hover:bg-slate-200 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 rounded-xl text-xs font-extrabold text-white bg-[#0284c7] hover:bg-[#0369a1] disabled:opacity-50 flex items-center gap-1.5 cursor-pointer"
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>{saving ? "Updating..." : "Update Mobile Number"}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

