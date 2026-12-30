"use client";

import React, { useState, useEffect, useLayoutEffect, useRef } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Shield,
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
  Crown,
  Trash2,
  Globe,
  Image as ImageIcon,
  BarChart3,
  PhoneCall,
  Headphones,
  Settings,
  LogOut,
  LayoutDashboard,
  Target,
  TrendingUp,
  Truck,
  ChevronLeft,
  ChevronRight,
  History,
  Utensils,
  Share2,
} from "lucide-react";
import LogoutConfirmModal from "@/components/LogoutConfirmModal";

interface AdminSidebarProps {
  currentPath?: string;
}

export default function AdminSidebar({ currentPath }: AdminSidebarProps) {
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
      const savedScroll = Number(sessionStorage.getItem("admin_sidebar_scroll") || 0);
      if (navScrollRef.current && savedScroll > 0) {
        navScrollRef.current.scrollTop = savedScroll;
      }
    } catch {}
  }, [activePath]);

  useEffect(() => {
    try {
      const saved = localStorage.getItem("admin_sidebar_collapsed");
      if (saved !== null) {
        setIsCollapsed(saved === "true");
      }
    } catch {}
  }, []);

  const toggleCollapse = () => {
    setIsCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem("admin_sidebar_collapsed", String(next));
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
          userRole: "ADMIN",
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
        { label: "Dashboard", href: "/admin/dashboard", icon: LayoutDashboard },
        { label: "Incomplete Appts", href: "/admin/incomplete-appointments", icon: Clock },
        { label: "Website Bookings", href: "/admin/website-bookings", icon: Globe },
        { label: "Branch Management", href: "/admin/branch-management", icon: Building2 },
        { label: "Staff Management", href: "/admin/employee-management", icon: Users },
        { label: "Doctor Timings", href: "/admin/doctor-timings", icon: Clock },
        { label: "Global Patients List", href: "/admin/global-patients", icon: Globe },
        { label: "Visit Data", href: "/admin/visit-data", icon: CalendarCheck },
      ],
    },
    {
      title: "FINANCE & REVENUE",
      items: [
        { label: "Total Revenue", href: "/admin/total-revenue", icon: DollarSign },
        { label: "Average Revenue", href: "/admin/average-revenue", icon: TrendingUp },
        { label: "Pay Later Dues", href: "/admin/pay-later", icon: Clock },
        { label: "Reports & Visual Analytics", href: "/admin/reports-analytics", icon: BarChart3 },
        { label: "Target Management", href: "/admin/target-management", icon: Target },
        { label: "Fee Requests", href: "/admin/fee-requests", icon: FileCheck2 },
        { label: "Package Members", href: "/admin/package-members", icon: Crown },
      ],
    },
    {
      title: "TELECALLING & FOLLOW-UPS",
      items: [
        { label: "CRM Leads (Meta)", href: "/admin/crm-leads", icon: Share2 },
        { label: "All Follow-Ups", href: "/admin/all-follow-ups", icon: CalendarCheck },
        { label: "Telecaller Accounts", href: "/admin/telecaller-accounts", icon: Headphones },
        { label: "Telecaller Updates", href: "/admin/telecaller-updates", icon: PhoneCall },
      ],
    },
    {
      title: "HR & DAILY OPERATIONS",
      items: [
        { label: "Leave Requests", href: "/admin/leave-requests", icon: CalendarX },
        { label: "Employee Attendance", href: "/admin/employee-attendance", icon: UserCheck },
        { label: "Employee Daily Works", href: "/admin/employee-daily-works", icon: Briefcase },
        { label: "Staff Payroll & Penalties", href: "/admin/payroll", icon: DollarSign },
        { label: "Miscellaneous Pay Cuts", href: "/admin/pay-cuts", icon: DollarSign },
        { label: "Shiprocket Logistics", href: "/admin/shiprocket", icon: Truck },
        { label: "Branch Cleaning", href: "/admin/branch-cleaning", icon: Sparkles },
        { label: "Staff Login Activity", href: "/admin/login-activity", icon: History },
      ],
    },
    {
      title: "MARKETING & SETTINGS",
      items: [
        { label: "Manage Banners", href: "/admin/manage-banners", icon: ImageIcon },
        { label: "Rewards Points", href: "/admin/rewards", icon: Crown },
        { label: "Diet Plan Master", href: "/admin/diet-plans", icon: Utensils },
        { label: "Generate OTP", href: "/admin/generate-otp", icon: Shield },
        { label: "Delete Profiles (Phone)", href: "/admin/delete-profiles", icon: Trash2 },
        { label: "Clinic Settings", href: "/admin/settings", icon: Settings },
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
              <span className="text-[8.5px] font-black text-sky-700 bg-sky-50 border border-sky-200 px-1.5 py-0.5 rounded uppercase tracking-wider shrink-0">
                Admin
              </span>
            </div>
          ) : (
            <div
              className="w-7 h-7 rounded-lg overflow-hidden flex items-center justify-center shrink-0 bg-white"
              title="Spiritual Homeopathy Admin"
            >
              <img
                src="/assets/SH logo.png"
                alt="SH Logo"
                className="h-6 w-auto max-w-none object-contain"
              />
            </div>
          )}

          {/* < / > Collapse Toggle Button */}
          <button
            type="button"
            onClick={toggleCollapse}
            title={isCollapsed ? "Expand sidebar (>)" : "Collapse sidebar (<)"}
            className="p-1 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 transition-colors cursor-pointer shrink-0"
          >
            {isCollapsed ? (
              <ChevronRight className="w-4 h-4" />
            ) : (
              <ChevronLeft className="w-4 h-4" />
            )}
          </button>
        </div>

        {/* Scrollable Navigation */}
        <div
          ref={navScrollRef}
          onScroll={(e) => {
            try {
              sessionStorage.setItem("admin_sidebar_scroll", String(e.currentTarget.scrollTop));
            } catch {}
          }}
          className={`flex-1 overflow-y-auto ${effectiveCollapsed ? "px-1.5 py-2 space-y-2" : "px-2.5 py-2.5 space-y-3"}`}
        >
          {menuSections.map((sec, sIdx) => (
            <div key={sIdx} className="space-y-0.5">
              {!effectiveCollapsed ? (
                <p className="px-2 text-[8.5px] font-extrabold text-slate-400 tracking-wider uppercase mb-1">
                  {sec.title}
                </p>
              ) : (
                <div className="my-1.5 border-t border-slate-100" />
              )}
              {sec.items.map((item, iIdx) => {
                const isActive = activePath === item.href || activePath.startsWith(item.href + "/");
                const Icon = item.icon;

                return (
                  <Link
                    key={iIdx}
                    href={item.href}
                    title={effectiveCollapsed ? item.label : undefined}
                    className={`w-full flex items-center ${
                      effectiveCollapsed ? "justify-center px-1.5 py-2" : "gap-2.5 px-2.5 py-1.5"
                    } rounded-xl text-[11px] font-semibold transition-all ${
                      isActive
                        ? "bg-[#0284c7] text-white shadow-xs font-bold"
                        : "text-slate-600 hover:bg-slate-100/80 hover:text-slate-900"
                    }`}
                  >
                    <Icon className={`w-4 h-4 shrink-0 ${isActive ? "text-white" : "text-slate-400"}`} />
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
              title={effectiveCollapsed ? "Sign Out" : undefined}
              className={`w-full flex items-center ${
                effectiveCollapsed ? "justify-center px-1.5 py-2" : "gap-2.5 px-2.5 py-1.5"
              } rounded-xl text-[11px] font-semibold text-rose-600 hover:bg-rose-50 hover:text-rose-700 transition-all cursor-pointer`}
            >
              <LogOut className="w-4 h-4 shrink-0 text-rose-500" />
              {!effectiveCollapsed && <span className="truncate">Sign Out</span>}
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

