"use client";

import AdminSidebar from "@/components/AdminSidebar";
import IncompleteAppointmentsView from "@/components/IncompleteAppointmentsView";

export default function AdminIncompleteAppointmentsPage() {
  return (
    <div className="flex h-screen bg-[#f8fafc] overflow-hidden">
      <AdminSidebar currentPath="/admin/incomplete-appointments" />
      <IncompleteAppointmentsView role="ADMIN" />
    </div>
  );
}
