"use client";

import React, { useEffect, useState } from "react";
import AdminSidebar from "@/components/AdminSidebar";
import {
  AlertTriangle,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  RotateCcw,
  Save,
  Settings,
} from "lucide-react";

export default function AdminSettingsPage() {
  const [keyId, setKeyId] = useState("");
  const [keySecret, setKeySecret] = useState("");
  const [vpa, setVpa] = useState("");
  const [merchantName, setMerchantName] = useState("");
  const [updatedAt, setUpdatedAt] = useState<string | null>(null);
  const [showSecret, setShowSecret] = useState(false);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  const loadSettings = async () => {
    try {
      setLoading(true);
      const res = await fetch("/api/admin/razorpay-settings", { cache: "no-store" });
      const data = await res.json();
      if (data?.success && data.settings) {
        setKeyId(data.settings.keyId || "");
        setKeySecret(data.settings.keySecret || "");
        setVpa(data.settings.vpa || "");
        setMerchantName(data.settings.merchantName || "");
        setUpdatedAt(data.settings.updatedAt || null);
      }
    } catch {
      setMsg({ type: "err", text: "Failed to load current Razorpay settings." });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadSettings();
  }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(null);
    try {
      setSaving(true);
      const res = await fetch("/api/admin/razorpay-settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ keyId, keySecret, vpa, merchantName, verify: true }),
      });
      const data = await res.json();
      if (data.success) {
        setUpdatedAt(data.settings?.updatedAt || new Date().toISOString());
        setMsg({
          type: "ok",
          text: "Razorpay keys verified & saved! All web, reception, telecaller, and Patient App payments now use the new keys immediately.",
        });
      } else {
        setMsg({ type: "err", text: data.error || "Failed to save Razorpay keys." });
      }
    } catch {
      setMsg({ type: "err", text: "Network error while verifying/saving keys." });
    } finally {
      setSaving(false);
    }
  };

  const handleReset = async () => {
    if (!confirm("Reset Razorpay keys back to the server .env defaults?")) return;
    setMsg(null);
    try {
      setSaving(true);
      const res = await fetch("/api/admin/razorpay-settings", { method: "DELETE" });
      const data = await res.json();
      if (data.success && data.settings) {
        setKeyId(data.settings.keyId || "");
        setKeySecret(data.settings.keySecret || "");
        setVpa(data.settings.vpa || "");
        setMerchantName(data.settings.merchantName || "");
        setUpdatedAt(null);
        setMsg({ type: "ok", text: "Reset to server .env default Razorpay keys." });
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="flex h-screen bg-[#f8fafc] overflow-hidden">
      <AdminSidebar currentPath="/admin/settings" />

      <main className="flex-1 flex flex-col min-w-0 h-full overflow-y-auto">
        <header className="sticky top-0 z-10 bg-white border-b border-slate-200 px-7 py-4 shadow-xs">
          <div className="flex items-center justify-between flex-wrap gap-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-sky-50 border border-sky-200 flex items-center justify-center text-[#0284c7]">
                <Settings className="w-5 h-5" />
              </div>
              <div>
                <h1 className="text-base font-extrabold text-slate-900">
                  Clinic Settings &amp; Razorpay API Keys
                </h1>
                <p className="text-[11.5px] text-slate-500">
                  Update live Razorpay Key ID, Key Secret, UPI VPA, and Merchant Name without restarting the server.
                </p>
              </div>
            </div>
          </div>
        </header>

        <div className="p-7 max-w-3xl space-y-6">
          <form
            onSubmit={handleSave}
            className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs space-y-5"
          >
            <div className="flex items-center justify-between gap-3 pb-4 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <KeyRound className="w-4 h-4 text-[#0284c7]" />
                <h2 className="text-sm font-extrabold text-slate-900">
                  Razorpay Payment Gateway Credentials
                </h2>
              </div>
              {updatedAt && (
                <span className="text-[11px] font-semibold text-slate-500">
                  Last updated: {new Date(updatedAt).toLocaleString("en-IN")}
                </span>
              )}
            </div>

            {msg && (
              <div
                className={`px-4 py-3 rounded-xl border text-xs font-bold flex items-start gap-2 ${
                  msg.type === "ok"
                    ? "bg-emerald-50 border-emerald-200 text-emerald-800"
                    : "bg-rose-50 border-rose-200 text-rose-800"
                }`}
              >
                {msg.type === "ok" ? (
                  <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                ) : (
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                )}
                <span>{msg.text}</span>
              </div>
            )}

            {loading ? (
              <div className="py-8 text-center text-xs text-slate-400">
                Loading Razorpay settings...
              </div>
            ) : (
              <>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 mb-1.5">
                      Razorpay Key ID *
                    </label>
                    <input
                      type="text"
                      required
                      placeholder="rzp_live_..."
                      value={keyId}
                      onChange={(e) => setKeyId(e.target.value)}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-xs font-mono font-bold text-slate-800 focus:outline-none focus:ring-2 focus:ring-sky-500"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 mb-1.5">
                      Razorpay Key Secret *
                    </label>
                    <div className="relative">
                      <input
                        type={showSecret ? "text" : "password"}
                        required
                        placeholder="Enter Key Secret"
                        value={keySecret}
                        onChange={(e) => setKeySecret(e.target.value)}
                        className="w-full pl-3.5 pr-10 py-2.5 rounded-xl border border-slate-200 text-xs font-mono font-bold text-slate-800 focus:outline-none focus:ring-2 focus:ring-sky-500"
                      />
                      <button
                        type="button"
                        onClick={() => setShowSecret((s) => !s)}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                      >
                        {showSecret ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 mb-1.5">
                      UPI VPA (Fallback QR)
                    </label>
                    <input
                      type="text"
                      value={vpa}
                      onChange={(e) => setVpa(e.target.value)}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-xs font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-sky-500"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 mb-1.5">
                      Merchant Display Name
                    </label>
                    <input
                      type="text"
                      value={merchantName}
                      onChange={(e) => setMerchantName(e.target.value)}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-xs font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-sky-500"
                    />
                  </div>
                </div>

                <div className="rounded-xl bg-amber-50 border border-amber-200 p-3.5 text-[11.5px] text-amber-900 space-y-1">
                  <div className="font-extrabold">Important notes when changing Razorpay keys:</div>
                  <ul className="list-disc pl-4 space-y-0.5 text-amber-800">
                    <li>Keys are verified directly against Razorpay before saving — invalid keys are rejected.</li>
                    <li>Unpaid QR codes, payment links, or orders created with an <strong>old</strong> key cannot be checked/verified with the new key; only newly generated payments will use the new key.</li>
                    <li>Make sure your VPS <code>.env</code> is also kept in sync if you reset to defaults later.</li>
                  </ul>
                </div>

                <div className="flex items-center justify-between gap-3 pt-2">
                  <button
                    type="button"
                    onClick={handleReset}
                    disabled={saving}
                    className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-bold text-slate-700 cursor-pointer disabled:opacity-50"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Reset to .env Default</span>
                  </button>

                  <button
                    type="submit"
                    disabled={saving}
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#0284c7] hover:bg-[#0369a1] text-white text-xs font-extrabold shadow-xs cursor-pointer disabled:opacity-50"
                  >
                    <Save className="w-4 h-4" />
                    <span>{saving ? "Verifying & Saving..." : "Verify & Save Keys"}</span>
                  </button>
                </div>
              </>
            )}
          </form>
        </div>
      </main>
    </div>
  );
}
