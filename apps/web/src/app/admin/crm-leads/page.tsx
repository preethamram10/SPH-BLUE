"use client";

import React, { useState, useEffect, useCallback } from "react";
import AdminSidebar from "@/components/AdminSidebar";
import {
  Share2,
  Search,
  RefreshCw,
  Phone,
  MessageCircle,
  Settings2,
  CheckCircle2,
  AlertCircle,
  Copy,
  Plus,
  X,
  Trash2,
  Building2,
} from "lucide-react";

interface CrmLead {
  id: string;
  externalLeadId?: string;
  source: "Facebook" | "Instagram" | "Google Ads" | "Manual";
  name: string;
  phone: string;
  email?: string;
  city?: string;
  condition?: string;
  branch?: string;
  pageId?: string;
  pageName?: string;
  campaignName?: string;
  adName?: string;
  status: "NEW" | "CONTACTED" | "INTERESTED" | "BOOKED" | "NOT_INTERESTED";
  notes?: string;
  createdAt: string;
}

function formatDDMMYYYY(iso?: string): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (isNaN(d.getTime())) return iso.slice(0, 10);
  const dd = String(d.getDate()).padStart(2, "0");
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const yyyy = d.getFullYear();
  return `${dd}-${mm}-${yyyy}`;
}

export default function AdminCrmLeadsPage() {
  const [leads, setLeads] = useState<CrmLead[]>([]);
  const [stats, setStats] = useState({
    total: 0,
    newCount: 0,
    contactedCount: 0,
    interestedCount: 0,
    bookedCount: 0,
    facebookCount: 0,
    instagramCount: 0,
  });
  const [branches, setBranches] = useState<string[]>(["All Branches"]);
  const [loading, setLoading] = useState(true);

  const [search, setSearch] = useState("");
  const [sourceFilter, setSourceFilter] = useState("ALL");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [branchFilter, setBranchFilter] = useState("All Branches");

  // Meta Settings Modal
  const [isMetaModalOpen, setIsMetaModalOpen] = useState(false);
  const [webhookUrl, setWebhookUrl] = useState("https://apps.spiritualhomeoclinic.com/api/webhooks/meta-leads");
  const [appId, setAppId] = useState("");
  const [appSecret, setAppSecret] = useState("");
  const [verifyToken, setVerifyToken] = useState("sph_meta_2027");
  const [systemUserToken, setSystemUserToken] = useState("");
  const [subscribedPages, setSubscribedPages] = useState<Array<{ id: string; name: string; subscribedAt: string }>>([]);
  const [savingMeta, setSavingMeta] = useState(false);
  const [subscribingMeta, setSubscribingMeta] = useState(false);
  const [metaFeedback, setMetaFeedback] = useState<{ type: "success" | "error"; text: string } | null>(null);

  // Add Manual Lead Modal
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [newName, setNewName] = useState("");
  const [newPhone, setNewPhone] = useState("");
  const [newCondition, setNewCondition] = useState("");
  const [newBranch, setNewBranch] = useState("");
  const [newNotes, setNewNotes] = useState("");
  const [savingLead, setSavingLead] = useState(false);

  const fetchLeads = useCallback(async () => {
    try {
      setLoading(true);
      const qs = new URLSearchParams();
      if (sourceFilter !== "ALL") qs.set("source", sourceFilter);
      if (statusFilter !== "ALL") qs.set("status", statusFilter);
      if (branchFilter !== "All Branches") qs.set("branch", branchFilter);
      if (search.trim()) qs.set("search", search.trim());

      const res = await fetch(`/api/admin/crm-leads?${qs.toString()}`, { cache: "no-store" });
      const data = await res.json();
      if (data.success) {
        setLeads(Array.isArray(data.leads) ? data.leads : []);
        if (data.stats) setStats(data.stats);
        if (Array.isArray(data.branches) && data.branches.length > 0) {
          setBranches(data.branches);
        }
      }
    } catch (err) {
      console.error("Failed to fetch CRM leads:", err);
    } finally {
      setLoading(false);
    }
  }, [sourceFilter, statusFilter, branchFilter, search]);

  const fetchMetaSettings = useCallback(async () => {
    try {
      const res = await fetch("/api/admin/crm-leads/meta", { cache: "no-store" });
      const data = await res.json();
      if (data.success && data.settings) {
        if (data.webhookUrl) setWebhookUrl(data.webhookUrl);
        setAppId(data.settings.appId || "");
        setAppSecret(data.settings.appSecretMasked || "");
        setVerifyToken(data.settings.verifyToken || "sph_meta_2027");
        setSystemUserToken(data.settings.systemUserTokenMasked || "");
        setSubscribedPages(Array.isArray(data.settings.subscribedPages) ? data.settings.subscribedPages : []);
      }
    } catch (err) {
      console.error("Failed to load Meta settings:", err);
    }
  }, []);

  useEffect(() => {
    fetchLeads();
  }, [fetchLeads]);

  useEffect(() => {
    fetchMetaSettings();
  }, [fetchMetaSettings]);

  const handleSaveMeta = async () => {
    try {
      setSavingMeta(true);
      setMetaFeedback(null);
      const res = await fetch("/api/admin/crm-leads/meta", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "save",
          appId,
          appSecret,
          verifyToken,
          systemUserToken,
        }),
      });
      const data = await res.json();
      if (data.success) {
        setMetaFeedback({ type: "success", text: data.message || "Meta settings saved." });
        fetchMetaSettings();
      } else {
        setMetaFeedback({ type: "error", text: data.error || "Failed to save settings." });
      }
    } catch (err: any) {
      setMetaFeedback({ type: "error", text: err.message || "Network error" });
    } finally {
      setSavingMeta(false);
    }
  };

  const handleSubscribePages = async () => {
    try {
      setSubscribingMeta(true);
      setMetaFeedback(null);
      const res = await fetch("/api/admin/crm-leads/meta", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "test_and_subscribe",
          systemUserToken,
        }),
      });
      const data = await res.json();
      if (data.success) {
        setMetaFeedback({
          type: "success",
          text: data.message || `Subscribed ${data.subscribed?.length || 0} Pages to leadgen!`,
        });
        if (Array.isArray(data.subscribed)) setSubscribedPages(data.subscribed);
      } else {
        setMetaFeedback({ type: "error", text: data.error || "Failed to subscribe pages." });
      }
    } catch (err: any) {
      setMetaFeedback({ type: "error", text: err.message || "Network error" });
    } finally {
      setSubscribingMeta(false);
    }
  };

  const handleStatusChange = async (id: string, status: CrmLead["status"]) => {
    try {
      await fetch("/api/admin/crm-leads", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, status }),
      });
      fetchLeads();
    } catch (err) {
      console.error("Failed to update status:", err);
    }
  };

  const handleBranchChange = async (id: string, branch: string) => {
    try {
      await fetch("/api/admin/crm-leads", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, branch }),
      });
      fetchLeads();
    } catch (err) {
      console.error("Failed to update branch:", err);
    }
  };

  const handleDeleteLead = async (id: string) => {
    if (!confirm("Delete this lead?")) return;
    await fetch(`/api/admin/crm-leads?id=${encodeURIComponent(id)}`, { method: "DELETE" });
    fetchLeads();
  };

  const handleAddManualLead = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim() || !newPhone.trim()) return;
    try {
      setSavingLead(true);
      const res = await fetch("/api/admin/crm-leads", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: newName,
          phone: newPhone,
          condition: newCondition,
          branch: newBranch,
          notes: newNotes,
          source: "Manual",
        }),
      });
      const data = await res.json();
      if (data.success) {
        setIsAddModalOpen(false);
        setNewName("");
        setNewPhone("");
        setNewCondition("");
        setNewBranch("");
        setNewNotes("");
        fetchLeads();
      }
    } finally {
      setSavingLead(false);
    }
  };

  return (
    <div className="flex h-screen bg-[#f8fafc] text-slate-800 overflow-hidden">
      <AdminSidebar currentPath="/admin/crm-leads" />

      <main className="flex-1 flex flex-col min-w-0 h-full overflow-y-auto">
        <header className="sticky top-0 z-10 bg-white border-b border-slate-200 px-6 py-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-sky-50 text-sky-600 flex items-center justify-center">
              <Share2 className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-base font-extrabold text-slate-900">CRM Leads &amp; Meta Ads Integration</h1>
              <p className="text-xs text-slate-500">
                Real-time leads from your SPH Page &amp; 4 Doctor Pages (Facebook &amp; Instagram)
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5 flex-wrap">
            <button
              type="button"
              onClick={() => setIsMetaModalOpen(true)}
              className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold cursor-pointer"
            >
              <Settings2 className="w-4 h-4" />
              <span>Meta Integration ({subscribedPages.length} Pages)</span>
            </button>
            <button
              type="button"
              onClick={() => setIsAddModalOpen(true)}
              className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-bold cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Add Lead</span>
            </button>
            <button
              type="button"
              onClick={fetchLeads}
              className="p-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-600 cursor-pointer"
              title="Refresh"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} />
            </button>
          </div>
        </header>

        <div className="p-6 space-y-5">
          {/* Stats */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
            <div className="bg-white rounded-2xl border border-slate-200 p-4">
              <p className="text-[11px] font-bold text-slate-500">Total Leads</p>
              <p className="text-xl font-black text-slate-900 mt-1">{stats.total}</p>
            </div>
            <div className="bg-sky-50/70 rounded-2xl border border-sky-200 p-4">
              <p className="text-[11px] font-bold text-sky-700">New</p>
              <p className="text-xl font-black text-sky-900 mt-1">{stats.newCount}</p>
            </div>
            <div className="bg-amber-50/70 rounded-2xl border border-amber-200 p-4">
              <p className="text-[11px] font-bold text-amber-700">Contacted</p>
              <p className="text-xl font-black text-amber-900 mt-1">{stats.contactedCount}</p>
            </div>
            <div className="bg-violet-50/70 rounded-2xl border border-violet-200 p-4">
              <p className="text-[11px] font-bold text-violet-700">Interested</p>
              <p className="text-xl font-black text-violet-900 mt-1">{stats.interestedCount}</p>
            </div>
            <div className="bg-emerald-50/70 rounded-2xl border border-emerald-200 p-4">
              <p className="text-[11px] font-bold text-emerald-700">Booked</p>
              <p className="text-xl font-black text-emerald-900 mt-1">{stats.bookedCount}</p>
            </div>
            <div className="bg-indigo-50/70 rounded-2xl border border-indigo-200 p-4">
              <p className="text-[11px] font-bold text-indigo-700">FB / IG</p>
              <p className="text-xl font-black text-indigo-900 mt-1">
                {stats.facebookCount} / {stats.instagramCount}
              </p>
            </div>
          </div>

          {/* Filters */}
          <div className="bg-white rounded-2xl border border-slate-200 p-4 flex flex-wrap items-center gap-3">
            <div className="relative flex-1 min-w-[220px]">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search name, phone, doctor page, campaign..."
                className="w-full pl-9 pr-3 py-2 text-xs font-semibold border border-slate-200 rounded-xl focus:outline-none focus:border-sky-500"
              />
            </div>

            <select
              value={sourceFilter}
              onChange={(e) => setSourceFilter(e.target.value)}
              className="px-3 py-2 text-xs font-bold border border-slate-200 rounded-xl bg-white"
            >
              <option value="ALL">All Sources</option>
              <option value="Facebook">Facebook</option>
              <option value="Instagram">Instagram</option>
              <option value="Manual">Manual</option>
            </select>

            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="px-3 py-2 text-xs font-bold border border-slate-200 rounded-xl bg-white"
            >
              <option value="ALL">All Statuses</option>
              <option value="NEW">New</option>
              <option value="CONTACTED">Contacted</option>
              <option value="INTERESTED">Interested</option>
              <option value="BOOKED">Booked</option>
              <option value="NOT_INTERESTED">Not Interested</option>
            </select>

            <select
              value={branchFilter}
              onChange={(e) => setBranchFilter(e.target.value)}
              className="px-3 py-2 text-xs font-bold border border-slate-200 rounded-xl bg-white"
            >
              {branches.map((b) => (
                <option key={b} value={b}>{b}</option>
              ))}
            </select>
          </div>

          {/* Leads Table */}
          <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-extrabold text-slate-500 uppercase">
                    <th className="py-3 px-4">Date</th>
                    <th className="py-3 px-4">Lead &amp; Phone</th>
                    <th className="py-3 px-4">Source / Page</th>
                    <th className="py-3 px-4">Condition / Campaign</th>
                    <th className="py-3 px-4">Branch</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {loading ? (
                    <tr>
                      <td colSpan={7} className="py-10 text-center text-slate-400 font-semibold">
                        Loading leads...
                      </td>
                    </tr>
                  ) : leads.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-10 text-center text-slate-400 font-semibold">
                        No leads yet. Connect Meta Integration above to start receiving Facebook &amp; Instagram leads automatically.
                      </td>
                    </tr>
                  ) : (
                    leads.map((lead) => {
                      const clean10 = String(lead.phone || "").replace(/\D/g, "").slice(-10);
                      return (
                        <tr key={lead.id} className="hover:bg-slate-50/70">
                          <td className="py-3 px-4 font-bold text-slate-600 whitespace-nowrap">
                            {formatDDMMYYYY(lead.createdAt)}
                          </td>
                          <td className="py-3 px-4">
                            <p className="font-extrabold text-slate-900">{lead.name}</p>
                            <p className="text-[11px] font-semibold text-slate-500">{lead.phone}</p>
                          </td>
                          <td className="py-3 px-4">
                            <span
                              className={`inline-block px-2 py-0.5 rounded-md font-extrabold text-[10px] ${
                                lead.source === "Instagram"
                                  ? "bg-pink-100 text-pink-700"
                                  : lead.source === "Facebook"
                                    ? "bg-blue-100 text-blue-700"
                                    : "bg-slate-100 text-slate-700"
                              }`}
                            >
                              {lead.source}
                            </span>
                            {lead.pageName && (
                              <p className="text-[11px] font-semibold text-slate-600 mt-1">{lead.pageName}</p>
                            )}
                          </td>
                          <td className="py-3 px-4">
                            <p className="font-semibold text-slate-800">{lead.condition || "—"}</p>
                            {lead.campaignName && (
                              <p className="text-[10.5px] text-slate-500">{lead.campaignName}</p>
                            )}
                          </td>
                          <td className="py-3 px-4">
                            <select
                              value={lead.branch || ""}
                              onChange={(e) => handleBranchChange(lead.id, e.target.value)}
                              className="px-2 py-1 text-[11px] font-bold border border-slate-200 rounded-lg bg-white"
                            >
                              <option value="">Select Branch</option>
                              {branches
                                .filter((b) => b !== "All Branches")
                                .map((b) => (
                                  <option key={b} value={b}>{b}</option>
                                ))}
                            </select>
                          </td>
                          <td className="py-3 px-4">
                            <select
                              value={lead.status}
                              onChange={(e) => handleStatusChange(lead.id, e.target.value as CrmLead["status"])}
                              className="px-2 py-1 text-[11px] font-extrabold border border-slate-200 rounded-lg bg-white"
                            >
                              <option value="NEW">NEW</option>
                              <option value="CONTACTED">CONTACTED</option>
                              <option value="INTERESTED">INTERESTED</option>
                              <option value="BOOKED">BOOKED</option>
                              <option value="NOT_INTERESTED">NOT INTERESTED</option>
                            </select>
                          </td>
                          <td className="py-3 px-4 text-right">
                            <div className="inline-flex items-center gap-1.5">
                              {clean10.length === 10 && (
                                <>
                                  <a
                                    href={`tel:${clean10}`}
                                    className="p-1.5 rounded-lg bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
                                    title="Call"
                                  >
                                    <Phone className="w-3.5 h-3.5" />
                                  </a>
                                  <a
                                    href={`https://wa.me/91${clean10}`}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="p-1.5 rounded-lg bg-green-50 text-green-700 hover:bg-green-100"
                                    title="WhatsApp"
                                  >
                                    <MessageCircle className="w-3.5 h-3.5" />
                                  </a>
                                </>
                              )}
                              <button
                                type="button"
                                onClick={() => handleDeleteLead(lead.id)}
                                className="p-1.5 rounded-lg bg-red-50 text-red-600 hover:bg-red-100 cursor-pointer"
                                title="Delete"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>

        {/* Meta Integration Settings Modal */}
        {isMetaModalOpen && (
          <div className="fixed inset-0 bg-slate-900/50 z-50 flex items-center justify-center p-4">
            <div className="bg-white rounded-2xl max-w-lg w-full p-6 space-y-4 max-h-[90vh] overflow-y-auto">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-extrabold text-slate-900">Meta (Facebook / Instagram) Integration</h2>
                <button onClick={() => setIsMetaModalOpen(false)} className="p-1 text-slate-400 hover:text-slate-700">
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 space-y-1.5">
                <p className="text-[11px] font-extrabold text-slate-600 uppercase">Webhook Callback URL</p>
                <div className="flex items-center gap-2">
                  <code className="text-xs font-bold text-sky-700 break-all flex-1">{webhookUrl}</code>
                  <button
                    type="button"
                    onClick={() => navigator.clipboard?.writeText(webhookUrl)}
                    className="p-1.5 rounded-lg bg-white border border-slate-200 hover:bg-slate-100"
                    title="Copy URL"
                  >
                    <Copy className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              <div className="space-y-3 text-xs">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Meta App ID</label>
                  <input
                    name="meta_app_id"
                    autoComplete="off"
                    value={appId}
                    onChange={(e) => setAppId(e.target.value)}
                    placeholder="e.g. 1736387978112603"
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl font-semibold"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Meta App Secret</label>
                  <input
                    type="password"
                    name="meta_app_secret"
                    autoComplete="new-password"
                    value={appSecret}
                    onChange={(e) => setAppSecret(e.target.value)}
                    placeholder="Paste App Secret from App Settings -> Basic"
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl font-semibold"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Webhook Verify Token</label>
                  <input
                    value={verifyToken}
                    onChange={(e) => setVerifyToken(e.target.value)}
                    placeholder="sph_meta_2027"
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl font-semibold"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">System User Token (Never Expiring)</label>
                  <textarea
                    rows={3}
                    value={systemUserToken}
                    onChange={(e) => setSystemUserToken(e.target.value)}
                    placeholder="Paste System User Token from Business Settings -> System Users"
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl font-semibold"
                  />
                </div>
              </div>

              {metaFeedback && (
                <div
                  className={`p-3 rounded-xl text-xs font-bold flex items-center gap-2 ${
                    metaFeedback.type === "success"
                      ? "bg-emerald-50 text-emerald-800 border border-emerald-200"
                      : "bg-red-50 text-red-700 border border-red-200"
                  }`}
                >
                  {metaFeedback.type === "success" ? (
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                  ) : (
                    <AlertCircle className="w-4 h-4 shrink-0" />
                  )}
                  <span>{metaFeedback.text}</span>
                </div>
              )}

              {subscribedPages.length > 0 && (
                <div className="space-y-1.5">
                  <p className="text-[11px] font-extrabold text-slate-600 uppercase">Subscribed Pages ({subscribedPages.length})</p>
                  <div className="flex flex-wrap gap-1.5">
                    {subscribedPages.map((p) => (
                      <span
                        key={p.id}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-[11px] font-bold"
                      >
                        <Building2 className="w-3 h-3" />
                        {p.name}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              <div className="flex flex-wrap items-center gap-2 pt-2">
                <button
                  type="button"
                  disabled={savingMeta}
                  onClick={handleSaveMeta}
                  className="px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-bold hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
                >
                  {savingMeta ? "Saving..." : "Save Credentials"}
                </button>
                <button
                  type="button"
                  disabled={subscribingMeta}
                  onClick={handleSubscribePages}
                  className="px-4 py-2 rounded-xl bg-sky-600 text-white text-xs font-bold hover:bg-sky-700 disabled:opacity-50 cursor-pointer"
                >
                  {subscribingMeta ? "Subscribing..." : "Test & Subscribe All Pages"}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Add Manual Lead Modal */}
        {isAddModalOpen && (
          <div className="fixed inset-0 bg-slate-900/50 z-50 flex items-center justify-center p-4">
            <form onSubmit={handleAddManualLead} className="bg-white rounded-2xl max-w-md w-full p-6 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-extrabold text-slate-900">Add Lead</h2>
                <button type="button" onClick={() => setIsAddModalOpen(false)} className="p-1 text-slate-400">
                  <X className="w-5 h-5" />
                </button>
              </div>
              <input
                required
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="Patient Name"
                className="w-full px-3 py-2 text-xs font-semibold border border-slate-200 rounded-xl"
              />
              <input
                required
                value={newPhone}
                onChange={(e) => setNewPhone(e.target.value)}
                placeholder="10-digit Mobile Number"
                className="w-full px-3 py-2 text-xs font-semibold border border-slate-200 rounded-xl"
              />
              <input
                value={newCondition}
                onChange={(e) => setNewCondition(e.target.value)}
                placeholder="Condition / Complaint (optional)"
                className="w-full px-3 py-2 text-xs font-semibold border border-slate-200 rounded-xl"
              />
              <select
                value={newBranch}
                onChange={(e) => setNewBranch(e.target.value)}
                className="w-full px-3 py-2 text-xs font-semibold border border-slate-200 rounded-xl bg-white"
              >
                <option value="">Select Branch (optional)</option>
                {branches
                  .filter((b) => b !== "All Branches")
                  .map((b) => (
                    <option key={b} value={b}>{b}</option>
                  ))}
              </select>
              <textarea
                rows={2}
                value={newNotes}
                onChange={(e) => setNewNotes(e.target.value)}
                placeholder="Notes (optional)"
                className="w-full px-3 py-2 text-xs font-semibold border border-slate-200 rounded-xl"
              />
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setIsAddModalOpen(false)}
                  className="px-4 py-2 rounded-xl bg-slate-100 text-xs font-bold text-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingLead}
                  className="px-4 py-2 rounded-xl bg-sky-600 text-white text-xs font-bold"
                >
                  {savingLead ? "Saving..." : "Save Lead"}
                </button>
              </div>
            </form>
          </div>
        )}
      </main>
    </div>
  );
}
