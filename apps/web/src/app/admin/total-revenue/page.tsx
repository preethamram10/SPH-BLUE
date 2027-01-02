"use client";

import React, { useState, useMemo, useEffect } from "react";
import AdminSidebar from "@/components/AdminSidebar";
import {
  IndianRupee,
  CreditCard,
  Stethoscope,
  Users,
  Search,
  Filter,
  Download,
  RotateCcw,
  ArrowUpDown,
  TrendingUp,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  RefreshCw,
  Trash2,
} from "lucide-react";

// --- Type Definitions ---
export interface TransactionRecord {
  id: string;
  patientId: string;
  patientName: string;
  phone: string;
  branchName: string;
  doctorName: string;
  paymentType?: string;
  revenueSplit: string; // 'Consultation' | 'Consultation & Medicine Fee' | 'Package' | 'Diet Plan'
  source: string;       // 'Walk-in' | 'Old Patient' | 'Instagram' | 'Google' | 'Referral' | etc.
  consultationFee: number;
  medicineFee: number;
  packageFee: number;
  dietFee?: number;
  totalAmount: number;
  paymentMethod: "cash" | "upi" | "card" | "split" | "counter_upi" | "free" | "acute";
  displayPaymentMethod?: string;
  splitDetails?: { cash?: number; upi?: number; card?: number; counterUpi?: number };
  consultationMode?: "In-Clinic" | "Online" | string;
  timestamp: string;    // YYYY-MM-DD
  dateTime: string;     // Formatted display date e.g. "07/11/2026, 11:30 AM"
  status: "PAID" | "PENDING" | "COMPLETED";
}

function formatDisplayDateTime(dateTimeStr?: string): string {
  if (!dateTimeStr) return "";
  if (/^\d{2}\/\d{2}\/\d{4}/.test(dateTimeStr)) return dateTimeStr;
  const match = dateTimeStr.match(/^(\d{4})-(\d{2})-(\d{2})(.*)$/);
  if (match) {
    return `${match[3]}/${match[2]}/${match[1]}${match[4]}`;
  }
  return dateTimeStr;
}

export default function AdminTotalRevenuePage() {
  // Stable dates initialized cleanly to avoid SSR prerender mismatch
  const [todayStr, setTodayStr] = useState(() =>
    new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date())
  );
  const [yesterdayStr, setYesterdayStr] = useState(() => {
    const yd = new Date(Date.now() - 86400000);
    return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" }).format(yd);
  });
  const [currentYearStr, setCurrentYearStr] = useState(() =>
    new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric" }).format(new Date())
  );
  const [currentMonthNumStr, setCurrentMonthNumStr] = useState(() =>
    String(parseInt(new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", month: "2-digit" }).format(new Date()), 10))
  );
  const [thisMonthPrefix, setThisMonthPrefix] = useState(() =>
    new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit" }).format(new Date()).slice(0, 7)
  );
  const [prevMonthPrefix, setPrevMonthPrefix] = useState(() => {
    const d = new Date();
    d.setDate(1);
    d.setMonth(d.getMonth() - 1);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
  });

  useEffect(() => {
    const d = new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    const today = `${y}-${m}-${day}`;
    setTodayStr(today);

    const yd = new Date(d);
    yd.setDate(yd.getDate() - 1);
    const yY = yd.getFullYear();
    const yM = String(yd.getMonth() + 1).padStart(2, "0");
    const yDay = String(yd.getDate()).padStart(2, "0");
    setYesterdayStr(`${yY}-${yM}-${yDay}`);

    setCurrentYearStr(String(y));
    setCurrentMonthNumStr(String(parseInt(m, 10)));
    setThisMonthPrefix(`${y}-${m}`);

    const prevD = new Date();
    prevD.setDate(1);
    prevD.setMonth(prevD.getMonth() - 1);
    const prevY = prevD.getFullYear();
    const prevM = String(prevD.getMonth() + 1).padStart(2, "0");
    setPrevMonthPrefix(`${prevY}-${prevM}`);
  }, []);

  // --- States ---
  const [transactions, setTransactions] = useState<TransactionRecord[]>([]);
  const [loading, setLoading] = useState<boolean>(false);

  // Filters
  const [revenueSearch, setRevenueSearch] = useState("");
  const [revenueBranchId, setRevenueBranchId] = useState("all");
  const [availableBranches, setAvailableBranches] = useState<string[]>([]);
  const [revenueDate, setRevenueDate] = useState("");
  const [customStartDate, setCustomStartDate] = useState("");
  const [customEndDate, setCustomEndDate] = useState("");
  const [revenueYear, setRevenueYear] = useState<string>("all");
  const [revenueMonth, setRevenueMonth] = useState<string>("all");
  const [revenueDoctor, setRevenueDoctor] = useState("all");
  const [revenueSource, setRevenueSource] = useState("all");
  const [revenueMethod, setRevenueMethod] = useState("all");
  const [revenueSplitType, setRevenueSplitType] = useState("all");
  const [revenueAmountRange, setRevenueAmountRange] = useState("all");
  const [revenueConsultationMode, setRevenueConsultationMode] = useState("all");
  const [dateMode, setDateMode] = useState<
    "today" | "yesterday" | "this_month" | "prev_month" | "this_year" | "prev_year" | "custom" | "all"
  >("this_month");

  // Sorting
  const [sortField, setSortField] = useState<"date" | "amount" | "name" | "branch">("date");
  const [sortDirection, setSortDirection] = useState<"asc" | "desc">("desc");

  // Pagination
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [rowsPerPage, setRowsPerPage] = useState<number>(25);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const handleDeleteTransaction = async (t: TransactionRecord) => {
    const firstConfirm = window.confirm(
      `Delete transaction for ${t.patientName} (₹${t.totalAmount.toLocaleString("en-IN")})?\n\nThis will delete the visit & appointment record.`
    );
    if (!firstConfirm) return;

    const secondConfirm = window.confirm(
      `FINAL CONFIRMATION: Are you sure you want to permanently delete this record?\n\nThe patient will have no visit/appointment recorded, and ₹${t.totalAmount.toLocaleString("en-IN")} will be removed from Total Revenue and Branch Targets.`
    );
    if (!secondConfirm) return;

    try {
      setDeletingId(t.id);
      const res = await fetch(`/api/admin/revenue/transactions?id=${encodeURIComponent(t.id)}`, {
        method: "DELETE",
      });
      const data = await res.json();
      if (data.success) {
        setTransactions((prev) => prev.filter((item) => item.id !== t.id));
        fetchRevenueData();
      } else {
        alert(data.error || "Failed to delete transaction.");
      }
    } catch (err: any) {
      alert(err.message || "Network error while deleting transaction.");
    } finally {
      setDeletingId(null);
    }
  };

  // --- Fetch Transactions from REST API ---
  const fetchRevenueData = async () => {
    try {
      setLoading(true);
      const res = await fetch("/api/admin/revenue/transactions", {
        cache: "no-store",
      });
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data)) {
          setTransactions(data);
        }
      }
    } catch (err) {
      console.warn("Using local transaction data:", err);
    } finally {
      setLoading(false);
    }
  };

  // Dynamic registered clinic branches
  const fetchBranches = async () => {
    try {
      const res = await fetch("/api/branches");
      const data = await res.json();
      if (data.success && Array.isArray(data.data)) {
        const names: string[] = data.data.map((b: any) => b.name?.trim()).filter(Boolean);
        if (names.length > 0) setAvailableBranches(names);
      }
    } catch (e) {
      console.warn("Failed to load branches:", e);
    }
  };

  useEffect(() => {
    fetchRevenueData();
    fetchBranches();

    // Auto-sync polling every 30s only when tab is visible
    const interval = setInterval(() => {
      if (typeof document !== "undefined" && document.visibilityState === "visible") {
        fetchRevenueData();
      }
    }, 30000);

    const handleVisibilityChange = () => {
      if (typeof document !== "undefined" && document.visibilityState === "visible") {
        fetchRevenueData();
      }
    };
    document.addEventListener("visibilitychange", handleVisibilityChange);

    return () => {
      clearInterval(interval);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, []);

  // Reset Filters
  const handleResetFilters = () => {
    setRevenueSearch("");
    setRevenueBranchId("all");
    setRevenueDate("");
    setCustomStartDate("");
    setCustomEndDate("");
    setRevenueYear("all");
    setRevenueMonth("all");
    setRevenueDoctor("all");
    setRevenueSource("all");
    setRevenueMethod("all");
    setRevenueSplitType("all");
    setRevenueAmountRange("all");
    setRevenueConsultationMode("all");
    setDateMode("this_month");
    setSortField("date");
    setSortDirection("desc");
    setCurrentPage(1);
  };

  // Sort Toggle
  const handleToggleSort = (field: "date" | "amount" | "name" | "branch") => {
    if (sortField === field) {
      setSortDirection((prev) => (prev === "desc" ? "asc" : "desc"));
    } else {
      setSortField(field);
      setSortDirection(field === "date" || field === "amount" ? "desc" : "asc");
    }
    setCurrentPage(1);
  };

  // Check Amount Range
  const checkAmountRange = (amt: number, rangeStr: string): boolean => {
    if (rangeStr === "all") return true;
    switch (rangeStr) {
      case "500-1000":
        return amt >= 500 && amt <= 1000;
      case "1000-2000":
        return amt >= 1000 && amt <= 2000;
      case "2000-3000":
        return amt >= 2000 && amt <= 3000;
      case "3000-5000":
        return amt >= 3000 && amt <= 5000;
      case "5000+":
        return amt > 5000;
      default:
        return true;
    }
  };

  // Branch options computed dynamically from registered branches + recorded transactions
  const branchOptions = useMemo(() => {
    const set = new Set<string>();
    availableBranches.forEach((b) => {
      let bName = b;
      if (bName && bName.toLowerCase().includes("chandanagar nagar")) bName = "Chandanagar Branch";
      set.add(bName);
    });
    transactions.forEach((t) => {
      let bName = t.branchName;
      if (bName && bName.toLowerCase().includes("chandanagar nagar")) bName = "Chandanagar Branch";
      if (bName && bName !== "Clinic Branch") set.add(bName);
    });
    return Array.from(set);
  }, [availableBranches, transactions]);

  // Doctor options computed dynamically from recorded transactions with strict deduplication
  const doctorOptions = useMemo(() => {
    const map = new Map<string, string>();
    if (!transactions || transactions.length === 0) {
      return ["Dr. Jobeadh Parveej", "Dr. Padma Priya", "Dr. Prashant K Vaidya", "Dr. Ramakrishna Chanduri"];
    }

    transactions.forEach((t) => {
      const raw = t.doctorName?.trim();
      if (!raw || /^dr\.?$/i.test(raw) || raw === "Doctor" || raw === "Unknown") return;
      const cleanName = raw.replace(/^(dr\.?|doctor)\s*/i, "").trim();
      const norm = cleanName.toLowerCase().replace(/[^a-z0-9]/g, "");
      if (!norm) return;
      const normTokens = cleanName
        .toLowerCase()
        .split(/\s+/)
        .filter((tok) => tok.length >= 3);

      let matchedKey: string | null = null;
      for (const [k, existingVal] of map.entries()) {
        if (k === norm || (k.length > 4 && norm.length > 4 && (k.includes(norm) || norm.includes(k)))) {
          matchedKey = k;
          break;
        }
        const existingTokens = existingVal
          .replace(/^(dr\.?|doctor)\s*/i, "")
          .toLowerCase()
          .split(/\s+/)
          .filter((tok) => tok.length >= 3);
        const shorterToks = normTokens.length <= existingTokens.length ? normTokens : existingTokens;
        const longerToks = normTokens.length > existingTokens.length ? normTokens : existingTokens;
        if (
          shorterToks.length >= 2 &&
          shorterToks.every((st) => longerToks.some((lt) => lt === st || lt.includes(st) || st.includes(lt)))
        ) {
          matchedKey = k;
          break;
        }
        // Levenshtein similarity for spelling variations (e.g. Jobedah vs Jobeadh)
        const longer = k.length >= norm.length ? k : norm;
        const shorter = k.length < norm.length ? k : norm;
        const costs: number[] = [];
        for (let i = 0; i <= longer.length; i++) {
          let lastVal = i;
          for (let j = 0; j <= shorter.length; j++) {
            if (i === 0) costs[j] = j;
            else if (j > 0) {
              let newVal = costs[j - 1];
              if (longer.charAt(i - 1) !== shorter.charAt(j - 1)) {
                newVal = Math.min(Math.min(newVal, lastVal), costs[j]) + 1;
              }
              costs[j - 1] = lastVal;
              lastVal = newVal;
            }
          }
          if (i > 0) costs[shorter.length] = lastVal;
        }
        const sim = (longer.length - costs[shorter.length]) / parseFloat(String(longer.length));
        if (sim >= 0.75) {
          matchedKey = k;
          break;
        }
      }

      const displayLabel = `Dr. ${cleanName}`;
      if (matchedKey) {
        const existing = map.get(matchedKey)!;
        if (displayLabel.length > existing.length) {
          map.set(matchedKey, displayLabel);
        }
      } else {
        map.set(norm, displayLabel);
      }
    });

    return Array.from(map.values()).sort();
  }, [transactions]);

  // Patient Source options computed dynamically and cleanly deduplicated
  const sourceOptions = useMemo(() => {
    const map = new Map<string, string>();
    const canonicalDisplay: Record<string, string> = {
      youtube: "YouTube",
      walkin: "Walk-in",
      oldpatient: "Old Patient",
      instagram: "Instagram",
      google: "Google",
      referral: "Referral",
      facebook: "Facebook",
      campevent: "Camp / Event",
      followupbooking: "Follow-up Booking",
    };

    transactions.forEach((t) => {
      const src = t.source?.trim();
      if (!src || src === "Unknown") return;
      const norm = src.toLowerCase().replace(/[^a-z0-9]/g, "");
      if (!norm) return;
      if (!map.has(norm)) {
        map.set(norm, canonicalDisplay[norm] || src);
      }
    });

    if (map.size === 0) {
      return ["Walk-in", "Old Patient", "Instagram", "Google", "Referral", "YouTube", "Facebook"];
    }

    return Array.from(map.values()).sort();
  }, [transactions]);

  // --- Filtering Engine ---
  const filteredTransactions = useMemo(() => {
    return transactions
      .filter((t) => {
        // Search Query
        if (revenueSearch.trim()) {
          const q = revenueSearch.toLowerCase().trim();
          const matches =
            t.patientName.toLowerCase().includes(q) ||
            t.phone.includes(q) ||
            t.patientId.toLowerCase().includes(q);
          if (!matches) return false;
        }

        // Branch
        if (revenueBranchId !== "all") {
          const bTarget = revenueBranchId.toLowerCase().replace(/spiritual|homeopathy|branch/gi, "").replace(/[^a-z0-9]/g, "").trim();
          const bTx = t.branchName.toLowerCase().replace(/spiritual|homeopathy|branch/gi, "").replace(/[^a-z0-9]/g, "").trim();
          const isKpbMatch = (bTarget === "kpb" || bTarget === "kphb") && (bTx === "kpb" || bTx === "kphb");
          if (!isKpbMatch && bTx !== bTarget && !bTx.includes(bTarget) && !bTarget.includes(bTx)) return false;
        }

        // Normalize timestamp for standard YYYY-MM-DD comparisons
        const cleanDate = (t.timestamp || "").replace(/\//g, "-").trim();
        const parts = cleanDate.split("-");
        let tDate = cleanDate;
        if (parts.length === 3 && parts[2].length === 4) {
          tDate = `${parts[2]}-${parts[1].padStart(2, "0")}-${parts[0].padStart(2, "0")}`;
        } else if (parts.length === 3 && parts[0].length === 4) {
          tDate = `${parts[0]}-${parts[1].padStart(2, "0")}-${parts[2].padStart(2, "0")}`;
        }

        // Date & Date Modes
        if (dateMode === "custom") {
          if (customStartDate && tDate < customStartDate) return false;
          if (customEndDate && tDate > customEndDate) return false;
        } else if (revenueDate) {
          if (tDate !== revenueDate) return false;
        } else if (dateMode === "today") {
          if (tDate !== todayStr) return false;
        } else if (dateMode === "yesterday") {
          if (tDate !== yesterdayStr) return false;
        } else if (dateMode === "this_month") {
          if (!tDate.startsWith(thisMonthPrefix)) return false;
        } else if (dateMode === "prev_month") {
          if (!tDate.startsWith(prevMonthPrefix)) return false;
        } else if (dateMode === "this_year") {
          if (!tDate.startsWith(currentYearStr)) return false;
        } else if (dateMode === "prev_year") {
          const prevYear = String(Number(currentYearStr) - 1);
          if (!tDate.startsWith(prevYear)) return false;
        }

        // Year Filter
        if (revenueYear !== "all") {
          const [tY] = tDate.split("-");
          if (tY !== revenueYear) return false;
        }

        // Month Filter
        if (revenueMonth !== "all") {
          const [, tM] = tDate.split("-");
          if (tM && parseInt(tM, 10) !== parseInt(revenueMonth, 10)) return false;
        }

        // Doctor
        if (revenueDoctor !== "all") {
          const normFilter = revenueDoctor
            .toLowerCase()
            .replace(/^(dr\.?|doctor)\s+/i, "")
            .replace(/[^a-z0-9]/g, "");
          const normDoc = (t.doctorName || "")
            .toLowerCase()
            .replace(/^(dr\.?|doctor)\s+/i, "")
            .replace(/[^a-z0-9]/g, "");
          const filterTokens = revenueDoctor
            .toLowerCase()
            .replace(/^(dr\.?|doctor)\s+/i, "")
            .split(/\s+/)
            .filter((tok) => tok.length > 2);
          const docTokens = (t.doctorName || "")
            .toLowerCase()
            .replace(/^(dr\.?|doctor)\s+/i, "")
            .split(/\s+/)
            .filter((tok) => tok.length > 2);
          const hasTokenOverlap = filterTokens.some((tok) => docTokens.some((dt) => dt.includes(tok) || tok.includes(dt)));

          const isDocMatch =
            normDoc === normFilter ||
            normDoc.includes(normFilter) ||
            normFilter.includes(normDoc) ||
            t.doctorName.toLowerCase().includes(revenueDoctor.toLowerCase()) ||
            revenueDoctor.toLowerCase().includes(t.doctorName.toLowerCase()) ||
            hasTokenOverlap;

          if (!isDocMatch) return false;
        }

        // Source
        if (revenueSource !== "all") {
          const normFilter = revenueSource.toLowerCase().replace(/[^a-z0-9]/g, "");
          const normSrc = (t.source || "").toLowerCase().replace(/[^a-z0-9]/g, "");
          const isSrcMatch =
            normSrc === normFilter ||
            normSrc.includes(normFilter) ||
            normFilter.includes(normSrc) ||
            (t.source || "").toLowerCase().trim() === revenueSource.toLowerCase().trim();
          if (!isSrcMatch) return false;
        }

        // Payment Method Filter
        if (revenueMethod !== "all") {
          const disp = (t.displayPaymentMethod || "").toLowerCase();
          if (revenueMethod === "cash") {
            if (t.paymentMethod !== "cash" && !disp.includes("cash")) return false;
          } else if (revenueMethod === "counter_upi") {
            const isCounter = t.paymentMethod === "counter_upi" || disp.includes("counter");
            if (!isCounter) return false;
          } else if (revenueMethod === "online_upi" || revenueMethod === "upi") {
            const isOnline = (t.paymentMethod === "upi" || disp.includes("online") || disp.includes("qr")) && !disp.includes("counter");
            if (!isOnline) return false;
          } else if (revenueMethod === "card") {
            if (t.paymentMethod !== "card" && !disp.includes("card")) return false;
          } else if (revenueMethod === "split") {
            if (t.paymentMethod !== "split" && !disp.includes("split")) return false;
          } else if (revenueMethod === "free") {
            if (t.paymentMethod !== "free" && !disp.includes("free")) return false;
          } else if (revenueMethod === "acute") {
            if (t.paymentMethod !== "acute" && !disp.includes("acute")) return false;
          }
        }

        // Revenue Split Filter
        if (revenueSplitType !== "all") {
          const sLower = (t.revenueSplit || "").toLowerCase();
          const qLower = revenueSplitType.toLowerCase();
          const pType = (t as any).paymentType;
          if (qLower.includes("diet")) {
            if (!sLower.includes("diet") && (!t.dietFee || t.dietFee <= 0)) return false;
          } else if (qLower === "medicine only") {
            const isMedOnly =
              sLower === "medicine" ||
              pType === "split" ||
              ((t.medicineFee || 0) > 0 && (t.consultationFee || 0) === 0);
            if (!isMedOnly) return false;
          } else if (qLower.includes("medicine")) {
            const isConsultMed = pType === "consult_and_med" || pType === "split" || sLower.includes("medicine");
            if (!isConsultMed) return false;
          } else if (qLower.includes("package")) {
            const isPkg = pType === "package" || sLower.includes("package") || (t.packageFee && t.packageFee > 0);
            if (!isPkg) return false;
          } else if (qLower === "acute") {
            const isAcute = pType === "acute" || sLower === "acute";
            if (!isAcute) return false;
          } else if (qLower === "consultation" || qLower === "consultation only") {
            const isPureConsult = pType === "consultation" || (sLower.includes("consultation") && !sLower.includes("medicine"));
            if (!isPureConsult) return false;
          } else if (!sLower.includes(qLower)) {
            return false;
          }
        }

        // Amount Range
        if (!checkAmountRange(t.totalAmount, revenueAmountRange)) return false;

        // Consultation Mode (In-Clinic vs Online)
        if (revenueConsultationMode !== "all") {
          const isOnline = (t.consultationMode || "").toLowerCase().includes("online");
          if (revenueConsultationMode === "Online" && !isOnline) return false;
          if (revenueConsultationMode === "In-Clinic" && isOnline) return false;
        }

        return true;
      })
      .sort((a, b) => {
        if (sortField === "amount") {
          return sortDirection === "desc"
            ? b.totalAmount - a.totalAmount
            : a.totalAmount - b.totalAmount;
        }
        if (sortField === "name") {
          return sortDirection === "desc"
            ? b.patientName.localeCompare(a.patientName)
            : a.patientName.localeCompare(b.patientName);
        }
        if (sortField === "branch") {
          return sortDirection === "desc"
            ? b.branchName.localeCompare(a.branchName)
            : a.branchName.localeCompare(b.branchName);
        }
        // Date sort
        if (b.timestamp !== a.timestamp) {
          return sortDirection === "desc"
            ? b.timestamp.localeCompare(a.timestamp)
            : a.timestamp.localeCompare(b.timestamp);
        }
        return sortDirection === "desc"
          ? b.dateTime.localeCompare(a.dateTime)
          : a.dateTime.localeCompare(b.dateTime);
      });
  }, [
    transactions,
    revenueSearch,
    revenueBranchId,
    revenueDate,
    customStartDate,
    customEndDate,
    revenueYear,
    revenueMonth,
    revenueDoctor,
    revenueSource,
    revenueMethod,
    revenueSplitType,
    revenueAmountRange,
    revenueConsultationMode,
    dateMode,
    todayStr,
    yesterdayStr,
    thisMonthPrefix,
    prevMonthPrefix,
    currentYearStr,
    sortField,
    sortDirection,
  ]);

  // --- Summary Aggregations ---
  const revenueSummary = useMemo(() => {
    let grandTotal = 0;
    let cashTotal = 0;
    let counterUpiTotal = 0;
    let onlineUpiTotal = 0;
    let cardTotal = 0;

    let inClinicTotal = 0;
    let inClinicCount = 0;
    let onlineTotal = 0;
    let onlineCount = 0;

    let splitConsultation = 0;
    let splitConsultationMed = 0;
    let splitMedicine = 0;
    let splitAcute = 0;
    let splitCarePackage = 0;
    let splitDietPlan = 0;

    const sourceTotals: Record<string, number> = {};

    filteredTransactions.forEach((t) => {
      grandTotal += t.totalAmount;

      const isOnline = (t.consultationMode || "").toLowerCase().includes("online");
      if (isOnline) {
        onlineTotal += t.totalAmount;
        onlineCount++;
      } else {
        inClinicTotal += t.totalAmount;
        inClinicCount++;
      }

      // Mode Breakdown (Separate Counter UPI from Online UPI)
      const disp = (t.displayPaymentMethod || "").toLowerCase();
      if (t.paymentMethod === "cash") {
        cashTotal += t.totalAmount;
      } else if (t.paymentMethod === "counter_upi" || disp.includes("counter")) {
        counterUpiTotal += t.totalAmount;
      } else if (t.paymentMethod === "upi" || disp.includes("online") || disp.includes("qr")) {
        onlineUpiTotal += t.totalAmount;
      } else if (t.paymentMethod === "card") {
        cardTotal += t.totalAmount;
      } else if (t.paymentMethod === "split") {
        if (t.splitDetails) {
          cashTotal += t.splitDetails.cash || 0;
          onlineUpiTotal += t.splitDetails.upi || 0;
          counterUpiTotal += (t.splitDetails as any).counterUpi || 0;
          cardTotal += (t.splitDetails as any).card || 0;
        } else {
          cashTotal += Math.round(t.totalAmount / 2);
          counterUpiTotal += Math.round(t.totalAmount / 2);
        }
      } else if (t.paymentMethod === "free" || disp.includes("free")) {
        // Free (₹0) visits do not add to paid counter/cash/online totals
      } else if (t.paymentMethod === "acute" || disp.includes("acute")) {
        // Tracked in splitAcute
      } else {
        counterUpiTotal += t.totalAmount;
      }

      // Split Breakdown
      const sLower = (t.revenueSplit || "").toLowerCase();
      const pType = (t as any).paymentType;
      const pkgAmount = (t.packageFee && t.packageFee > 0) ? t.packageFee : 0;
      const dietAmount = (t.dietFee && t.dietFee > 0) ? t.dietFee : 0;
      const medAmount = (t.medicineFee && t.medicineFee > 0) ? t.medicineFee : 0;
      const consultAmount = (t.consultationFee && t.consultationFee > 0) ? t.consultationFee : 0;

      if (pType === "package" || pkgAmount > 0 || sLower.includes("package")) {
        // Full Package payment or package installment (separate diet plan if also charged)
        const dietPart = dietAmount > 0 ? Math.min(t.totalAmount, dietAmount) : 0;
        const nonDietPart = Math.max(0, t.totalAmount - dietPart);
        if (dietPart > 0) splitDietPlan += dietPart;
        splitCarePackage += nonDietPart;
      } else if (pType === "acute" || sLower.startsWith("acute")) {
        const dietPart = dietAmount > 0 ? Math.min(t.totalAmount, dietAmount) : 0;
        const nonDietPart = Math.max(0, t.totalAmount - dietPart);
        if (dietPart > 0) splitDietPlan += dietPart;
        splitAcute += nonDietPart;
      } else if (pType === "split") {
        // Explicitly split: consultation fee to consultation, medicine fee to medicine, diet to diet
        if (consultAmount > 0) splitConsultation += consultAmount;
        if (medAmount > 0) splitMedicine += medAmount;
        if (dietAmount > 0) splitDietPlan += dietAmount;
        if (consultAmount <= 0 && medAmount <= 0 && dietAmount <= 0) splitMedicine += t.totalAmount;
      } else if (sLower === "medicine" || (medAmount > 0 && consultAmount === 0 && pType !== "consult_and_med")) {
        // Pure Medicine (+ optional Diet Plan)
        const dietPart = dietAmount > 0 ? Math.min(t.totalAmount, dietAmount) : 0;
        const nonDietPart = Math.max(0, t.totalAmount - dietPart);
        if (dietPart > 0) splitDietPlan += dietPart;
        splitMedicine += nonDietPart;
      } else if (pType === "consult_and_med" || (sLower.includes("medicine") && pType !== "split")) {
        // Patient opted Consultation & Medicine (+ optional Diet Plan)
        const dietPart = dietAmount > 0 ? Math.min(t.totalAmount, dietAmount) : 0;
        const nonDietPart = Math.max(0, t.totalAmount - dietPart);
        if (dietPart > 0) splitDietPlan += dietPart;
        splitConsultationMed += nonDietPart;
      } else if (pType === "consultation" || (sLower.includes("consultation") && !sLower.includes("medicine"))) {
        // Patient opted Consultation (+ optional Diet Plan)
        const dietPart = dietAmount > 0 ? Math.min(t.totalAmount, dietAmount) : 0;
        const nonDietPart = Math.max(0, t.totalAmount - dietPart);
        if (dietPart > 0) splitDietPlan += dietPart;
        splitConsultation += nonDietPart;
      } else {
        // Legacy fallback
        const hasSpecificFee = (dietAmount > 0 || medAmount > 0 || consultAmount > 0);
        if (hasSpecificFee) {
          if (dietAmount > 0) splitDietPlan += dietAmount;
          if (medAmount > 0 && consultAmount > 0) {
            splitConsultation += consultAmount;
            splitConsultationMed += medAmount;
          } else if (medAmount > 0) {
            splitMedicine += medAmount;
          } else if (consultAmount > 0) {
            splitConsultation += consultAmount;
          }
        } else {
          if (sLower.includes("diet")) {
            splitDietPlan += t.totalAmount;
          } else if (sLower === "medicine") {
            splitMedicine += t.totalAmount;
          } else if (sLower.includes("medicine")) {
            splitConsultationMed += t.totalAmount;
          } else {
            splitConsultation += t.totalAmount;
          }
        }
      }

      // Source Breakdown
      const src = t.source || "Walk-in";
      sourceTotals[src] = (sourceTotals[src] || 0) + t.totalAmount;
    });

    return {
      grandTotal,
      cashTotal,
      counterUpiTotal,
      onlineUpiTotal,
      cardTotal,
      inClinicTotal,
      inClinicCount,
      onlineTotal,
      onlineCount,
      splitConsultation,
      splitConsultationMed,
      splitMedicine,
      splitAcute,
      splitCarePackage,
      splitDietPlan,
      sourceTotals,
    };
  }, [filteredTransactions]);

  // --- Export to CSV / Excel ---
  const handleExportCSV = () => {
    const headers = [
      "S.No",
      "Reg ID",
      "Patient Name",
      "Phone",
      "Branch",
      "Doctor",
      "Mode",
      "Revenue Split",
      "Source",
      "Amount",
      "Method",
      "Date Time",
      "Status",
    ];

    const rows = filteredTransactions.map((t, idx) => [
      idx + 1,
      `"${t.patientId}"`,
      `"${t.patientName}"`,
      `"${t.phone}"`,
      `"${t.branchName}"`,
      `"${t.doctorName}"`,
      `"${(t.consultationMode || "").toLowerCase().includes("online") ? "Online" : "In-Clinic"}"`,
      `"${t.revenueSplit}"`,
      `"${t.source}"`,
      t.totalAmount,
      `"${t.paymentMethod.toUpperCase()}"`,
      `"${t.dateTime}"`,
      `"${t.status}"`,
    ]);

    const csvContent =
      "data:text/csv;charset=utf-8," + [headers.join(","), ...rows.map((e) => e.join(","))].join("\n");
    const encoded = encodeURI(csvContent);
    const link = document.createElement("a");
    link.setAttribute("href", encoded);
    link.setAttribute("download", `SPH_Revenue_${todayStr}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  // --- Pagination ---
  const totalPages = Math.max(1, Math.ceil(filteredTransactions.length / rowsPerPage));
  const safeCurrentPage = Math.min(Math.max(1, currentPage), totalPages);
  const startIndex = (safeCurrentPage - 1) * rowsPerPage;
  const paginatedTransactions = filteredTransactions.slice(startIndex, startIndex + rowsPerPage);

  return (
    <div className="flex h-screen bg-[#f8fafc] text-slate-800 overflow-hidden font-sans">
      {/* Unified Admin Sidebar */}
      <AdminSidebar currentPath="/admin/total-revenue" />

      {/* Main Content Area */}
      <main className="flex-1 flex flex-col min-w-0 h-full overflow-y-auto">
        <div className="w-full max-w-[1500px] mx-auto p-3.5 space-y-3.5">
          {/* Top Header Bar */}
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 bg-white p-3.5 px-4 rounded-xl border border-slate-200/90 shadow-2xs">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center shadow-2xs">
                <IndianRupee className="w-4.5 h-4.5" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h1 className="text-base font-bold text-slate-900 tracking-tight">
                    Admin Total Revenue Analytics
                  </h1>
                  <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
                    Live Ledger
                  </span>
                </div>
                <p className="text-[11px] text-slate-500">
                  Financial performance, real-time branch collections & revenue split breakdown
                </p>
              </div>
            </div>

            {/* Quick Filters (Consultation Mode & Date Presets) */}
            <div className="flex items-center flex-wrap gap-2">
              {/* Quick Consultation Mode Toggle (All / In-Clinic / Online) */}
              <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-lg border border-slate-200/70">
                {(
                  [
                    { id: "all", label: "All Modes" },
                    { id: "In-Clinic", label: "In-Clinic" },
                    { id: "Online", label: "Online" },
                  ] as const
                ).map(({ id, label }) => (
                  <button
                    key={id}
                    onClick={() => {
                      setRevenueConsultationMode(id);
                      setCurrentPage(1);
                    }}
                    className={`px-2.5 py-1 text-[11px] font-semibold rounded-md transition cursor-pointer ${
                      revenueConsultationMode === id
                        ? "bg-sky-600 text-white shadow-2xs font-bold"
                        : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              {/* Quick Date Selector Pills */}
              <div className="flex items-center flex-wrap gap-1 bg-slate-100 p-1 rounded-lg border border-slate-200/70">
              {(
                [
                  { id: "today", label: "Today" },
                  { id: "yesterday", label: "Yesterday" },
                  { id: "this_month", label: "This Month" },
                  { id: "prev_month", label: "Prev Month" },
                  { id: "this_year", label: "This Year" },
                  { id: "prev_year", label: "Prev Year" },
                  { id: "custom", label: "Custom Range" },
                  { id: "all", label: "All Time" },
                ] as const
              ).map(({ id, label }) => (
                <button
                  key={id}
                  onClick={() => {
                    setDateMode(id);
                    setRevenueDate("");
                    setCurrentPage(1);
                  }}
                  className={`px-2.5 py-1 text-[11px] font-semibold rounded-md transition ${
                    dateMode === id
                      ? "bg-white text-emerald-700 shadow-2xs font-bold"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  {label}
                </button>
              ))}
              </div>
            </div>
          </div>

          {/* 4 Core Financial Summary Cards (Compact & Fitted) */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {/* Card 1: Grand Total Revenue */}
            <div className="bg-white p-3.5 rounded-xl border border-slate-200/90 shadow-2xs flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between text-[10px] font-bold text-slate-500 uppercase tracking-wider">
                  <span>Grand Total Revenue</span>
                  <div className="p-1.5 bg-emerald-50 text-emerald-600 rounded-lg">
                    <TrendingUp className="w-3.5 h-3.5" />
                  </div>
                </div>
                <div className="text-xl font-extrabold text-slate-900 mt-1">
                  ₹{revenueSummary.grandTotal.toLocaleString("en-IN")}
                </div>
                {/* Consultation Mode Breakdown (In-Clinic vs Online) */}
                <div className="mt-2.5 pt-2 border-t border-slate-100 grid grid-cols-2 gap-1.5 text-[10.5px]">
                  <div className="bg-sky-50/70 p-1.5 rounded-lg border border-sky-100">
                    <span className="text-slate-500 font-semibold block text-[9px] uppercase tracking-wide">
                      In-Clinic ({revenueSummary.inClinicCount})
                    </span>
                    <span className="font-extrabold text-sky-700">
                      ₹{revenueSummary.inClinicTotal.toLocaleString("en-IN")}
                    </span>
                  </div>
                  <div className="bg-purple-50/70 p-1.5 rounded-lg border border-purple-100">
                    <span className="text-slate-500 font-semibold block text-[9px] uppercase tracking-wide">
                      Online ({revenueSummary.onlineCount})
                    </span>
                    <span className="font-extrabold text-purple-700">
                      ₹{revenueSummary.onlineTotal.toLocaleString("en-IN")}
                    </span>
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-1.5 text-[10.5px] text-slate-500 mt-2.5 font-medium">
                <span className="w-2 h-2 rounded-full bg-emerald-500" />
                <span>{filteredTransactions.length} Transactions Recorded</span>
              </div>
            </div>

            {/* Card 2: Total by Mode */}
            <div className="bg-white p-3.5 rounded-xl border border-slate-200/90 shadow-2xs">
              <div className="flex items-center justify-between text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-2">
                <span>Payment Modes</span>
                <div className="p-1.5 bg-blue-50 text-blue-600 rounded-lg">
                  <CreditCard className="w-3.5 h-3.5" />
                </div>
              </div>
              <div className="space-y-1 text-[11px]">
                <div className="flex justify-between">
                  <span className="text-slate-500">Cash:</span>
                  <span className="font-bold text-slate-800">
                    ₹{revenueSummary.cashTotal.toLocaleString("en-IN")}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Counter UPI:</span>
                  <span className="font-bold text-indigo-600">
                    ₹{revenueSummary.counterUpiTotal.toLocaleString("en-IN")}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">UPI (Online / Razorpay):</span>
                  <span className="font-bold text-emerald-600">
                    ₹{revenueSummary.onlineUpiTotal.toLocaleString("en-IN")}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Card:</span>
                  <span className="font-bold text-blue-600">
                    ₹{revenueSummary.cardTotal.toLocaleString("en-IN")}
                  </span>
                </div>
              </div>
            </div>

            {/* Card 3: Revenue Split */}
            <div className="bg-white p-3.5 rounded-xl border border-slate-200/90 shadow-2xs">
              <div className="flex items-center justify-between text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-2">
                <span>Revenue Split</span>
                <div className="p-1.5 bg-purple-50 text-purple-600 rounded-lg">
                  <Stethoscope className="w-3.5 h-3.5" />
                </div>
              </div>
              <div className="space-y-1 text-[11px]">
                <div className="flex justify-between">
                  <span className="text-slate-500">Consultation:</span>
                  <span className="font-bold text-slate-800">
                    ₹{revenueSummary.splitConsultation.toLocaleString("en-IN")}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Consult + Med:</span>
                  <span className="font-bold text-emerald-600">
                    ₹{revenueSummary.splitConsultationMed.toLocaleString("en-IN")}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Medicine:</span>
                  <span className="font-bold text-sky-600">
                    ₹{revenueSummary.splitMedicine.toLocaleString("en-IN")}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Acute:</span>
                  <span className="font-bold text-rose-600">
                    ₹{revenueSummary.splitAcute.toLocaleString("en-IN")}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Packages:</span>
                  <span className="font-bold text-purple-600">
                    ₹{revenueSummary.splitCarePackage.toLocaleString("en-IN")}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Diet Plans:</span>
                  <span className="font-bold text-amber-600">
                    ₹{revenueSummary.splitDietPlan.toLocaleString("en-IN")}
                  </span>
                </div>
              </div>
            </div>

            {/* Card 4: Patient Sources */}
            <div className="bg-white p-3.5 rounded-xl border border-slate-200/90 shadow-2xs">
              <div className="flex items-center justify-between text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-2">
                <span>Patient Sources</span>
                <div className="p-1.5 bg-amber-50 text-amber-600 rounded-lg">
                  <Users className="w-3.5 h-3.5" />
                </div>
              </div>
              <div className="space-y-1 text-[11px] max-h-20 overflow-y-auto pr-1">
                {Object.keys(revenueSummary.sourceTotals).length === 0 ? (
                  <span className="text-slate-400 italic">No sources recorded</span>
                ) : (
                  Object.entries(revenueSummary.sourceTotals).map(([src, amt]) => (
                    <div key={src} className="flex justify-between">
                      <span className="text-slate-500 truncate max-w-[110px]">{src}:</span>
                      <span className="font-bold text-slate-800">₹{amt.toLocaleString("en-IN")}</span>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>

          {/* Compact Filter Transactions Controls Grid */}
          <div className="bg-white p-3.5 rounded-xl border border-slate-200/90 shadow-2xs space-y-2.5">
            <div className="flex items-center justify-between border-b border-slate-100 pb-2 flex-wrap gap-2">
              <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800">
                <Filter className="w-3.5 h-3.5 text-emerald-600" />
                <span>Filter Transactions</span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  onClick={fetchRevenueData}
                  disabled={loading}
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-emerald-700 hover:text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200/80 rounded-md transition"
                  title="Reload transactions from database"
                >
                  <RefreshCw className={`w-3 h-3 ${loading ? "animate-spin" : ""}`} /> Refresh
                </button>
                <button
                  onClick={handleResetFilters}
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-slate-600 hover:text-slate-900 bg-slate-100 hover:bg-slate-200 rounded-md transition"
                >
                  <RotateCcw className="w-3 h-3" /> Reset
                </button>
                <button
                  onClick={handleExportCSV}
                  className="inline-flex items-center gap-1 px-3 py-1 text-[11px] font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-md transition shadow-2xs"
                >
                  <Download className="w-3 h-3" /> Export excel sheet
                </button>
              </div>
            </div>

            {/* 10 Compact Filter Inputs Grid */}
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-2 text-[11px]">
              {/* 1. Search Patient */}
              <div>
                <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-0.5">
                  Search Patient
                </label>
                <div className="relative">
                  <Search className="w-3 h-3 text-slate-400 absolute left-2 top-2" />
                  <input
                    type="text"
                    placeholder="Name or phone..."
                    value={revenueSearch}
                    onChange={(e) => {
                      setRevenueSearch(e.target.value);
                      setCurrentPage(1);
                    }}
                    className="w-full pl-6 pr-2 py-1 text-[11px] h-7 border border-slate-200 rounded-md focus:ring-1 focus:ring-emerald-500 focus:outline-none bg-slate-50/50"
                  />
                </div>
              </div>

              {/* 2. Filter Branch */}
              <div>
                <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-0.5">
                  Filter Branch
                </label>
                <select
                  value={revenueBranchId}
                  onChange={(e) => {
                    setRevenueBranchId(e.target.value);
                    setCurrentPage(1);
                  }}
                  className="w-full px-2 py-1 text-[11px] h-7 border border-slate-200 rounded-md focus:ring-1 focus:ring-emerald-500 focus:outline-none bg-slate-50/50 font-medium"
                >
                  <option value="all">All Branches</option>
                  {branchOptions.map((br) => (
                    <option key={br} value={br}>
                      {br}
                    </option>
                  ))}
                </select>
              </div>

              {/* 3. Filter by Date */}
              <div>
                <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-0.5">
                  Filter by Date
                </label>
                <input
                  type="date"
                  value={revenueDate}
                  onChange={(e) => {
                    setRevenueDate(e.target.value);
                    setDateMode("all");
                    setCurrentPage(1);
                  }}
                  className="w-full px-2 py-1 text-[11px] h-7 border border-slate-200 rounded-md focus:ring-1 focus:ring-emerald-500 focus:outline-none bg-slate-50/50 font-medium"
                />
              </div>

              {/* 4. Filter by Year */}
              <div>
                <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-0.5">
                  Filter by Year
                </label>
                <select
                  value={revenueYear}
                  onChange={(e) => {
                    setRevenueYear(e.target.value);
                    setCurrentPage(1);
                  }}
                  className="w-full px-2 py-1 text-[11px] h-7 border border-slate-200 rounded-md focus:ring-1 focus:ring-emerald-500 focus:outline-none bg-slate-50/50 font-medium"
                >
                  <option value="all">All Years</option>
                  {Array.from(
                    { length: Math.max(1, Number(currentYearStr) - 2023 + 1) },
                    (_, i) => String(Number(currentYearStr) - i)
                  ).map((yr) => (
                    <option key={yr} value={yr}>
                      {yr}
                    </option>
                  ))}
                </select>
              </div>

              {/* 5. Filter by Month */}
              <div>
                <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-0.5">
                  Filter by Month
                </label>
                <select
                  value={revenueMonth}
                  onChange={(e) => {
                    setRevenueMonth(e.target.value);
                    setCurrentPage(1);
                  }}
                  className="w-full px-2 py-1 text-[11px] h-7 border border-slate-200 rounded-md focus:ring-1 focus:ring-emerald-500 focus:outline-none bg-slate-50/50 font-medium"
                >
                  <option value="all">All Months</option>
                  <option value="1">January</option>
                  <option value="2">February</option>
                  <option value="3">March</option>
                  <option value="4">April</option>
                  <option value="5">May</option>
                  <option value="6">June</option>
                  <option value="7">July</option>
                  <option value="8">August</option>
                  <option value="9">September</option>
                  <option value="10">October</option>
                  <option value="11">November</option>
                  <option value="12">December</option>
                </select>
              </div>

              {/* 6. Doctor */}
              <div>
                <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-0.5">
                  Doctor
                </label>
                <select
                  value={revenueDoctor}
                  onChange={(e) => {
                    setRevenueDoctor(e.target.value);
                    setCurrentPage(1);
                  }}
                  className="w-full px-2 py-1 text-[11px] h-7 border border-slate-200 rounded-md focus:ring-1 focus:ring-emerald-500 focus:outline-none bg-slate-50/50 font-medium cursor-pointer"
                >
                  <option value="all">All Doctors</option>
                  {doctorOptions.map((doc) => (
                    <option key={doc} value={doc}>
                      {doc}
                    </option>
                  ))}
                </select>
              </div>

              {/* 7. Patient Source */}
              <div>
                <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-0.5">
                  Patient Source
                </label>
                <select
                  value={revenueSource}
                  onChange={(e) => {
                    setRevenueSource(e.target.value);
                    setCurrentPage(1);
                  }}
                  className="w-full px-2 py-1 text-[11px] h-7 border border-slate-200 rounded-md focus:ring-1 focus:ring-emerald-500 focus:outline-none bg-slate-50/50 font-medium cursor-pointer"
                >
                  <option value="all">All Sources</option>
                  {sourceOptions.map((src) => (
                    <option key={src} value={src}>
                      {src}
                    </option>
                  ))}
                </select>
              </div>

              {/* 8. Payment Mode */}
              <div>
                <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-0.5">
                  Payment Mode
                </label>
                <select
                  value={revenueMethod}
                  onChange={(e) => {
                    setRevenueMethod(e.target.value);
                    setCurrentPage(1);
                  }}
                  className="w-full px-2 py-1 text-[11px] h-7 border border-slate-200 rounded-md focus:ring-1 focus:ring-emerald-500 focus:outline-none bg-slate-50/50 font-medium"
                >
                  <option value="all">All Modes</option>
                  <option value="counter_upi">Counter UPI</option>
                  <option value="online_upi">UPI / QR Code (Razorpay)</option>
                  <option value="cash">Cash</option>
                  <option value="card">Card</option>
                  <option value="split">Split Payment</option>
                  <option value="free">Free (₹0)</option>
                  <option value="acute">Acute</option>
                </select>
              </div>

              {/* 9. Revenue Split */}
              <div>
                <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-0.5">
                  Revenue Split
                </label>
                <select
                  value={revenueSplitType}
                  onChange={(e) => {
                    setRevenueSplitType(e.target.value);
                    setCurrentPage(1);
                  }}
                  className="w-full px-2 py-1 text-[11px] h-7 border border-slate-200 rounded-md focus:ring-1 focus:ring-emerald-500 focus:outline-none bg-slate-50/50 font-medium"
                >
                  <option value="all">All Types</option>
                  <option value="Consultation">Consultation Only</option>
                  <option value="Medicine Only">Medicine Only</option>
                  <option value="Consultation & Medicine">Consultation & Medicine</option>
                  <option value="Acute">Acute</option>
                  <option value="Package">Package</option>
                  <option value="Diet Plan">Diet Plan</option>
                </select>
              </div>

              {/* 10. Amount Range */}
              <div>
                <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-0.5">
                  Amount Range
                </label>
                <select
                  value={revenueAmountRange}
                  onChange={(e) => {
                    setRevenueAmountRange(e.target.value);
                    setCurrentPage(1);
                  }}
                  className="w-full px-2 py-1 text-[11px] h-7 border border-slate-200 rounded-md focus:ring-1 focus:ring-emerald-500 focus:outline-none bg-slate-50/50 font-medium"
                >
                  <option value="all">All Amounts</option>
                  <option value="500-1000">₹500 - ₹1,000</option>
                  <option value="1000-2000">₹1,000 - ₹2,000</option>
                  <option value="2000-3000">₹2,000 - ₹3,000</option>
                  <option value="3000-5000">₹3,000 - ₹5,000</option>
                  <option value="5000+">Above ₹5,000</option>
                </select>
              </div>

              {/* 11. Consultation Mode */}
              <div>
                <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-0.5">
                  Consultation Mode
                </label>
                <select
                  value={revenueConsultationMode}
                  onChange={(e) => {
                    setRevenueConsultationMode(e.target.value);
                    setCurrentPage(1);
                  }}
                  className="w-full px-2 py-1 text-[11px] h-7 border border-slate-200 rounded-md focus:ring-1 focus:ring-emerald-500 focus:outline-none bg-slate-50/50 font-semibold text-slate-800"
                >
                  <option value="all">All Modes (In-Clinic & Online)</option>
                  <option value="In-Clinic">In-Clinic</option>
                  <option value="Online">Online</option>
                </select>
              </div>
            </div>

            {/* Custom Date Range Picker (shown when 'Custom Range' is active) */}
            {dateMode === "custom" && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-2 border-t border-slate-100 text-[11px]">
                <div>
                  <label className="block text-[10px] font-bold text-emerald-700 uppercase mb-0.5">Start Date</label>
                  <input
                    type="date"
                    value={customStartDate}
                    onChange={(e) => setCustomStartDate(e.target.value)}
                    className="w-full px-2 py-1 text-[11px] h-7 border border-emerald-300 bg-emerald-50/40 rounded-md focus:ring-1 focus:ring-emerald-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-emerald-700 uppercase mb-0.5">End Date</label>
                  <input
                    type="date"
                    value={customEndDate}
                    onChange={(e) => setCustomEndDate(e.target.value)}
                    className="w-full px-2 py-1 text-[11px] h-7 border border-emerald-300 bg-emerald-50/40 rounded-md focus:ring-1 focus:ring-emerald-500 focus:outline-none"
                  />
                </div>
              </div>
            )}
          </div>

          {/* Transactions Ledger Table (Compact & Fitted) */}
          <div className="bg-white rounded-xl border border-slate-200/90 shadow-2xs overflow-hidden">
            {/* Table Top Controls */}
            <div className="p-3 px-3.5 bg-slate-50/70 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2">
                <span className="font-bold text-slate-800 text-xs">Transaction Logs</span>
                <span className="text-[10px] px-2 py-0.5 rounded-full bg-slate-200/80 text-slate-700 font-bold">
                  {filteredTransactions.length} records
                </span>
              </div>

              <div className="flex items-center gap-1.5">
                <span className="text-[11px] font-medium text-slate-500">Rows:</span>
                <select
                  value={rowsPerPage}
                  onChange={(e) => {
                    setRowsPerPage(Number(e.target.value));
                    setCurrentPage(1);
                  }}
                  className="text-[11px] border border-slate-300 rounded px-1.5 py-0.5 bg-white font-medium focus:outline-none"
                >
                  <option value={10}>10</option>
                  <option value={25}>25</option>
                  <option value={50}>50</option>
                  <option value={100}>100</option>
                </select>
              </div>
            </div>

            {/* Responsive Table */}
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-100/80 text-slate-600 text-[10.5px] uppercase font-bold border-b border-slate-200">
                  <tr>
                    <th className="py-2.5 px-3">#</th>
                    <th
                      onClick={() => handleToggleSort("name")}
                      className="py-2.5 px-3 cursor-pointer select-none hover:text-emerald-700"
                    >
                      <div className="flex items-center gap-1">
                        Patient / Reg ID
                        <ArrowUpDown className="w-3 h-3 text-slate-400" />
                      </div>
                    </th>
                    <th className="py-2.5 px-3">Phone</th>
                    <th
                      onClick={() => handleToggleSort("branch")}
                      className="py-2.5 px-3 cursor-pointer select-none hover:text-emerald-700"
                    >
                      <div className="flex items-center gap-1">
                        Branch
                        <ArrowUpDown className="w-3 h-3 text-slate-400" />
                      </div>
                    </th>
                    <th className="py-2.5 px-3">Doctor</th>
                    <th className="py-2.5 px-3">Mode</th>
                    <th className="py-2.5 px-3">Revenue Split</th>
                    <th className="py-2.5 px-3">Source</th>
                    <th
                      onClick={() => handleToggleSort("amount")}
                      className="py-2.5 px-3 cursor-pointer select-none hover:text-emerald-700"
                    >
                      <div className="flex items-center gap-1">
                        Amount
                        <ArrowUpDown className="w-3 h-3 text-slate-400" />
                      </div>
                    </th>
                    <th className="py-2.5 px-3">Method</th>
                    <th
                      onClick={() => handleToggleSort("date")}
                      className="py-2.5 px-3 cursor-pointer select-none hover:text-emerald-700"
                    >
                      <div className="flex items-center gap-1">
                        Date & Time
                        <ArrowUpDown className="w-3 h-3 text-slate-400" />
                      </div>
                    </th>
                    <th className="py-2.5 px-3">Status</th>
                    <th className="py-2.5 px-3 text-center">Delete</th>
                  </tr>
                </thead>

                <tbody className="divide-y divide-slate-100 text-slate-700 text-[11px]">
                  {paginatedTransactions.length === 0 ? (
                    <tr>
                      <td colSpan={13} className="py-9 text-center text-slate-400 text-xs">
                        No transactions found matching your criteria. Click <b>Reset</b> to view all.
                      </td>
                    </tr>
                  ) : (
                    paginatedTransactions.map((t, idx) => (
                      <tr key={t.id || idx} className="hover:bg-slate-50/70 transition">
                        <td className="py-2 px-3 font-medium text-slate-400">
                          {startIndex + idx + 1}
                        </td>
                        <td className="py-2 px-3">
                          <div className="font-bold text-slate-900 text-xs">{t.patientName}</div>
                          <div className="font-mono text-[10px] text-emerald-700 font-semibold">
                            {t.patientId}
                          </div>
                        </td>
                        <td className="py-2 px-3 text-slate-600 font-medium">{t.phone}</td>
                        <td className="py-2 px-3 font-semibold text-slate-700">{t.branchName}</td>
                        <td className="py-2 px-3 text-slate-800">{t.doctorName}</td>
                        <td className="py-2 px-3 whitespace-nowrap">
                          <span
                            className={`inline-block px-2 py-0.5 rounded-full font-bold text-[10px] border ${
                              (t.consultationMode || "").toLowerCase().includes("online")
                                ? "bg-purple-50 text-purple-700 border-purple-200"
                                : "bg-sky-50 text-sky-700 border-sky-200"
                            }`}
                          >
                            {(t.consultationMode || "").toLowerCase().includes("online") ? "Online" : "In-Clinic"}
                          </span>
                        </td>
                        <td className="py-2 px-3">
                          <span
                            className={`inline-block px-2 py-0.5 rounded-full font-bold text-[10px] border ${
                              t.revenueSplit.toLowerCase().includes("package")
                                ? "bg-purple-50 text-purple-700 border-purple-200"
                                : t.revenueSplit.toLowerCase().includes("diet")
                                ? "bg-amber-50 text-amber-700 border-amber-200"
                                : t.revenueSplit.toLowerCase().includes("medicine")
                                ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                                : "bg-sky-50 text-sky-700 border-sky-200"
                            }`}
                          >
                            {t.revenueSplit}
                          </span>
                        </td>
                        <td className="py-2 px-3 text-slate-600 font-medium">{t.source}</td>
                        <td className="py-2 px-3 font-black text-slate-900 text-xs">
                          ₹{t.totalAmount.toLocaleString("en-IN")}
                        </td>
                        <td className="py-2 px-3 whitespace-nowrap">
                          <span
                            className={`inline-flex items-center px-2 py-0.5 rounded-md text-[10.5px] font-bold ${
                              (t.displayPaymentMethod || "").toLowerCase().includes("counter")
                                ? "bg-sky-50 text-sky-800 border border-sky-200"
                                : t.paymentMethod === "upi"
                                ? "bg-emerald-50 text-emerald-800 border border-emerald-200"
                                : t.paymentMethod === "cash"
                                ? "bg-amber-50 text-amber-800 border border-amber-200"
                                : "bg-slate-100 text-slate-700 border border-slate-200"
                            }`}
                          >
                            {t.displayPaymentMethod || t.paymentMethod.toUpperCase()}
                          </span>
                        </td>
                        <td className="py-2 px-3 text-slate-500 whitespace-nowrap">{formatDisplayDateTime(t.dateTime)}</td>
                        <td className="py-2 px-3">
                          <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 bg-emerald-100 text-emerald-800 rounded-full">
                            <CheckCircle2 className="w-2.5 h-2.5" /> {t.status}
                          </span>
                        </td>
                        <td className="py-2 px-3 text-center">
                          <button
                            type="button"
                            disabled={deletingId === t.id}
                            onClick={() => handleDeleteTransaction(t)}
                            title="Delete Transaction & Appointment"
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[10.5px] font-bold text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 transition cursor-pointer disabled:opacity-50"
                          >
                            <Trash2 className="w-3 h-3" />
                            <span>{deletingId === t.id ? "Deleting..." : "Delete"}</span>
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            {/* Compact Pagination Bar */}
            <div className="p-2.5 px-3 bg-slate-50 border-t border-slate-200 flex flex-col sm:flex-row items-center justify-between gap-2 text-[11px] text-slate-600">
              <div>
                Showing{" "}
                <span className="font-bold text-slate-800">
                  {filteredTransactions.length === 0 ? 0 : startIndex + 1}
                </span>{" "}
                to{" "}
                <span className="font-bold text-slate-800">
                  {Math.min(startIndex + rowsPerPage, filteredTransactions.length)}
                </span>{" "}
                of <span className="font-bold text-slate-800">{filteredTransactions.length}</span>{" "}
                transactions
              </div>

              <div className="flex items-center gap-1">
                <button
                  disabled={safeCurrentPage === 1}
                  onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                  className="p-1 rounded border border-slate-300 hover:bg-slate-200 disabled:opacity-40 disabled:cursor-not-allowed transition"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                </button>
                <span className="px-2 font-semibold text-slate-800">
                  Page {safeCurrentPage} of {totalPages}
                </span>
                <button
                  disabled={safeCurrentPage >= totalPages}
                  onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                  className="p-1 rounded border border-slate-300 hover:bg-slate-200 disabled:opacity-40 disabled:cursor-not-allowed transition"
                >
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
