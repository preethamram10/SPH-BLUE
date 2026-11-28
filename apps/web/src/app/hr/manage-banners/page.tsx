"use client";

import React from "react";
import HRSidebar from "@/components/HRSidebar";
import ManageBannersView from "@/components/ManageBannersView";

export default function HRManageBannersPage() {
  return (
    <div className="flex h-screen bg-[#f8fafc] text-slate-800 overflow-hidden font-sans">
      <HRSidebar currentPath="/hr/manage-banners" />
      <ManageBannersView />
    </div>
  );
}
