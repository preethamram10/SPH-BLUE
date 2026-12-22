"use client";

import AdminSidebar from "@/components/AdminSidebar";
import DietPlanTemplatesEditor from "@/components/DietPlanTemplatesEditor";

export default function AdminDietPlansPage() {
  return (
    <div className="flex h-screen bg-[#f8fafc] overflow-hidden">
      <AdminSidebar currentPath="/admin/diet-plans" />
      <DietPlanTemplatesEditor />
    </div>
  );
}
