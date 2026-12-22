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
  photoUrls?: string[];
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

  const [selectedFiles, setSelectedFiles] = useState<File[]>([]);
  const [previewUrls, setPreviewUrls] = useState<string[]>([]);
  const [optimizing, setOptimizing] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  // Branches & Doctors state
  const [branches, setBranches] = useState<BranchItem[]>([]);
  const [doctors, setDoctors] = useState<DoctorItem[]>([]);
  const [uploadingId, setUploadingId] = useState<string | null>(null);

  const loadAll = async () => {
    try {
      setLoading(true);
      const [banRes, brRes, docRes] = await Promise.all([
        fetch("/api/banners", { cache: "no-store" }).then((r) => r.json()).catch(() => null),
        fetch("/api/branches", { cache: "no-store" }).then((r) => r.json()).catch(() => null),
        fetch("/api/patient-app/doctors", { cache: "no-store" }).then((r) => r.json()).catch(() => null),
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

  /**
   * Resize oversized banner images (max 1200px wide) and compress to WebP/JPEG (85% quality)
   * so file size & resolution stay fast for mobile without losing visual quality.
   */
  const optimizeBannerImage = (file: File): Promise<File> => {
    return new Promise((resolve) => {
      if (!file.type.startsWith("image/")) {
        resolve(file);
        return;
      }
      const img = new window.Image();
      const objUrl = URL.createObjectURL(file);
      img.onload = () => {
        URL.revokeObjectURL(objUrl);
        const MAX_W = 1200;
        const MAX_H = 640;
        let { width, height } = img;
        const scale = Math.min(1, MAX_W / width, MAX_H / height);
        const targetW = Math.max(1, Math.round(width * scale));
        const targetH = Math.max(1, Math.round(height * scale));

        const canvas = document.createElement("canvas");
        canvas.width = targetW;
        canvas.height = targetH;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          resolve(file);
          return;
        }
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = "high";
        ctx.drawImage(img, 0, 0, targetW, targetH);

        const outMime = "image/webp";
        canvas.toBlob(
          (blob) => {
            if (!blob || (scale === 1 && blob.size >= file.size)) {
              resolve(file);
              return;
            }
            const baseName = file.name.replace(/\.[^.]+$/, "");
            resolve(new File([blob], `${baseName}.webp`, { type: outMime }));
          },
          outMime,
          0.86
        );
      };
      img.onerror = () => {
        URL.revokeObjectURL(objUrl);
        resolve(file);
      };
      img.src = objUrl;
    });
  };

  const handleFilesChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;
    setOptimizing(true);
    try {
      const optimized = await Promise.all(files.map(optimizeBannerImage));
      setSelectedFiles(optimized);
      setPreviewUrls(optimized.map((f) => URL.createObjectURL(f)));
    } finally {
      setOptimizing(false);
    }
  };

  const handleAddBanner = async (e: React.FormEvent) => {
    e.preventDefault();
    if (uploading || optimizing) return;
    if (selectedFiles.length === 0) {
      alert("Please select at least one banner image.");
      return;
    }
    try {
      setUploading(true);
      const fd = new FormData();
      selectedFiles.forEach((f) => fd.append("files", f));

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
    try {
      setDeletingId(id);
      const res = await fetch(`/api/banners?id=${encodeURIComponent(id)}`, {
        method: "DELETE",
        cache: "no-store",
      });
      const data = await res.json().catch(() => null);
      if (res.ok && data?.success) {
        setBanners((prev) => prev.filter((b) => b.id !== id));
        setConfirmDeleteId(null);
      } else {
        alert(data?.error || `Failed to delete banner (HTTP ${res.status})`);
      }
    } catch (err: any) {
      alert(err?.message || "Failed to delete banner");
    } finally {
      setDeletingId(null);
    }
  };

  const uploadToS3AndSave = async (
    folder: "branches" | "doctors",
    itemId: string,
    filesInput: File | File[]
  ) => {
    const fileList = Array.isArray(filesInput) ? filesInput : [filesInput];
    if (fileList.length === 0) return;

    try {
      setUploadingId(itemId);
      const uploadedUrls: string[] = [];

      for (const rawFile of fileList) {
        const optimized = await optimizeBannerImage(rawFile);
        const fd = new FormData();
        fd.append("file", optimized);
        fd.append("folder", folder);

        const upRes = await fetch("/api/media/upload", { method: "POST", body: fd });
        const upData = await upRes.json();
        if (!upData.success || !upData.url) {
          alert(upData.error || "Failed to upload image to AWS S3");
          return;
        }
        uploadedUrls.push(upData.url);
      }

      if (folder === "branches") {
        const existingBranch = branches.find((b) => b.id === itemId);
        const prevList =
          Array.isArray(existingBranch?.photoUrls) && existingBranch.photoUrls.length > 0
            ? existingBranch.photoUrls
            : existingBranch?.photoUrl
              ? [existingBranch.photoUrl]
              : [];
        const nextPhotoUrls = [...prevList, ...uploadedUrls];
        const primaryUrl = nextPhotoUrls[0] || "";

        const saveRes = await fetch("/api/branches", {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            id: itemId,
            photoUrl: primaryUrl,
            photoUrls: nextPhotoUrls,
            photoName: fileList[0].name,
          }),
        });
        const saveData = await saveRes.json();
        if (saveData.success) {
          setBranches((prev) =>
            prev.map((b) =>
              b.id === itemId ? { ...b, photoUrl: primaryUrl, photoUrls: nextPhotoUrls } : b
            )
          );
        } else {
          alert(saveData.error || "Failed to update branch image");
        }
      } else {
        const newUrl = uploadedUrls[0];
        const saveRes = await fetch("/api/patient-app/doctors", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ id: itemId, photoUrl: newUrl }),
        });
        const saveData = await saveRes.json();
        if (saveData.success) {
          setDoctors((prev) =>
            prev.map((d) => (d.id === itemId ? { ...d, photoUrl: newUrl } : d))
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

  const removeBranchPhoto = async (branch: BranchItem, urlToRemove: string) => {
    const prevList =
      Array.isArray(branch.photoUrls) && branch.photoUrls.length > 0
        ? branch.photoUrls
        : branch.photoUrl
          ? [branch.photoUrl]
          : [];
    const nextPhotoUrls = prevList.filter((u) => u !== urlToRemove);
    const primaryUrl = nextPhotoUrls[0] || "";
    try {
      setUploadingId(branch.id);
      const saveRes = await fetch("/api/branches", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: branch.id,
          photoUrl: primaryUrl,
          photoUrls: nextPhotoUrls,
        }),
      });
      const saveData = await saveRes.json();
      if (saveData.success) {
        setBranches((prev) =>
          prev.map((b) =>
            b.id === branch.id ? { ...b, photoUrl: primaryUrl, photoUrls: nextPhotoUrls } : b
          )
        );
      } else {
        alert(saveData.error || "Failed to remove branch image");
      }
    } catch (err: any) {
      alert(err.message || "Remove failed");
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
                      <h3 className="text-sm font-extrabold text-slate-900 truncate">
                        {b.title || "Home Banner"}
                      </h3>
                      <p className="text-[10.5px] font-semibold text-slate-400 mt-0.5">
                        Patient App Home • {b.id}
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
                      {confirmDeleteId === b.id ? (
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            disabled={deletingId === b.id}
                            onClick={() => deleteBanner(b.id)}
                            className="px-2.5 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-[11px] font-bold cursor-pointer disabled:opacity-50"
                          >
                            {deletingId === b.id ? "Deleting..." : "Confirm"}
                          </button>
                          <button
                            type="button"
                            disabled={deletingId === b.id}
                            onClick={() => setConfirmDeleteId(null)}
                            className="px-2 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-600 text-[11px] font-bold cursor-pointer"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(b.id)}
                          className="p-2 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-600 cursor-pointer"
                          title="Delete Banner"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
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
              const branchPhotos =
                Array.isArray(branch.photoUrls) && branch.photoUrls.length > 0
                  ? branch.photoUrls
                  : branch.photoUrl
                    ? [branch.photoUrl]
                    : [];
              return (
                <div
                  key={branch.id}
                  className="bg-white rounded-2xl border border-slate-200/90 shadow-xs overflow-hidden flex flex-col justify-between"
                >
                  <div className="relative min-h-40 bg-slate-100 flex items-center justify-center overflow-hidden p-2">
                    {branchPhotos.length > 0 ? (
                      <div className="grid grid-cols-2 gap-2 w-full">
                        {branchPhotos.map((pUrl, idx) => (
                          <div key={`${pUrl}-${idx}`} className="relative h-32 rounded-xl overflow-hidden bg-slate-200">
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img
                              src={pUrl}
                              alt={`${branch.name} ${idx + 1}`}
                              className="w-full h-full object-cover"
                            />
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => removeBranchPhoto(branch, pUrl)}
                              className="absolute top-1.5 right-1.5 w-6 h-6 rounded-full bg-rose-600/90 hover:bg-rose-700 text-white flex items-center justify-center shadow cursor-pointer"
                              title="Remove image"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <div className="text-center text-slate-400 space-y-1 py-8">
                        <Building2 className="w-8 h-8 mx-auto opacity-50" />
                        <p className="text-[11px] font-semibold">No Branch Images</p>
                      </div>
                    )}
                  </div>
                  <div className="p-4 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <h3 className="text-sm font-extrabold text-slate-900 truncate">
                        {branch.name}
                      </h3>
                      <p className="text-xs text-slate-500 truncate mt-0.5">
                        {branch.address || branch.phone || "Clinic Branch"} ({branchPhotos.length} photo{branchPhotos.length === 1 ? "" : "s"})
                      </p>
                    </div>
                    <label className="shrink-0 flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#0284c7] hover:bg-[#0369a1] text-white text-xs font-bold cursor-pointer">
                      <Upload className="w-3.5 h-3.5" />
                      <span>{isBusy ? "Uploading..." : "Add Image(s)"}</span>
                      <input
                        type="file"
                        accept="image/*"
                        multiple
                        disabled={isBusy}
                        className="hidden"
                        onChange={(e) => {
                          const files = Array.from(e.target.files || []);
                          if (files.length > 0) uploadToS3AndSave("branches", branch.id, files);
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
                  {optimizing ? (
                    <span className="text-xs font-bold text-[#0284c7] py-4">
                      Optimizing image size &amp; resolution...
                    </span>
                  ) : previewUrls.length > 0 ? (
                    <div className="w-full space-y-2">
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
                      <p className="text-[11px] font-semibold text-emerald-700 text-center">
                        {selectedFiles.length} image(s) optimized (
                        {Math.round(
                          selectedFiles.reduce((sum, f) => sum + f.size, 0) / 1024
                        )}{" "}
                        KB total) — Click to change
                      </p>
                    </div>
                  ) : (
                    <>
                      <Upload className="w-6 h-6 text-[#0284c7] mb-1.5" />
                      <span className="text-xs font-bold text-slate-600 text-center">
                        Click to select one or multiple banner images (PNG / JPG / WebP)
                      </span>
                      <span className="text-[10.5px] text-slate-400 mt-1">
                        Auto-optimized for fast loading while keeping crisp quality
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
                disabled={uploading || optimizing}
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
