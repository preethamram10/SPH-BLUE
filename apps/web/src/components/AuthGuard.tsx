"use client";

import React, { useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";

const PORTAL_ALLOWED_ROLES: { prefix: string; roles: string[] }[] = [
  { prefix: "/admin", roles: ["ADMIN", "SUPER_ADMIN", "SUPERADMIN"] },
  { prefix: "/hr", roles: ["HR", "ADMIN", "SUPER_ADMIN", "SUPERADMIN"] },
  { prefix: "/reception", roles: ["RECEPTION", "ADMIN", "SUPER_ADMIN", "SUPERADMIN"] },
  { prefix: "/doctor", roles: ["DOCTOR", "ADMIN", "SUPER_ADMIN", "SUPERADMIN"] },
  { prefix: "/telecaller", roles: ["TELECALLER", "ADMIN", "SUPER_ADMIN", "SUPERADMIN"] },
  { prefix: "/staff", roles: ["STAFF", "ADMIN", "HR", "SUPER_ADMIN", "SUPERADMIN"] },
];

const INACTIVITY_LIMIT_MS = 60 * 60 * 1000; // 1 hour
const LAST_ACTIVITY_KEY = "last_activity_at";
const EXEMPT_INACTIVITY_ROLES = new Set(["ADMIN", "SUPER_ADMIN", "SUPERADMIN", "HR"]);

export default function AuthGuard({ children }: { children: React.ReactNode }) {
  const pathname = usePathname() || "";
  const router = useRouter();
  const [authorized, setAuthorized] = useState<boolean | null>(null);
  const [currentRole, setCurrentRole] = useState<string>("");

  useEffect(() => {
    const matchedPortal = PORTAL_ALLOWED_ROLES.find(
      (p) => pathname === p.prefix || pathname.startsWith(`${p.prefix}/`)
    );

    if (!matchedPortal) {
      setAuthorized(true);
      setCurrentRole("");
      return;
    }

    try {
      const role = (localStorage.getItem("user_role") || "").toUpperCase().trim();
      if (!role || !matchedPortal.roles.includes(role)) {
        setAuthorized(false);
        setCurrentRole("");
        router.replace("/login");
        return;
      }
      setCurrentRole(role);
      setAuthorized(true);
    } catch {
      setAuthorized(false);
      setCurrentRole("");
      router.replace("/login");
    }
  }, [pathname, router]);

  // 1-Hour Inactivity Auto-Logout (all Web roles EXCEPT Admin & HR)
  useEffect(() => {
    if (authorized !== true || !currentRole || EXEMPT_INACTIVITY_ROLES.has(currentRole)) {
      return;
    }

    const performAutoLogout = () => {
      try {
        const sessionId = localStorage.getItem("session_id");
        fetch("/api/auth/login-activity", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          keepalive: true,
          body: JSON.stringify({
            action: "LOGOUT",
            sessionId,
            userRole: currentRole,
          }),
        }).catch(() => {});
        fetch("/api/auth/logout", { method: "POST", keepalive: true }).catch(() => {});

        localStorage.removeItem("session_id");
        localStorage.removeItem("user_role");
        localStorage.removeItem("branch_id");
        localStorage.removeItem("branch_name");
        localStorage.removeItem("branch_phone");
        localStorage.removeItem("auth_token");
        localStorage.removeItem(LAST_ACTIVITY_KEY);
      } catch {}
      window.location.href = "/login?reason=inactive";
    };

    const now = Date.now();
    try {
      const prev = Number(localStorage.getItem(LAST_ACTIVITY_KEY) || 0);
      if (prev > 0 && now - prev >= INACTIVITY_LIMIT_MS) {
        performAutoLogout();
        return;
      }
      localStorage.setItem(LAST_ACTIVITY_KEY, String(now));
    } catch {}

    let lastWrite = now;
    const recordActivity = () => {
      const t = Date.now();
      if (t - lastWrite < 5000) return;
      lastWrite = t;
      try {
        localStorage.setItem(LAST_ACTIVITY_KEY, String(t));
      } catch {}
    };

    const checkInactivity = () => {
      try {
        const last = Number(localStorage.getItem(LAST_ACTIVITY_KEY) || 0);
        if (last > 0 && Date.now() - last >= INACTIVITY_LIMIT_MS) {
          performAutoLogout();
        }
      } catch {}
    };

    const events = ["mousemove", "mousedown", "keydown", "scroll", "touchstart", "click"];
    events.forEach((ev) => window.addEventListener(ev, recordActivity, { passive: true }));
    const onVis = () => {
      if (document.visibilityState === "visible") checkInactivity();
    };
    document.addEventListener("visibilitychange", onVis);
    const interval = window.setInterval(checkInactivity, 15000);

    return () => {
      events.forEach((ev) => window.removeEventListener(ev, recordActivity));
      document.removeEventListener("visibilitychange", onVis);
      window.clearInterval(interval);
    };
  }, [authorized, currentRole]);

  const isProtected = PORTAL_ALLOWED_ROLES.some(
    (p) => pathname === p.prefix || pathname.startsWith(`${p.prefix}/`)
  );

  if (isProtected && authorized !== true) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#f8fafc] text-slate-500 text-xs font-semibold">
        Verifying session...
      </div>
    );
  }

  return <>{children}</>;
}
