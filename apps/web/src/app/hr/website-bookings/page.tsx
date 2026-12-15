"use client";

import React from "react";
import HRSidebar from "@/components/HRSidebar";
import WebsiteEnquiriesView from "@/components/WebsiteEnquiriesView";

export default function HRWebsiteBookingsPage() {
  return (
    <div className="flex h-screen bg-[#f8fafc] text-slate-800 overflow-hidden font-sans">
      <HRSidebar currentPath="/hr/website-bookings" />
      <main className="flex-1 overflow-y-auto">
        <WebsiteEnquiriesView role="HR" />
      </main>
    </div>
  );
}
