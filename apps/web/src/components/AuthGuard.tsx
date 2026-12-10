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

export default function AuthGuard({ children }: { children: React.ReactNode }) {
  const pathname = usePathname() || "";
  const router = useRouter();
  const [authorized, setAuthorized] = useState<boolean | null>(null);

  useEffect(() => {
    const matchedPortal = PORTAL_ALLOWED_ROLES.find(
      (p) => pathname === p.prefix || pathname.startsWith(`${p.prefix}/`)
    );

    if (!matchedPortal) {
      setAuthorized(true);
      return;
    }

    try {
      const role = (localStorage.getItem("user_role") || "").toUpperCase().trim();
      if (!role || !matchedPortal.roles.includes(role)) {
        setAuthorized(false);
        router.replace("/login");
        return;
      }
      setAuthorized(true);
    } catch {
      setAuthorized(false);
      router.replace("/login");
    }
  }, [pathname, router]);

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
