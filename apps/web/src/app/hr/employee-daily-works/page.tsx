"use client";

import React from "react";
import HRSidebar from "@/components/HRSidebar";
import { EmployeeDailyWorksWebView } from "@/components/staff/EmployeeDailyWorksWebView";

export default function HREmployeeDailyWorksPage() {
  return (
    <EmployeeDailyWorksWebView
      sidebar={<HRSidebar currentPath="/hr/employee-daily-works" />}
    />
  );
}
