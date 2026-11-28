"use client";

import HRSidebar from "@/components/HRSidebar";
import RewardsManagementView from "@/components/RewardsManagementView";

export default function HRRewardsPage() {
  return (
    <div className="flex h-screen bg-[#f8fafc] overflow-hidden">
      <HRSidebar currentPath="/hr/rewards" />
      <RewardsManagementView />
    </div>
  );
}
