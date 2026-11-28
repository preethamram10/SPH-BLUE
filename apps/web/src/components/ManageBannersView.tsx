"use client";

import React, { useEffect, useState } from "react";
import {
  Building2,
  Image as ImageIcon,
  Plus,
  Stethoscope,
  ToggleLeft,
  ToggleRight,
  Trash2,
  Upload,
  X,
} from "lucide-react";

interface BannerItem {
  id: string;
  title: string;
  subtitle?: string;
  cta?: string;
  targetAudience: string;
  imageUrl: string;
  status: "Active" | "Inactive";
  createdAt: string;
}

interface BranchItem {
  id: string;
  name: string;
  phone?: string;
  address?: string;
  photoUrl?: string;
}

interface DoctorItem {
  id: string;
  name: string;
  specialty?: string;
  qualification?: string;
  branch?: string;
  photoUrl?: string;
}

type MediaTab = "BANNERS" | "BRANCHES" | "DOCTORS";

export default function ManageBannersView() {
  const [activeTab, setActiveTab] = useState<MediaTab>("BANNERS");

  // Banners state
  const [banners, setBanners] = useState<BannerItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [isAddOpen, setIsAddOpen] = useState(false);
  const [uploading, setUploading] = useState(false);

  const [title, setTitle] = useState("");
  const [subtitle, setSubtitle] = useState("");
  const [cta, setCta] = useState("Book Appointment");
  const [targetAudience, setTargetAudience] = useState("Patient App Home");
  const [selectedFiles, setSelectedFiles] = useState<File[]>([]);
  const [previewUrls, setPreviewUrls] = useState<string[]>([]);

  // Branches & Doctors state
  const [branches, setBranches] = useState<BranchItem[]>([]);
  const [doctors, setDoctors] = useState<DoctorItem[]>([]);
  const [uploadingId, setUploadingId] = useState<string | null>(null);

  const loadAll = async () => {
    try {
      setLoading(true);
      const [banRes, brRes, docRes] = await Promise.all([
        fetch("/api/banners").then((r) => r.json()).catch(() => null),
        fetch("/api/branches").then((r) => r.json()).catch(() => null),
        fetch("/api/patient-app/doctors").then((r) => r.json()).catch(() => null),
      ]);
      if (banRes?.success && Array.isArray(banRes.banners)) setBanners(banRes.banners);
      if (brRes?.success && Array.isArray(brRes.branches)) setBranches(brRes.branches);
      if (docRes?.success && Array.isArray(docRes.doctors)) setDoctors(docRes.doctors);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  const handleFilesChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;
    setSelectedFiles(files);
    setPreviewUrls(files.map((f) => URL.createObjectURL(f)));
  };

  const handleAddBanner = async (e: React.FormEvent) => {
    e.preventDefault();
    if (selectedFiles.length === 0) {
      alert("Please select at least one banner image.");
      return;
    }
    try {
      setUploading(true);
      const fd = new FormData();
      selectedFiles.forEach((f) => fd.append("files", f));
      fd.append("title", title.trim() || "Clinic Offer");
      fd.append("subtitle", subtitle.trim());
      fd.append("cta", cta.trim() || "Book Appointment");
      fd.append("targetAudience", targetAudience);

      const res = await fetch("/api/banners", { method: "POST", body: fd });
      const data = await res.json();
      if (data.success) {
        const added = Array.isArray(data.banners)
          ? data.banners
          : data.banner
            ? [data.banner]
            : [];
        setBanners((prev) => [...added, ...prev]);
        setIsAddOpen(false);
        setTitle("");
        setSubtitle("");
        setSelectedFiles([]);
        setPreviewUrls([]);
      } else {
        alert(data.error || "Failed to upload banner(s) to S3");
      }
    } catch (err: any) {
      alert(err.message || "Upload failed");
    } finally {
      setUploading(false);
    }
  };

  const toggleStatus = async (b: BannerItem) => {
    const nextStatus = b.status === "Active" ? "Inactive" : "Active";
    try {
      const res = await fetch("/api/banners", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: b.id, status: nextStatus }),
      });
      const data = await res.json();
      if (data.success) {
        setBanners((prev) => prev.map((x) => (x.id === b.id ? { ...x, status: nextStatus } : x)));
      }
    } catch {}
  };

  const deleteBanner = async (id: string) => {
    if (!confirm("Delete this banner permanently?")) return;
    try {
      const res = await fetch(`/api/banners?id=${encodeURIComponent(id)}`, { method: "DELETE" });
      const data = await res.json();
      if (data.success) {
        setBanners((prev) => prev.filter((b) => b.id !== id));
      }
    } catch {}
  };

  const uploadToS3AndSave = async (
    folder: "branches" | "doctors",
    itemId: string,
    file: File
  ) => {
    try {
      setUploadingId(itemId);
      const fd = new FormData();
      fd.append("file", file);
      fd.append("folder", folder);

      const upRes = await fetch("/api/media/upload", { method: "POST", body: fd });
      const upData = await upRes.json();
      if (!upData.success || !upData.url) {
        alert(upData.error || "Failed to upload image to AWS S3");
        return;
      }

      if (folder === "branches") {
        const saveRes = await fetch("/api/branches", {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ id: itemId, photoUrl: upData.url, photoName: file.name }),
        });
        const saveData = await saveRes.json();
        if (saveData.success) {
          setBranches((prev) =>
            prev.map((b) => (b.id === itemId ? { ...b, photoUrl: upData.url } : b))
          );
        } else {
          alert(saveData.error || "Failed to update branch image");
        }
      } else {
        const saveRes = await fetch("/api/patient-app/doctors", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ id: itemId, photoUrl: upData.url }),
        });
        const saveData = await saveRes.json();
        if (saveData.success) {
          setDoctors((prev) =>
            prev.map((d) => (d.id === itemId ? { ...d, photoUrl: upData.url } : d))
          );
        } else {
          alert(saveData.error || "Failed to update doctor photo");
        }
      }
    } catch (err: any) {
      alert(err.message || "Upload failed");
    } finally {
      setUploadingId(null);
    }
  };

  return (
    <main className="flex-1 flex flex-col min-w-0 h-full overflow-y-auto">
      <header className="sticky top-0 z-10 bg-white border-b border-slate-200 px-7 py-4 shadow-xs">
        <div className="flex items-center justify-between flex-wrap gap-4">
          <div className="flex items-center gap-3">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/assets/SH logo.png"
              alt="Spiritual Homeopathy"
              className="h-9 w-auto object-contain"
            />
            <div>
              <h1 className="text-base font-extrabold text-slate-900">
                Patient App Banners &amp; Media (AWS S3)
              </h1>
              <p className="text-[11.5px] text-slate-500">
                Upload &amp; manage Home Banners, Branch Clinic Images &amp; Doctor Photos in AWS S3
              </p>
            </div>
          </div>

          {activeTab === "BANNERS" && (
            <button
              type="button"
              onClick={() => setIsAddOpen(true)}
              className="flex items-center gap-1.5 px-4 py-2 bg-[#0284c7] hover:bg-[#0369a1] text-white text-xs font-bold rounded-xl shadow-xs transition-colors cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Upload Banner(s)</span>
            </button>
          )}
        </div>

        {/* Media Section Tabs */}
        <div className="flex items-center gap-2 mt-4">
          <button
            type="button"
            onClick={() => setActiveTab("BANNERS")}
            className={`flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold transition cursor-pointer ${
              activeTab === "BANNERS"
                ? "bg-[#0284c7] text-white shadow-xs"
                : "bg-slate-100 text-slate-600 hover:bg-slate-200"
            }`}
          >
            <ImageIcon className="w-3.5 h-3.5" />
            <span>Banners ({banners.length})</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab("BRANCHES")}
            className={`flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold transition cursor-pointer ${
              activeTab === "BRANCHES"
                ? "bg-[#0284c7] text-white shadow-xs"
                : "bg-slate-100 text-slate-600 hover:bg-slate-200"
            }`}
          >
            <Building2 className="w-3.5 h-3.5" />
            <span>Branch Images ({branches.length})</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab("DOCTORS")}
            className={`flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold transition cursor-pointer ${
              activeTab === "DOCTORS"
                ? "bg-[#0284c7] text-white shadow-xs"
                : "bg-slate-100 text-slate-600 hover:bg-slate-200"
            }`}
          >
            <Stethoscope className="w-3.5 h-3.5" />
            <span>Doctor Photos ({doctors.length})</span>
          </button>
        </div>
      </header>

      <div className="p-7 max-w-6xl space-y-6">
        {loading ? (
          <div className="text-center py-12 text-xs font-bold text-slate-400">
            Loading media...
          </div>
        ) : activeTab === "BANNERS" ? (
          banners.length === 0 ? (
            <div className="bg-white rounded-2xl border border-dashed border-slate-300 p-12 text-center space-y-3">
              <ImageIcon className="w-10 h-10 text-slate-300 mx-auto" />
              <div className="text-sm font-extrabold text-slate-700">No Banners Uploaded Yet</div>
              <p className="text-xs text-slate-400">
                Click &quot;Upload Banner(s)&quot; to upload one or multiple banner images to AWS S3.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              {banners.map((b) => (
                <div
                  key={b.id}
                  className="bg-white rounded-2xl border border-slate-200/90 shadow-xs overflow-hidden flex flex-col justify-between"
                >
                  <div className="relative h-44 bg-slate-100 overflow-hidden">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={b.imageUrl}
                      alt={b.title}
                      className="w-full h-full object-cover"
                    />
                    <span
                      className={`absolute top-3 right-3 px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase ${
                        b.status === "Active"
                          ? "bg-emerald-500 text-white"
                          : "bg-slate-600 text-white"
                      }`}
                    >
                      {b.status}
                    </span>
                  </div>

                  <div className="p-4 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <h3 className="text-sm font-extrabold text-slate-900 truncate">{b.title}</h3>
                      {b.subtitle && (
                        <p className="text-xs text-slate-500 truncate mt-0.5">{b.subtitle}</p>
                      )}
                      <p className="text-[10.5px] font-semibold text-slate-400 mt-1">
                        {b.targetAudience} • {b.id}
                      </p>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => toggleStatus(b)}
                        className="p-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 cursor-pointer"
                        title={b.status === "Active" ? "Deactivate" : "Activate"}
                      >
                        {b.status === "Active" ? (
                          <ToggleRight className="w-5 h-5 text-emerald-600" />
                        ) : (
                          <ToggleLeft className="w-5 h-5 text-slate-400" />
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => deleteBanner(b.id)}
                        className="p-2 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-600 cursor-pointer"
                        title="Delete Banner"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )
        ) : activeTab === "BRANCHES" ? (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {branches.map((branch) => {
              const isBusy = uploadingId === branch.id;
              return (
                <div
                  key={branch.id}
                  className="bg-white rounded-2xl border border-slate-200/90 shadow-xs overflow-hidden flex flex-col justify-between"
                >
                  <div className="relative h-40 bg-slate-100 flex items-center justify-center overflow-hidden">
                    {branch.photoUrl ? (
                      /* eslint-disable-next-line @next/next/no-img-element */
                      <img
                        src={branch.photoUrl}
                        alt={branch.name}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <div className="text-center text-slate-400 space-y-1">
                        <Building2 className="w-8 h-8 mx-auto opacity-50" />
                        <p className="text-[11px] font-semibold">No Branch Image</p>
                      </div>
                    )}
                  </div>
                  <div className="p-4 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <h3 className="text-sm font-extrabold text-slate-900 truncate">
                        {branch.name}
                      </h3>
                      <p className="text-xs text-slate-500 truncate mt-0.5">
                        {branch.address || branch.phone || "Clinic Branch"}
                      </p>
                    </div>
                    <label className="shrink-0 flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#0284c7] hover:bg-[#0369a1] text-white text-xs font-bold cursor-pointer">
                      <Upload className="w-3.5 h-3.5" />
                      <span>{isBusy ? "Uploading..." : "Upload Image"}</span>
                      <input
                        type="file"
                        accept="image/*"
                        disabled={isBusy}
                        className="hidden"
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          if (file) uploadToS3AndSave("branches", branch.id, file);
                          e.target.value = "";
                        }}
                      />
                    </label>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {doctors.map((doc) => {
              const isBusy = uploadingId === doc.id;
              return (
                <div
                  key={doc.id}
                  className="bg-white rounded-2xl border border-slate-200/90 shadow-xs p-4 flex items-center gap-3.5"
                >
                  <div className="w-16 h-16 rounded-2xl bg-slate-100 border border-slate-200 overflow-hidden flex items-center justify-center shrink-0">
                    {doc.photoUrl ? (
                      /* eslint-disable-next-line @next/next/no-img-element */
                      <img
                        src={doc.photoUrl}
                        alt={doc.name}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <Stethoscope className="w-6 h-6 text-slate-400" />
                    )}
                  </div>
                  <div className="flex-1 min-w-0">
                    <h3 className="text-sm font-extrabold text-slate-900 truncate">{doc.name}</h3>
                    <p className="text-[11px] text-slate-500 truncate">
                      {doc.specialty || doc.qualification || "Homeopathic Physician"}
                    </p>
                    <p className="text-[10.5px] font-semibold text-slate-400 truncate mt-0.5">
                      {doc.branch || "Clinic"}
                    </p>
                    <label className="mt-2 inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#0284c7] hover:bg-[#0369a1] text-white text-[11px] font-bold cursor-pointer">
                      <Upload className="w-3 h-3" />
                      <span>{isBusy ? "Uploading..." : doc.photoUrl ? "Change Photo" : "Upload Photo"}</span>
                      <input
                        type="file"
                        accept="image/*"
                        disabled={isBusy}
                        className="hidden"
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          if (file) uploadToS3AndSave("doctors", doc.id, file);
                          e.target.value = "";
                        }}
                      />
                    </label>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {isAddOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={handleAddBanner}
            className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden"
          >
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
              <h2 className="text-sm font-extrabold text-slate-900">
                Upload Banner Images to AWS S3
              </h2>
              <button
                type="button"
                onClick={() => setIsAddOpen(false)}
                className="p-1 rounded-lg hover:bg-slate-100 text-slate-500 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  Banner Image(s) * (You can select multiple)
                </label>
                <label className="flex flex-col items-center justify-center border-2 border-dashed border-slate-300 rounded-xl p-4 bg-slate-50 hover:bg-slate-100 cursor-pointer transition">
                  {previewUrls.length > 0 ? (
                    <div className="grid grid-cols-2 gap-2 w-full">
                      {previewUrls.map((url, i) => (
                        /* eslint-disable-next-line @next/next/no-img-element */
                        <img
                          key={i}
                          src={url}
                          alt={`Preview ${i + 1}`}
                          className="h-24 w-full object-cover rounded-lg"
                        />
                      ))}
                    </div>
                  ) : (
                    <>
                      <Upload className="w-6 h-6 text-[#0284c7] mb-1.5" />
                      <span className="text-xs font-bold text-slate-600 text-center">
                        Click to select one or multiple banner images (PNG / JPG)
                      </span>
                    </>
                  )}
                  <input
                    type="file"
                    accept="image/*"
                    multiple
                    onChange={handleFilesChange}
                    className="hidden"
                  />
                </label>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Banner Title *</label>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g. Immunity & Allergy Care"
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-[#0284c7]"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Subtitle (Optional)</label>
                <input
                  type="text"
                  value={subtitle}
                  onChange={(e) => setSubtitle(e.target.value)}
                  placeholder="e.g. Book your consultation today"
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-[#0284c7]"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Target</label>
                  <input
                    type="text"
                    value={targetAudience}
                    onChange={(e) => setTargetAudience(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-semibold"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Button Label</label>
                  <input
                    type="text"
                    value={cta}
                    onChange={(e) => setCta(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-semibold"
                  />
                </div>
              </div>
            </div>

            <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-100 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setIsAddOpen(false)}
                className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-bold text-slate-600 hover:bg-white cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={uploading}
                className="px-4 py-2 rounded-xl bg-[#0284c7] hover:bg-[#0369a1] text-white text-xs font-bold cursor-pointer disabled:opacity-50"
              >
                {uploading ? "Uploading to S3..." : `Upload ${selectedFiles.length || ""} Banner(s)`}
              </button>
            </div>
          </form>
        </div>
      )}
    </main>
  );
}
