"use client";

import React, { useEffect, useState, useCallback, useRef } from "react";
import {
  Fingerprint,
  CheckCircle2,
  Clock,
  RefreshCw,
  MapPin,
  Camera,
  X,
  ExternalLink,
} from "lucide-react";
import TelecallerSidebar from "@/components/telecaller/TelecallerSidebar";

export default function TelecallerAttendancePage() {
  const [staffId, setStaffId] = useState("");
  const [staffName, setStaffName] = useState("Telecaller");
  const [branch, setBranch] = useState("KPHB Branch");

  const [currentTime, setCurrentTime] = useState("--:--:--");
  const [currentDate, setCurrentDate] = useState("");

  const [loading, setLoading] = useState(false);
  const [todayRecord, setTodayRecord] = useState<any>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // GPS State
  const [detectingLocation, setDetectingLocation] = useState(false);
  const [detectedLocation, setDetectedLocation] = useState("Acquiring GPS location...");
  const [detectedCoords, setDetectedCoords] = useState<{ lat: number; lng: number } | null>(null);

  // Selfie + Verification Modal State
  const [punchModalOpen, setPunchModalOpen] = useState(false);
  const [punchTypeToConfirm, setPunchTypeToConfirm] = useState<"IN" | "OUT">("IN");
  const [selfiePhoto, setSelfiePhoto] = useState<string | null>(null);
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [submittingPunch, setSubmittingPunch] = useState(false);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  useEffect(() => {
    const updateClock = () => {
      const now = new Date();
      setCurrentTime(
        now.toLocaleTimeString("en-IN", {
          hour: "2-digit",
          minute: "2-digit",
          second: "2-digit",
          hour12: true,
        })
      );
      setCurrentDate(
        now.toLocaleDateString("en-IN", {
          weekday: "short",
          day: "2-digit",
          month: "short",
          year: "numeric",
        })
      );
    };
    updateClock();
    const t = setInterval(updateClock, 1000);
    return () => clearInterval(t);
  }, []);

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

  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((tr) => tr.stop());
      streamRef.current = null;
    }
    setCameraActive(false);
  }, []);

  useEffect(() => {
    return () => stopCamera();
  }, [stopCamera]);

  const detectLocation = useCallback(() => {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      setDetectedLocation("Browser geolocation unavailable");
      setDetectedCoords(null);
      return;
    }
    setDetectingLocation(true);
    setDetectedLocation("Acquiring exact GPS location...");
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = pos.coords.latitude;
        const lng = pos.coords.longitude;
        setDetectedCoords({ lat, lng });
        setDetectedLocation(`GPS Verified (${lat.toFixed(5)}, ${lng.toFixed(5)})`);
        setDetectingLocation(false);
      },
      () => {
        setDetectedLocation("Location permission denied or unavailable - Click Retry GPS");
        setDetectedCoords(null);
        setDetectingLocation(false);
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 }
    );
  }, []);

  const fetchToday = useCallback(async () => {
    if (!staffId) return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(
        `/api/staff/attendance/today?staffId=${encodeURIComponent(staffId)}`,
        { cache: "no-store" }
      );
      const data = await res.json();
      setTodayRecord(data?.record || data || null);
    } catch (e: any) {
      setError(e?.message || "Failed to load attendance status");
    } finally {
      setLoading(false);
    }
  }, [staffId]);

  useEffect(() => {
    detectLocation();
  }, [detectLocation]);

  useEffect(() => {
    fetchToday();
  }, [fetchToday]);

  const startCamera = async () => {
    setCameraError(null);
    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        setCameraError("Camera not supported in this browser.");
        return;
      }
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "user", width: { ideal: 480 }, height: { ideal: 480 } },
      });
      streamRef.current = stream;
      setCameraActive(true);
      setTimeout(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          videoRef.current.play().catch(() => {});
        }
      }, 60);
    } catch {
      setCameraError("Unable to access webcam. Please allow camera permission or upload a selfie.");
    }
  };

  const captureSelfie = () => {
    const video = videoRef.current;
    if (!video) return;
    const canvas = document.createElement("canvas");
    canvas.width = video.videoWidth || 400;
    canvas.height = video.videoHeight || 400;
    const ctx = canvas.getContext("2d");
    if (ctx) {
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
      const dataUrl = canvas.toDataURL("image/jpeg", 0.7);
      setSelfiePhoto(dataUrl);
      stopCamera();
    }
  };

  const handleFileFallback = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        setSelfiePhoto(reader.result);
        stopCamera();
      }
    };
    reader.readAsDataURL(file);
  };

  const openPunchModal = (type: "IN" | "OUT") => {
    if (!staffId) {
      setError("Telecaller ID not found. Please sign in again.");
      return;
    }
    setPunchTypeToConfirm(type);
    setSelfiePhoto(null);
    setCameraError(null);
    detectLocation();
    setPunchModalOpen(true);
    startCamera();
  };

  const closePunchModal = () => {
    stopCamera();
    setPunchModalOpen(false);
  };

  const handleConfirmPunch = async () => {
    if (!selfiePhoto) {
      alert("Please capture a facial selfie to verify attendance.");
      return;
    }
    if (detectingLocation) {
      alert("Please wait while we acquire your GPS location.");
      return;
    }

    setSubmittingPunch(true);
    setError(null);
    setMessage(null);
    try {
      const res = await fetch("/api/staff/attendance/punch", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          staffId,
          staffName,
          branch,
          type: punchTypeToConfirm,
          photo: selfiePhoto,
          location: detectedLocation,
          coords: detectedCoords || undefined,
        }),
      });
      const data = await res.json();
      if (res.ok && !data?.error) {
        closePunchModal();
        setMessage(
          punchTypeToConfirm === "IN"
            ? "Punched In successfully with facial & GPS verification!"
            : "Punched Out successfully! Duty closed."
        );
        fetchToday();
      } else {
        setError(data?.error || `Failed to punch ${punchTypeToConfirm.toLowerCase()}`);
      }
    } catch (e: any) {
      setError(e?.message || "Failed to record punch");
    } finally {
      setSubmittingPunch(false);
    }
  };

  const punchInTime = todayRecord?.punchInTime || todayRecord?.inTime || "";
  const punchOutTime = todayRecord?.punchOutTime || todayRecord?.outTime || "";
  const punchStatus = todayRecord?.status || "";
  const lateMinutes = Number(todayRecord?.lateMinutes || 0);
  const isPunchedIn = Boolean(punchInTime);
  const isPunchedOut = Boolean(punchOutTime);

  return (
    <div className="flex h-screen bg-[#f8fafc] text-slate-800 overflow-hidden font-sans">
      <TelecallerSidebar activeTab="attendance" />

      <main className="flex-1 flex flex-col min-w-0 h-full overflow-y-auto">
        <header className="sticky top-0 z-10 bg-white border-b border-slate-200 px-6 py-4 shadow-2xs flex items-center justify-between flex-wrap gap-3">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-sky-50 text-[#0284c7] border border-sky-200 flex items-center justify-center">
              <Fingerprint className="w-4 h-4" />
            </div>
            <div>
              <h1 className="text-base font-extrabold text-slate-900">Punch In / Punch Out</h1>
              <p className="text-[11.5px] text-slate-500">
                {staffName} • {branch}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={fetchToday}
            disabled={loading}
            className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-bold text-slate-700 flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin text-sky-600" : ""}`} />
            <span>Refresh</span>
          </button>
        </header>

        <div className="p-6 max-w-2xl w-full mx-auto space-y-4">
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

          {/* White Live Biometric Clock Hero Card (Same as Mobile Telecaller) */}
          <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="w-2 h-2 rounded-full bg-emerald-600 animate-pulse" />
                <span className="text-[10.5px] font-extrabold text-slate-500 tracking-wider uppercase">
                  Live Biometric Clock
                </span>
              </div>
              <span className="text-xs font-bold text-slate-600">{currentDate}</span>
            </div>

            <div className="text-4xl font-black text-slate-900 tracking-tight font-mono">
              {currentTime}
            </div>

            <div className="flex items-center gap-2 bg-sky-50 border border-sky-200 rounded-xl px-3.5 py-2 text-xs font-bold text-sky-800">
              <Clock className="w-4 h-4 text-sky-600 shrink-0" />
              <span>
                {todayRecord?.shiftHours
                  ? `Shift: ${todayRecord.shiftHours}`
                  : "Telecaller Shift • Facial Selfie + GPS Verified"}
              </span>
            </div>

            {/* Punch-In & Punch-Out Status Times */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-slate-50 border border-slate-200 rounded-xl p-4">
              <div className="text-center space-y-1">
                <div className="text-[10px] font-extrabold text-slate-500 uppercase tracking-wider">
                  Punch-In Time
                </div>
                <div className="text-lg font-black text-slate-900">
                  {punchInTime || "Not Punched"}
                </div>
                {punchStatus === "Late" && (
                  <span className="inline-block px-2 py-0.5 rounded-md bg-amber-100 text-amber-800 text-[10px] font-extrabold">
                    ⚠️ Late by {lateMinutes}m
                  </span>
                )}
                {punchStatus === "Present" && (
                  <span className="inline-block px-2 py-0.5 rounded-md bg-emerald-100 text-emerald-700 text-[10px] font-extrabold">
                    ✓ On-Time
                  </span>
                )}
              </div>

              <div className="text-center space-y-1 sm:border-l sm:border-slate-200">
                <div className="text-[10px] font-extrabold text-slate-500 uppercase tracking-wider">
                  Punch-Out Time
                </div>
                <div className="text-lg font-black text-slate-900">
                  {punchOutTime || (isPunchedIn ? "On Duty" : "—")}
                </div>
                {isPunchedOut && (
                  <span className="inline-block px-2 py-0.5 rounded-md bg-emerald-100 text-emerald-700 text-[10px] font-extrabold">
                    ✓ Duty Closed
                  </span>
                )}
              </div>
            </div>

            {/* GPS Location Banner */}
            <div className="flex items-center gap-3 bg-slate-50 border border-slate-200 rounded-xl p-3">
              <MapPin
                className={`w-4 h-4 shrink-0 ${
                  detectedCoords ? "text-emerald-600" : "text-amber-600"
                }`}
              />
              <div className="flex-1 min-w-0">
                <div className="text-[10px] font-extrabold text-slate-500 uppercase">
                  {detectedCoords ? "Verified GPS Location" : "GPS Location Status"}
                </div>
                <div className="text-xs font-semibold text-slate-800 truncate">
                  {detectingLocation ? "Detecting real-time GPS..." : detectedLocation}
                </div>
              </div>
              {detectedCoords ? (
                <a
                  href={`https://www.google.com/maps?q=${detectedCoords.lat},${detectedCoords.lng}`}
                  target="_blank"
                  rel="noreferrer"
                  className="px-2.5 py-1 rounded-lg bg-emerald-50 border border-emerald-200 text-[10.5px] font-extrabold text-emerald-700 flex items-center gap-1 shrink-0"
                >
                  <span>MAP</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
              ) : (
                <button
                  type="button"
                  onClick={detectLocation}
                  className="px-2.5 py-1 rounded-lg bg-rose-50 border border-rose-200 text-[10.5px] font-extrabold text-rose-700 cursor-pointer shrink-0"
                >
                  RETRY GPS
                </button>
              )}
            </div>

            {/* Main Punch Action Button */}
            {!isPunchedIn ? (
              <button
                type="button"
                onClick={() => openPunchModal("IN")}
                className="w-full py-3.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white flex items-center justify-center gap-3 shadow-xs cursor-pointer transition"
              >
                <Fingerprint className="w-6 h-6" />
                <div className="text-left">
                  <div className="text-sm font-black">PUNCH IN NOW</div>
                  <div className="text-[10.5px] font-semibold text-emerald-100">
                    Facial Selfie + GPS Location Verified
                  </div>
                </div>
              </button>
            ) : !isPunchedOut ? (
              <button
                type="button"
                onClick={() => openPunchModal("OUT")}
                className="w-full py-3.5 px-4 rounded-xl bg-rose-600 hover:bg-rose-700 text-white flex items-center justify-center gap-3 shadow-xs cursor-pointer transition"
              >
                <Fingerprint className="w-6 h-6" />
                <div className="text-left">
                  <div className="text-sm font-black">PUNCH OUT NOW</div>
                  <div className="text-[10.5px] font-semibold text-rose-100">
                    Close Today&apos;s Duty • Facial Selfie + GPS
                  </div>
                </div>
              </button>
            ) : (
              <div className="w-full py-3.5 px-4 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 flex items-center justify-center gap-2.5">
                <CheckCircle2 className="w-6 h-6 text-emerald-600" />
                <div>
                  <div className="text-sm font-black">SHIFT COMPLETED FOR TODAY ✓</div>
                  <div className="text-[11px] font-semibold text-slate-500">
                    Punch In &amp; Punch Out Verified
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </main>

      {/* Facial Selfie & GPS Verification Modal */}
      {punchModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/55 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl max-w-md w-full p-5 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-base font-extrabold text-slate-900">
                  {punchTypeToConfirm === "IN"
                    ? "Verify Attendance Punch In"
                    : "Verify Attendance Punch Out"}
                </h3>
                <p className="text-xs text-slate-500">Facial Selfie &amp; Location Verification</p>
              </div>
              <button
                type="button"
                onClick={closePunchModal}
                className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 space-y-1.5 text-xs">
              <div className="flex items-center gap-2">
                <Clock className="w-3.5 h-3.5 text-sky-600 shrink-0" />
                <span className="font-bold text-slate-600">Time:</span>
                <span className="font-bold text-slate-900">
                  {currentTime} • {currentDate}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <MapPin
                  className={`w-3.5 h-3.5 shrink-0 ${
                    detectedCoords ? "text-emerald-600" : "text-rose-600"
                  }`}
                />
                <span className="font-bold text-slate-600">GPS:</span>
                <span className="font-semibold text-slate-800 truncate flex-1">
                  {detectingLocation ? "Acquiring GPS..." : detectedLocation}
                </span>
                <button
                  type="button"
                  onClick={detectLocation}
                  className="text-[11px] font-bold text-sky-600 hover:underline cursor-pointer shrink-0"
                >
                  Retry
                </button>
              </div>
            </div>

            <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 flex flex-col items-center gap-3">
              {selfiePhoto ? (
                <>
                  <img
                    src={selfiePhoto}
                    alt="Attendance Selfie"
                    className="w-40 h-40 rounded-xl object-cover border border-slate-200"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      setSelfiePhoto(null);
                      startCamera();
                    }}
                    className="px-3 py-1.5 rounded-lg bg-white border border-slate-200 text-xs font-bold text-sky-700 hover:bg-sky-50 cursor-pointer"
                  >
                    Retake Selfie
                  </button>
                </>
              ) : cameraActive ? (
                <>
                  <video
                    ref={videoRef}
                    autoPlay
                    playsInline
                    muted
                    className="w-48 h-48 rounded-xl object-cover bg-slate-900"
                  />
                  <button
                    type="button"
                    onClick={captureSelfie}
                    className="px-4 py-2 rounded-xl bg-[#0284c7] hover:bg-[#0369a1] text-white text-xs font-extrabold flex items-center gap-2 cursor-pointer"
                  >
                    <Camera className="w-4 h-4" />
                    <span>Capture Front Selfie</span>
                  </button>
                </>
              ) : (
                <div className="text-center space-y-2 py-2">
                  <Camera className="w-8 h-8 text-sky-600 mx-auto" />
                  <p className="text-xs font-semibold text-slate-600">
                    {cameraError || "Capture or upload a selfie to verify attendance."}
                  </p>
                  <div className="flex items-center justify-center gap-2 flex-wrap">
                    <button
                      type="button"
                      onClick={startCamera}
                      className="px-3.5 py-2 rounded-xl bg-[#0284c7] text-white text-xs font-bold cursor-pointer"
                    >
                      Open Camera
                    </button>
                    <label className="px-3.5 py-2 rounded-xl bg-white border border-slate-200 text-slate-700 text-xs font-bold cursor-pointer hover:bg-slate-50">
                      Upload Photo
                      <input
                        type="file"
                        accept="image/*"
                        capture="user"
                        onChange={handleFileFallback}
                        className="hidden"
                      />
                    </label>
                  </div>
                </div>
              )}
            </div>

            <button
              type="button"
              disabled={!selfiePhoto || submittingPunch}
              onClick={handleConfirmPunch}
              className={`w-full py-3 rounded-xl text-white text-sm font-black cursor-pointer disabled:opacity-50 ${
                punchTypeToConfirm === "IN"
                  ? "bg-emerald-600 hover:bg-emerald-700"
                  : "bg-rose-600 hover:bg-rose-700"
              }`}
            >
              {submittingPunch
                ? "Submitting..."
                : punchTypeToConfirm === "IN"
                  ? "Confirm Punch In"
                  : "Confirm Punch Out"}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
