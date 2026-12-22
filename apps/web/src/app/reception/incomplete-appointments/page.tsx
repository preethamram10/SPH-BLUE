"use client";

import ReceptionSidebar from "@/components/reception/ReceptionSidebar";
import IncompleteAppointmentsView from "@/components/IncompleteAppointmentsView";

export default function ReceptionIncompleteAppointmentsPage() {
  return (
    <div className="flex h-screen bg-[#f8fafc] overflow-hidden">
      <ReceptionSidebar activePage="incomplete-appointments" />
      <IncompleteAppointmentsView role="RECEPTION" />
    </div>
  );
}
