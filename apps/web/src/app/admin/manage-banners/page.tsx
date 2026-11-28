"use client";

import React from "react";
import AdminSidebar from "@/components/AdminSidebar";
import ManageBannersView from "@/components/ManageBannersView";

export default function AdminManageBannersPage() {
  return (
    <div className="flex h-screen bg-[#f8fafc] text-slate-800 overflow-hidden font-sans">
      <AdminSidebar currentPath="/admin/manage-banners" />
      <ManageBannersView />
    </div>
  );
}
