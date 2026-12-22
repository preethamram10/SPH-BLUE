"use client";

import React, { useState, useEffect, useLayoutEffect, useRef } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Building2,
  Users,
  Clock,
  DollarSign,
  CalendarCheck,
  CalendarX,
  Sparkles,
  FileCheck2,
  UserCheck,
  Briefcase,
  LayoutDashboard,
  Target,
  TrendingUp,
  UserX,
  ChevronLeft,
  ChevronRight,
  LogOut,
  Stethoscope,
  BarChart3,
  Globe,
  Crown,
  PhoneCall,
  Headphones,
  Trash2,
  Image as ImageIcon,
  Truck,
  History,
  Utensils,
} from "lucide-react";
import LogoutConfirmModal from "@/components/LogoutConfirmModal";

interface HRSidebarProps {
  currentPath?: string;
}

export default function HRSidebar({ currentPath }: HRSidebarProps) {
  const pathname = usePathname();
  const router = useRouter();
  const activePath = currentPath || pathname;

  const [isCollapsed, setIsCollapsed] = useState(false);
  const [isHovered, setIsHovered] = useState(false);
  const [showLogoutConfirm, setShowLogoutConfirm] = useState(false);
  const navScrollRef = useRef<HTMLDivElement | null>(null);
  const effectiveCollapsed = isCollapsed && !isHovered;

  useLayoutEffect(() => {
    try {
      const savedScroll = Number(sessionStorage.getItem("hr_sidebar_scroll") || 0);
      if (navScrollRef.current && savedScroll > 0) {
        navScrollRef.current.scrollTop = savedScroll;
      }
    } catch {}
  }, [activePath]);

  useEffect(() => {
    try {
      const saved = localStorage.getItem("hr_sidebar_collapsed");
      if (saved !== null) {
        setIsCollapsed(saved === "true");
      }
    } catch {}
  }, []);

  const toggleCollapse = () => {
    setIsCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem("hr_sidebar_collapsed", String(next));
      } catch {}
      return next;
    });
  };

  const handleLogout = () => {
    setShowLogoutConfirm(true);
  };

  const confirmLogout = () => {
    setShowLogoutConfirm(false);
    const sessionId = localStorage.getItem("session_id");
    try {
      fetch("/api/auth/login-activity", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "LOGOUT",
          sessionId,
          userRole: "HR",
        }),
      }).catch(() => {});
    } catch {}

    localStorage.removeItem("session_id");
    localStorage.removeItem("user_role");
    localStorage.removeItem("branch_id");
    localStorage.removeItem("branch_name");
    localStorage.removeItem("auth_token");
    router.replace("/login");
  };

  const menuSections = [
    {
      title: "OVERVIEW & CLINIC",
      items: [
        { label: "Dashboard", href: "/hr/dashboard", icon: LayoutDashboard },
        { label: "Book Appointment", href: "/hr/appointments", icon: CalendarCheck },
        { label: "Incomplete Appts", href: "/hr/incomplete-appointments", icon: Clock },
        { label: "Website Bookings", href: "/hr/website-bookings", icon: Globe },
        { label: "Doctor No-Show", href: "/hr/doctor-no-show", icon: UserX },
        { label: "Branch Management", href: "/hr/branch-management", icon: Building2 },
        { label: "Staff Management", href: "/hr/employee-management", icon: Users },
        { label: "Doctor Timings", href: "/hr/doctor-timings", icon: Clock },
        { label: "Global Patients List", href: "/hr/global-patients", icon: Globe },
      ],
    },
    {
      title: "FINANCE & REVENUE",
      items: [
        { label: "Total Revenue", href: "/hr/total-revenue", icon: DollarSign },
        { label: "Average Revenue", href: "/hr/average-revenue", icon: TrendingUp },
        { label: "Pay Later Dues", href: "/hr/pay-later", icon: Clock },
        { label: "Reports & Visual Analytics", href: "/hr/reports-analytics", icon: BarChart3 },
        { label: "Target Management", href: "/hr/target-management", icon: Target },
        { label: "Fee Requests", href: "/hr/fee-requests", icon: FileCheck2 },
        { label: "Package Members", href: "/hr/package-members", icon: Crown },
      ],
    },
    {
      title: "TELECALLING & FOLLOW-UPS",
      items: [
        { label: "All Follow-Ups", href: "/hr/all-follow-ups", icon: CalendarCheck },
        { label: "Telecaller Accounts", href: "/hr/telecaller-accounts", icon: Headphones },
        { label: "Telecaller Updates", href: "/hr/telecaller-updates", icon: PhoneCall },
      ],
    },
    {
      title: "HR & DAILY OPERATIONS",
      items: [
        { label: "Leave Requests", href: "/hr/leave-requests", icon: CalendarX },
        { label: "Employee Attendance", href: "/hr/employee-attendance", icon: UserCheck },
        { label: "Employee Daily Works", href: "/hr/employee-daily-works", icon: Briefcase },
        { label: "Staff Payroll & Penalties", href: "/hr/payroll", icon: DollarSign },
        { label: "Miscellaneous Pay Cuts", href: "/hr/pay-cuts", icon: DollarSign },
        { label: "Shiprocket Logistics", href: "/hr/shiprocket", icon: Truck },
        { label: "Branch Cleaning", href: "/hr/branch-cleaning", icon: Sparkles },
        { label: "Staff Login Activity", href: "/hr/login-activity", icon: History },
      ],
    },
    {
      title: "MARKETING & SYSTEM",
      items: [
        { label: "Manage Banners", href: "/hr/manage-banners", icon: ImageIcon },
        { label: "Rewards Points", href: "/hr/rewards", icon: Crown },
        { label: "Diet Plan Master", href: "/hr/diet-plans", icon: Utensils },
        { label: "Delete Profiles (Phone)", href: "/hr/delete-profiles", icon: Trash2 },
      ],
    },
  ];

  return (
    <aside
      onMouseEnter={() => {
        if (isCollapsed) setIsHovered(true);
      }}
      onMouseLeave={() => setIsHovered(false)}
      className={`${
        effectiveCollapsed ? "w-16" : "w-56"
      } bg-white border-r border-slate-200 flex flex-col justify-between shrink-0 shadow-xs h-full z-20 select-none transition-all duration-300 ease-in-out`}
    >
      <div className="flex flex-col h-full overflow-hidden">
        {/* Logo Branding + Collapse Toggle */}
        <div
          className={`p-3 border-b border-slate-100 flex items-center ${
            effectiveCollapsed ? "flex-col justify-center gap-2" : "justify-between"
          } shrink-0`}
        >
          {!effectiveCollapsed ? (
            <div className="flex items-center gap-2 overflow-hidden min-w-0">
              <img
                src="/assets/SH logo.png"
                alt="Spiritual Homeopathy"
                className="h-7 w-auto max-w-[130px] object-contain shrink-0"
              />
              <span className="text-[8.5px] font-black text-purple-700 bg-purple-50 border border-purple-200 px-1.5 py-0.5 rounded uppercase tracking-wider shrink-0">
                HR Portal
              </span>
            </div>
          ) : (
            <div
              className="w-7 h-7 rounded-lg overflow-hidden flex items-center justify-center shrink-0 bg-white"
              title="Spiritual Homeopathy HR"
            >
              <img
                src="/assets/SH logo.png"
                alt="SH Logo"
                className="h-6 w-auto object-contain"
              />
            </div>
          )}

          <button
            onClick={toggleCollapse}
            className="w-6 h-6 rounded-md hover:bg-slate-100 text-slate-400 hover:text-slate-600 flex items-center justify-center transition-colors cursor-pointer shrink-0"
            title={isCollapsed ? "Expand sidebar" : "Collapse sidebar"}
          >
            {isCollapsed ? (
              <ChevronRight className="w-3.5 h-3.5" />
            ) : (
              <ChevronLeft className="w-3.5 h-3.5" />
            )}
          </button>
        </div>

        {/* Scrollable Navigation */}
        <div
          ref={navScrollRef}
          onScroll={(e) => {
            try {
              sessionStorage.setItem("hr_sidebar_scroll", String(e.currentTarget.scrollTop));
            } catch {}
          }}
          className="flex-1 overflow-y-auto px-2 py-3 space-y-4 scrollbar-thin"
        >
          {menuSections.map((sec, idx) => (
            <div key={idx} className="space-y-1">
              {!effectiveCollapsed ? (
                <p className="px-2.5 text-[9.5px] font-extrabold text-slate-400 tracking-wider">
                  {sec.title}
                </p>
              ) : (
                <div className="w-full h-px bg-slate-100 my-1" />
              )}
              {sec.items.map((item) => {
                const Icon = item.icon;
                const isActive = activePath.startsWith(item.href);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    title={effectiveCollapsed ? item.label : undefined}
                    className={`flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-xs font-bold transition-all ${
                      isActive
                        ? "bg-[#0284c7] text-white shadow-xs font-extrabold"
                        : "text-slate-600 hover:bg-slate-50 hover:text-slate-900"
                    } ${effectiveCollapsed ? "justify-center px-0" : ""}`}
                  >
                    <Icon
                      className={`w-4 h-4 shrink-0 ${
                        isActive ? "text-white" : "text-slate-400"
                      }`}
                    />
                    {!effectiveCollapsed && <span className="truncate">{item.label}</span>}
                  </Link>
                );
              })}
            </div>
          ))}

          {/* Sign Out (Inside side navigation, not fixed) */}
          <div className="pt-2">
            <button
              onClick={handleLogout}
              className={`w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-xs font-bold text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer ${
                effectiveCollapsed ? "justify-center px-0" : ""
              }`}
              title={effectiveCollapsed ? "Sign Out" : undefined}
            >
              <LogOut className="w-4 h-4 shrink-0 text-rose-500" />
              {!effectiveCollapsed && <span>Sign Out</span>}
            </button>
          </div>
        </div>
      </div>
      <LogoutConfirmModal
        isOpen={showLogoutConfirm}
        onConfirm={confirmLogout}
        onCancel={() => setShowLogoutConfirm(false)}
      />
    </aside>
  );
}

