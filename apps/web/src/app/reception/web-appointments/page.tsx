"use client";

import React from "react";
import ReceptionSidebar from "@/components/reception/ReceptionSidebar";
import WebsiteEnquiriesView from "@/components/WebsiteEnquiriesView";

export default function ReceptionWebAppointmentsPage() {
  return (
    <div className="flex h-screen bg-[#f8fafc] text-slate-800 overflow-hidden font-sans">
      <ReceptionSidebar activePage="web-appointments" />
      <main className="flex-1 overflow-y-auto">
        <WebsiteEnquiriesView role="RECEPTION" />
      </main>
    </div>
  );
}
