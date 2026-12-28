"use client";

import React, { useEffect, useMemo, useState, useCallback } from "react";
import AdminSidebar from "@/components/AdminSidebar";
import BranchGeoLockFields from "@/components/BranchGeoLockFields";
import { Shield, Search, RefreshCw, KeyRound, Copy, Check, Phone, Building2, Clock, MapPin, Save } from "lucide-react";

interface BranchGeoRow {
  id: string;
  name: string;
  phone: string;
  geoLockEnabled: boolean;
  latitude: string;
  longitude: string;
  allowedRadiusMeters: string;
  allowedIpsText: string;
}

interface StaffOtpRow {
  id: string;
  name: string;
  phone: string;
  category: string;
  branchName: string;
  telecallerId?: string;
  accessRevoked?: boolean;
  activeOtp: {
    otp: string;
    expiresAt: number;
    expiresInSeconds: number;
  } | null;
  loginAck?: {
    usedOtp: string;
    usedAt: number;
  } | null;
}

const ROLE_TABS = ["ALL", "DOCTOR", "STAFF", "TELECALLER", "RECEPTION", "HR"] as const;

export default function AdminGenerateOtpPage() {
  const [activeTab, setActiveTab] = useState<"otp" | "geo">("otp");
  const [employees, setEmployees] = useState<StaffOtpRow[]>([]);
  const [branchesGeo, setBranchesGeo] = useState<BranchGeoRow[]>([]);
  const [loadingGeo, setLoadingGeo] = useState(false);
  const [savingBranchId, setSavingBranchId] = useState<string | null>(null);
  const [savedBranchId, setSavedBranchId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState<(typeof ROLE_TABS)[number]>("ALL");
  const [generatingId, setGeneratingId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [ackPopup, setAckPopup] = useState<StaffOtpRow | null>(null);
  const seenAckRef = React.useRef<Set<string>>(new Set());

  const fetchEmployees = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const res = await fetch("/api/admin/generate-otp", { cache: "no-store" });
      const data = await res.json();
      if (data?.success && Array.isArray(data.employees)) {
        setEmployees(data.employees);
        const newlyAcked = (data.employees as StaffOtpRow[]).find(
          (e) => e.loginAck && !seenAckRef.current.has(`${e.id}:${e.loginAck.usedAt}`)
        );
        if (newlyAcked && newlyAcked.loginAck) {
          seenAckRef.current.add(`${newlyAcked.id}:${newlyAcked.loginAck.usedAt}`);
          setAckPopup(newlyAcked);
        }
      }
    } catch (err) {
      if (!silent) console.error("Failed to fetch staff for OTP:", err);
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  const fetchBranchesGeo = useCallback(async () => {
    setLoadingGeo(true);
    try {
      const res = await fetch("/api/branches", { cache: "no-store" });
      const data = await res.json();
      const list = data?.data || data?.branches || [];
      if (Array.isArray(list)) {
        setBranchesGeo(
          list.map((b: any) => ({
            id: b.id,
            name: b.name,
            phone: b.phone || "",
            geoLockEnabled: Boolean(b.geoLockEnabled),
            latitude: b.latitude !== undefined ? String(b.latitude) : "",
            longitude: b.longitude !== undefined ? String(b.longitude) : "",
            allowedRadiusMeters: b.allowedRadiusMeters !== undefined ? String(b.allowedRadiusMeters) : "150",
            allowedIpsText: Array.isArray(b.allowedIps) ? b.allowedIps.join(", ") : "",
          }))
        );
      }
    } catch (err) {
      console.error("Failed to fetch branches for geo:", err);
    } finally {
      setLoadingGeo(false);
    }
  }, []);

  useEffect(() => {
    fetchEmployees(false);
    fetchBranchesGeo();
    const poll = setInterval(() => {
      if (typeof document === "undefined" || !document.hidden) {
        fetchEmployees(true);
      }
    }, 15000);
    return () => clearInterval(poll);
  }, [fetchEmployees, fetchBranchesGeo]);

  const updateBranchGeoField = (id: string, patch: Partial<BranchGeoRow>) => {
    setBranchesGeo((prev) => prev.map((b) => (b.id === id ? { ...b, ...patch } : b)));
  };

  const handleSaveBranchGeo = async (b: BranchGeoRow) => {
    setSavingBranchId(b.id);
    try {
      const res = await fetch("/api/branches", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: b.id,
          geoLockEnabled: b.geoLockEnabled,
          ...(b.latitude.trim() ? { latitude: Number(b.latitude.trim()) } : {}),
          ...(b.longitude.trim() ? { longitude: Number(b.longitude.trim()) } : {}),
          allowedRadiusMeters: Number(b.allowedRadiusMeters) || 150,
          allowedIps: b.allowedIpsText.split(",").map((s) => s.trim()).filter(Boolean),
        }),
      });
      if (res.ok) {
        setSavedBranchId(b.id);
        setTimeout(() => setSavedBranchId((cur) => (cur === b.id ? null : cur)), 2500);
      } else {
        const err = await res.json();
        alert(err?.error || "Failed to save geo settings");
      }
    } catch {
      alert("Network error while saving geo settings");
    } finally {
      setSavingBranchId(null);
    }
  };

  const handleClearAck = async (emp: StaffOtpRow) => {
    setAckPopup(null);
    setEmployees((prev) => prev.map((r) => (r.id === emp.id ? { ...r, loginAck: null } : r)));
    try {
      await fetch("/api/admin/generate-otp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "clear_ack", phone: emp.phone }),
      });
    } catch {}
  };

  useEffect(() => {
    const timer = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  const handleGenerateOtp = async (emp: StaffOtpRow) => {
    setGeneratingId(emp.id);
    try {
      const res = await fetch("/api/admin/generate-otp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ employeeId: emp.id, phone: emp.phone }),
      });
      const data = await res.json();
      if (!res.ok || !data?.success) {
        alert(data?.error || "Failed to generate OTP");
        return;
      }
      setEmployees((prev) =>
        prev.map((row) =>
          row.id === emp.id
            ? {
                ...row,
                activeOtp: {
                  otp: data.otp,
                  expiresAt: data.expiresAt,
                  expiresInSeconds: data.expiresInSeconds,
                },
                loginAck: null,
              }
            : row
        )
      );
    } catch (err: any) {
      alert(err?.message || "Network error generating OTP");
    } finally {
      setGeneratingId(null);
    }
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return employees.filter((e) => {
      if (roleFilter !== "ALL" && e.category !== roleFilter) return false;
      if (!q) return true;
      return (
        e.name.toLowerCase().includes(q) ||
        e.phone.toLowerCase().includes(q) ||
        e.category.toLowerCase().includes(q) ||
        e.branchName.toLowerCase().includes(q)
      );
    });
  }, [employees, search, roleFilter]);

  const formatRemaining = (expiresAt?: number) => {
    if (!expiresAt) return "";
    const diff = Math.max(0, Math.ceil((expiresAt - nowMs) / 1000));
    if (diff <= 0) return "Expired";
    const m = Math.floor(diff / 60);
    const s = diff % 60;
    return `${m}:${String(s).padStart(2, "0")}`;
  };

  return (
    <div className="flex h-screen bg-[#f8fafc] text-slate-800 overflow-hidden font-sans">
      <AdminSidebar currentPath="/admin/generate-otp" />

      <main className="flex-1 flex flex-col min-w-0 h-full overflow-y-auto">
        <header className="sticky top-0 z-10 bg-white border-b border-slate-200 px-7 py-4 shadow-xs">
          <div className="flex items-center justify-between flex-wrap gap-4">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-sky-50 text-[#0284c7] flex items-center justify-center">
                <Shield className="w-4.5 h-4.5" />
              </div>
              <div>
                <h1 className="text-base font-extrabold text-slate-900">Generate Staff OTP</h1>
                <p className="text-[11.5px] text-slate-500">
                  Generate single-use login OTPs for Staff, Doctors, Telecallers, Reception &amp; HR (skips SMS for that number &amp; expires immediately on login)
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <div className="inline-flex rounded-xl bg-slate-100 p-1 border border-slate-200">
                <button
                  type="button"
                  onClick={() => setActiveTab("otp")}
                  className={`px-3.5 py-1.5 rounded-lg text-xs font-extrabold flex items-center gap-1.5 transition cursor-pointer ${
                    activeTab === "otp"
                      ? "bg-[#0284c7] text-white shadow-xs"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  <KeyRound className="w-3.5 h-3.5" />
                  <span>OTP</span>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab("geo")}
                  className={`px-3.5 py-1.5 rounded-lg text-xs font-extrabold flex items-center gap-1.5 transition cursor-pointer ${
                    activeTab === "geo"
                      ? "bg-[#0284c7] text-white shadow-xs"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  <MapPin className="w-3.5 h-3.5" />
                  <span>Geo-Tagging</span>
                </button>
              </div>

              <button
                type="button"
                onClick={() => (activeTab === "otp" ? fetchEmployees(false) : fetchBranchesGeo())}
                disabled={loading || loadingGeo}
                className="px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-extrabold text-slate-700 flex items-center gap-1.5 cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${(loading || loadingGeo) ? "animate-spin text-sky-600" : ""}`} />
                <span>Refresh</span>
              </button>
            </div>
          </div>
        </header>

        <div className="p-7 space-y-5">
          {activeTab === "geo" ? (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              {branchesGeo.map((b) => (
                <div key={b.id} className="bg-white rounded-2xl border border-slate-200 p-5 shadow-2xs space-y-4">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-black text-slate-900">{b.name}</h3>
                      <p className="text-[11px] text-slate-500 font-semibold">{b.phone}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleSaveBranchGeo(b)}
                      disabled={savingBranchId === b.id}
                      className="px-3.5 py-1.5 rounded-xl bg-[#0284c7] hover:bg-[#0369a1] text-white text-xs font-extrabold flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                    >
                      {savedBranchId === b.id ? (
                        <>
                          <Check className="w-3.5 h-3.5" />
                          <span>Saved</span>
                        </>
                      ) : (
                        <>
                          <Save className="w-3.5 h-3.5" />
                          <span>{savingBranchId === b.id ? "Saving..." : "Save Settings"}</span>
                        </>
                      )}
                    </button>
                  </div>

                  <BranchGeoLockFields
                    geoLockEnabled={b.geoLockEnabled}
                    onToggleGeoLock={(val) => updateBranchGeoField(b.id, { geoLockEnabled: val })}
                    latitude={b.latitude}
                    onChangeLatitude={(val) => updateBranchGeoField(b.id, { latitude: val })}
                    longitude={b.longitude}
                    onChangeLongitude={(val) => updateBranchGeoField(b.id, { longitude: val })}
                    allowedRadiusMeters={b.allowedRadiusMeters}
                    onChangeRadius={(val) => updateBranchGeoField(b.id, { allowedRadiusMeters: val })}
                    allowedIpsText={b.allowedIpsText}
                    onChangeAllowedIpsText={(val) => updateBranchGeoField(b.id, { allowedIpsText: val })}
                  />
                </div>
              ))}
            </div>
          ) : (
          <>
          {/* Filters */}
          <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-2xs flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap gap-1.5">
              {ROLE_TABS.map((role) => (
                <button
                  key={role}
                  type="button"
                  onClick={() => setRoleFilter(role)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-extrabold transition cursor-pointer ${
                    roleFilter === role
                      ? "bg-[#0284c7] text-white shadow-xs"
                      : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                  }`}
                >
                  {role === "ALL" ? `All Staff (${employees.length})` : role}
                </button>
              ))}
            </div>

            <div className="relative min-w-[260px]">
              <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search name, phone, branch..."
                className="w-full pl-8 pr-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-xs font-bold text-slate-800 focus:bg-white focus:outline-none focus:ring-2 focus:ring-sky-500/20"
              />
            </div>
          </div>

          {/* Employee OTP Table */}
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xs overflow-hidden">
            {loading ? (
              <div className="p-12 text-center text-xs font-semibold text-slate-400">
                Loading active employees...
              </div>
            ) : filtered.length === 0 ? (
              <div className="p-12 text-center text-xs font-semibold text-slate-400">
                No active employees match your filter.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-[10px] font-black uppercase tracking-wider text-slate-500">
                      <th className="py-3 px-4">Employee</th>
                      <th className="py-3 px-4">Role</th>
                      <th className="py-3 px-4">Branch</th>
                      <th className="py-3 px-4">Mobile Number</th>
                      <th className="py-3 px-4">Active Admin OTP</th>
                      <th className="py-3 px-4 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-xs">
                    {filtered.map((emp) => {
                      const rem = emp.activeOtp ? formatRemaining(emp.activeOtp.expiresAt) : "";
                      const isActive = Boolean(emp.activeOtp && rem !== "Expired");
                      return (
                        <tr key={emp.id} className="hover:bg-sky-50/30">
                          <td className="py-3 px-4">
                            <div className="font-extrabold text-slate-900">{emp.name}</div>
                            {emp.accessRevoked && (
                              <span className="inline-block mt-0.5 px-1.5 py-0.5 rounded bg-rose-50 text-rose-700 border border-rose-200 text-[9.5px] font-bold">
                                Access Revoked
                              </span>
                            )}
                          </td>
                          <td className="py-3 px-4">
                            <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 font-extrabold text-[10.5px]">
                              {emp.category}
                            </span>
                          </td>
                          <td className="py-3 px-4 text-slate-600 font-semibold">
                            <span className="inline-flex items-center gap-1">
                              <Building2 className="w-3.5 h-3.5 text-slate-400" />
                              {emp.branchName}
                            </span>
                          </td>
                          <td className="py-3 px-4 font-mono font-bold text-slate-800">
                            <span className="inline-flex items-center gap-1">
                              <Phone className="w-3.5 h-3.5 text-sky-600" />
                              {emp.phone || "—"}
                            </span>
                          </td>
                          <td className="py-3 px-4">
                            {isActive && emp.activeOtp ? (
                              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-xl bg-sky-50 border border-sky-200">
                                <span className="font-mono text-base font-black tracking-widest text-sky-900">
                                  {emp.activeOtp.otp}
                                </span>
                                <span className="inline-flex items-center gap-1 text-[10.5px] font-bold text-sky-700">
                                  <Clock className="w-3 h-3" />
                                  {rem}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => {
                                    navigator.clipboard?.writeText(emp.activeOtp!.otp);
                                    setCopiedId(emp.id);
                                    setTimeout(() => setCopiedId(null), 1500);
                                  }}
                                  className="p-1 rounded hover:bg-sky-100 text-sky-700 cursor-pointer"
                                  title="Copy OTP"
                                >
                                  {copiedId === emp.id ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                                </button>
                              </div>
                            ) : emp.loginAck ? (
                              <span className="text-[11px] font-bold text-emerald-700">
                                Logged In ✓ (OTP {emp.loginAck.usedOtp} • {new Date(emp.loginAck.usedAt).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" })})
                              </span>
                            ) : (
                              <span className="text-[11px] text-slate-400 font-semibold">
                                No active Admin OTP (SMS normal)
                              </span>
                            )}
                          </td>
                          <td className="py-3 px-4 text-right">
                            <button
                              type="button"
                              disabled={generatingId === emp.id || emp.accessRevoked || !emp.phone}
                              onClick={() => handleGenerateOtp(emp)}
                              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#0284c7] hover:bg-[#0369a1] text-white font-extrabold text-xs shadow-xs cursor-pointer disabled:opacity-50"
                            >
                              <KeyRound className="w-3.5 h-3.5" />
                              <span>
                                {generatingId === emp.id
                                  ? "Generating..."
                                  : isActive
                                    ? "Regenerate OTP"
                                    : "Generate OTP"}
                              </span>
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
          </>
          )}
        </div>
      </main>

      {/* Login Acknowledgement Pop-Up */}
      {ackPopup && ackPopup.loginAck && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-emerald-200 shadow-2xl w-full max-w-sm p-6 text-center space-y-4">
            <div className="w-12 h-12 rounded-full bg-emerald-100 text-emerald-600 flex items-center justify-center mx-auto">
              <Check className="w-6 h-6 stroke-[3]" />
            </div>
            <div>
              <h3 className="text-base font-black text-slate-900">{ackPopup.name}</h3>
              <p className="text-xs font-extrabold text-emerald-700 mt-1">
                Logged In ✓ (OTP {ackPopup.loginAck.usedOtp} •{" "}
                {new Date(ackPopup.loginAck.usedAt).toLocaleTimeString("en-IN", {
                  hour: "2-digit",
                  minute: "2-digit",
                })}
                )
              </p>
              <p className="text-[11px] text-slate-500 mt-1">
                {ackPopup.category} • {ackPopup.phone}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => handleClearAck(ackPopup)}
                className="flex-1 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold text-xs cursor-pointer"
              >
                OK &amp; Clear
              </button>
              <button
                type="button"
                onClick={() => {
                  const target = ackPopup;
                  setAckPopup(null);
                  handleGenerateOtp(target);
                }}
                className="flex-1 py-2.5 rounded-xl bg-[#0284c7] hover:bg-[#0369a1] text-white font-extrabold text-xs cursor-pointer"
              >
                Generate Again
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
