"use client";

import React, { useState } from "react";
import { MapPin, Wifi, Shield, Crosshair } from "lucide-react";

interface BranchGeoLockFieldsProps {
  geoLockEnabled: boolean;
  onToggleGeoLock: (val: boolean) => void;
  latitude: string;
  onChangeLatitude: (val: string) => void;
  longitude: string;
  onChangeLongitude: (val: string) => void;
  allowedRadiusMeters: string;
  onChangeRadius: (val: string) => void;
  allowedIpsText: string;
  onChangeAllowedIpsText: (val: string) => void;
}

export default function BranchGeoLockFields({
  geoLockEnabled,
  onToggleGeoLock,
  latitude,
  onChangeLatitude,
  longitude,
  onChangeLongitude,
  allowedRadiusMeters,
  onChangeRadius,
  allowedIpsText,
  onChangeAllowedIpsText,
}: BranchGeoLockFieldsProps) {
  const [detectingLoc, setDetectingLoc] = useState(false);
  const [detectingIp, setDetectingIp] = useState(false);

  const handleUseCurrentLocation = () => {
    if (!navigator.geolocation) {
      alert("Geolocation is not supported by this browser.");
      return;
    }
    setDetectingLoc(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        onChangeLatitude(String(pos.coords.latitude));
        onChangeLongitude(String(pos.coords.longitude));
        setDetectingLoc(false);
      },
      (err) => {
        setDetectingLoc(false);
        alert("Unable to read location: " + (err.message || "Permission denied"));
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  const handleAddCurrentIp = async () => {
    setDetectingIp(true);
    try {
      const res = await fetch("/api/auth/client-ip");
      const data = await res.json();
      if (data?.ip) {
        const current = allowedIpsText
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean);
        if (!current.includes(data.ip)) {
          current.push(data.ip);
        }
        onChangeAllowedIpsText(current.join(", "));
      } else {
        alert("Could not detect public IP.");
      }
    } catch {
      alert("Failed to detect current clinic IP.");
    } finally {
      setDetectingIp(false);
    }
  };

  return (
    <div className="bg-sky-50/60 border border-sky-200 rounded-xl p-3.5 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Shield className="w-4 h-4 text-sky-600" />
          <div>
            <div className="text-xs font-extrabold text-slate-800">
              Reception Geo-Tagging &amp; Wi-Fi IP Lock
            </div>
            <p className="text-[10.5px] text-slate-500">
              Mobile checks GPS radius • Web checks authorized Clinic Wi-Fi IP
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => onToggleGeoLock(!geoLockEnabled)}
          className={`px-3 py-1 rounded-full text-[11px] font-black transition cursor-pointer ${
            geoLockEnabled
              ? "bg-emerald-600 text-white"
              : "bg-slate-200 text-slate-600"
          }`}
        >
          {geoLockEnabled ? "LOCK ON" : "LOCK OFF"}
        </button>
      </div>

      <div className="grid grid-cols-2 gap-2.5">
        <div>
          <label className="block text-[10.5px] font-bold text-slate-600 mb-1">
            Latitude
          </label>
          <input
            type="text"
            value={latitude}
            onChange={(e) => onChangeLatitude(e.target.value)}
            placeholder="e.g. 17.368895"
            className="w-full px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg text-xs font-semibold text-slate-800"
          />
        </div>
        <div>
          <label className="block text-[10.5px] font-bold text-slate-600 mb-1">
            Longitude
          </label>
          <input
            type="text"
            value={longitude}
            onChange={(e) => onChangeLongitude(e.target.value)}
            placeholder="e.g. 78.526136"
            className="w-full px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg text-xs font-semibold text-slate-800"
          />
        </div>
      </div>

      <div className="flex items-center justify-between gap-2">
        <div className="flex-1">
          <label className="block text-[10.5px] font-bold text-slate-600 mb-1">
            Allowed GPS Radius (meters)
          </label>
          <input
            type="number"
            min={30}
            value={allowedRadiusMeters}
            onChange={(e) => onChangeRadius(e.target.value)}
            placeholder="150"
            className="w-full px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg text-xs font-semibold text-slate-800"
          />
        </div>
        <button
          type="button"
          onClick={handleUseCurrentLocation}
          disabled={detectingLoc}
          className="mt-4 inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white border border-sky-300 text-sky-700 hover:bg-sky-50 text-[11px] font-bold cursor-pointer"
        >
          <Crosshair className="w-3.5 h-3.5" />
          <span>{detectingLoc ? "Detecting..." : "Use Current GPS"}</span>
        </button>
      </div>

      <div>
        <div className="flex items-center justify-between mb-1">
          <label className="text-[10.5px] font-bold text-slate-600 flex items-center gap-1">
            <Wifi className="w-3 h-3 text-sky-600" />
            <span>Authorized Clinic Wi-Fi Public IPs (comma-separated)</span>
          </label>
          <button
            type="button"
            onClick={handleAddCurrentIp}
            disabled={detectingIp}
            className="text-[10.5px] font-bold text-sky-700 hover:underline cursor-pointer"
          >
            {detectingIp ? "Fetching..." : "+ Add Current IP"}
          </button>
        </div>
        <input
          type="text"
          value={allowedIpsText}
          onChange={(e) => onChangeAllowedIpsText(e.target.value)}
          placeholder="e.g. 49.205.211.9, 103.21.44.10"
          className="w-full px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg text-xs font-semibold text-slate-800"
        />
      </div>
    </div>
  );
}
