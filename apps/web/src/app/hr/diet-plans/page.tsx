"use client";

import HRSidebar from "@/components/HRSidebar";
import DietPlanTemplatesEditor from "@/components/DietPlanTemplatesEditor";

export default function HRDietPlansPage() {
  return (
    <div className="flex h-screen bg-[#f8fafc] overflow-hidden">
      <HRSidebar currentPath="/hr/diet-plans" />
      <DietPlanTemplatesEditor />
    </div>
  );
}
