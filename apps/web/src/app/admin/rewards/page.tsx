"use client";

import AdminSidebar from "@/components/AdminSidebar";
import RewardsManagementView from "@/components/RewardsManagementView";

export default function AdminRewardsPage() {
  return (
    <div className="flex h-screen bg-[#f8fafc] overflow-hidden">
      <AdminSidebar currentPath="/admin/rewards" />
      <RewardsManagementView />
    </div>
  );
}
