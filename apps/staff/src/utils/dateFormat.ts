/**
 * Format any date string (YYYY-MM-DD, DD-MM-YYYY, ISO timestamp) to DD/MM/YYYY for UI display.
 */
export function formatDateDDMMYYYYSlash(raw?: string | null): string {
  if (!raw) return "";
  const clean = String(raw).trim().split("T")[0].replace(/\//g, "-");
  const parts = clean.split("-");
  if (parts.length === 3) {
    if (parts[0].length === 4) {
      return `${parts[2].padStart(2, "0")}/${parts[1].padStart(2, "0")}/${parts[0]}`;
    }
    if (parts[2].length === 4) {
      return `${parts[0].padStart(2, "0")}/${parts[1].padStart(2, "0")}/${parts[2]}`;
    }
  }
  return clean;
}
