"use client";

import HRSidebar from "@/components/HRSidebar";
import IncompleteAppointmentsView from "@/components/IncompleteAppointmentsView";

export default function HRIncompleteAppointmentsPage() {
  return (
    <div className="flex h-screen bg-[#f8fafc] overflow-hidden">
      <HRSidebar currentPath="/hr/incomplete-appointments" />
      <IncompleteAppointmentsView role="HR" />
    </div>
  );
}
