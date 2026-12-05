"use client";

import React from "react";
import AdminSidebar from "@/components/AdminSidebar";
import { EmployeeDailyWorksWebView } from "@/components/staff/EmployeeDailyWorksWebView";

export default function AdminEmployeeDailyWorksPage() {
  return (
    <EmployeeDailyWorksWebView
      sidebar={<AdminSidebar currentPath="/admin/employee-daily-works" />}
    />
  );
}
