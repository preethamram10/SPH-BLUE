"use client";

import React from "react";
import AdminSidebar from "@/components/AdminSidebar";
import WebsiteEnquiriesView from "@/components/WebsiteEnquiriesView";

export default function AdminWebsiteBookingsPage() {
  return (
    <div className="flex h-screen bg-[#f8fafc] text-slate-800 overflow-hidden font-sans">
      <AdminSidebar currentPath="/admin/website-bookings" />
      <main className="flex-1 overflow-y-auto">
        <WebsiteEnquiriesView role="ADMIN" />
      </main>
    </div>
  );
}
