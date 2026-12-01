export interface SourceLogItem {
  id: string;
  previousSource: string;
  newSource: string;
  changedByRole: "RECEPTION" | "HR" | "ADMIN";
  changedByName?: string;
  changedAt: string;
  displayDateTime: string; // DD-MM-YYYY hh:mm AM/PM
}

export interface PhoneLogItem {
  id: string;
  previousPhone: string;
  newPhone: string;
  changedByRole: "RECEPTION" | "HR" | "ADMIN";
  changedByName?: string;
  changedAt: string;
  displayDateTime: string; // DD-MM-YYYY hh:mm AM/PM
}

export const PATIENT_SOURCE_OPTIONS = [
  "Old Patient",
  "Referral",
  "Google",
  "Google Search",
  "Youtube",
  "Walk-in",
  "Practo",
  "Facebook",
  "Instagram",
  "Patient App",
];

export function formatSourceRoleLabel(role?: string): string {
  const r = String(role || "").toUpperCase();
  if (r === "ADMIN" || r === "SUPER_ADMIN") return "Admin";
  if (r === "HR") return "HR";
  return "Reception";
}

export function isStaffSourceLocked(patient: {
  sourceLockedForStaff?: boolean;
  sourceLogs?: SourceLogItem[];
}): boolean {
  if (patient?.sourceLockedForStaff) return true;
  return (patient?.sourceLogs || []).some(
    (l) => l.changedByRole === "RECEPTION" || l.changedByRole === "HR"
  );
}

