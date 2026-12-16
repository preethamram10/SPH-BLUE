import React, { useState, useEffect, useCallback, useMemo, useRef } from "react";
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  TextInput,
  Modal,
  Alert,
  ActivityIndicator,
  Linking,
  RefreshControl,
  KeyboardAvoidingView,
  Platform,
} from "react-native";
import { useRouter, useLocalSearchParams } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { removeAuthToken, clearAllAuthData, getAssignedBranch, getActiveStaff, authFetch } from "../../services/auth";
import { API_BASE_URL } from "../../config/api";
import { showToast } from "../../components/ToastHost";
import { TelecallerBottomNav } from "../../components/telecaller/TelecallerBottomNav";
import AnalogClockPicker from "../../components/AnalogClockPicker";
import { NotificationBellButton } from "../../components/NotificationBellButton";
import { TelecallerSidebarModal, TelecallerMenuId } from "../../components/TelecallerSidebarModal";
import { AppointmentCard } from "../../components/reception/AppointmentCard";
import { generateRegistrationId } from "../../utils/idGenerator";

type TelecallerTab = "dashboard" | "followups" | "log_call" | "logged_calls" | "book_appointment";

const LOGGED_CALLS_PAGE_SIZE = 26;

const LOG_OUTCOME_FILTER_OPTIONS = [
  "All Outcomes",
  "Interested",
  "Callback",
  "Not Interested",
  "No Response",
  "Switched Off / Busy",
  "Other",
];

function getLogDateYMD(log: any): string {
  const raw = String(log?.dateTime || log?.createdAt || "").trim();
  if (!raw) return "";
  const isoMatch = raw.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (isoMatch) return `${isoMatch[1]}-${isoMatch[2]}-${isoMatch[3]}`;
  const dmyMatch = raw.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})/);
  if (dmyMatch) {
    const day = dmyMatch[1].padStart(2, "0");
    const mon = dmyMatch[2].padStart(2, "0");
    const yr = dmyMatch[3].length === 2 ? `20${dmyMatch[3]}` : dmyMatch[3];
    return `${yr}-${mon}-${day}`;
  }
  const dt = new Date(raw);
  if (!isNaN(dt.getTime())) {
    return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}-${String(dt.getDate()).padStart(2, "0")}`;
  }
  return "";
}

function getLogMonthKey(log: any): string {
  const ymd = getLogDateYMD(log);
  return ymd ? ymd.slice(0, 7) : "";
}

function formatMonthLabel(monthKey: string): string {
  if (!monthKey) return "All Months";
  const [y, m] = monthKey.split("-");
  const names = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const idx = parseInt(m, 10) - 1;
  return `${names[idx] || m} ${y}`;
}

const DEFAULT_BOOKING_BRANCHES: string[] = [];

const TIME_SLOTS = [
  "10:00 AM",
  "10:30 AM",
  "11:00 AM",
  "11:30 AM",
  "12:00 PM",
  "12:30 PM",
  "05:00 PM",
  "05:30 PM",
  "06:00 PM",
  "06:30 PM",
  "07:00 PM",
  "07:30 PM",
];

const CALL_OUTCOMES = [
  { id: "Interested", label: "Interested", color: "#16a34a", bg: "#f0fdf4", border: "#bbf7d0" },
  { id: "Callback", label: "Callback", color: "#0284c7", bg: "#f0f9ff", border: "#bae6fd" },
  { id: "Not Interested", label: "Not Interested", color: "#ef4444", bg: "#fef2f2", border: "#fecaca" },
  { id: "No Response", label: "No Response", color: "#64748b", bg: "#f1f5f9", border: "#e2e8f0" },
  { id: "Switched Off / Busy", label: "Switched Off / Busy", color: "#d97706", bg: "#fffbeb", border: "#fde68a" },
  { id: "Other", label: "Other", color: "#475569", bg: "#f8fafc", border: "#cbd5e1" },
];

function getFormattedNow(): string {
  const d = new Date();
  const day = String(d.getDate()).padStart(2, "0");
  const month = String(d.getMonth() + 1).padStart(2, "0");
  const year = d.getFullYear();
  let hours = d.getHours();
  const minutes = String(d.getMinutes()).padStart(2, "0");
  const ampm = hours >= 12 ? "PM" : "AM";
  hours = hours % 12 || 12;
  const strHours = String(hours).padStart(2, "0");
  return `${day}/${month}/${year} ${strHours}:${minutes} ${ampm}`;
}

function getTodayDDMMYYYY(): string {
  const d = new Date();
  const day = String(d.getDate()).padStart(2, "0");
  const month = String(d.getMonth() + 1).padStart(2, "0");
  const year = d.getFullYear();
  return `${day}-${month}-${year}`;
}

const BOOKING_SOURCES = [
  "Old Patient",
  "Referral",
  "Google",
  "Youtube",
  "Walk-in",
  "Practo",
  "Facebook",
  "Instagram",
  "Other",
];

function toYYYYMMDD(dateStr: string): string {
  if (!dateStr) return new Date().toISOString().slice(0, 10);
  const parts = dateStr.trim().split(/[-/]/);
  if (parts.length === 3 && parts[2].length === 4) {
    return `${parts[2]}-${parts[1].padStart(2, "0")}-${parts[0].padStart(2, "0")}`;
  }
  return dateStr.slice(0, 10);
}

function getDayOfWeekAbbr(dateStr: string): string {
  const ymd = toYYYYMMDD(dateStr);
  const d = new Date(`${ymd}T12:00:00`);
  if (isNaN(d.getTime())) return "Mon";
  return ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][d.getDay()];
}

function parseTimeToMinutes(timeStr: string): number {
  if (!timeStr) return 0;
  const m = timeStr.trim().match(/(\d{1,2}):(\d{2})\s*(AM|PM)/i);
  if (!m) return 0;
  let hr = parseInt(m[1], 10);
  const min = parseInt(m[2], 10);
  const ampm = m[3].toUpperCase();
  if (ampm === "PM" && hr < 12) hr += 12;
  if (ampm === "AM" && hr === 12) hr = 0;
  return hr * 60 + min;
}

function minutesToTimeString(totalMin: number): string {
  let hr = Math.floor(totalMin / 60);
  const min = totalMin % 60;
  const ampm = hr >= 12 ? "PM" : "AM";
  hr = hr % 12 || 12;
  return `${String(hr).padStart(2, "0")}:${String(min).padStart(2, "0")} ${ampm}`;
}

function isSlotTimePassed(timeStr: string, dateStr: string): boolean {
  const ymd = toYYYYMMDD(dateStr);
  const todayYmd = new Date().toISOString().slice(0, 10);
  if (ymd > todayYmd) return false;
  if (ymd < todayYmd) return true;
  const now = new Date();
  const currentMinutes = now.getHours() * 60 + now.getMinutes();
  const slotMinutes = parseTimeToMinutes(timeStr);
  return slotMinutes < currentMinutes;
}

export default function TelecallerPortalScreen() {
  const router = useRouter();
  const logCallScrollRef = useRef<any>(null);
  const searchParams = useLocalSearchParams<{ tab?: string }>();
  const [activeTab, setActiveTab] = useState<TelecallerTab>("dashboard");
  const [sidebarOpen, setSidebarOpen] = useState(false);

  // Dashboard: strictly this telecaller's booked appointments (filtered by date & branch)
  const [myBookedAppointments, setMyBookedAppointments] = useState<any[]>([]);
  const [loadingMyBookings, setLoadingMyBookings] = useState(false);
  const [refreshingMyBookings, setRefreshingMyBookings] = useState(false);
  const [myBookingsSearch, setMyBookingsSearch] = useState("");
  const [myBookingsDate, setMyBookingsDate] = useState(getTodayDDMMYYYY());
  const [myBookingsBranch, setMyBookingsBranch] = useState("All Branches");

  // Telecaller Pre-Consultation Payment Link Modal State
  const [paymentLinkAppt, setPaymentLinkAppt] = useState<any | null>(null);
  const [paymentLinkAmount, setPaymentLinkAmount] = useState("");
  const [paymentLinkUrl, setPaymentLinkUrl] = useState("");
  const [paymentLinkId, setPaymentLinkId] = useState("");
  const [paymentLinkLoading, setPaymentLinkLoading] = useState(false);
  const [paymentLinkChecking, setPaymentLinkChecking] = useState(false);
  const [paymentLinkStatusMsg, setPaymentLinkStatusMsg] = useState("");

  const openPaymentLinkModal = (apt: any) => {
    setPaymentLinkAppt(apt);
    const existingAmt = apt.telecallerConsultationFee || apt.consultationFee || "";
    setPaymentLinkAmount(existingAmt ? String(existingAmt) : "");
    setPaymentLinkUrl(apt.telecallerPaymentLinkUrl || "");
    setPaymentLinkId(apt.telecallerPaymentLinkId || "");
    setPaymentLinkStatusMsg(
      apt.telecallerConsultationPaid
        ? `Payment Received! Paid ₹${apt.telecallerConsultationFee || apt.consultationFee || 0}`
        : apt.telecallerPaymentLinkUrl
          ? "Payment link generated. Share via WhatsApp or check payment status."
          : ""
    );
  };

  const handleGeneratePaymentLink = async () => {
    if (!paymentLinkAppt) return;
    const amt = Number(paymentLinkAmount);
    if (!Number.isFinite(amt) || amt <= 0) {
      Alert.alert("Invalid Amount", "Please enter a valid consultation amount (₹).");
      return;
    }
    setPaymentLinkLoading(true);
    setPaymentLinkStatusMsg("");
    try {
      const res = await authFetch(`${API_BASE_URL}/telecaller/payment-link`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          appointmentId: paymentLinkAppt.id,
          amount: amt,
          patientName: paymentLinkAppt.patientName,
          phone: paymentLinkAppt.phone,
          telecallerId: telecallerProfile.telecallerId,
          telecallerName: telecallerProfile.name,
        }),
      });
      const rawText = await res.text();
      let data: any = {};
      try {
        data = JSON.parse(rawText);
      } catch {
        Alert.alert("Server Error", `Unexpected response (${res.status}). Make sure the backend is updated.`);
        return;
      }
      if (!res.ok || !data.success) {
        Alert.alert("Error", data?.error || "Failed to generate payment link");
        return;
      }
      setPaymentLinkUrl(data.shortUrl || "");
      setPaymentLinkId(data.paymentLinkId || "");
      setPaymentLinkStatusMsg("Payment link ready! Share it with the patient via WhatsApp.");
      if (data.appointment) {
        setPaymentLinkAppt(data.appointment);
        setMyBookedAppointments((prev) =>
          prev.map((a) => (a.id === data.appointment.id ? { ...a, ...data.appointment } : a))
        );
      }
    } catch (err: any) {
      Alert.alert("Error", err?.message || "Network error generating payment link");
    } finally {
      setPaymentLinkLoading(false);
    }
  };

  const handleCheckPaymentLinkStatus = async () => {
    if (!paymentLinkAppt) return;
    setPaymentLinkChecking(true);
    try {
      const res = await authFetch(
        `${API_BASE_URL}/telecaller/payment-link?appointmentId=${encodeURIComponent(paymentLinkAppt.id)}&paymentLinkId=${encodeURIComponent(paymentLinkId || "")}`
      );
      const rawText = await res.text();
      let data: any = {};
      try {
        data = JSON.parse(rawText);
      } catch {
        Alert.alert("Server Error", `Unexpected response (${res.status}). Make sure the backend is updated.`);
        return;
      }
      if (!res.ok || !data.success) {
        Alert.alert("Error", data?.error || "Failed to check payment status");
        return;
      }
      if (data.appointment) {
        setPaymentLinkAppt(data.appointment);
        setMyBookedAppointments((prev) =>
          prev.map((a) => (a.id === data.appointment.id ? { ...a, ...data.appointment } : a))
        );
      }
      if (data.isPaid) {
        setPaymentLinkStatusMsg(`Payment Received! Paid ₹${data.amount || paymentLinkAmount}`);
      } else {
        setPaymentLinkStatusMsg("Payment is still pending. Ask patient to pay via the link and check again.");
      }
    } catch (err: any) {
      Alert.alert("Error", err?.message || "Failed to check payment status");
    } finally {
      setPaymentLinkChecking(false);
    }
  };

  const handleSharePaymentLinkWhatsApp = () => {
    if (!paymentLinkAppt || !paymentLinkUrl) return;
    const digits = String(paymentLinkAppt.phone || "").replace(/\D/g, "").slice(-10);
    if (digits.length < 10) {
      Alert.alert("Invalid Phone", "Valid 10-digit patient phone number not found.");
      return;
    }
    const amtText = paymentLinkAmount ? `₹${paymentLinkAmount}` : "Consultation Fee";
    const msg = `Hello ${paymentLinkAppt.patientName || "Patient"},\n\nThank you for booking your appointment at Spiritual Homeopathy Clinic (${paymentLinkAppt.branch || "Clinic"}).\nDate: ${paymentLinkAppt.appointmentDate || ""} at ${paymentLinkAppt.timeSlot || ""}\nDoctor: ${paymentLinkAppt.doctorName || "Doctor"}\n\nPlease complete your Consultation Fee payment of ${amtText} using this secure Razorpay link:\n${paymentLinkUrl}\n\nOnce paid, our clinic team will confirm it immediately.`;
    Linking.openURL(`https://wa.me/91${digits}?text=${encodeURIComponent(msg)}`);
  };

  useEffect(() => {
    if (
      searchParams?.tab === "dashboard" ||
      searchParams?.tab === "book_appointment" ||
      searchParams?.tab === "log_call" ||
      searchParams?.tab === "logged_calls" ||
      searchParams?.tab === "followups"
    ) {
      setActiveTab(searchParams.tab as TelecallerTab);
    }
  }, [searchParams?.tab]);

  // Telecaller Profile info
  const [telecallerProfile, setTelecallerProfile] = useState({
    name: "Telecaller",
    telecallerId: "",
    assignedBranch: "All Branches",
    bookedCount: 0,
  });

  // Section 1: Follow-Ups State
  const [followUps, setFollowUps] = useState<any[]>([]);
  const [loadingFollowUps, setLoadingFollowUps] = useState(false);
  const [refreshingFollowUps, setRefreshingFollowUps] = useState(false);
  const [followUpSearch, setFollowUpSearch] = useState("");
  const [followUpBranch, setFollowUpBranch] = useState("All Branches");
  const [followUpPeriod, setFollowUpPeriod] = useState("due_today");
  const [bookingBranches, setBookingBranches] = useState<string[]>(DEFAULT_BOOKING_BRANCHES);
  const allBranches = useMemo(() => ["All Branches", ...bookingBranches], [bookingBranches]);

  // Follow-Up Reschedule Modal State
  const [rescheduleModalVisible, setRescheduleModalVisible] = useState(false);
  const [selectedFollowUp, setSelectedFollowUp] = useState<any>(null);
  const [rescheduleDate, setRescheduleDate] = useState("");
  const [rescheduleSlot, setRescheduleSlot] = useState("11:00 AM");
  const [rescheduleNotes, setRescheduleNotes] = useState("");
  const [rescheduling, setRescheduling] = useState(false);

  // Section 2: Log Call Update State
  const [patientName, setPatientName] = useState("");
  const [mobileNumber, setMobileNumber] = useState("");
  const [hospitalBranch, setHospitalBranch] = useState("");
  const [showLogBranchDropdown, setShowLogBranchDropdown] = useState(false);
  const [callDateTime, setCallDateTime] = useState(getFormattedNow());
  const [callOutcome, setCallOutcome] = useState("");
  const [customCallOutcome, setCustomCallOutcome] = useState("");
  const [showOutcomeDropdown, setShowOutcomeDropdown] = useState(false);
  const [logCallbackDate, setLogCallbackDate] = useState("");
  const [logCallbackTime, setLogCallbackTime] = useState("");
  const [showCallClockModal, setShowCallClockModal] = useState(false);
  const [notesRemarks, setNotesRemarks] = useState("");
  const [submittingLog, setSubmittingLog] = useState(false);
  const [recentLogs, setRecentLogs] = useState<any[]>([]);
  const [loadingLogs, setLoadingLogs] = useState(false);
  const [refreshingLogs, setRefreshingLogs] = useState(false);
  const [logSearch, setLogSearch] = useState("");
  const [logBranchFilter, setLogBranchFilter] = useState("All Branches");
  const [logOutcomeFilter, setLogOutcomeFilter] = useState("All Outcomes");
  const [logMonthFilter, setLogMonthFilter] = useState("");
  const [logPeriodFilter, setLogPeriodFilter] = useState<
    "all" | "due_today" | "due_tomorrow" | "this_month" | "next_month" | "overdue" | "month" | "range"
  >("all");
  const [logStartDate, setLogStartDate] = useState("");
  const [logEndDate, setLogEndDate] = useState("");
  const [logCurrentPage, setLogCurrentPage] = useState(1);
  const [showLogMonthModal, setShowLogMonthModal] = useState(false);

  // Section 3: Book Appointment State (Synced with Reception: Check Profiles & ID Generation)
  const [bookFollowUpId, setBookFollowUpId] = useState<string | null>(null);
  const [bookPatientName, setBookPatientName] = useState("");
  const [bookMobileNumber, setBookMobileNumber] = useState("");
  const [bookRegId, setBookRegId] = useState("");
  const [bookDiseases, setBookDiseases] = useState("");
  const [bookFoundProfile, setBookFoundProfile] = useState<any>(null);
  const [isBookProfilesModalOpen, setIsBookProfilesModalOpen] = useState(false);
  const [bookPhoneProfiles, setBookPhoneProfiles] = useState<any[]>([]);
  const [isLoadingBookProfiles, setIsLoadingBookProfiles] = useState(false);
  const [bookModalSearchInput, setBookModalSearchInput] = useState("");
  const [bookBranch, setBookBranch] = useState("");
  const [bookDoctor, setBookDoctor] = useState("");
  const [bookDoctorId, setBookDoctorId] = useState("");
  const [bookDate, setBookDate] = useState("");
  const [bookSlot, setBookSlot] = useState("");
  const [bookMode, setBookMode] = useState<"In-Clinic" | "Online" | "">("");
  const [bookSource, setBookSource] = useState("");
  const [bookNotes, setBookNotes] = useState("");
  const [isBookBranchOpen, setIsBookBranchOpen] = useState(false);
  const [isBookDoctorOpen, setIsBookDoctorOpen] = useState(false);
  const [isBookSourceOpen, setIsBookSourceOpen] = useState(false);
  const [isBookModeOpen, setIsBookModeOpen] = useState(false);
  const [bookingAvailableDoctors, setBookingAvailableDoctors] = useState<any[]>([]);
  const [loadingBookingDoctors, setLoadingBookingDoctors] = useState(false);
  const [activeBookingNoShows, setActiveBookingNoShows] = useState<any[]>([]);
  const [bookedAppointments, setBookedAppointments] = useState<any[]>([]);

  // Calendar Modal State
  const [calendarModalOpen, setCalendarModalOpen] = useState(false);
  const [calendarTarget, setCalendarTarget] = useState<"book" | "reschedule" | "call_log" | "edit_call_log" | "log_start" | "log_end" | "dashboard_date">("book");
  const [historyCallLog, setHistoryCallLog] = useState<any | null>(null);
  const [updatingCallLog, setUpdatingCallLog] = useState<any | null>(null);
  const [editLogOutcome, setEditLogOutcome] = useState("Interested");
  const [editLogCustomOutcome, setEditLogCustomOutcome] = useState("");
  const [editLogFollowUpDate, setEditLogFollowUpDate] = useState("");
  const [editLogNotes, setEditLogNotes] = useState("");
  const [savingLogUpdate, setSavingLogUpdate] = useState(false);
  const [calYear, setCalYear] = useState(() => new Date().getFullYear());
  const [calMonth, setCalMonth] = useState(() => new Date().getMonth());

  const daysInMonth = useMemo(() => {
    return new Date(calYear, calMonth + 1, 0).getDate();
  }, [calYear, calMonth]);

  const firstDayOffset = useMemo(() => {
    return new Date(calYear, calMonth, 1).getDay();
  }, [calYear, calMonth]);

  const monthNames = [
    "January", "February", "March", "April", "May", "June",
    "July", "August", "September", "October", "November", "December",
  ];

  const openCalendar = (target: "book" | "reschedule" | "call_log" | "log_start" | "log_end" | "dashboard_date") => {
    setCalendarTarget(target);
    const currentDate =
      target === "book"
        ? bookDate
        : target === "call_log"
          ? logCallbackDate
          : target === "log_start"
            ? logStartDate
            : target === "log_end"
              ? logEndDate
              : target === "dashboard_date"
                ? myBookingsDate
                : rescheduleDate;
    if (currentDate && currentDate.includes("-")) {
      const parts = currentDate.split("-");
      if (parts.length === 3) {
        if (parts[2].length === 4) {
          const y = parseInt(parts[2], 10);
          const m = parseInt(parts[1], 10) - 1;
          if (!isNaN(y) && !isNaN(m)) {
            setCalYear(y);
            setCalMonth(m);
          }
        } else if (parts[0].length === 4) {
          const y = parseInt(parts[0], 10);
          const m = parseInt(parts[1], 10) - 1;
          if (!isNaN(y) && !isNaN(m)) {
            setCalYear(y);
            setCalMonth(m);
          }
        }
      }
    }
    setCalendarModalOpen(true);
  };

  const handleSelectDay = (formatted: string) => {
    if (calendarTarget === "book") {
      setBookDate(formatted);
    } else if (calendarTarget === "call_log") {
      setLogCallbackDate(formatted);
    } else if (calendarTarget === "edit_call_log") {
      setEditLogFollowUpDate(formatted);
    } else if (calendarTarget === "log_start") {
      setLogStartDate(formatted);
    } else if (calendarTarget === "log_end") {
      setLogEndDate(formatted);
    } else if (calendarTarget === "dashboard_date") {
      setMyBookingsDate(formatted);
    } else {
      setRescheduleDate(formatted);
    }
    setCalendarModalOpen(false);
  };
  const [bookingAppt, setBookingAppt] = useState(false);
  const [availableDoctors, setAvailableDoctors] = useState<any[]>([]);

  useEffect(() => {
    authFetch(`${API_BASE_URL}/branches`)
      .then((res) => res.json())
      .then((data) => {
        const list = Array.isArray(data?.data) ? data.data : (Array.isArray(data?.branches) ? data.branches : []);
        if (list.length > 0) {
          const names: string[] = list.map((b: any) => (typeof b === "string" ? b.trim() : b.name?.trim())).filter(Boolean);
          if (names.length > 0) {
            const unique = Array.from(new Set(names));
            setBookingBranches(unique);
          }
        }
      })
      .catch(() => { });
  }, []);

  // Load telecaller profile & assigned branch on mount
  useEffect(() => {
    (async () => {
      try {
        const staffObj = await getActiveStaff();
        if (staffObj) {
          setTelecallerProfile((prev) => ({
            ...prev,
            name: staffObj.name || staffObj.fullName || prev.name,
            telecallerId: staffObj.id || staffObj.employeeId || staffObj.code || prev.telecallerId,
            assignedBranch: staffObj.branch || staffObj.branchName || prev.assignedBranch,
          }));
        }
        const branchObj = await getAssignedBranch();
        if (branchObj) {
          const bName = typeof branchObj === "string" ? branchObj : branchObj.name || "All Branches";
          setTelecallerProfile((prev) => ({
            ...prev,
            assignedBranch: bName,
          }));
          if (bName !== "All Branches") {
            setFollowUpBranch(bName);
          }
        }
      } catch (e) {
        console.warn("Failed reading staff/assigned branch:", e);
      }
    })();
  }, []);

  // Fetch all doctors (for filters/reschedule fallback)
  useEffect(() => {
    (async () => {
      try {
        const res = await authFetch(`${API_BASE_URL}/admin/employees?category=DOCTOR`);
        const data = await res.json();
        if (data.success && Array.isArray(data.employees) && data.employees.length > 0) {
          setAvailableDoctors(data.employees);
        }
      } catch (err) {
        console.warn("Failed fetching doctors:", err);
      }
    })();
  }, []);

  // Fetch branch/date/mode-aware Doctor Availability & No-Shows for Book Appointment
  useEffect(() => {
    const targetBranch = bookBranch || bookingBranches[0] || "Kphb Branch";
    if (!targetBranch || !bookDate) return;

    let cancelled = false;
    (async () => {
      try {
        setLoadingBookingDoctors(true);
        if (bookMode === "Online") {
          const res = await authFetch(`${API_BASE_URL}/admin/employees?category=DOCTOR`);
          const data = await res.json();
          if (!cancelled && data.success && Array.isArray(data.employees)) {
            const mapped = data.employees.map((d: any) => ({
              id: d.id,
              doctorId: d.id,
              name: d.name,
              specialty: d.designation || d.specialty || "Homeopathic Consultant",
              slots: [],
            }));
            setBookingAvailableDoctors(mapped);
            setActiveBookingNoShows([]);
            if (mapped.length > 0) {
              const existing = mapped.find((d: any) => d.id === bookDoctorId || d.name === bookDoctor);
              const pick = existing || mapped[0];
              setBookDoctorId(pick.id);
              setBookDoctor(pick.name);
            } else {
              setBookDoctorId("");
              setBookDoctor("");
            }
          }
          return;
        }

        const day = getDayOfWeekAbbr(bookDate);
        const ymd = toYYYYMMDD(bookDate);
        const cleanBranch = targetBranch.replace(/Spiritual Homeopathy/gi, "").trim() || "KPHB";

        const [timingsRes, noShowRes] = await Promise.all([
          fetch(`${API_BASE_URL}/admin/doctor-timings?branch=${encodeURIComponent(cleanBranch)}&day=${encodeURIComponent(day)}`),
          fetch(`${API_BASE_URL}/reception/doctor-no-show?branch=${encodeURIComponent(cleanBranch)}&date=${encodeURIComponent(ymd)}`),
        ]);

        let currentNoShows: any[] = [];
        if (noShowRes.ok) {
          const nsData = await noShowRes.json();
          if (nsData.success && Array.isArray(nsData.noShows)) {
            currentNoShows = nsData.noShows;
          }
        }
        if (!cancelled) setActiveBookingNoShows(currentNoShows);

        if (timingsRes.ok) {
          const tData = await timingsRes.json();
          if (!cancelled && tData.success && Array.isArray(tData.doctors)) {
            const mapped = tData.doctors
              .map((d: any) => ({
                id: d.doctorId || d.id,
                doctorId: d.doctorId || d.id,
                name: d.doctorName || d.name,
                specialty: d.specialty || "Homeopathic Consultant",
                slots: d.slots || [],
              }))
              .filter((doc: any) => {
                const ns = currentNoShows.find(
                  (n: any) => n.doctorId === doc.doctorId || n.doctorName === doc.name
                );
                return !(ns && ns.type === "FULL_DAY");
              });
            setBookingAvailableDoctors(mapped);
            if (mapped.length > 0) {
              const existing = mapped.find((d: any) => d.id === bookDoctorId || d.name === bookDoctor);
              if (existing) {
                setBookDoctorId(existing.id);
                setBookDoctor(existing.name);
              }
            } else {
              setBookDoctorId("");
              setBookDoctor("");
            }
            return;
          }
        }
        if (!cancelled) {
          setBookingAvailableDoctors([]);
          setBookDoctorId("");
          setBookDoctor("");
        }
      } catch (err) {
        console.warn("Failed fetching booking doctors:", err);
      } finally {
        if (!cancelled) setLoadingBookingDoctors(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [bookBranch, bookDate, bookMode, bookingBranches]);

  // Fetch existing appointments for selected branch + date + doctor for live slot capacity
  useEffect(() => {
    const targetBranch = bookBranch || bookingBranches[0] || "Kphb Branch";
    if (!targetBranch || !bookDate || bookMode === "Online") {
      setBookedAppointments([]);
      return;
    }
    const ymd = toYYYYMMDD(bookDate);
    const cleanBranch = targetBranch.replace(/Spiritual Homeopathy/gi, "").trim() || "KPHB";
    fetch(`${API_BASE_URL}/reception/appointments?branch=${encodeURIComponent(cleanBranch)}&date=${encodeURIComponent(ymd)}`)
      .then((res) => res.json())
      .then((data) => {
        if (data.success && Array.isArray(data.appointments)) {
          const docFiltered = bookDoctorId
            ? data.appointments.filter(
              (a: any) => a.doctorId === bookDoctorId || a.doctorName === bookDoctor
            )
            : data.appointments;
          setBookedAppointments(docFiltered);
        } else {
          setBookedAppointments([]);
        }
      })
      .catch(() => setBookedAppointments([]));
  }, [bookBranch, bookDate, bookMode, bookDoctorId, bookDoctor, bookingBranches]);

  // Compute 15-minute slot sessions with 3-capacity per slot for In-Clinic mode
  const bookingSlotSessions = useMemo(() => {
    if (bookMode === "Online" || !bookDoctorId || bookingAvailableDoctors.length === 0) return [];
    const selectedDoc = bookingAvailableDoctors.find(
      (d: any) => (d.doctorId || d.id) === bookDoctorId
    );
    if (!selectedDoc) return [];

    let ranges = Array.isArray(selectedDoc.slots) ? selectedDoc.slots : [];
    if (ranges.length === 0) {
      ranges = [
        { displayText: "10:00 AM - 01:00 PM" },
        { displayText: "05:00 PM - 09:00 PM" },
      ];
    }

    const doctorNoShow = activeBookingNoShows.find(
      (ns: any) =>
        ns.doctorId === selectedDoc.doctorId ||
        ns.doctorId === selectedDoc.id ||
        ns.doctorName === selectedDoc.name
    );

    const checkIsSlotNoShow = (curMin: number): boolean => {
      if (!doctorNoShow) return false;
      if (doctorNoShow.type === "FULL_DAY") return true;
      if (doctorNoShow.type === "HALF_DAY") {
        return doctorNoShow.halfDayType === "FIRST_HALF" ? curMin < 840 : curMin >= 840;
      }
      if (doctorNoShow.type === "SPECIFIC_TIME" && doctorNoShow.startTime && doctorNoShow.endTime) {
        const startNoShow = parseTimeToMinutes(doctorNoShow.startTime);
        const endNoShow = parseTimeToMinutes(doctorNoShow.endTime);
        return curMin >= startNoShow && curMin < endNoShow;
      }
      return false;
    };

    const getSlotBookedCount = (timeStr: string) => {
      const normTime = timeStr.trim().toUpperCase();
      return bookedAppointments.filter(
        (a: any) => (a.timeSlot || "").trim().toUpperCase() === normTime && a.status !== "CANCELLED"
      ).length;
    };

    return ranges.map((r: any, sIdx: number) => {
      let startMin = 0;
      let endMin = 0;
      const rText = typeof r === "string" ? r : r?.displayText || "";

      if (typeof r === "object" && r?.startHour && r?.endHour) {
        const sHour = r.startHour;
        const sMin = r.startMin ?? r.startMinute ?? "00";
        const sAmPm = r.startAmPm || "AM";
        const eHour = r.endHour;
        const eMin = r.endMin ?? r.endMinute ?? "00";
        const eAmPm = r.endAmPm || "PM";
        startMin = parseTimeToMinutes(`${sHour}:${sMin} ${sAmPm}`);
        endMin = parseTimeToMinutes(`${eHour}:${eMin} ${eAmPm}`);
      } else if (rText) {
        const parts = rText.split(/[-–—]|to/i);
        if (parts.length === 2) {
          startMin = parseTimeToMinutes(parts[0]);
          endMin = parseTimeToMinutes(parts[1]);
        }
      }

      if (startMin === 0 && endMin === 0) {
        startMin = 600;
        endMin = 780;
      }
      if (endMin <= startMin) {
        endMin = startMin + 180;
      }

      const sessionSlots: {
        time: string;
        bookedCount: number;
        maxCapacity: number;
        isFull: boolean;
        isNoShow: boolean;
        isPast: boolean;
      }[] = [];

      for (let cur = startMin; cur < endMin; cur += 15) {
        const timeStr = minutesToTimeString(cur);
        const isNoShow = checkIsSlotNoShow(cur);
        const bookedCount = getSlotBookedCount(timeStr);
        const isPast = isSlotTimePassed(timeStr, bookDate);
        const isFull = isNoShow || bookedCount >= 3 || isPast;
        sessionSlots.push({
          time: timeStr,
          bookedCount,
          maxCapacity: 3,
          isFull,
          isNoShow,
          isPast,
        });
      }

      return {
        sessionName: `Session ${sIdx + 1} (${minutesToTimeString(startMin)} - ${minutesToTimeString(endMin)})`,
        slots: sessionSlots,
      };
    });
  }, [bookMode, bookDoctorId, bookingAvailableDoctors, activeBookingNoShows, bookedAppointments, bookDate]);

  // Fetch Follow-Ups (Synced with Reception Follow-ups)
  const fetchFollowUps = useCallback(async () => {
    try {
      setLoadingFollowUps(true);
      let branchQuery = followUpBranch;
      if (branchQuery === "All Branches") branchQuery = "";

      const url = `${API_BASE_URL}/reception/follow-ups?branch=${encodeURIComponent(
        branchQuery
      )}&search=${encodeURIComponent(followUpSearch)}&period=${encodeURIComponent(
        followUpPeriod
      )}&pageSize=500`;

      const res = await fetch(url);
      const data = await res.json();
      if (data.success && Array.isArray(data.followUps)) {
        setFollowUps(data.followUps);
      }
    } catch (e) {
      console.warn("Failed fetching follow-ups:", e);
    } finally {
      setLoadingFollowUps(false);
      setRefreshingFollowUps(false);
    }
  }, [followUpBranch, followUpSearch, followUpPeriod]);

  const fetchMyBookedAppointments = useCallback(async () => {
    const id = String(telecallerProfile.telecallerId || "").trim();
    if (!id) {
      setMyBookedAppointments([]);
      setRefreshingMyBookings(false);
      return;
    }
    try {
      setLoadingMyBookings(true);
      const res = await authFetch(
        `${API_BASE_URL}/reception/appointments?branch=ALL&telecallerId=${encodeURIComponent(id)}`
      );
      const data = await res.json();
      if (data?.success && Array.isArray(data.appointments)) {
        setMyBookedAppointments(data.appointments);
      } else {
        setMyBookedAppointments([]);
      }
    } catch {
      setMyBookedAppointments([]);
    } finally {
      setLoadingMyBookings(false);
      setRefreshingMyBookings(false);
    }
  }, [telecallerProfile.telecallerId]);

  useEffect(() => {
    if (activeTab === "followups" || activeTab === "dashboard") {
      fetchFollowUps();
    }
    if (activeTab === "dashboard") {
      fetchMyBookedAppointments();
    }
  }, [fetchFollowUps, fetchMyBookedAppointments, activeTab]);

  // Fetch all logged call updates
  const fetchRecentLogs = useCallback(async () => {
    try {
      setLoadingLogs(true);
      const res = await authFetch(`${API_BASE_URL}/telecaller/call-logs`);
      const data = await res.json();
      if (data.success && Array.isArray(data.logs)) {
        setRecentLogs(data.logs);
      }
    } catch (err) {
      console.warn("Failed fetching recent logs:", err);
    } finally {
      setLoadingLogs(false);
      setRefreshingLogs(false);
    }
  }, []);

  useEffect(() => {
    if (activeTab === "log_call") {
      setCallDateTime(getFormattedNow());
    } else if (activeTab === "logged_calls") {
      fetchRecentLogs();
    }
  }, [activeTab, fetchRecentLogs]);

  const availableLogMonths = useMemo(() => {
    const set = new Set<string>();
    const now = new Date();
    set.add(`${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`);
    recentLogs.forEach((log) => {
      const k = getLogMonthKey(log);
      if (k) set.add(k);
    });
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [recentLogs]);

  const logTodayYMD = useMemo(() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  }, []);
  const logTomorrowYMD = useMemo(() => {
    const d = new Date();
    d.setDate(d.getDate() + 1);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  }, []);
  const logThisMonthKey = useMemo(() => logTodayYMD.slice(0, 7), [logTodayYMD]);
  const logNextMonthKey = useMemo(() => {
    const d = new Date();
    d.setMonth(d.getMonth() + 1);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
  }, []);

  const baseFilteredCallLogs = useMemo(() => {
    const q = logSearch.trim().toLowerCase();
    return recentLogs.filter((log) => {
      if (logBranchFilter !== "All Branches") {
        if ((log.branch || "").toLowerCase() !== logBranchFilter.toLowerCase()) return false;
      }
      if (logOutcomeFilter !== "All Outcomes") {
        const outcome = (log.callOutcome || "").trim().toLowerCase();
        if (logOutcomeFilter === "Other") {
          const standard = ["interested", "callback", "callback requested", "not interested", "no response", "switched off / busy"];
          if (standard.includes(outcome)) return false;
        } else if (logOutcomeFilter === "Callback") {
          if (!outcome.includes("callback")) return false;
        } else if (outcome !== logOutcomeFilter.toLowerCase()) {
          return false;
        }
      }
      if (q) {
        const hay = `${log.patientName || ""} ${log.phone || ""} ${log.branch || ""} ${log.callOutcome || ""} ${log.notes || ""} ${log.agentName || ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [recentLogs, logSearch, logBranchFilter, logOutcomeFilter]);

  const logOutcomeStats = useMemo(() => {
    const counts: Record<string, number> = {
      "All Outcomes": 0,
      Interested: 0,
      Callback: 0,
      "Not Interested": 0,
      "No Response": 0,
      "Switched Off / Busy": 0,
      Other: 0,
    };
    const standard = ["interested", "callback", "callback requested", "not interested", "no response", "switched off / busy"];
    recentLogs.forEach((log) => {
      if (logBranchFilter !== "All Branches" && (log.branch || "").toLowerCase() !== logBranchFilter.toLowerCase()) {
        return;
      }
      counts["All Outcomes"]++;
      const oc = (log.callOutcome || "").trim().toLowerCase();
      if (oc === "interested") counts["Interested"]++;
      else if (oc.includes("callback")) counts["Callback"]++;
      else if (oc === "not interested") counts["Not Interested"]++;
      else if (oc === "no response") counts["No Response"]++;
      else if (oc === "switched off / busy") counts["Switched Off / Busy"]++;
      else if (!standard.includes(oc)) counts["Other"]++;
    });
    return counts;
  }, [recentLogs, logBranchFilter]);

  const logPeriodStats = useMemo(() => {
    let dueToday = 0;
    let dueTomorrow = 0;
    let thisMonth = 0;
    let nextMonth = 0;
    let overdue = 0;
    baseFilteredCallLogs.forEach((log) => {
      const ymd = getLogDateYMD(log);
      if (!ymd) return;
      if (ymd === logTodayYMD) dueToday++;
      if (ymd === logTomorrowYMD) dueTomorrow++;
      if (ymd.slice(0, 7) === logThisMonthKey) thisMonth++;
      if (ymd.slice(0, 7) === logNextMonthKey) nextMonth++;
      if (ymd < logTodayYMD) overdue++;
    });
    return {
      total: baseFilteredCallLogs.length,
      dueToday,
      dueTomorrow,
      thisMonth,
      nextMonth,
      overdue,
    };
  }, [baseFilteredCallLogs, logTodayYMD, logTomorrowYMD, logThisMonthKey, logNextMonthKey]);

  const filteredCallLogs = useMemo(() => {
    if (logPeriodFilter === "all" && !logMonthFilter) return baseFilteredCallLogs;
    return baseFilteredCallLogs.filter((log) => {
      const ymd = getLogDateYMD(log);
      if (!ymd) return false;
      if (logPeriodFilter === "due_today") return ymd === logTodayYMD;
      if (logPeriodFilter === "due_tomorrow") return ymd === logTomorrowYMD;
      if (logPeriodFilter === "this_month") return ymd.slice(0, 7) === logThisMonthKey;
      if (logPeriodFilter === "next_month") return ymd.slice(0, 7) === logNextMonthKey;
      if (logPeriodFilter === "overdue") return ymd < logTodayYMD;
      if (logPeriodFilter === "month" || (logPeriodFilter === "all" && logMonthFilter)) {
        return logMonthFilter ? ymd.slice(0, 7) === logMonthFilter : true;
      }
      if (logPeriodFilter === "range") {
        const startYmd = logStartDate ? toYYYYMMDD(logStartDate) : "";
        const endYmd = logEndDate ? toYYYYMMDD(logEndDate) : "";
        if (startYmd && ymd < startYmd) return false;
        if (endYmd && ymd > endYmd) return false;
        return true;
      }
      return true;
    });
  }, [baseFilteredCallLogs, logPeriodFilter, logMonthFilter, logStartDate, logEndDate, logTodayYMD, logTomorrowYMD, logThisMonthKey, logNextMonthKey]);

  useEffect(() => {
    setLogCurrentPage(1);
  }, [logSearch, logBranchFilter, logOutcomeFilter, logPeriodFilter, logMonthFilter, logStartDate, logEndDate]);

  const logTotalPages = Math.max(1, Math.ceil(filteredCallLogs.length / LOGGED_CALLS_PAGE_SIZE));
  const safeLogPage = Math.min(logCurrentPage, logTotalPages);
  const paginatedCallLogs = useMemo(() => {
    const start = (safeLogPage - 1) * LOGGED_CALLS_PAGE_SIZE;
    return filteredCallLogs.slice(start, start + LOGGED_CALLS_PAGE_SIZE);
  }, [filteredCallLogs, safeLogPage]);

  // Handle Logout
  const performLogout = async () => {
    await removeAuthToken();
    await clearAllAuthData();
    router.replace("/(auth)/login");
  };

  const handleLogout = async () => {
    Alert.alert("Confirm Logout", "Are you sure you want to sign out from the Telecaller desk?", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Continue Logout",
        style: "destructive",
        onPress: performLogout,
      },
    ]);
  };

  // One-click phone call
  const handleDial = (phone: string) => {
    if (!phone) return;
    const clean = phone.replace(/\D/g, "");
    Linking.openURL(`tel:${clean}`);
  };

  // Open reschedule modal for a follow-up
  const openRescheduleModal = (item: any) => {
    setSelectedFollowUp(item);
    setRescheduleDate(item.dueDate || getTodayDDMMYYYY());
    setRescheduleSlot(item.timeSlot || "11:00 AM");
    setRescheduleNotes(item.notes || "");
    setRescheduleModalVisible(true);
  };

  // Submit reschedule (Synced with Reception PATCH endpoint)
  const handleConfirmReschedule = async () => {
    if (!selectedFollowUp) return;
    try {
      setRescheduling(true);
      const res = await authFetch(`${API_BASE_URL}/reception/follow-ups`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          appointmentId: selectedFollowUp.appointmentId || selectedFollowUp.id,
          newFollowUpDate: rescheduleDate,
          notes: rescheduleNotes,
        }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        Alert.alert("Success", "Follow-up rescheduled successfully!");
        setRescheduleModalVisible(false);
        fetchFollowUps();
      } else {
        Alert.alert("Error", data.error || "Failed to reschedule follow-up.");
      }
    } catch (err: any) {
      Alert.alert("Error", err.message || "Failed to reschedule.");
    } finally {
      setRescheduling(false);
    }
  };

  // Prefill Section 3 from follow-up card
  const handleBookFromFollowUp = (item: any) => {
    setBookFollowUpId(item.appointmentId || item.id || null);
    setBookPatientName(item.patientName || "");
    setBookMobileNumber((item.phone || "").replace(/\D/g, ""));
    setBookRegId(item.mrn || item.registrationId || item.regId || "");
    setBookFoundProfile(item);
    setBookSource("Old Patient");
    if (item.branch) {
      setBookBranch(item.branch);
    }
    if (item.doctorName) {
      setBookDoctor(item.doctorName);
    }
    setBookDate(item.dueDate || getTodayDDMMYYYY());
    setActiveTab("book_appointment");
  };

  // Profiles Multi-Account Helpers (Check Profiles & 10-Digit Auto-Popup - Reception Sync)
  const fetchAndOpenBookProfiles = async (phoneOrQuery: string, autoOpen = true) => {
    const raw = phoneOrQuery.trim();
    if (!raw) return;
    setIsLoadingBookProfiles(true);
    try {
      const res = await authFetch(`${API_BASE_URL}/reception/patients/by-phone?query=${encodeURIComponent(raw)}`);
      const data = await res.json();
      if (data.success && Array.isArray(data.profiles)) {
        setBookPhoneProfiles(data.profiles);
        if ((autoOpen && data.profiles.length > 0) || !autoOpen) {
          setIsBookProfilesModalOpen(true);
        }
      } else {
        setBookPhoneProfiles([]);
        if (!autoOpen) setIsBookProfilesModalOpen(true);
      }
    } catch {
      setBookPhoneProfiles([]);
      if (!autoOpen) setIsBookProfilesModalOpen(true);
    } finally {
      setIsLoadingBookProfiles(false);
    }
  };

  const handleBookPhoneChange = (val: string) => {
    const clean = val.replace(/\D/g, "").slice(0, 10);
    setBookMobileNumber(clean);
    if (clean.length === 10) {
      setBookModalSearchInput(clean);
      fetchAndOpenBookProfiles(clean, true);
    }
  };

  const handleBookCheckProfiles = () => {
    const query = bookMobileNumber || bookModalSearchInput || "";
    setBookModalSearchInput(query);
    setIsBookProfilesModalOpen(true);
    if (query.replace(/\D/g, "").length === 10 || /[a-zA-Z]/.test(query)) {
      fetchAndOpenBookProfiles(query, false);
    } else {
      setBookPhoneProfiles([]);
    }
  };

  const handleBookSelectProfile = (profile: any) => {
    setBookPatientName(profile.name || "");
    if (profile.phone) {
      const clean = String(profile.phone).replace(/\D/g, "").slice(-10);
      setBookMobileNumber(clean);
      setBookModalSearchInput(clean);
    }
    setBookFoundProfile(profile);
    setBookRegId(profile.regId || "");
    if (profile.diseases) setBookDiseases(profile.diseases);
    setBookSource(profile.nextAppointmentSource || "Old Patient");
    if (profile.branch) setBookBranch(profile.branch);
    setIsBookProfilesModalOpen(false);
  };

  const handleBookCreateNewProfile = () => {
    if (bookModalSearchInput) {
      const cleanDigits = bookModalSearchInput.replace(/\D/g, "").slice(-10);
      if (cleanDigits.length === 10) {
        setBookMobileNumber(cleanDigits);
      }
    }
    setBookPatientName("");
    setBookFoundProfile(null);
    setBookRegId("");
    setBookSource("");
    setIsBookProfilesModalOpen(false);
  };

  // Submit Call Update Form (Section 2)
  const handleSubmitCallUpdate = async () => {
    if (!patientName.trim()) {
      Alert.alert("Validation", "Patient Name is required.");
      return;
    }
    const cleanPhone = mobileNumber.replace(/\D/g, "");
    if (cleanPhone.length < 10) {
      Alert.alert("Validation", "Please enter a valid 10-digit Mobile Number.");
      return;
    }
    if (!hospitalBranch.trim()) {
      Alert.alert("Validation", "Please select a Hospital Branch.");
      return;
    }
    if (!callOutcome.trim()) {
      Alert.alert("Validation", "Please select a Call Outcome.");
      return;
    }
    if (!notesRemarks.trim()) {
      Alert.alert("Validation", "Notes & Remarks are required.");
      return;
    }

    try {
      setSubmittingLog(true);
      const finalOutcome =
        callOutcome === "Other" ? customCallOutcome.trim() || "Other" : callOutcome;
      const isNotInterested = callOutcome === "Not Interested";
      const scheduleSuffix =
        !isNotInterested && logCallbackDate
          ? ` [Follow-up: ${logCallbackDate} ${logCallbackTime}]`
          : "";
      const finalNotes = `${notesRemarks.trim()}${scheduleSuffix}`.trim();

      const res = await authFetch(`${API_BASE_URL}/telecaller/call-logs`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          patientName: patientName.trim(),
          phone: cleanPhone,
          branch: hospitalBranch,
          dateTime: new Date().toISOString(),
          followUpDate: isNotInterested ? undefined : logCallbackDate,
          followUpTime: isNotInterested ? undefined : logCallbackTime,
          callbackDate: isNotInterested ? undefined : logCallbackDate,
          callbackTime: isNotInterested ? undefined : logCallbackTime,
          callOutcome: finalOutcome,
          notes: finalNotes,
          agentName: telecallerProfile.name,
          telecallerId: telecallerProfile.telecallerId,
        }),
      });

      const data = await res.json();
      if (res.ok && data.success) {
        Alert.alert(
          "Call Update Logged!",
          `Call outcome "${finalOutcome}" for ${patientName} has been saved.`
        );
        // Reset form
        setPatientName("");
        setMobileNumber("");
        setHospitalBranch("");
        setCallOutcome("");
        setLogCallbackDate("");
        setLogCallbackTime("");
        setNotesRemarks("");
        setCustomCallOutcome("");
        setCallDateTime(getFormattedNow());
        fetchRecentLogs();
      } else {
        Alert.alert("Error", data.error || "Failed to log call update.");
      }
    } catch (err: any) {
      Alert.alert("Error", err.message || "An error occurred.");
    } finally {
      setSubmittingLog(false);
    }
  };

  const openUpdateCallLogModal = (log: any) => {
    const std = ["Interested", "Callback", "Not Interested", "No Response", "Switched Off / Busy"];
    const raw = String(log?.callOutcome || "Interested").trim();
    const matched = std.find(
      (s) => s.toLowerCase() === raw.toLowerCase() || (s === "Callback" && raw.toLowerCase().includes("callback"))
    );
    if (matched) {
      setEditLogOutcome(matched);
      setEditLogCustomOutcome("");
    } else {
      setEditLogOutcome("Other");
      setEditLogCustomOutcome(raw === "Other" ? "" : raw);
    }
    setEditLogFollowUpDate(log?.followUpDate || "");
    setEditLogNotes(log?.notes || "");
    setUpdatingCallLog(log);
  };

  const handleSaveCallLogUpdate = async () => {
    if (!updatingCallLog) return;
    const finalOutcome = editLogOutcome === "Other" ? editLogCustomOutcome.trim() : editLogOutcome;
    if (!finalOutcome) {
      Alert.alert("Required", "Please select or enter a Call Outcome.");
      return;
    }
    try {
      setSavingLogUpdate(true);
      const res = await authFetch(`${API_BASE_URL}/telecaller/call-logs`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: updatingCallLog.id,
          callOutcome: finalOutcome,
          followUpDate: editLogOutcome === "Not Interested" ? "" : editLogFollowUpDate,
          notes: editLogNotes.trim(),
          updatedBy: telecallerProfile?.name || "Telecaller",
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        Alert.alert("Update Failed", data.error || "Could not update call log.");
        return;
      }
      setRecentLogs((prev) => prev.map((l) => (l.id === data.log.id ? data.log : l)));
      setUpdatingCallLog(null);
      Alert.alert("Updated", "Call status & history updated successfully.");
    } catch (e: any) {
      Alert.alert("Error", e.message || "Network error updating call log.");
    } finally {
      setSavingLogUpdate(false);
    }
  };

  const handleBookFromCallLog = (log: any) => {
    const clean10 = String(log?.phone || "").replace(/\D/g, "").slice(-10);
    setBookFollowUpId(null);
    setBookPatientName(log?.patientName || "");
    setBookMobileNumber(clean10);
    if (log?.branch && log.branch !== "All Branches") {
      setBookBranch(log.branch);
    }
    setActiveTab("book_appointment");
  };

  // Submit Direct Appointment Booking (Section 3)
  const handleSubmitBooking = async () => {
    if (!bookPatientName.trim()) {
      Alert.alert("Validation", "Patient Name is required.");
      return;
    }
    const cleanPhone = bookMobileNumber.replace(/\D/g, "");
    if (cleanPhone.length < 10) {
      Alert.alert("Validation", "Please enter a valid 10-digit Mobile Number.");
      return;
    }
    if (!bookMode) {
      Alert.alert("Validation", "Please select a Consultation Mode.");
      return;
    }
    if (!bookBranch.trim()) {
      Alert.alert("Validation", "Please select a Hospital Branch.");
      return;
    }
    if (!bookFollowUpId && !bookSource.trim()) {
      Alert.alert("Validation", "Please select a Patient Source.");
      return;
    }
    if (!bookDate.trim()) {
      Alert.alert("Validation", "Appointment Date is required.");
      return;
    }
    if (!bookDoctor.trim()) {
      Alert.alert("Validation", "Please select an available doctor.");
      return;
    }
    if (!bookSlot.trim()) {
      Alert.alert("Validation", "Please select an available time slot.");
      return;
    }

    try {
      setBookingAppt(true);
      const matchedDoctor =
        bookingAvailableDoctors.find((d) => d.id === bookDoctorId || d.name === bookDoctor) ||
        availableDoctors.find((d) => d.name === bookDoctor) ||
        availableDoctors[0];

      const targetBranch = bookBranch || "KPHB Branch";
      const finalRegId =
        bookRegId && bookRegId !== "SPH-GEN"
          ? bookRegId
          : await generateRegistrationId(targetBranch || "KPHB Branch", API_BASE_URL);

      const endpoint = bookFollowUpId
        ? `${API_BASE_URL}/reception/follow-ups`
        : `${API_BASE_URL}/reception/appointments`;

      const res = await authFetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...(bookFollowUpId
            ? { appointmentId: bookFollowUpId, followUpAppointmentId: bookFollowUpId }
            : {}),
          registrationId: finalRegId,
          isReback: Boolean(bookFollowUpId || bookFoundProfile?.regId),
          patientName: bookPatientName.trim(),
          phoneNumber: cleanPhone,
          branch: targetBranch,
          doctorId: bookDoctorId || matchedDoctor?.id || "1793864791241",
          doctorName: matchedDoctor?.name || bookDoctor,
          appointmentDate: bookDate,
          selectedTimeSlot: bookSlot,
          consultationMode: bookMode,
          marketingSource: bookFollowUpId ? "Old Patient" : bookSource,
          source: bookFollowUpId ? "Old Patient" : bookSource,
          diseases: bookDiseases.trim() || (bookFollowUpId ? "Follow-up Booking" : "Consultation"),
          notes: bookNotes.trim() || "Booked by telecaller desk",
          telecallerId: telecallerProfile.telecallerId || undefined,
          bookedById: telecallerProfile.telecallerId || undefined,
          bookedByName: telecallerProfile.name || "Telecaller",
          bookedByRole: "TELECALLER",
        }),
      });

      const data = await res.json();
      if (res.ok && data.success) {
        showToast(`Appointment Booked for ${bookPatientName.trim()} ✓`, "success");
        fetchMyBookedAppointments();
        setTelecallerProfile((prev) => ({
          ...prev,
          bookedCount: prev.bookedCount + 1,
        }));
        if (bookFollowUpId) {
          setFollowUps((prev) =>
            prev.filter(
              (f) => f.id !== bookFollowUpId && f.appointmentId !== bookFollowUpId
            )
          );
        }
        Alert.alert(
          "Appointment Booked!",
          `Appointment confirmed for ${bookPatientName} (${data.registrationId || finalRegId}) with ${bookDoctor} on ${bookDate} at ${bookSlot} (${targetBranch}).\nToken: ${data.appointment?.token || data.token || "Confirmed"}`
        );
        // Clear
        setBookFollowUpId(null);
        setBookPatientName("");
        setBookMobileNumber("");
        setBookRegId("");
        setBookDiseases("");
        setBookFoundProfile(null);
        setBookSource("");
        setBookMode("");
        setBookSlot("");
        setBookNotes("");
        setActiveTab("followups");
        fetchFollowUps();
      } else {
        Alert.alert("Booking Failed", data.error || "Unable to confirm appointment slot.");
      }
    } catch (err: any) {
      Alert.alert("Error", err.message || "Failed to book appointment.");
    } finally {
      setBookingAppt(false);
    }
  };

  // Telecallers have multi-branch access to call and book across all hospital branches
  const isRestrictedBranch = false;

  return (
    <SafeAreaView style={styles.safeArea} edges={["top", "bottom", "left", "right"]}>
      {/* Top Telecaller Header */}
      <View style={styles.header}>
        <View style={{ flex: 1 }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <TouchableOpacity
              onPress={() => setSidebarOpen(true)}
              style={{ padding: 6, marginLeft: -4 }}
              activeOpacity={0.7}
            >
              <Ionicons name="menu" size={26} color="#0f172a" />
            </TouchableOpacity>
            <View style={{ flex: 1 }}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                <Text style={styles.headerName} numberOfLines={1}>{telecallerProfile.name}</Text>
                {!!telecallerProfile.telecallerId && (
                  <View style={styles.idChip}>
                    <Text style={styles.idChipText}>{telecallerProfile.telecallerId}</Text>
                  </View>
                )}
              </View>
              <Text style={styles.headerBranch} numberOfLines={1}>
                Branch: {telecallerProfile.assignedBranch}
              </Text>
            </View>
          </View>
        </View>

        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <NotificationBellButton
            role="TELECALLER"
            branch={telecallerProfile.assignedBranch}
            userId={telecallerProfile.telecallerId}
          />
          <TouchableOpacity style={styles.logoutBtn} onPress={handleLogout}>
            <Ionicons name="log-out-outline" size={16} color="#ef4444" />
            <Text style={styles.logoutBtnText}>Exit</Text>
          </TouchableOpacity>
        </View>
      </View>

      {/* ========================================================================= */}
      {/* SECTION 0: TELECALLER DASHBOARD (ONLY THIS TELECALLER'S BOOKED APPTS)     */}
      {/* ========================================================================= */}
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === "ios" ? "padding" : "height"}
        keyboardVerticalOffset={Platform.OS === "ios" ? 10 : 0}
      >
      {activeTab === "dashboard" && (
        <ScrollView
          style={styles.scroll}
          contentContainerStyle={[styles.content, { paddingBottom: 32 }]}
          keyboardShouldPersistTaps="handled"
          refreshControl={
            <RefreshControl
              refreshing={refreshingMyBookings}
              onRefresh={() => {
                setRefreshingMyBookings(true);
                fetchMyBookedAppointments();
                fetchFollowUps();
              }}
              colors={["#0284c7"]}
            />
          }
        >
          {/* Quick KPI Row */}
          <View style={{ flexDirection: "row", gap: 8 }}>
            <View style={[styles.rosterHeaderCard, { flex: 1, marginHorizontal: 0, marginTop: 0, marginBottom: 0 }]}>
              <Text style={{ fontSize: 10, fontWeight: "700", color: "#64748b", textTransform: "uppercase" }}>
                My Bookings
              </Text>
              <Text style={{ fontSize: 20, fontWeight: "900", color: "#0284c7", marginTop: 2 }}>
                {myBookedAppointments.filter((a) => {
                  const targetB = myBookingsBranch.replace(/Spiritual Homeopathy/gi, "").trim().toLowerCase();
                  if (myBookingsDate) {
                    const ymdA = toYYYYMMDD(String(a.appointmentDate || ""));
                    const ymdD = toYYYYMMDD(myBookingsDate);
                    if (ymdA !== ymdD) return false;
                  }
                  if (myBookingsBranch !== "All Branches") {
                    const aB = String(a.branch || "").replace(/Spiritual Homeopathy/gi, "").trim().toLowerCase();
                    if (!aB.includes(targetB) && !targetB.includes(aB)) return false;
                  }
                  return true;
                }).length}
              </Text>
            </View>
            <View style={[styles.rosterHeaderCard, { flex: 1, marginHorizontal: 0, marginTop: 0, marginBottom: 0 }]}>
              <Text style={{ fontSize: 10, fontWeight: "700", color: "#64748b", textTransform: "uppercase" }}>
                Follow-ups
              </Text>
              <Text style={{ fontSize: 20, fontWeight: "900", color: "#d97706", marginTop: 2 }}>
                {followUps.length}
              </Text>
            </View>
          </View>

          {/* Filter Card: Calendar Date & Branch */}
          <View
            style={{
              backgroundColor: "#ffffff",
              borderRadius: 14,
              borderWidth: 1,
              borderColor: "#e2e8f0",
              padding: 12,
              gap: 10,
            }}
          >
            <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
              <TouchableOpacity
                style={[
                  styles.monthFilterBtn,
                  { paddingVertical: 8, borderRadius: 10 },
                  myBookingsDate ? styles.monthFilterBtnActive : null,
                ]}
                onPress={() => openCalendar("dashboard_date")}
                activeOpacity={0.8}
              >
                <Ionicons name="calendar" size={15} color={myBookingsDate ? "#0284c7" : "#64748b"} />
                <Text
                  style={[
                    styles.monthFilterBtnText,
                    { fontSize: 12 },
                    myBookingsDate ? { color: "#0284c7" } : null,
                  ]}
                  numberOfLines={1}
                >
                  {myBookingsDate ? `Date: ${myBookingsDate}` : "All Dates"}
                </Text>
                <Ionicons name="chevron-down" size={14} color="#64748b" />
              </TouchableOpacity>

              <TouchableOpacity
                style={{
                  paddingHorizontal: 12,
                  paddingVertical: 8,
                  borderRadius: 10,
                  backgroundColor: myBookingsDate === getTodayDDMMYYYY() ? "#0284c7" : "#f1f5f9",
                }}
                onPress={() => setMyBookingsDate(getTodayDDMMYYYY())}
                activeOpacity={0.8}
              >
                <Text
                  style={{
                    fontSize: 11.5,
                    fontWeight: "800",
                    color: myBookingsDate === getTodayDDMMYYYY() ? "#ffffff" : "#475569",
                  }}
                >
                  Today
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={{
                  paddingHorizontal: 12,
                  paddingVertical: 8,
                  borderRadius: 10,
                  backgroundColor: !myBookingsDate ? "#0f172a" : "#f1f5f9",
                }}
                onPress={() => setMyBookingsDate("")}
                activeOpacity={0.8}
              >
                <Text
                  style={{
                    fontSize: 11.5,
                    fontWeight: "800",
                    color: !myBookingsDate ? "#ffffff" : "#475569",
                  }}
                >
                  All
                </Text>
              </TouchableOpacity>
            </View>

            <View style={{ height: 1, backgroundColor: "#f1f5f9" }} />

            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
              {allBranches.map((br) => {
                const active = myBookingsBranch === br;
                return (
                  <TouchableOpacity
                    key={`dash-br-${br}`}
                    onPress={() => setMyBookingsBranch(br)}
                    style={[
                      styles.branchFilterChip,
                      { paddingHorizontal: 12, paddingVertical: 6 },
                      active && styles.branchFilterChipActive,
                    ]}
                    activeOpacity={0.8}
                  >
                    <Text
                      style={[
                        styles.branchFilterText,
                        active && styles.branchFilterTextActive,
                      ]}
                    >
                      {br}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
          </View>

          {/* Search My Booked Appointments */}
          <View style={[styles.searchBar, { marginHorizontal: 0, marginBottom: 0 }]}>
            <Ionicons name="search" size={16} color="#94a3b8" style={{ marginRight: 6 }} />
            <TextInput
              style={styles.searchField}
              placeholder="Search my booked appointments..."
              placeholderTextColor="#94a3b8"
              value={myBookingsSearch}
              onChangeText={setMyBookingsSearch}
            />
            {myBookingsSearch.length > 0 && (
              <TouchableOpacity onPress={() => setMyBookingsSearch("")}>
                <Ionicons name="close-circle" size={16} color="#94a3b8" />
              </TouchableOpacity>
            )}
          </View>

          <Text style={{ fontSize: 12, fontWeight: "800", color: "#0f172a" }}>
            My Booked Appointments ({myBookingsDate || "All Dates"} • {myBookingsBranch})
          </Text>

          {loadingMyBookings && myBookedAppointments.length === 0 ? (
            <ActivityIndicator size="large" color="#0284c7" style={{ marginTop: 24 }} />
          ) : (() => {
            const q = myBookingsSearch.trim().toLowerCase();
            const targetB = myBookingsBranch.replace(/Spiritual Homeopathy/gi, "").trim().toLowerCase();
            const list = myBookedAppointments.filter((a) => {
              if (myBookingsDate) {
                const ymdA = toYYYYMMDD(String(a.appointmentDate || ""));
                const ymdD = toYYYYMMDD(myBookingsDate);
                if (ymdA !== ymdD) return false;
              }
              if (myBookingsBranch !== "All Branches") {
                const aB = String(a.branch || "").replace(/Spiritual Homeopathy/gi, "").trim().toLowerCase();
                if (!aB.includes(targetB) && !targetB.includes(aB)) return false;
              }
              if (!q) return true;
              const hay = `${a.patientName || ""} ${a.phone || ""} ${a.registrationId || ""} ${a.doctorName || ""} ${a.branch || ""}`.toLowerCase();
              return hay.includes(q);
            });
            if (list.length === 0) {
              return (
                <View style={styles.emptyCard}>
                  <Ionicons name="calendar-clear-outline" size={38} color="#cbd5e1" />
                  <Text style={styles.emptyTitle}>No Booked Appointments</Text>
                  <Text style={styles.emptySub}>
                    Only appointments booked by you ({telecallerProfile.telecallerId || telecallerProfile.name}) appear here.
                  </Text>
                </View>
              );
            }
            return list.map((apt, idx) => {
              const st = String(apt.status || "WAITING").toUpperCase();
              const variant: "UPCOMING" | "ACTIVE" | "COLLECT_FEE" | "COMPLETED" =
                st === "COMPLETED" || apt.isFeeCollected
                  ? "COMPLETED"
                  : st === "IN_CONSULTATION"
                    ? "ACTIVE"
                    : st === "COLLECT_FEE"
                      ? "COLLECT_FEE"
                      : "UPCOMING";
              return (
                <AppointmentCard
                  key={apt.id || idx}
                  appt={apt}
                  index={idx}
                  variant={variant}
                  branchName={apt.branch || "Clinic"}
                  onCallPatient={(ph) => handleDial(ph || "")}
                  onWhatsAppPatient={(ph, nm) => {
                    const digits = String(ph || "").replace(/\D/g, "").slice(-10);
                    if (!digits) return;
                    const msg = `Hello ${nm || "Patient"}, following up from Spiritual Homeopathy Clinic (${apt.branch || "Clinic"}).`;
                    Linking.openURL(`https://wa.me/91${digits}?text=${encodeURIComponent(msg)}`);
                  }}
                  onSendPaymentLink={(a) => openPaymentLinkModal(a)}
                />
              );
            });
          })()}
        </ScrollView>
      )}

      {/* ========================================================================= */}
      {/* SECTION 1: FOLLOW-UPS (BRANCH-WISE & RECEPTION STYLE FILTERS) */}
      {/* ========================================================================= */}
      {activeTab === "followups" && (
        <View style={{ flex: 1 }}>
          {/* Patient Follow-Up Calling Roster Header Card */}
          <View style={styles.rosterHeaderCard}>
            <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 8, flex: 1 }}>
                <View style={styles.rosterIconBox}>
                  <Ionicons name="calendar-outline" size={17} color="#0284c7" />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.rosterTitle} numberOfLines={1}>Patient Follow-Up Calling Roster</Text>
                  <Text style={styles.rosterSub} numberOfLines={1}>Live calling queue for branch reviews & bookings</Text>
                </View>
              </View>
              <View style={styles.rosterCountBadge}>
                <Text style={styles.rosterCountText}>{followUps.length} Patients</Text>
              </View>
            </View>
          </View>

          {/* Branch Filter Pills */}
          <View style={styles.filterBar}>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
              {isRestrictedBranch ? (
                <View style={[styles.branchFilterChip, styles.branchFilterChipActive]}>
                  <Text style={[styles.branchFilterText, styles.branchFilterTextActive]}>
                    🔒 {telecallerProfile.assignedBranch}
                  </Text>
                </View>
              ) : (
                allBranches.map((b: string) => (
                  <TouchableOpacity
                    key={b}
                    style={[
                      styles.branchFilterChip,
                      followUpBranch === b && styles.branchFilterChipActive,
                    ]}
                    onPress={() => setFollowUpBranch(b)}
                  >
                    <Text
                      style={[
                        styles.branchFilterText,
                        followUpBranch === b && styles.branchFilterTextActive,
                      ]}
                    >
                      {b}
                    </Text>
                  </TouchableOpacity>
                ))
              )}
            </ScrollView>
          </View>

          {/* Period Filter Pills (Exact Reception Sync: Today, Tomorrow, This Month, Next Month, Overdue, All) */}
          <View style={styles.periodFilterBar}>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
              {[
                { id: "due_today", label: "Today" },
                { id: "due_tomorrow", label: "Tomorrow" },
                { id: "this_month", label: "This Month" },
                { id: "next_month", label: "Next Month" },
                { id: "overdue", label: "Overdue" },
                { id: "all", label: "All Follow-Ups" },
              ].map((p) => {
                const isSel = followUpPeriod === p.id;
                return (
                  <TouchableOpacity
                    key={p.id}
                    style={[styles.periodChip, isSel && styles.periodChipActive]}
                    onPress={() => setFollowUpPeriod(p.id)}
                    activeOpacity={0.8}
                  >
                    <Text style={[styles.periodChipText, isSel && styles.periodChipTextActive]}>
                      {p.label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
          </View>

          {/* Search Bar */}
          <View style={styles.searchBar}>
            <Ionicons name="search" size={15} color="#94a3b8" style={{ marginRight: 6 }} />
            <TextInput
              style={styles.searchField}
              placeholder="Search patient, phone, reg ID..."
              placeholderTextColor="#94a3b8"
              value={followUpSearch}
              onChangeText={setFollowUpSearch}
              onSubmitEditing={fetchFollowUps}
            />
            {followUpSearch.length > 0 && (
              <TouchableOpacity onPress={() => setFollowUpSearch("")}>
                <Ionicons name="close-circle" size={16} color="#94a3b8" />
              </TouchableOpacity>
            )}
          </View>

          {/* Follow-Ups List */}
          <ScrollView
            style={styles.scroll}
            contentContainerStyle={styles.content}
            refreshControl={
              <RefreshControl
                refreshing={refreshingFollowUps}
                onRefresh={() => {
                  setRefreshingFollowUps(true);
                  fetchFollowUps();
                }}
                colors={["#0284c7"]}
              />
            }
          >
            {loadingFollowUps && !refreshingFollowUps ? (
              <ActivityIndicator size="large" color="#0284c7" style={{ marginTop: 40 }} />
            ) : followUps.length === 0 ? (
              <View style={styles.emptyCard}>
                <Ionicons name="checkmark-circle-outline" size={40} color="#cbd5e1" />
                <Text style={styles.emptyTitle}>No pending follow-ups</Text>
                <Text style={styles.emptySub}>
                  No patient follow-ups found for the selected branch filter.
                </Text>
              </View>
            ) : (
              <View style={{ gap: 7 }}>
                {followUps.map((item, idx) => {
                  const cleanPhone = (item.phone || "").replace(/\D/g, "").slice(-10);
                  const todayStr = getTodayDDMMYYYY();
                  const dueDateStr = item.dueDate || item.followUpDate || "";
                  const isToday = dueDateStr === todayStr || item.isDueToday;
                  const isTomorrow = Boolean(item.isDueTomorrow || item.status === "Due Tomorrow");
                  const isOverdue = Boolean(item.isOverdue || item.status === "Overdue");
                  const docName = item.doctorName
                    ? item.doctorName.startsWith("Dr.")
                      ? item.doctorName
                      : `Dr. ${item.doctorName}`
                    : "Dr. Consultant";
                  const mrnVal = item.mrn || item.registrationId || item.regId || "—";

                  return (
                    <View key={item.id || idx} style={styles.followUpCard}>
                      {/* Top Row: Patient Name, MRN, Phone & Due Date Status */}
                      <View style={styles.cardHeaderRow}>
                        <View style={{ flex: 1, marginRight: 6 }}>
                          <View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
                            <Text style={styles.fuPatientName} numberOfLines={1}>
                              {item.patientName}
                            </Text>
                            <View style={styles.mrnBadge}>
                              <Text style={styles.mrnBadgeText}>{mrnVal}</Text>
                            </View>
                          </View>
                          <Text style={styles.phoneText}>📞 {cleanPhone || "—"}</Text>
                        </View>

                        <View
                          style={[
                            styles.statusBadge,
                            isOverdue
                              ? styles.statusOverdue
                              : isToday
                              ? styles.statusToday
                              : isTomorrow
                              ? styles.statusTomorrow
                              : styles.statusUpcoming,
                          ]}
                        >
                          <Ionicons
                            name={
                              isOverdue
                                ? "alert-circle"
                                : isToday
                                ? "time"
                                : isTomorrow
                                ? "time-outline"
                                : "calendar-outline"
                            }
                            size={10}
                            color={
                              isOverdue
                                ? "#e11d48"
                                : isToday
                                ? "#b45309"
                                : isTomorrow
                                ? "#047857"
                                : "#0369a1"
                            }
                          />
                          <Text
                            style={[
                              styles.statusText,
                              isOverdue
                                ? styles.statusTextOverdue
                                : isToday
                                ? styles.statusTextToday
                                : isTomorrow
                                ? styles.statusTextTomorrow
                                : styles.statusTextUpcoming,
                            ]}
                          >
                            {isOverdue
                              ? "Overdue"
                              : isToday
                              ? "Due Today"
                              : isTomorrow
                              ? "Due Tomorrow"
                              : dueDateStr || "Upcoming"}
                          </Text>
                        </View>
                      </View>

                      {/* Middle Meta Row: Doctor, Interval, Branch */}
                      <View style={styles.cardMetaRow}>
                        <View style={{ flexDirection: "row", alignItems: "center", gap: 3, flex: 1 }}>
                          <Ionicons name="medkit-outline" size={11} color="#64748b" />
                          <Text style={styles.metaDoctorText} numberOfLines={1}>
                            {docName}
                          </Text>
                        </View>

                        <View style={styles.intervalChipSmall}>
                          <Text style={styles.intervalChipSmallText}>
                            {!item.followUpInterval ||
                            item.followUpInterval === "Custom Date" ||
                            item.followUpInterval === "No Follow-up"
                              ? dueDateStr || "1 Month"
                              : item.followUpInterval}
                          </Text>
                        </View>

                        <Text style={styles.metaBranchText} numberOfLines={1}>
                          📍 {item.branch || "All Branches"}
                        </Text>
                      </View>

                      {/* Actions Row: Reschedule, Book Appointment, Call, WhatsApp */}
                      <View style={styles.cardActionsRow}>
                        <TouchableOpacity
                          style={styles.rescheduleBtn}
                          onPress={() => openRescheduleModal(item)}
                          activeOpacity={0.75}
                        >
                          <Ionicons name="refresh" size={11} color="#ffffff" />
                          <Text style={styles.rescheduleBtnText}>Reschedule</Text>
                        </TouchableOpacity>

                        <TouchableOpacity
                          style={styles.bookAppointmentBtn}
                          onPress={() => handleBookFromFollowUp(item)}
                          activeOpacity={0.75}
                        >
                          <Ionicons name="calendar" size={11} color="#ffffff" />
                          <Text style={styles.bookAppointmentBtnText}>Book Appointment</Text>
                        </TouchableOpacity>

                        <TouchableOpacity
                          style={styles.callIconBtn}
                          onPress={() => handleDial(item.phone)}
                          activeOpacity={0.7}
                        >
                          <Ionicons name="call" size={12} color="#0284c7" />
                        </TouchableOpacity>

                        <TouchableOpacity
                          style={styles.whatsAppIconBtn}
                          onPress={() => {
                            const msg = `Hello ${item.patientName},\nThis is Spiritual Homeopathy Clinic. Your follow-up consultation with ${docName} is scheduled on ${dueDateStr || "soon"}.\nPlease let us know if you would like to confirm your appointment.`;
                            Linking.openURL(`https://wa.me/91${cleanPhone}?text=${encodeURIComponent(msg)}`);
                          }}
                          activeOpacity={0.7}
                        >
                          <Ionicons name="logo-whatsapp" size={13} color="#16a34a" />
                        </TouchableOpacity>
                      </View>
                    </View>
                  );
                })}
              </View>
            )}
          </ScrollView>
        </View>
      )}

      {/* ========================================================================= */}
      {/* SECTION 2: LOG CALL UPDATE FORM */}
      {/* ========================================================================= */}
      {activeTab === "log_call" && (
        <ScrollView
          ref={logCallScrollRef}
          style={styles.scroll}
          contentContainerStyle={[styles.content, { paddingBottom: 140 }]}
          keyboardShouldPersistTaps="handled"
        >
          <View style={styles.formCard}>
            <View style={styles.formHeader}>
              <View style={styles.formIconBox}>
                <Ionicons name="call" size={18} color="#0284c7" />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.formTitle}>Enter Telecaller Update</Text>
                <Text style={styles.formSubtitle}>
                  Log a patient call, conversation notes, and outcome
                </Text>
              </View>
              <TouchableOpacity
                onPress={() => setActiveTab("logged_calls")}
                style={{
                  backgroundColor: "#f0f9ff",
                  borderWidth: 1,
                  borderColor: "#bae6fd",
                  paddingHorizontal: 10,
                  paddingVertical: 6,
                  borderRadius: 8,
                }}
              >
                <Text style={{ fontSize: 11, fontWeight: "700", color: "#0284c7" }}>
                  Logged Calls
                </Text>
              </TouchableOpacity>
            </View>

            {/* Patient Name */}
            <Text style={styles.inputLabel}>
              Patient Name: <Text style={{ color: "#ef4444" }}>*</Text>
            </Text>
            <TextInput
              style={styles.textInput}
              placeholder="Enter patient full name"
              placeholderTextColor="#94a3b8"
              value={patientName}
              onChangeText={setPatientName}
            />

            {/* Mobile Number */}
            <Text style={styles.inputLabel}>
              Mobile Number: <Text style={{ color: "#ef4444" }}>*</Text>
            </Text>
            <TextInput
              style={styles.textInput}
              placeholder="10-digit mobile number"
              placeholderTextColor="#94a3b8"
              keyboardType="phone-pad"
              maxLength={10}
              value={mobileNumber}
              onChangeText={(val) => setMobileNumber(val.replace(/\D/g, ""))}
            />

            {/* Hospital Branch Dropdown */}
            <Text style={styles.inputLabel}>
              Hospital Branch: <Text style={{ color: "#ef4444" }}>*</Text>
            </Text>
            <TouchableOpacity
              onPress={() => setShowLogBranchDropdown(true)}
              style={styles.dateSelectorBtn}
              activeOpacity={0.8}
            >
              <Ionicons name="business-outline" size={18} color="#0284c7" />
              <Text
                style={[
                  styles.dateSelectorBtnText,
                  !hospitalBranch && { color: "#94a3b8", fontWeight: "600" },
                ]}
              >
                {hospitalBranch || "Select Hospital Branch"}
              </Text>
              <Ionicons name="chevron-down" size={16} color="#64748b" />
            </TouchableOpacity>

            {/* Call Outcome Dropdown */}
            <Text style={styles.inputLabel}>
              Call Outcome: <Text style={{ color: "#ef4444" }}>*</Text>
            </Text>
            <TouchableOpacity
              onPress={() => setShowOutcomeDropdown(true)}
              style={styles.dateSelectorBtn}
              activeOpacity={0.8}
            >
              <Ionicons name="list-outline" size={18} color="#0284c7" />
              <Text
                style={[
                  styles.dateSelectorBtnText,
                  !callOutcome && { color: "#94a3b8", fontWeight: "600" },
                ]}
              >
                {callOutcome
                  ? CALL_OUTCOMES.find((o) => o.id === callOutcome)?.label || callOutcome
                  : "Select Call Outcome"}
              </Text>
              <Ionicons name="chevron-down" size={16} color="#64748b" />
            </TouchableOpacity>

            {/* Custom Outcome Input when Other is selected */}
            {callOutcome === "Other" && (
              <View style={{ marginTop: 8 }}>
                <Text style={styles.inputLabel}>
                  Specify Other Outcome: <Text style={{ color: "#ef4444" }}>*</Text>
                </Text>
                <TextInput
                  style={styles.textInput}
                  placeholder="Enter custom call outcome..."
                  placeholderTextColor="#94a3b8"
                  value={customCallOutcome}
                  onChangeText={setCustomCallOutcome}
                />
              </View>
            )}

            {/* Follow-up Date (Calendar) & Time (Analog Clock) - Hidden when Not Interested */}
            {callOutcome !== "Not Interested" && (
              <View style={{ flexDirection: "row", gap: 10, marginTop: 6 }}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.inputLabel}>
                    Follow-up Date: <Text style={{ color: "#ef4444" }}>*</Text>
                  </Text>
                  <TouchableOpacity
                    onPress={() => openCalendar("call_log")}
                    style={styles.dateSelectorBtn}
                    activeOpacity={0.8}
                  >
                    <Ionicons name="calendar-outline" size={16} color="#0284c7" />
                    <Text
                      style={[
                        styles.dateSelectorBtnText,
                        { fontSize: 12 },
                        !logCallbackDate && { color: "#94a3b8", fontWeight: "600" },
                      ]}
                    >
                      {logCallbackDate || "Select Follow-up Date"}
                    </Text>
                    <Ionicons name="chevron-down" size={14} color="#64748b" />
                  </TouchableOpacity>
                </View>

                <View style={{ flex: 1 }}>
                  <Text style={styles.inputLabel}>
                    Follow-up Time: <Text style={{ color: "#ef4444" }}>*</Text>
                  </Text>
                  <TouchableOpacity
                    onPress={() => setShowCallClockModal(true)}
                    style={styles.dateSelectorBtn}
                    activeOpacity={0.8}
                  >
                    <Ionicons name="time-outline" size={16} color="#0284c7" />
                    <Text
                      style={[
                        styles.dateSelectorBtnText,
                        { fontSize: 12 },
                        !logCallbackTime && { color: "#94a3b8", fontWeight: "600" },
                      ]}
                    >
                      {logCallbackTime || "Select Follow-up Time"}
                    </Text>
                    <Ionicons name="chevron-down" size={14} color="#64748b" />
                  </TouchableOpacity>
                </View>
              </View>
            )}

            {/* Notes & Remarks */}
            <Text style={styles.inputLabel}>
              Notes &amp; Remarks: <Text style={{ color: "#ef4444" }}>*</Text>
            </Text>
            <TextInput
              style={[styles.textInput, { height: 90, textAlignVertical: "top" }]}
              multiline
              placeholder="Enter patient conversation details, medicine response, or follow-up feedback..."
              placeholderTextColor="#94a3b8"
              value={notesRemarks}
              onChangeText={setNotesRemarks}
              onFocus={() => {
                setTimeout(() => {
                  logCallScrollRef.current?.scrollToEnd({ animated: true });
                }, 250);
              }}
            />

            {/* Submit Button */}
            <TouchableOpacity
              style={styles.submitBtn}
              onPress={handleSubmitCallUpdate}
              disabled={submittingLog}
            >
              {submittingLog ? (
                <ActivityIndicator size="small" color="#ffffff" />
              ) : (
                <>
                  <Ionicons name="checkmark-circle" size={18} color="#ffffff" />
                  <Text style={styles.submitBtnText}>Submit Call Update</Text>
                </>
              )}
            </TouchableOpacity>
          </View>

          {/* Matching / Recent Logged Call Updates below Log Call Update */}
          {(() => {
            const cleanTyped = mobileNumber.replace(/\D/g, "");
            const qName = patientName.trim().toLowerCase();
            const matched = recentLogs.filter((l) => {
              if (cleanTyped.length >= 4) return String(l.phone || "").includes(cleanTyped);
              if (qName.length >= 2) return String(l.patientName || "").toLowerCase().includes(qName);
              return true;
            });
            const list = matched.slice(0, 10);
            return (
              <View style={[styles.formCard, { marginTop: 12 }]}>
                <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
                  <View style={{ flex: 1 }}>
                    <Text style={{ fontSize: 13.5, fontWeight: "800", color: "#0f172a" }}>
                      {cleanTyped.length >= 4 || qName.length >= 2
                        ? `Matching Logged Calls (${matched.length})`
                        : `Recent Logged Call Updates (${recentLogs.length})`}
                    </Text>
                    <Text style={{ fontSize: 11, color: "#64748b", marginTop: 2 }}>
                      Update an existing patient&apos;s call instead of creating a new entry.
                    </Text>
                  </View>
                  <TouchableOpacity onPress={() => setActiveTab("logged_calls")}>
                    <Text style={{ fontSize: 11.5, fontWeight: "700", color: "#0284c7" }}>View All</Text>
                  </TouchableOpacity>
                </View>
                {list.length === 0 ? (
                  <Text style={{ fontSize: 11.5, color: "#94a3b8", textAlign: "center", paddingVertical: 12 }}>
                    No matching logged calls found. Submitting above will create a new entry.
                  </Text>
                ) : (
                  list.map((log: any) => (
                    <View
                      key={log.id}
                      style={{
                        paddingVertical: 10,
                        borderTopWidth: 1,
                        borderTopColor: "#f1f5f9",
                        gap: 6,
                      }}
                    >
                      <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
                        <View style={{ flex: 1 }}>
                          <Text style={{ fontSize: 13, fontWeight: "800", color: "#0f172a" }}>{log.patientName}</Text>
                          <Text style={{ fontSize: 11, color: "#64748b" }}>📞 {log.phone} • {log.branch}</Text>
                        </View>
                        <View style={{ backgroundColor: "#f0f9ff", paddingHorizontal: 8, paddingVertical: 3, borderRadius: 99, borderWidth: 1, borderColor: "#bae6fd" }}>
                          <Text style={{ fontSize: 10.5, fontWeight: "800", color: "#0369a1" }}>{log.callOutcome}</Text>
                        </View>
                      </View>
                      {!!log.notes && (
                        <Text style={{ fontSize: 11.5, color: "#475569" }} numberOfLines={2}>
                          {log.notes}
                        </Text>
                      )}
                      <View style={{ flexDirection: "row", gap: 6, marginTop: 2 }}>
                        <TouchableOpacity
                          style={{ paddingHorizontal: 10, paddingVertical: 6, borderRadius: 8, backgroundColor: "#f1f5f9", borderWidth: 1, borderColor: "#cbd5e1", flexDirection: "row", alignItems: "center", gap: 4 }}
                          onPress={() => setHistoryCallLog(log)}
                        >
                          <Ionicons name="information-circle-outline" size={14} color="#0284c7" />
                          <Text style={{ fontSize: 11, fontWeight: "700", color: "#334155" }}>Info</Text>
                        </TouchableOpacity>
                        <TouchableOpacity
                          style={{ flex: 1, paddingVertical: 6, borderRadius: 8, backgroundColor: "#fffbeb", borderWidth: 1, borderColor: "#fde68a", flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 4 }}
                          onPress={() => openUpdateCallLogModal(log)}
                        >
                          <Ionicons name="create-outline" size={13} color="#b45309" />
                          <Text style={{ fontSize: 11, fontWeight: "800", color: "#92400e" }}>Update</Text>
                        </TouchableOpacity>
                        <TouchableOpacity
                          style={{ flex: 1, paddingVertical: 6, borderRadius: 8, backgroundColor: "#0284c7", flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 4 }}
                          onPress={() => handleBookFromCallLog(log)}
                        >
                          <Ionicons name="calendar-outline" size={13} color="#ffffff" />
                          <Text style={{ fontSize: 11, fontWeight: "800", color: "#ffffff" }}>Book</Text>
                        </TouchableOpacity>
                      </View>
                    </View>
                  ))
                )}
              </View>
            );
          })()}
        </ScrollView>
      )}

      {/* ========================================================================= */}
      {/* SECTION 2B: LOGGED CALL UPDATES (SEPARATE TAB WITH FILTERS & PAGINATION)  */}
      {/* ========================================================================= */}
      {activeTab === "logged_calls" && (
        <ScrollView
          style={styles.scroll}
          contentContainerStyle={[styles.content, { paddingBottom: 32 }]}
          keyboardShouldPersistTaps="handled"
          refreshControl={
            <RefreshControl
              refreshing={refreshingLogs}
              onRefresh={() => {
                setRefreshingLogs(true);
                fetchRecentLogs();
              }}
            />
          }
        >
          {/* Search & Month Filter Row */}
          <View style={{ gap: 8 }}>
            <View style={[styles.searchBar, { marginHorizontal: 0, marginBottom: 0 }]}>
              <Ionicons name="search" size={16} color="#94a3b8" style={{ marginRight: 6 }} />
              <TextInput
                style={styles.searchField}
                placeholder="Search patient, mobile, notes, outcome..."
                placeholderTextColor="#94a3b8"
                value={logSearch}
                onChangeText={setLogSearch}
              />
              {logSearch.length > 0 && (
                <TouchableOpacity onPress={() => setLogSearch("")}>
                  <Ionicons name="close-circle" size={16} color="#94a3b8" />
                </TouchableOpacity>
              )}
            </View>

            <View style={styles.monthFilterRow}>
              <TouchableOpacity
                style={[styles.monthFilterBtn, logMonthFilter ? styles.monthFilterBtnActive : null]}
                onPress={() => setShowLogMonthModal(true)}
              >
                <Ionicons
                  name="calendar-outline"
                  size={15}
                  color={logMonthFilter ? "#0284c7" : "#64748b"}
                />
                <Text
                  style={[
                    styles.monthFilterBtnText,
                    logMonthFilter ? { color: "#0284c7" } : null,
                  ]}
                >
                  Month: {formatMonthLabel(logMonthFilter)}
                </Text>
                <Ionicons name="chevron-down" size={14} color="#64748b" />
              </TouchableOpacity>

              {logMonthFilter ? (
                <TouchableOpacity
                  style={styles.monthClearBtn}
                  onPress={() => setLogMonthFilter("")}
                >
                  <Text style={styles.monthClearBtnText}>Clear</Text>
                </TouchableOpacity>
              ) : null}

              <TouchableOpacity
                style={styles.monthClearBtn}
                onPress={() => {
                  setLogSearch("");
                  setLogBranchFilter("All Branches");
                  setLogOutcomeFilter("All Outcomes");
                  setLogMonthFilter("");
                  setLogPeriodFilter("all");
                  setLogStartDate("");
                  setLogEndDate("");
                }}
              >
                <Text style={[styles.monthClearBtnText, { color: "#dc2626" }]}>Reset</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.monthClearBtn}
                onPress={() => setActiveTab("log_call")}
              >
                <Text style={[styles.monthClearBtnText, { color: "#0284c7" }]}>+ Log Call</Text>
              </TouchableOpacity>
            </View>
          </View>

          {/* Branch Filter Chips */}
          <View style={[styles.filterBar, { paddingHorizontal: 0, paddingVertical: 2 }]}>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
              {allBranches.map((br) => (
                <TouchableOpacity
                  key={`log-br-${br}`}
                  onPress={() => setLogBranchFilter(br)}
                  style={[
                    styles.branchFilterChip,
                    logBranchFilter === br && styles.branchFilterChipActive,
                  ]}
                >
                  <Text
                    style={[
                      styles.branchFilterText,
                      logBranchFilter === br && styles.branchFilterTextActive,
                    ]}
                  >
                    {br}
                  </Text>
                </TouchableOpacity>
              ))}
            </ScrollView>
          </View>

          {/* Period Filter Pills (Same UI as Follow-ups) */}
          <View style={[styles.filterBar, { paddingHorizontal: 0, paddingVertical: 2 }]}>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
              {[
                { key: "due_today", label: `Today (${logPeriodStats.dueToday})` },
                { key: "due_tomorrow", label: `Tomorrow (${logPeriodStats.dueTomorrow})` },
                { key: "this_month", label: `This Month (${logPeriodStats.thisMonth})` },
                { key: "next_month", label: `Next Month (${logPeriodStats.nextMonth})` },
                { key: "overdue", label: `Overdue (${logPeriodStats.overdue})` },
                { key: "month", label: "Custom Month" },
                { key: "range", label: "Custom Date" },
                { key: "all", label: `All (${logPeriodStats.total})` },
              ].map((pf) => {
                const active = logPeriodFilter === pf.key;
                return (
                  <TouchableOpacity
                    key={`log-pf-${pf.key}`}
                    onPress={() => {
                      setLogPeriodFilter(pf.key as any);
                      if (pf.key === "month" && !logMonthFilter) {
                        setShowLogMonthModal(true);
                      } else if (pf.key === "range" && !logStartDate) {
                        openCalendar("log_start");
                      }
                    }}
                    style={[
                      styles.branchFilterChip,
                      active && styles.branchFilterChipActive,
                    ]}
                  >
                    <Text
                      style={[
                        styles.branchFilterText,
                        active && styles.branchFilterTextActive,
                      ]}
                    >
                      {pf.label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
          </View>

          {logPeriodFilter === "range" && (
            <View style={{ flexDirection: "row", gap: 8, alignItems: "center" }}>
              <TouchableOpacity
                style={[
                  styles.monthFilterBtn,
                  logStartDate ? styles.monthFilterBtnActive : null,
                ]}
                onPress={() => openCalendar("log_start")}
              >
                <Ionicons
                  name="calendar-outline"
                  size={15}
                  color={logStartDate ? "#0284c7" : "#64748b"}
                />
                <Text
                  style={[
                    styles.monthFilterBtnText,
                    logStartDate ? { color: "#0284c7" } : null,
                  ]}
                >
                  From: {logStartDate || "DD-MM-YYYY"}
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[
                  styles.monthFilterBtn,
                  logEndDate ? styles.monthFilterBtnActive : null,
                ]}
                onPress={() => openCalendar("log_end")}
              >
                <Ionicons
                  name="calendar-outline"
                  size={15}
                  color={logEndDate ? "#0284c7" : "#64748b"}
                />
                <Text
                  style={[
                    styles.monthFilterBtnText,
                    logEndDate ? { color: "#0284c7" } : null,
                  ]}
                >
                  To: {logEndDate || "DD-MM-YYYY"}
                </Text>
              </TouchableOpacity>
              {(logStartDate || logEndDate) ? (
                <TouchableOpacity
                  style={styles.monthClearBtn}
                  onPress={() => {
                    setLogStartDate("");
                    setLogEndDate("");
                  }}
                >
                  <Text style={styles.monthClearBtnText}>Clear</Text>
                </TouchableOpacity>
              ) : null}
            </View>
          )}

          {/* Call Outcome Filter Chips */}
          <View style={[styles.filterBar, { paddingHorizontal: 0, paddingVertical: 2 }]}>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
              {LOG_OUTCOME_FILTER_OPTIONS.map((out) => (
                <TouchableOpacity
                  key={`log-out-${out}`}
                  onPress={() => setLogOutcomeFilter(out)}
                  style={[
                    styles.branchFilterChip,
                    logOutcomeFilter === out && styles.branchFilterChipActive,
                  ]}
                >
                  <Text
                    style={[
                      styles.branchFilterText,
                      logOutcomeFilter === out && styles.branchFilterTextActive,
                    ]}
                  >
                    {out} ({logOutcomeStats[out] ?? 0})
                  </Text>
                </TouchableOpacity>
              ))}
            </ScrollView>
          </View>
            {loadingLogs && recentLogs.length === 0 ? (
              <View style={styles.emptyBox}>
                <ActivityIndicator size="large" color="#0284c7" />
                <Text style={styles.emptyText}>Loading logged call updates...</Text>
              </View>
            ) : paginatedCallLogs.length === 0 ? (
              <View style={styles.emptyBox}>
                <Ionicons name="document-text-outline" size={42} color="#cbd5e1" />
                <Text style={styles.emptyTitle}>No Call Updates Found</Text>
                <Text style={styles.emptyText}>
                  Try adjusting your month, branch, outcome, or search filter.
                </Text>
              </View>
            ) : (
              <>
                {paginatedCallLogs.map((log) => (
                  <View key={log.id} style={styles.streamCard}>
                    <View style={styles.streamTop}>
                      <View style={{ flex: 1, paddingRight: 8 }}>
                        <Text style={styles.streamPatient}>{log.patientName}</Text>
                        <Text style={styles.streamPhone}>📞 {log.phone} • {log.branch}</Text>
                      </View>
                      <View style={styles.streamOutcomeBadge}>
                        <Text style={styles.streamOutcomeText}>{log.callOutcome}</Text>
                      </View>
                    </View>
                    <Text style={styles.streamNotes}>{log.notes}</Text>
                    <Text style={styles.streamTime}>{log.dateTime} • by {log.agentName}</Text>
                    <View style={{ flexDirection: "row", gap: 6, marginTop: 8, paddingTop: 8, borderTopWidth: 1, borderTopColor: "#f1f5f9", flexWrap: "wrap" }}>
                      <TouchableOpacity
                        style={{ paddingHorizontal: 10, paddingVertical: 7, borderRadius: 8, backgroundColor: "#f1f5f9", borderWidth: 1, borderColor: "#cbd5e1", flexDirection: "row", alignItems: "center", gap: 4 }}
                        onPress={() => setHistoryCallLog(log)}
                      >
                        <Ionicons name="information-circle-outline" size={14} color="#0284c7" />
                        <Text style={{ fontSize: 11, fontWeight: "800", color: "#334155" }}>Info</Text>
                      </TouchableOpacity>
                      <TouchableOpacity
                        style={{ paddingHorizontal: 12, paddingVertical: 7, borderRadius: 8, backgroundColor: "#fffbeb", borderWidth: 1, borderColor: "#fde68a", flexDirection: "row", alignItems: "center", gap: 4 }}
                        onPress={() => openUpdateCallLogModal(log)}
                      >
                        <Ionicons name="create-outline" size={13} color="#b45309" />
                        <Text style={{ fontSize: 11, fontWeight: "800", color: "#92400e" }}>Update</Text>
                      </TouchableOpacity>
                      <TouchableOpacity
                        style={{ paddingHorizontal: 12, paddingVertical: 7, borderRadius: 8, backgroundColor: "#0284c7", flexDirection: "row", alignItems: "center", gap: 4 }}
                        onPress={() => handleBookFromCallLog(log)}
                      >
                        <Ionicons name="calendar-outline" size={13} color="#ffffff" />
                        <Text style={{ fontSize: 11, fontWeight: "800", color: "#ffffff" }}>Book</Text>
                      </TouchableOpacity>
                    </View>
                    {!!log.phone && (
                      <View style={{ flexDirection: "row", gap: 8, marginTop: 6 }}>
                        <TouchableOpacity
                          style={{
                            flex: 1,
                            flexDirection: "row",
                            alignItems: "center",
                            justifyContent: "center",
                            gap: 5,
                            backgroundColor: "#f0f9ff",
                            borderWidth: 1,
                            borderColor: "#bae6fd",
                            paddingVertical: 7,
                            borderRadius: 8,
                          }}
                          onPress={() => Linking.openURL(`tel:${String(log.phone).replace(/\D/g, "")}`)}
                        >
                          <Ionicons name="call" size={14} color="#0284c7" />
                          <Text style={{ fontSize: 11.5, fontWeight: "700", color: "#0284c7" }}>Call</Text>
                        </TouchableOpacity>
                        <TouchableOpacity
                          style={{
                            flex: 1,
                            flexDirection: "row",
                            alignItems: "center",
                            justifyContent: "center",
                            gap: 5,
                            backgroundColor: "#ecfdf5",
                            borderWidth: 1,
                            borderColor: "#a7f3d0",
                            paddingVertical: 7,
                            borderRadius: 8,
                          }}
                          onPress={() => {
                            const digits = String(log.phone).replace(/\D/g, "");
                            const clean10 = digits.length > 10 ? digits.slice(-10) : digits;
                            const msg = `Hello ${log.patientName || "Patient"}, following up from Spiritual Homeopathy Clinic (${log.branch || "Clinic"}).`;
                            Linking.openURL(`https://wa.me/91${clean10}?text=${encodeURIComponent(msg)}`);
                          }}
                        >
                          <Ionicons name="logo-whatsapp" size={14} color="#16a34a" />
                          <Text style={{ fontSize: 11.5, fontWeight: "700", color: "#16a34a" }}>WhatsApp</Text>
                        </TouchableOpacity>
                      </View>
                    )}
                  </View>
                ))}

                {/* Pagination Bar (26 per page) */}
                <View style={styles.paginationBar}>
                  <TouchableOpacity
                    disabled={safeLogPage <= 1}
                    onPress={() => setLogCurrentPage((p) => Math.max(1, p - 1))}
                    style={[styles.paginationBtn, safeLogPage <= 1 && styles.paginationBtnDisabled]}
                  >
                    <Ionicons
                      name="chevron-back"
                      size={14}
                      color={safeLogPage <= 1 ? "#94a3b8" : "#0f172a"}
                    />
                    <Text
                      style={[
                        styles.paginationBtnText,
                        safeLogPage <= 1 && { color: "#94a3b8" },
                      ]}
                    >
                      Prev
                    </Text>
                  </TouchableOpacity>

                  <Text style={styles.paginationInfoText}>
                    Page {safeLogPage} of {logTotalPages} ({filteredCallLogs.length} total)
                  </Text>

                  <TouchableOpacity
                    disabled={safeLogPage >= logTotalPages}
                    onPress={() => setLogCurrentPage((p) => Math.min(logTotalPages, p + 1))}
                    style={[
                      styles.paginationBtn,
                      safeLogPage >= logTotalPages && styles.paginationBtnDisabled,
                    ]}
                  >
                    <Text
                      style={[
                        styles.paginationBtnText,
                        safeLogPage >= logTotalPages && { color: "#94a3b8" },
                      ]}
                    >
                      Next
                    </Text>
                    <Ionicons
                      name="chevron-forward"
                      size={14}
                      color={safeLogPage >= logTotalPages ? "#94a3b8" : "#0f172a"}
                    />
                  </TouchableOpacity>
                </View>
              </>
            )}
          </ScrollView>
      )}

      {/* ========================================================================= */}
      {/* SECTION 3: BOOK APPOINTMENT (MULTI-BRANCH) */}
      {/* ========================================================================= */}
      {activeTab === "book_appointment" && (
        <ScrollView style={styles.scroll} contentContainerStyle={styles.content}>
          <View style={styles.formCard}>
            <View style={styles.formHeader}>
              <View style={styles.formIconBox}>
                <Ionicons name="calendar" size={18} color="#0284c7" />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.formTitle}>Book Patient Appointment</Text>
                <Text style={styles.formSubtitle}>
                  Schedule in-clinic or teleconsultation across hospital branches
                </Text>
              </View>
            </View>

            {/* Patient Name */}
            <Text style={styles.inputLabel}>
              Patient Name: <Text style={{ color: "#ef4444" }}>*</Text>
            </Text>
            <TextInput
              style={styles.textInput}
              placeholder="Enter patient full name"
              placeholderTextColor="#94a3b8"
              value={bookPatientName}
              onChangeText={setBookPatientName}
            />

            {/* Mobile Number + Check Profiles (Reception Sync) */}
            <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 4 }}>
              <Text style={[styles.inputLabel, { marginBottom: 0 }]}>
                Mobile Number: <Text style={{ color: "#ef4444" }}>*</Text>
              </Text>
              <TouchableOpacity
                onPress={handleBookCheckProfiles}
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 4,
                  backgroundColor: "#f0f9ff",
                  borderWidth: 1,
                  borderColor: "#bae6fd",
                  paddingHorizontal: 8,
                  paddingVertical: 3,
                  borderRadius: 6,
                }}
              >
                <Ionicons name="people-outline" size={12} color="#0284c7" />
                <Text style={{ fontSize: 10.5, fontWeight: "700", color: "#0284c7" }}>Check Profiles</Text>
              </TouchableOpacity>
            </View>
            <TextInput
              style={styles.textInput}
              placeholder="10-digit mobile number"
              placeholderTextColor="#94a3b8"
              keyboardType="phone-pad"
              maxLength={10}
              value={bookMobileNumber}
              onChangeText={handleBookPhoneChange}
            />
            {!!bookRegId && (
              <View
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  justifyContent: "space-between",
                  backgroundColor: "#ecfdf5",
                  borderWidth: 1,
                  borderColor: "#a7f3d0",
                  borderRadius: 8,
                  paddingHorizontal: 10,
                  paddingVertical: 6,
                  marginBottom: 10,
                }}
              >
                <Text style={{ fontSize: 11, fontWeight: "800", color: "#065f46" }}>
                  Existing Patient ID: {bookRegId}
                </Text>
                <TouchableOpacity
                  onPress={() => {
                    setBookRegId("");
                    setBookFoundProfile(null);
                    setBookSource("");
                  }}
                >
                  <Text style={{ fontSize: 11, fontWeight: "700", color: "#dc2626" }}>Clear</Text>
                </TouchableOpacity>
              </View>
            )}

            {/* Diseases / Symptoms & Patient Source (Parallel 2-Column Row) */}
            <View style={{ flexDirection: "row", gap: 10, marginBottom: 12 }}>
              <View style={{ flex: 1 }}>
                <Text style={styles.inputLabel}>Diseases / Symptoms:</Text>
                <TextInput
                  style={[styles.textInput, { marginBottom: 0 }]}
                  placeholder="e.g. Migraine, Allergy"
                  placeholderTextColor="#94a3b8"
                  value={bookDiseases}
                  onChangeText={setBookDiseases}
                />
              </View>

              <View style={{ flex: 1 }}>
                <Text style={styles.inputLabel}>
                  Patient Source:{bookFollowUpId ? " (Locked)" : " *"}
                </Text>
                {bookFollowUpId ? (
                  <View style={[styles.textInput, { backgroundColor: "#f1f5f9", justifyContent: "center", marginBottom: 0 }]}>
                    <Text style={{ fontSize: 12, fontWeight: "700", color: "#64748b" }} numberOfLines={1}>
                      Old Patient
                    </Text>
                  </View>
                ) : (
                  <TouchableOpacity
                    style={[styles.dropdownTrigger, { paddingHorizontal: 10 }]}
                    onPress={() => {
                      setIsBookSourceOpen((prev) => !prev);
                      setIsBookBranchOpen(false);
                      setIsBookDoctorOpen(false);
                      setIsBookModeOpen(false);
                    }}
                    activeOpacity={0.8}
                  >
                    <Text
                      style={[
                        styles.dropdownTriggerText,
                        { fontSize: 12.5, flex: 1 },
                        !bookSource && { color: "#94a3b8", fontWeight: "600" },
                      ]}
                      numberOfLines={1}
                    >
                      {bookSource || "Select Source"}
                    </Text>
                    <Ionicons name={isBookSourceOpen ? "chevron-up" : "chevron-down"} size={15} color="#64748b" />
                  </TouchableOpacity>
                )}
              </View>
            </View>
            {isBookSourceOpen && !bookFollowUpId && (
              <View style={[styles.dropdownMenu, { marginBottom: 12 }]}>
                {BOOKING_SOURCES.map((src) => {
                  const active = bookSource === src;
                  return (
                    <TouchableOpacity
                      key={src}
                      style={[styles.dropdownOption, active && styles.dropdownOptionActive]}
                      onPress={() => {
                        setBookSource(src);
                        setIsBookSourceOpen(false);
                      }}
                    >
                      <Text style={[styles.dropdownOptionText, active && styles.dropdownOptionTextActive]}>
                        {src}
                      </Text>
                      {active && <Ionicons name="checkmark" size={15} color="#0284c7" />}
                    </TouchableOpacity>
                  );
                })}
              </View>
            )}

            {/* Consultation Mode Dropdown */}
            <View style={{ marginBottom: 12 }}>
              <Text style={styles.inputLabel}>
                Consultation Mode: <Text style={{ color: "#ef4444" }}>*</Text>
              </Text>
              <TouchableOpacity
                style={styles.dropdownTrigger}
                onPress={() => {
                  setIsBookModeOpen((prev) => !prev);
                  setIsBookBranchOpen(false);
                  setIsBookDoctorOpen(false);
                  setIsBookSourceOpen(false);
                }}
                activeOpacity={0.8}
              >
                <View style={{ flexDirection: "row", alignItems: "center", gap: 8, flex: 1 }}>
                  <Ionicons
                    name={bookMode === "Online" ? "videocam-outline" : "business-outline"}
                    size={16}
                    color="#0284c7"
                  />
                  <Text
                    style={[
                      styles.dropdownTriggerText,
                      !bookMode && { color: "#94a3b8", fontWeight: "600" },
                    ]}
                    numberOfLines={1}
                  >
                    {bookMode === "Online"
                      ? "Online / Teleconsult"
                      : bookMode === "In-Clinic"
                        ? "In-Clinic Visit"
                        : "Select Consultation Mode"}
                  </Text>
                </View>
                <Ionicons name={isBookModeOpen ? "chevron-up" : "chevron-down"} size={16} color="#64748b" />
              </TouchableOpacity>
              {isBookModeOpen && (
                <View style={styles.dropdownMenu}>
                  {[
                    { id: "In-Clinic" as const, label: "In-Clinic Visit" },
                    { id: "Online" as const, label: "Online / Teleconsult" },
                  ].map((m) => {
                    const active = bookMode === m.id;
                    return (
                      <TouchableOpacity
                        key={m.id}
                        style={[styles.dropdownOption, active && styles.dropdownOptionActive]}
                        onPress={() => {
                          setBookMode(m.id);
                          setBookSlot("");
                          setIsBookModeOpen(false);
                        }}
                      >
                        <Text style={[styles.dropdownOptionText, active && styles.dropdownOptionTextActive]}>
                          {m.label}
                        </Text>
                        {active && <Ionicons name="checkmark" size={15} color="#0284c7" />}
                      </TouchableOpacity>
                    );
                  })}
                </View>
              )}
            </View>

            {/* Hospital Branch Dropdown */}
            {(bookMode === "In-Clinic" || bookMode === "Online") && (
              <View style={{ marginBottom: 12 }}>
                <Text style={styles.inputLabel}>
                  Hospital Branch: <Text style={{ color: "#ef4444" }}>*</Text>
                </Text>
                <TouchableOpacity
                  style={styles.dropdownTrigger}
                  onPress={() => {
                    setIsBookBranchOpen((prev) => !prev);
                    setIsBookDoctorOpen(false);
                    setIsBookSourceOpen(false);
                  }}
                  activeOpacity={0.8}
                >
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 8, flex: 1 }}>
                    <Ionicons name="business-outline" size={16} color="#0284c7" />
                    <Text
                      style={[
                        styles.dropdownTriggerText,
                        !bookBranch && { color: "#94a3b8", fontWeight: "600" },
                      ]}
                      numberOfLines={1}
                    >
                      {bookBranch || "Select Hospital Branch"}
                    </Text>
                  </View>
                  <Ionicons name={isBookBranchOpen ? "chevron-up" : "chevron-down"} size={16} color="#64748b" />
                </TouchableOpacity>
                {isBookBranchOpen && (
                  <View style={styles.dropdownMenu}>
                    {bookingBranches.map((b) => {
                      const active = bookBranch === b;
                      return (
                        <TouchableOpacity
                          key={b}
                          style={[styles.dropdownOption, active && styles.dropdownOptionActive]}
                          onPress={() => {
                            setBookBranch(b);
                            setBookSlot("");
                            setIsBookBranchOpen(false);
                          }}
                        >
                          <Text style={[styles.dropdownOptionText, active && styles.dropdownOptionTextActive]}>
                            {b}
                          </Text>
                          {active && <Ionicons name="checkmark" size={15} color="#0284c7" />}
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                )}
              </View>
            )}

            {/* Appointment Date with Interactive Calendar Picker */}
            <Text style={styles.inputLabel}>
              Appointment Date: <Text style={{ color: "#ef4444" }}>*</Text>
            </Text>
            <TouchableOpacity
              onPress={() => openCalendar("book")}
              style={styles.dateSelectorBtn}
              activeOpacity={0.8}
            >
              <Ionicons name="calendar-outline" size={18} color="#0284c7" />
              <Text
                style={[
                  styles.dateSelectorBtnText,
                  !bookDate && { color: "#94a3b8", fontWeight: "600" },
                ]}
              >
                {bookDate || "Select Appointment Date"}
              </Text>
              <Ionicons name="chevron-down" size={16} color="#64748b" />
            </TouchableOpacity>

            {/* Doctor Dropdown (Live Availability) */}
            <View style={{ marginBottom: 12 }}>
              <Text style={styles.inputLabel}>
                Select Doctor: <Text style={{ color: "#ef4444" }}>*</Text>
              </Text>
              {loadingBookingDoctors ? (
                <View style={[styles.dropdownTrigger, { justifyContent: "flex-start", gap: 8 }]}>
                  <ActivityIndicator size="small" color="#0284c7" />
                  <Text style={{ fontSize: 12, color: "#64748b", fontWeight: "600" }}>
                    Checking doctor availability...
                  </Text>
                </View>
              ) : !bookDate || (bookMode === "In-Clinic" && !bookBranch) ? (
                <View style={[styles.dropdownTrigger, { backgroundColor: "#f8fafc", borderColor: "#e2e8f0" }]}>
                  <Text style={{ fontSize: 12, color: "#94a3b8", fontWeight: "600" }}>
                    Select branch &amp; appointment date first
                  </Text>
                </View>
              ) : bookingAvailableDoctors.length === 0 ? (
                <View style={[styles.dropdownTrigger, { backgroundColor: "#fef2f2", borderColor: "#fecaca" }]}>
                  <Text style={{ fontSize: 12, color: "#b91c1c", fontWeight: "700" }}>
                    {bookMode === "Online"
                      ? "No online doctors available"
                      : `No doctors scheduled at ${(bookBranch || "Branch").replace(" Branch", "")} on ${getDayOfWeekAbbr(bookDate)}`}
                  </Text>
                </View>
              ) : (
                <>
                  <TouchableOpacity
                    style={styles.dropdownTrigger}
                    onPress={() => {
                      setIsBookDoctorOpen((prev) => !prev);
                      setIsBookBranchOpen(false);
                      setIsBookSourceOpen(false);
                    }}
                    activeOpacity={0.8}
                  >
                    <View style={{ flexDirection: "row", alignItems: "center", gap: 8, flex: 1 }}>
                      <Ionicons name="medkit-outline" size={16} color="#0284c7" />
                      <Text
                        style={[
                          styles.dropdownTriggerText,
                          !bookDoctor && { color: "#94a3b8", fontWeight: "600" },
                        ]}
                        numberOfLines={1}
                      >
                        {bookDoctor || "Select Consultant Doctor"}
                      </Text>
                    </View>
                    <Ionicons name={isBookDoctorOpen ? "chevron-up" : "chevron-down"} size={16} color="#64748b" />
                  </TouchableOpacity>
                  {isBookDoctorOpen && (
                    <View style={styles.dropdownMenu}>
                      {bookingAvailableDoctors.map((doc: any) => {
                        const docId = doc.doctorId || doc.id;
                        const active = bookDoctorId === docId || bookDoctor === doc.name;
                        return (
                          <TouchableOpacity
                            key={docId || doc.name}
                            style={[styles.dropdownOption, active && styles.dropdownOptionActive]}
                            onPress={() => {
                              setBookDoctorId(docId);
                              setBookDoctor(doc.name);
                              setBookSlot("");
                              setIsBookDoctorOpen(false);
                            }}
                          >
                            <View style={{ flex: 1 }}>
                              <Text style={[styles.dropdownOptionText, active && styles.dropdownOptionTextActive]}>
                                {doc.name}
                              </Text>
                              {!!doc.specialty && (
                                <Text style={{ fontSize: 10, color: "#64748b" }}>{doc.specialty}</Text>
                              )}
                            </View>
                            {active && <Ionicons name="checkmark" size={15} color="#0284c7" />}
                          </TouchableOpacity>
                        );
                      })}
                    </View>
                  )}
                </>
              )}
            </View>

            {/* Time Slot (Analog Clock for Online, 15-min Live Availability Grid for In-Clinic) */}
            {bookMode === "Online" ? (
              <View style={{ marginBottom: 12 }}>
                <AnalogClockPicker
                  value={bookSlot}
                  onChange={setBookSlot}
                  doctorName={bookDoctor}
                />
              </View>
            ) : (
              <View style={{ marginBottom: 12 }}>
                <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 4 }}>
                  <Text style={styles.inputLabel}>
                    Time Slot (15-min intervals): <Text style={{ color: "#ef4444" }}>*</Text>
                  </Text>
                  {!!bookSlot && (
                    <Text style={{ fontSize: 11, fontWeight: "800", color: "#0284c7" }}>
                      Selected: {bookSlot}
                    </Text>
                  )}
                </View>

                {bookingSlotSessions.length === 0 ? (
                  <View style={[styles.dropdownTrigger, { backgroundColor: "#fffbeb", borderColor: "#fde68a" }]}>
                    <Text style={{ fontSize: 11.5, color: "#92400e", fontWeight: "600" }}>
                      {bookingAvailableDoctors.length === 0
                        ? "No doctors available on this date."
                        : "Select a doctor above to view 15-min consultation slots."}
                    </Text>
                  </View>
                ) : (
                  <View style={{ gap: 10 }}>
                    {bookingSlotSessions.map((session: any, sIdx: number) => (
                      <View key={sIdx} style={{ backgroundColor: "#f8fafc", padding: 10, borderRadius: 10, borderWidth: 1, borderColor: "#e2e8f0" }}>
                        <Text style={{ fontSize: 10, fontWeight: "800", color: "#475569", marginBottom: 6, textTransform: "uppercase" }}>
                          {session.sessionName}
                        </Text>
                        <View style={styles.slotWrap}>
                          {session.slots.map((slot: any) => {
                            const isSelected = bookSlot === slot.time;
                            const disabled = slot.isFull;
                            return (
                              <TouchableOpacity
                                key={slot.time}
                                disabled={disabled}
                                style={[
                                  styles.slotChip,
                                  isSelected && styles.slotChipActive,
                                  disabled && { backgroundColor: "#e2e8f0", borderColor: "#cbd5e1", opacity: 0.55 },
                                ]}
                                onPress={() => setBookSlot(slot.time)}
                              >
                                <Text
                                  style={[
                                    styles.slotChipText,
                                    isSelected && styles.slotChipTextActive,
                                    disabled && { color: "#94a3b8" },
                                  ]}
                                >
                                  {slot.time}
                                </Text>
                                <Text
                                  style={{
                                    fontSize: 8.5,
                                    fontWeight: "700",
                                    color: isSelected ? "#e0f2fe" : slot.isNoShow ? "#dc2626" : slot.isPast ? "#94a3b8" : slot.isFull ? "#d97706" : "#64748b",
                                    textAlign: "center",
                                  }}
                                >
                                  {slot.isNoShow ? "No-Show" : slot.isPast ? "Passed" : slot.isFull ? "Full" : `${slot.bookedCount}/3`}
                                </Text>
                              </TouchableOpacity>
                            );
                          })}
                        </View>
                      </View>
                    ))}
                  </View>
                )}

                {activeBookingNoShows.length > 0 && (() => {
                  const selectedDocObj = bookingAvailableDoctors.find((d: any) => d.id === bookDoctorId || d.name === bookDoctor);
                  const relevantNoShows = activeBookingNoShows.filter((ns: any) => {
                    const isSelectedDoc =
                      selectedDocObj &&
                      (ns.doctorId === selectedDocObj.doctorId ||
                        ns.doctorId === selectedDocObj.id ||
                        ns.doctorName === selectedDocObj.name);
                    return isSelectedDoc || ns.type === "FULL_DAY";
                  });
                  if (relevantNoShows.length === 0) return null;
                  return (
                    <View
                      style={{
                        marginTop: 10,
                        padding: 10,
                        borderRadius: 10,
                        backgroundColor: "#fffbeb",
                        borderWidth: 1,
                        borderColor: "#fde68a",
                        gap: 4,
                      }}
                    >
                      <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                        <Ionicons name="warning-outline" size={13} color="#d97706" />
                        <Text style={{ fontSize: 10.5, fontWeight: "800", color: "#92400e", textTransform: "uppercase" }}>
                          Doctor No-Show Disclaimer ({bookBranch || "Branch"})
                        </Text>
                      </View>
                      {relevantNoShows.map((ns: any, idx: number) => (
                        <Text key={ns.id || idx} style={{ fontSize: 11.5, color: "#78350f", lineHeight: 16 }}>
                          <Text style={{ fontWeight: "800" }}>{ns.doctorName}</Text> is marked{" "}
                          <Text style={{ fontWeight: "700" }}>
                            {ns.type === "FULL_DAY"
                              ? "Full Day No-Show"
                              : ns.type === "HALF_DAY"
                              ? `Half Day No-Show (${ns.halfDayType === "FIRST_HALF" ? "Morning" : "Evening"})`
                              : `No-Show (${ns.startTime || ""} - ${ns.endTime || ""})`}
                          </Text>
                          {ns.nextAvailability?.label
                            ? ` • Next availability in ${bookBranch || "this branch"}: ${ns.nextAvailability.label}`
                            : ` • No upcoming scheduled slots found in ${bookBranch || "this branch"} within 21 days.`}
                        </Text>
                      ))}
                    </View>
                  );
                })()}
              </View>
            )}

            {/* Notes */}
            <Text style={styles.inputLabel}>Notes / Complaints:</Text>
            <TextInput
              style={[styles.textInput, { height: 65, textAlignVertical: "top" }]}
              multiline
              placeholder="Reason for appointment or patient symptoms..."
              placeholderTextColor="#94a3b8"
              value={bookNotes}
              onChangeText={setBookNotes}
            />

            {/* Confirm Button */}
            <TouchableOpacity
              style={styles.submitBtn}
              onPress={handleSubmitBooking}
              disabled={bookingAppt}
            >
              {bookingAppt ? (
                <ActivityIndicator size="small" color="#ffffff" />
              ) : (
                <>
                  <Ionicons name="calendar-outline" size={18} color="#ffffff" />
                  <Text style={styles.submitBtnText}>Confirm &amp; Book Appointment</Text>
                </>
              )}
            </TouchableOpacity>
          </View>
        </ScrollView>
      )}

      {/* Reschedule Follow-up Modal */}
      <Modal visible={rescheduleModalVisible} transparent animationType="slide">
        <View style={styles.modalOverlay}>
          <View style={styles.modalBox}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Reschedule Follow-Up</Text>
              <TouchableOpacity onPress={() => setRescheduleModalVisible(false)}>
                <Ionicons name="close" size={22} color="#64748b" />
              </TouchableOpacity>
            </View>

            {selectedFollowUp && (
              <View style={styles.modalPatientBanner}>
                <Text style={styles.modalPatientName}>{selectedFollowUp.patientName}</Text>
                <Text style={styles.modalPatientSub}>
                  {selectedFollowUp.phone} • {selectedFollowUp.branch}
                </Text>
              </View>
            )}

            <Text style={styles.inputLabel}>New Follow-Up Date: <Text style={{ color: "#ef4444" }}>*</Text></Text>
            <TouchableOpacity
              onPress={() => openCalendar("reschedule")}
              style={styles.dateSelectorBtn}
              activeOpacity={0.8}
            >
              <Ionicons name="calendar-outline" size={18} color="#0284c7" />
              <Text style={styles.dateSelectorBtnText}>
                {rescheduleDate || "Select New Date"}
              </Text>
              <Ionicons name="chevron-down" size={16} color="#64748b" />
            </TouchableOpacity>

            <Text style={styles.inputLabel}>Reschedule Reason / Notes:</Text>
            <TextInput
              style={[styles.textInput, { height: 60 }]}
              multiline
              value={rescheduleNotes}
              onChangeText={setRescheduleNotes}
              placeholder="e.g. Patient requested Friday evening slot"
              placeholderTextColor="#94a3b8"
            />

            <View style={styles.modalActions}>
              <TouchableOpacity
                style={styles.cancelBtn}
                onPress={() => setRescheduleModalVisible(false)}
              >
                <Text style={styles.cancelBtnText}>Cancel</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.saveBtn}
                onPress={handleConfirmReschedule}
                disabled={rescheduling}
              >
                {rescheduling ? (
                  <ActivityIndicator size="small" color="#ffffff" />
                ) : (
                  <Text style={styles.saveBtnText}>Update Schedule</Text>
                )}
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* Interactive Calendar Modal */}
      <Modal
        visible={calendarModalOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setCalendarModalOpen(false)}
      >
        <TouchableOpacity
          style={styles.calModalOverlay}
          activeOpacity={1}
          onPress={() => setCalendarModalOpen(false)}
        >
          <View style={styles.calModalContainer} onStartShouldSetResponder={() => true}>
            {/* Calendar Nav Header */}
            <View style={styles.calNavHeader}>
              <TouchableOpacity
                onPress={() => {
                  if (calMonth === 0) {
                    setCalMonth(11);
                    setCalYear((y) => y - 1);
                  } else {
                    setCalMonth((m) => m - 1);
                  }
                }}
                style={{ padding: 6 }}
              >
                <Ionicons name="chevron-back" size={20} color="#0284c7" />
              </TouchableOpacity>

              <Text style={styles.calMonthTitle}>
                {monthNames[calMonth]} {calYear}
              </Text>

              <TouchableOpacity
                onPress={() => {
                  if (calMonth === 11) {
                    setCalMonth(0);
                    setCalYear((y) => y + 1);
                  } else {
                    setCalMonth((m) => m + 1);
                  }
                }}
                style={{ padding: 6 }}
              >
                <Ionicons name="chevron-forward" size={20} color="#0284c7" />
              </TouchableOpacity>
            </View>

            {/* Weekdays Row */}
            <View style={styles.calWeekdaysRow}>
              {["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"].map((d) => (
                <Text key={d} style={styles.calWeekdayText}>{d}</Text>
              ))}
            </View>

            {/* Days Grid */}
            <View style={styles.calDaysGrid}>
              {Array.from({ length: firstDayOffset }).map((_, i) => (
                <View key={`empty-${i}`} style={styles.calDayCell} />
              ))}
              {Array.from({ length: daysInMonth }).map((_, i) => {
                const day = i + 1;
                const formatted = `${String(day).padStart(2, "0")}-${String(calMonth + 1).padStart(2, "0")}-${calYear}`;
                const targetDate =
                  calendarTarget === "book"
                    ? bookDate
                    : calendarTarget === "call_log" || calendarTarget === "edit_call_log"
                      ? calendarTarget === "edit_call_log"
                        ? editLogFollowUpDate
                        : logCallbackDate
                      : calendarTarget === "log_start"
                        ? logStartDate
                        : calendarTarget === "log_end"
                          ? logEndDate
                          : calendarTarget === "dashboard_date"
                            ? myBookingsDate
                            : rescheduleDate;
                const isSelected = targetDate === formatted;

                return (
                  <TouchableOpacity
                    key={day}
                    onPress={() => handleSelectDay(formatted)}
                    style={[
                      styles.calDayCell,
                      isSelected && styles.calDayCellSelected,
                    ]}
                  >
                    <Text
                      style={[
                        styles.calDayText,
                        isSelected && styles.calDayTextSelected,
                      ]}
                    >
                      {day}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            {/* Quick Actions (Today, Tomorrow, Close) */}
            <View style={styles.calQuickActionsRow}>
              <TouchableOpacity
                style={styles.calQuickBtn}
                onPress={() => handleSelectDay(getTodayDDMMYYYY())}
              >
                <Text style={styles.calQuickBtnText}>Today</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.calQuickBtn}
                onPress={() => {
                  const tom = new Date();
                  tom.setDate(tom.getDate() + 1);
                  const day = String(tom.getDate()).padStart(2, "0");
                  const month = String(tom.getMonth() + 1).padStart(2, "0");
                  const year = tom.getFullYear();
                  handleSelectDay(`${day}-${month}-${year}`);
                }}
              >
                <Text style={styles.calQuickBtnText}>Tomorrow</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.calQuickBtn, { backgroundColor: "#f1f5f9" }]}
                onPress={() => setCalendarModalOpen(false)}
              >
                <Text style={[styles.calQuickBtnText, { color: "#475569" }]}>Cancel</Text>
              </TouchableOpacity>
            </View>
          </View>
        </TouchableOpacity>
      </Modal>

      {/* Month Filter Modal for Logged Call Updates */}
      <Modal
        visible={showLogMonthModal}
        transparent
        animationType="fade"
        onRequestClose={() => setShowLogMonthModal(false)}
      >
        <TouchableOpacity
          style={styles.calModalOverlay}
          activeOpacity={1}
          onPress={() => setShowLogMonthModal(false)}
        >
          <View style={styles.calModalContainer} onStartShouldSetResponder={() => true}>
            <View style={styles.calNavHeader}>
              <Text style={styles.calMonthTitle}>Filter by Month</Text>
              <TouchableOpacity onPress={() => setShowLogMonthModal(false)}>
                <Ionicons name="close" size={20} color="#64748b" />
              </TouchableOpacity>
            </View>
            <ScrollView style={{ maxHeight: 280 }}>
              <TouchableOpacity
                onPress={() => {
                  setLogMonthFilter("");
                  setShowLogMonthModal(false);
                }}
                style={{
                  paddingVertical: 12,
                  paddingHorizontal: 14,
                  borderRadius: 10,
                  backgroundColor: !logMonthFilter ? "#e0f2fe" : "#f8fafc",
                  marginBottom: 6,
                }}
              >
                <Text
                  style={{
                    fontSize: 13.5,
                    fontWeight: "700",
                    color: !logMonthFilter ? "#0284c7" : "#0f172a",
                  }}
                >
                  All Months
                </Text>
              </TouchableOpacity>
              {availableLogMonths.map((mk) => {
                const selected = logMonthFilter === mk;
                return (
                  <TouchableOpacity
                    key={mk}
                    onPress={() => {
                      setLogMonthFilter(mk);
                      setShowLogMonthModal(false);
                    }}
                    style={{
                      paddingVertical: 12,
                      paddingHorizontal: 14,
                      borderRadius: 10,
                      backgroundColor: selected ? "#e0f2fe" : "#f8fafc",
                      marginBottom: 6,
                    }}
                  >
                    <Text
                      style={{
                        fontSize: 13.5,
                        fontWeight: "700",
                        color: selected ? "#0284c7" : "#0f172a",
                      }}
                    >
                      {formatMonthLabel(mk)}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
          </View>
        </TouchableOpacity>
      </Modal>

      {/* Call Log Update History (i) Modal */}
      <Modal
        visible={Boolean(historyCallLog)}
        transparent
        animationType="fade"
        onRequestClose={() => setHistoryCallLog(null)}
      >
        <TouchableOpacity
          style={styles.calModalOverlay}
          activeOpacity={1}
          onPress={() => setHistoryCallLog(null)}
        >
          <View style={[styles.calModalContainer, { padding: 18 }]} onStartShouldSetResponder={() => true}>
            <View style={styles.calNavHeader}>
              <View style={{ flex: 1 }}>
                <Text style={styles.calMonthTitle}>Call Update History</Text>
                <Text style={{ fontSize: 11.5, color: "#64748b", fontWeight: "600", marginTop: 2 }}>
                  {historyCallLog?.patientName} • {historyCallLog?.phone}
                </Text>
              </View>
              <TouchableOpacity onPress={() => setHistoryCallLog(null)}>
                <Ionicons name="close" size={22} color="#64748b" />
              </TouchableOpacity>
            </View>
            <ScrollView style={{ maxHeight: 320, marginTop: 8 }}>
              {(Array.isArray(historyCallLog?.updateHistory) && historyCallLog.updateHistory.length > 0
                ? historyCallLog.updateHistory
                : historyCallLog
                ? [{
                    updatedAt: historyCallLog.createdAt || historyCallLog.dateTime,
                    updatedBy: historyCallLog.agentName || "Telecaller",
                    callOutcome: historyCallLog.callOutcome,
                    followUpDate: historyCallLog.followUpDate,
                    notes: historyCallLog.notes,
                  }]
                : []
              ).map((entry: any, idx: number) => (
                <View
                  key={idx}
                  style={{
                    padding: 10,
                    borderRadius: 10,
                    backgroundColor: "#f8fafc",
                    borderWidth: 1,
                    borderColor: "#e2e8f0",
                    marginBottom: 8,
                    gap: 4,
                  }}
                >
                  <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
                    <Text style={{ fontSize: 11.5, fontWeight: "800", color: "#0369a1" }}>{entry.callOutcome}</Text>
                    <Text style={{ fontSize: 10, color: "#64748b" }}>{entry.updatedBy || "Telecaller"}</Text>
                  </View>
                  {!!entry.followUpDate && (
                    <Text style={{ fontSize: 11, fontWeight: "700", color: "#0284c7" }}>
                      Follow-up: {entry.followUpDate}
                    </Text>
                  )}
                  <Text style={{ fontSize: 11.5, color: "#334155" }}>{entry.notes || "—"}</Text>
                </View>
              ))}
            </ScrollView>
          </View>
        </TouchableOpacity>
      </Modal>

      {/* Call Log Update Status Modal */}
      <Modal
        visible={Boolean(updatingCallLog)}
        transparent
        animationType="fade"
        onRequestClose={() => setUpdatingCallLog(null)}
      >
        <TouchableOpacity
          style={styles.calModalOverlay}
          activeOpacity={1}
          onPress={() => setUpdatingCallLog(null)}
        >
          <View style={[styles.calModalContainer, { padding: 18 }]} onStartShouldSetResponder={() => true}>
            <View style={styles.calNavHeader}>
              <View style={{ flex: 1 }}>
                <Text style={styles.calMonthTitle}>Update Call Status</Text>
                <Text style={{ fontSize: 11.5, color: "#64748b", fontWeight: "600", marginTop: 2 }}>
                  {updatingCallLog?.patientName} • {updatingCallLog?.phone}
                </Text>
              </View>
              <TouchableOpacity onPress={() => setUpdatingCallLog(null)}>
                <Ionicons name="close" size={22} color="#64748b" />
              </TouchableOpacity>
            </View>

            <Text style={[styles.inputLabel, { marginTop: 8 }]}>Call Outcome *</Text>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6, marginBottom: 10 }}>
              {["Interested", "Callback", "Not Interested", "No Response", "Switched Off / Busy", "Other"].map((oc) => {
                const active = editLogOutcome === oc;
                return (
                  <TouchableOpacity
                    key={oc}
                    onPress={() => setEditLogOutcome(oc)}
                    style={{
                      paddingHorizontal: 10,
                      paddingVertical: 6,
                      borderRadius: 8,
                      borderWidth: 1,
                      borderColor: active ? "#0284c7" : "#cbd5e1",
                      backgroundColor: active ? "#e0f2fe" : "#f8fafc",
                    }}
                  >
                    <Text style={{ fontSize: 11.5, fontWeight: "700", color: active ? "#0284c7" : "#334155" }}>{oc}</Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            {editLogOutcome === "Other" && (
              <TextInput
                style={[styles.textInput, { marginBottom: 10 }]}
                placeholder="Specify custom outcome..."
                placeholderTextColor="#94a3b8"
                value={editLogCustomOutcome}
                onChangeText={setEditLogCustomOutcome}
              />
            )}

            {editLogOutcome !== "Not Interested" && (
              <>
                <Text style={styles.inputLabel}>Follow-up Date (Calendar)</Text>
                <TouchableOpacity
                  style={[styles.textInput, { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 10 }]}
                  onPress={() => {
                    setCalendarTarget("edit_call_log");
                    setCalendarModalOpen(true);
                  }}
                >
                  <Text style={{ fontSize: 12.5, fontWeight: "700", color: editLogFollowUpDate ? "#0f172a" : "#94a3b8" }}>
                    {editLogFollowUpDate || "Select Follow-up Date"}
                  </Text>
                  <Ionicons name="calendar-outline" size={16} color="#0284c7" />
                </TouchableOpacity>
              </>
            )}

            <Text style={styles.inputLabel}>Call Discussion &amp; Outcome Notes</Text>
            <TextInput
              style={[styles.textInput, { height: 75, textAlignVertical: "top", marginBottom: 12 }]}
              multiline
              placeholder="Enter updated discussion & outcome notes..."
              placeholderTextColor="#94a3b8"
              value={editLogNotes}
              onChangeText={setEditLogNotes}
            />

            <TouchableOpacity
              style={styles.submitBtn}
              onPress={handleSaveCallLogUpdate}
              disabled={savingLogUpdate}
            >
              {savingLogUpdate ? (
                <ActivityIndicator size="small" color="#ffffff" />
              ) : (
                <Text style={styles.submitBtnText}>Save Update</Text>
              )}
            </TouchableOpacity>
          </View>
        </TouchableOpacity>
      </Modal>

      {/* Telecaller Pre-Consultation Payment Link Modal */}
      <Modal
        visible={Boolean(paymentLinkAppt)}
        transparent
        animationType="fade"
        onRequestClose={() => setPaymentLinkAppt(null)}
      >
        <TouchableOpacity
          style={styles.calModalOverlay}
          activeOpacity={1}
          onPress={() => setPaymentLinkAppt(null)}
        >
          <View style={[styles.calModalContainer, { padding: 18 }]} onStartShouldSetResponder={() => true}>
            <View style={styles.calNavHeader}>
              <View style={{ flex: 1 }}>
                <Text style={styles.calMonthTitle}>Consultation Payment Link</Text>
                <Text style={{ fontSize: 11.5, color: "#64748b", fontWeight: "600", marginTop: 2 }}>
                  {paymentLinkAppt?.patientName} • {paymentLinkAppt?.phone}
                </Text>
              </View>
              <TouchableOpacity onPress={() => setPaymentLinkAppt(null)}>
                <Ionicons name="close" size={22} color="#64748b" />
              </TouchableOpacity>
            </View>

            {paymentLinkAppt?.telecallerConsultationPaid ||
            paymentLinkAppt?.isFeeCollected ||
            paymentLinkAppt?.status === "COMPLETED" ? (
              <View
                style={{
                  marginTop: 14,
                  padding: 14,
                  borderRadius: 12,
                  backgroundColor: "#f0fdf4",
                  borderWidth: 1,
                  borderColor: "#bbf7d0",
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 10,
                }}
              >
                <Ionicons name="checkmark-circle" size={26} color="#16a34a" />
                <View style={{ flex: 1 }}>
                  <Text style={{ fontSize: 13.5, fontWeight: "900", color: "#14532d" }}>
                    {paymentLinkAppt.telecallerConsultationPaid
                      ? `Payment Received (₹${paymentLinkAppt.telecallerConsultationFee || paymentLinkAppt.consultationFee || 0})`
                      : `Completed at Reception (Paid ₹${paymentLinkAppt.totalPaid || paymentLinkAppt.consultationFee || 0})`}
                  </Text>
                  <Text style={{ fontSize: 11, color: "#15803d", fontWeight: "600", marginTop: 2 }}>
                    {paymentLinkAppt.telecallerConsultationPaid
                      ? "Consultation fee is recorded as Paid. Reception & Doctor will see this automatically."
                      : "This appointment is already completed/paid at Reception. Payment Link is disabled."}
                  </Text>
                </View>
              </View>
            ) : (
              <View style={{ marginTop: 14, gap: 12 }}>
                <View>
                  <Text style={{ fontSize: 12, fontWeight: "800", color: "#334155", marginBottom: 6 }}>
                    Consultation Fee Amount (₹) *
                  </Text>
                  <TextInput
                    style={{
                      borderWidth: 1,
                      borderColor: "#cbd5e1",
                      borderRadius: 10,
                      paddingHorizontal: 12,
                      paddingVertical: 10,
                      fontSize: 14,
                      fontWeight: "700",
                      color: "#0f172a",
                      backgroundColor: "#ffffff",
                    }}
                    placeholder="Enter consultation amount (e.g. 500)"
                    placeholderTextColor="#94a3b8"
                    keyboardType="numeric"
                    value={paymentLinkAmount}
                    onChangeText={setPaymentLinkAmount}
                  />
                </View>

                <TouchableOpacity
                  onPress={handleGeneratePaymentLink}
                  disabled={paymentLinkLoading}
                  activeOpacity={0.85}
                  style={{
                    backgroundColor: "#0284c7",
                    paddingVertical: 12,
                    borderRadius: 10,
                    alignItems: "center",
                    opacity: paymentLinkLoading ? 0.6 : 1,
                  }}
                >
                  <Text style={{ color: "#ffffff", fontSize: 13, fontWeight: "800" }}>
                    {paymentLinkLoading
                      ? "Generating Razorpay Link..."
                      : paymentLinkUrl
                        ? "Regenerate Payment Link"
                        : "Generate Razorpay Payment Link"}
                  </Text>
                </TouchableOpacity>

                {Boolean(paymentLinkUrl) && (
                  <View
                    style={{
                      padding: 12,
                      borderRadius: 10,
                      backgroundColor: "#f8fafc",
                      borderWidth: 1,
                      borderColor: "#e2e8f0",
                      gap: 10,
                    }}
                  >
                    <Text style={{ fontSize: 11, fontWeight: "800", color: "#64748b" }}>
                      RAZORPAY PAYMENT LINK
                    </Text>
                    <Text selectable style={{ fontSize: 11.5, color: "#0369a1", fontWeight: "700" }}>
                      {paymentLinkUrl}
                    </Text>
                    <View style={{ flexDirection: "row", gap: 8 }}>
                      <TouchableOpacity
                        onPress={handleSharePaymentLinkWhatsApp}
                        activeOpacity={0.85}
                        style={{
                          flex: 1,
                          backgroundColor: "#16a34a",
                          paddingVertical: 10,
                          borderRadius: 9,
                          alignItems: "center",
                        }}
                      >
                        <Text style={{ color: "#ffffff", fontSize: 12, fontWeight: "800" }}>
                          Share WhatsApp
                        </Text>
                      </TouchableOpacity>
                      <TouchableOpacity
                        onPress={handleCheckPaymentLinkStatus}
                        disabled={paymentLinkChecking}
                        activeOpacity={0.85}
                        style={{
                          flex: 1,
                          backgroundColor: "#4f46e5",
                          paddingVertical: 10,
                          borderRadius: 9,
                          alignItems: "center",
                          opacity: paymentLinkChecking ? 0.6 : 1,
                        }}
                      >
                        <Text style={{ color: "#ffffff", fontSize: 12, fontWeight: "800" }}>
                          {paymentLinkChecking ? "Checking..." : "Check Status"}
                        </Text>
                      </TouchableOpacity>
                    </View>
                  </View>
                )}
              </View>
            )}

            {Boolean(paymentLinkStatusMsg) && (
              <View
                style={{
                  marginTop: 12,
                  padding: 10,
                  borderRadius: 9,
                  backgroundColor: paymentLinkAppt?.telecallerConsultationPaid ? "#f0fdf4" : "#fffbeb",
                  borderWidth: 1,
                  borderColor: paymentLinkAppt?.telecallerConsultationPaid ? "#bbf7d0" : "#fde68a",
                }}
              >
                <Text
                  style={{
                    fontSize: 11.5,
                    fontWeight: "700",
                    color: paymentLinkAppt?.telecallerConsultationPaid ? "#166534" : "#92400e",
                  }}
                >
                  {paymentLinkStatusMsg}
                </Text>
              </View>
            )}
          </View>
        </TouchableOpacity>
      </Modal>

      {/* Hospital Branch Dropdown Modal (Log Call Update) */}
      <Modal
        visible={showLogBranchDropdown}
        transparent
        animationType="fade"
        onRequestClose={() => setShowLogBranchDropdown(false)}
      >
        <TouchableOpacity
          style={styles.calModalOverlay}
          activeOpacity={1}
          onPress={() => setShowLogBranchDropdown(false)}
        >
          <View style={styles.calModalContainer} onStartShouldSetResponder={() => true}>
            <View style={styles.calNavHeader}>
              <Text style={styles.calMonthTitle}>Select Hospital Branch</Text>
              <TouchableOpacity onPress={() => setShowLogBranchDropdown(false)}>
                <Ionicons name="close" size={20} color="#64748b" />
              </TouchableOpacity>
            </View>
            <ScrollView style={{ maxHeight: 280, marginTop: 8 }}>
              <View style={{ gap: 8 }}>
                {bookingBranches.map((br) => {
                  const isSel = hospitalBranch === br;
                  return (
                    <TouchableOpacity
                      key={br}
                      onPress={() => {
                        setHospitalBranch(br);
                        setShowLogBranchDropdown(false);
                      }}
                      style={{
                        flexDirection: "row",
                        alignItems: "center",
                        justifyContent: "space-between",
                        paddingVertical: 11,
                        paddingHorizontal: 14,
                        borderRadius: 10,
                        borderWidth: 1,
                        borderColor: isSel ? "#0284c7" : "#e2e8f0",
                        backgroundColor: isSel ? "#f0f9ff" : "#ffffff",
                      }}
                    >
                      <Text
                        style={{
                          fontSize: 13,
                          fontWeight: isSel ? "800" : "600",
                          color: isSel ? "#0284c7" : "#334155",
                        }}
                      >
                        {br}
                      </Text>
                      {isSel && <Ionicons name="checkmark-circle" size={18} color="#0284c7" />}
                    </TouchableOpacity>
                  );
                })}
              </View>
            </ScrollView>
          </View>
        </TouchableOpacity>
      </Modal>

      {/* Book Appointment Check Profiles Modal (Reception Sync) */}
      <Modal
        visible={isBookProfilesModalOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setIsBookProfilesModalOpen(false)}
      >
        <TouchableOpacity
          style={styles.calModalOverlay}
          activeOpacity={1}
          onPress={() => setIsBookProfilesModalOpen(false)}
        >
          <View style={[styles.calModalContainer, { maxHeight: "80%" }]} onStartShouldSetResponder={() => true}>
            <View style={styles.calNavHeader}>
              <Text style={styles.calMonthTitle}>Patient Profiles Lookup</Text>
              <TouchableOpacity onPress={() => setIsBookProfilesModalOpen(false)}>
                <Ionicons name="close" size={20} color="#64748b" />
              </TouchableOpacity>
            </View>

            <View style={{ flexDirection: "row", gap: 8, marginTop: 8 }}>
              <TextInput
                style={[styles.textInput, { flex: 1, marginBottom: 0 }]}
                placeholder="Search phone, name, or Reg ID..."
                placeholderTextColor="#94a3b8"
                value={bookModalSearchInput}
                onChangeText={setBookModalSearchInput}
                onSubmitEditing={() => fetchAndOpenBookProfiles(bookModalSearchInput, false)}
              />
              <TouchableOpacity
                onPress={() => fetchAndOpenBookProfiles(bookModalSearchInput, false)}
                style={{ backgroundColor: "#0284c7", paddingHorizontal: 14, borderRadius: 10, justifyContent: "center" }}
              >
                <Text style={{ color: "#fff", fontSize: 12, fontWeight: "800" }}>Search</Text>
              </TouchableOpacity>
            </View>

            <ScrollView style={{ maxHeight: 260, marginTop: 10 }}>
              {isLoadingBookProfiles ? (
                <ActivityIndicator size="small" color="#0284c7" style={{ marginVertical: 20 }} />
              ) : bookPhoneProfiles.length === 0 ? (
                <Text style={{ textAlign: "center", color: "#64748b", fontSize: 12, marginVertical: 16 }}>
                  No existing profiles found.
                </Text>
              ) : (
                <View style={{ gap: 8 }}>
                  {bookPhoneProfiles.map((prof: any, idx: number) => (
                    <TouchableOpacity
                      key={prof.regId || idx}
                      onPress={() => handleBookSelectProfile(prof)}
                      style={{
                        padding: 10,
                        borderRadius: 10,
                        borderWidth: 1,
                        borderColor: "#e2e8f0",
                        backgroundColor: "#f8fafc",
                        flexDirection: "row",
                        alignItems: "center",
                        justifyContent: "space-between",
                      }}
                    >
                      <View style={{ flex: 1, paddingRight: 8 }}>
                        <Text style={{ fontSize: 13, fontWeight: "800", color: "#0f172a" }}>{prof.name}</Text>
                        <Text style={{ fontSize: 11, fontWeight: "600", color: "#0284c7" }}>
                          {prof.regId} • {prof.phone}
                        </Text>
                      </View>
                      <View style={{ backgroundColor: "#0284c7", paddingHorizontal: 10, paddingVertical: 5, borderRadius: 6 }}>
                        <Text style={{ color: "#fff", fontSize: 11, fontWeight: "800" }}>Select</Text>
                      </View>
                    </TouchableOpacity>
                  ))}
                </View>
              )}
            </ScrollView>

            <TouchableOpacity
              onPress={handleBookCreateNewProfile}
              style={{
                marginTop: 10,
                backgroundColor: "#059669",
                paddingVertical: 10,
                borderRadius: 10,
                alignItems: "center",
              }}
            >
              <Text style={{ color: "#fff", fontSize: 12, fontWeight: "800" }}>
                + Create New Profile (Auto-Generate ID)
              </Text>
            </TouchableOpacity>
          </View>
        </TouchableOpacity>
      </Modal>

      {/* Call Outcome Dropdown Modal */}
      <Modal
        visible={showOutcomeDropdown}
        transparent
        animationType="fade"
        onRequestClose={() => setShowOutcomeDropdown(false)}
      >
        <TouchableOpacity
          style={styles.calModalOverlay}
          activeOpacity={1}
          onPress={() => setShowOutcomeDropdown(false)}
        >
          <View style={styles.calModalContainer} onStartShouldSetResponder={() => true}>
            <View style={styles.calNavHeader}>
              <Text style={styles.calMonthTitle}>Select Call Outcome</Text>
              <TouchableOpacity onPress={() => setShowOutcomeDropdown(false)}>
                <Ionicons name="close" size={20} color="#64748b" />
              </TouchableOpacity>
            </View>
            <View style={{ gap: 8, marginTop: 8 }}>
              {CALL_OUTCOMES.map((o) => {
                const isSel = callOutcome === o.id;
                return (
                  <TouchableOpacity
                    key={o.id}
                    onPress={() => {
                      setCallOutcome(o.id);
                      setShowOutcomeDropdown(false);
                    }}
                    style={{
                      flexDirection: "row",
                      alignItems: "center",
                      justifyContent: "space-between",
                      paddingVertical: 11,
                      paddingHorizontal: 14,
                      borderRadius: 10,
                      borderWidth: 1,
                      borderColor: isSel ? "#0284c7" : "#e2e8f0",
                      backgroundColor: isSel ? "#f0f9ff" : "#ffffff",
                    }}
                  >
                    <Text
                      style={{
                        fontSize: 13,
                        fontWeight: isSel ? "800" : "600",
                        color: isSel ? "#0284c7" : "#0f172a",
                      }}
                    >
                      {o.label}
                    </Text>
                    {isSel && <Ionicons name="checkmark-circle" size={18} color="#0284c7" />}
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>
        </TouchableOpacity>
      </Modal>

      {/* Analog Clock Time Picker Modal for Call Update */}
      <Modal
        visible={showCallClockModal}
        transparent
        animationType="fade"
        onRequestClose={() => setShowCallClockModal(false)}
      >
        <View style={styles.calModalOverlay}>
          <View style={[styles.calModalContainer, { maxWidth: 360, width: "92%" }]}>
            <View style={styles.calNavHeader}>
              <Text style={styles.calMonthTitle}>Select Follow-up Time</Text>
              <TouchableOpacity onPress={() => setShowCallClockModal(false)}>
                <Ionicons name="close" size={20} color="#64748b" />
              </TouchableOpacity>
            </View>
            <AnalogClockPicker
              value={logCallbackTime}
              onChange={(t) => setLogCallbackTime(t)}
            />
            <TouchableOpacity
              style={[styles.submitBtn, { marginTop: 10 }]}
              onPress={() => setShowCallClockModal(false)}
            >
              <Text style={styles.submitBtnText}>Confirm Time</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* Sidebar Navigation Drawer */}
      <TelecallerSidebarModal
        visible={sidebarOpen}
        onClose={() => setSidebarOpen(false)}
        activeId={activeTab}
        name={telecallerProfile.name}
        telecallerId={telecallerProfile.telecallerId}
        branch={telecallerProfile.assignedBranch}
        onLogout={performLogout}
        onSelect={(menuId: TelecallerMenuId) => {
          if (menuId === "daily_activities") {
            router.push("/(telecaller)/daily-activities" as any);
          } else if (menuId === "punch") {
            router.push("/(telecaller)/punch" as any);
          } else if (menuId === "working_hours") {
            router.push("/(telecaller)/working-hours" as any);
          } else {
            setActiveTab(menuId);
          }
        }}
      />

      {/* Persistent Bottom Navigation Bar */}
      <TelecallerBottomNav activeTab={activeTab} onTabChange={setActiveTab} />
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: "#f8fafc" },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: "#ffffff",
    borderBottomWidth: 1,
    borderBottomColor: "#e2e8f0",
  },
  avatarBox: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: "#e0f2fe",
    justifyContent: "center",
    alignItems: "center",
  },
  headerName: { fontSize: 14.5, fontWeight: "800", color: "#0f172a" },
  idChip: {
    backgroundColor: "#e0f2fe",
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: 5,
  },
  idChipText: { fontSize: 10, fontWeight: "900", color: "#0284c7", fontFamily: "monospace" },
  headerBranch: { fontSize: 11, color: "#64748b", fontWeight: "600", marginTop: 1 },
  logoutBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: "#fef2f2",
  },
  logoutBtnText: { fontSize: 11.5, fontWeight: "800", color: "#ef4444" },
  navBar: {
    flexDirection: "row",
    backgroundColor: "#ffffff",
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderBottomWidth: 1,
    borderBottomColor: "#e2e8f0",
    gap: 6,
  },
  navItem: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingVertical: 8,
    borderRadius: 10,
    backgroundColor: "#f8fafc",
  },
  navItemActive: {
    backgroundColor: "#e0f2fe",
    borderWidth: 1,
    borderColor: "#bae6fd",
  },
  navText: { fontSize: 12, fontWeight: "700", color: "#64748b" },
  navTextActive: { color: "#0284c7", fontWeight: "800" },
  rosterHeaderCard: {
    backgroundColor: "#ffffff",
    marginHorizontal: 16,
    marginTop: 10,
    marginBottom: 4,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#e2e8f0",
  },
  rosterIconBox: {
    width: 32,
    height: 32,
    borderRadius: 8,
    backgroundColor: "#f0f9ff",
    justifyContent: "center",
    alignItems: "center",
    borderWidth: 1,
    borderColor: "#e0f2fe",
  },
  rosterTitle: {
    fontSize: 13,
    fontWeight: "900",
    color: "#0f172a",
    letterSpacing: -0.2,
  },
  rosterSub: {
    fontSize: 10.5,
    fontWeight: "600",
    color: "#64748b",
    marginTop: 1,
  },
  rosterCountBadge: {
    backgroundColor: "#f0f9ff",
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: "#bae6fd",
  },
  rosterCountText: {
    fontSize: 10.5,
    fontWeight: "900",
    color: "#0284c7",
  },
  filterBar: { paddingHorizontal: 16, paddingVertical: 10 },
  branchFilterChip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 10,
    backgroundColor: "#ffffff",
    borderWidth: 1,
    borderColor: "#e2e8f0",
  },
  branchFilterChipActive: { backgroundColor: "#0284c7", borderColor: "#0284c7" },
  branchFilterText: { fontSize: 11, fontWeight: "700", color: "#64748b" },
  branchFilterTextActive: { color: "#ffffff" },
  periodFilterBar: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 16,
    paddingBottom: 8,
    gap: 8,
  },
  periodChip: {
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 8,
    backgroundColor: "#f1f5f9",
    borderWidth: 1,
    borderColor: "#e2e8f0",
  },
  periodChipActive: {
    backgroundColor: "#0284c7",
    borderColor: "#0284c7",
  },
  periodChipText: {
    fontSize: 11,
    fontWeight: "700",
    color: "#475569",
  },
  periodChipTextActive: {
    color: "#ffffff",
  },
  searchBar: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#ffffff",
    marginHorizontal: 16,
    marginBottom: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#e2e8f0",
  },
  searchField: { flex: 1, fontSize: 12.5, fontWeight: "700", color: "#0f172a" },
  scroll: { flex: 1 },
  content: { padding: 16, gap: 12 },
  card: {
    backgroundColor: "#ffffff",
    borderRadius: 16,
    padding: 14,
    borderWidth: 1,
    borderColor: "#e2e8f0",
  },
  cardTop: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start" },
  patientName: { fontSize: 14.5, fontWeight: "800", color: "#0f172a" },
  regText: { fontSize: 11, color: "#64748b", fontWeight: "600", marginTop: 2 },
  dialBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: "#16a34a",
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
  },
  dialBtnText: { color: "#ffffff", fontSize: 11, fontWeight: "800" },
  infoRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginTop: 10,
  },
  badgeDue: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: "#fef3c7",
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  badgeDueText: { fontSize: 11, fontWeight: "800", color: "#b45309" },
  doctorText: { fontSize: 11.5, color: "#475569", fontWeight: "700" },
  itemNotes: { fontSize: 11.5, color: "#64748b", marginTop: 8, fontStyle: "italic" },
  actionRow: {
    flexDirection: "row",
    gap: 8,
    marginTop: 12,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: "#f1f5f9",
  },
  actionBtnOutline: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
    paddingVertical: 8,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: "#0284c7",
    backgroundColor: "#f0f9ff",
  },
  actionBtnOutlineText: { fontSize: 11.5, fontWeight: "800", color: "#0284c7" },
  actionBtnSolid: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
    paddingVertical: 8,
    borderRadius: 10,
    backgroundColor: "#0284c7",
  },
  actionBtnSolidText: { fontSize: 11.5, fontWeight: "800", color: "#ffffff" },
  formCard: {
    backgroundColor: "#ffffff",
    borderRadius: 18,
    padding: 16,
    borderWidth: 1,
    borderColor: "#e2e8f0",
  },
  formHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingBottom: 12,
    marginBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: "#f1f5f9",
  },
  formIconBox: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: "#e0f2fe",
    justifyContent: "center",
    alignItems: "center",
  },
  formTitle: { fontSize: 15, fontWeight: "800", color: "#0f172a" },
  formSubtitle: { fontSize: 11, color: "#64748b", marginTop: 2 },
  inputLabel: {
    fontSize: 11.5,
    fontWeight: "800",
    color: "#334155",
    marginTop: 10,
    marginBottom: 4,
  },
  textInput: {
    backgroundColor: "#f8fafc",
    borderWidth: 1,
    borderColor: "#cbd5e1",
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
    fontSize: 12.5,
    fontWeight: "700",
    color: "#0f172a",
  },
  pillSelectorWrap: { flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 4 },
  selectorPill: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: "#f1f5f9",
    borderWidth: 1,
    borderColor: "#e2e8f0",
  },
  selectorPillActive: { backgroundColor: "#0284c7", borderColor: "#0284c7" },
  selectorPillText: { fontSize: 11, fontWeight: "700", color: "#475569" },
  selectorPillTextActive: { color: "#ffffff" },
  outcomePill: {
    flex: 1,
    minWidth: "45%",
    paddingVertical: 8,
    paddingHorizontal: 8,
    borderRadius: 10,
    backgroundColor: "#f8fafc",
    borderWidth: 1,
    borderColor: "#e2e8f0",
    alignItems: "center",
  },
  outcomePillText: { fontSize: 11.5, fontWeight: "700", color: "#475569" },
  slotWrap: { flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 4 },
  slotChip: {
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 8,
    backgroundColor: "#f1f5f9",
    borderWidth: 1,
    borderColor: "#e2e8f0",
  },
  slotChipActive: { backgroundColor: "#0284c7", borderColor: "#0284c7" },
  slotChipText: { fontSize: 10.5, fontWeight: "700", color: "#475569" },
  slotChipTextActive: { color: "#ffffff" },
  dropdownTrigger: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: "#f8fafc",
    borderWidth: 1,
    borderColor: "#cbd5e1",
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  dropdownTriggerText: { fontSize: 13, fontWeight: "700", color: "#0f172a" },
  dropdownMenu: {
    marginTop: 6,
    backgroundColor: "#ffffff",
    borderWidth: 1,
    borderColor: "#cbd5e1",
    borderRadius: 10,
    overflow: "hidden",
  },
  dropdownOption: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: "#f1f5f9",
  },
  dropdownOptionActive: { backgroundColor: "#f0f9ff" },
  dropdownOptionText: { fontSize: 12.5, fontWeight: "600", color: "#334155" },
  dropdownOptionTextActive: { fontWeight: "800", color: "#0284c7" },
  modeBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingVertical: 8,
    borderRadius: 10,
    backgroundColor: "#f1f5f9",
    borderWidth: 1,
    borderColor: "#e2e8f0",
  },
  modeBtnActive: { backgroundColor: "#0284c7", borderColor: "#0284c7" },
  modeBtnText: { fontSize: 11.5, fontWeight: "700", color: "#475569" },
  modeBtnTextActive: { color: "#ffffff", fontWeight: "800" },
  submitBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    backgroundColor: "#0284c7",
    paddingVertical: 12,
    borderRadius: 12,
    marginTop: 16,
    shadowColor: "#0284c7",
    shadowOpacity: 0.2,
    shadowRadius: 4,
    elevation: 2,
  },
  submitBtnText: { color: "#ffffff", fontSize: 13, fontWeight: "800" },
  sectionHeaderTitle: {
    fontSize: 13.5,
    fontWeight: "800",
    color: "#0f172a",
    marginTop: 16,
    marginBottom: 4,
  },
  streamCard: {
    backgroundColor: "#ffffff",
    borderRadius: 14,
    padding: 12,
    borderWidth: 1,
    borderColor: "#e2e8f0",
  },
  streamTop: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start" },
  streamPatient: { fontSize: 13.5, fontWeight: "800", color: "#0f172a" },
  streamPhone: { fontSize: 11, color: "#64748b", fontWeight: "600", marginTop: 2 },
  streamOutcomeBadge: {
    backgroundColor: "#f0fdf4",
    borderWidth: 1,
    borderColor: "#bbf7d0",
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 6,
  },
  streamOutcomeText: { fontSize: 10.5, fontWeight: "800", color: "#16a34a" },
  streamNotes: { fontSize: 11.5, color: "#334155", marginVertical: 6, lineHeight: 16 },
  streamTime: { fontSize: 10, color: "#94a3b8", fontWeight: "600" },
  emptyCard: {
    backgroundColor: "#ffffff",
    borderRadius: 16,
    padding: 32,
    alignItems: "center",
    borderWidth: 1,
    borderColor: "#e2e8f0",
    marginTop: 20,
  },
  emptyTitle: { fontSize: 14, fontWeight: "800", color: "#1e293b", marginTop: 12 },
  emptySub: { fontSize: 12, color: "#64748b", textAlign: "center", marginTop: 4 },
  modalOverlay: {
    flex: 1,
    backgroundColor: "rgba(15, 23, 42, 0.5)",
    justifyContent: "center",
    padding: 16,
  },
  modalBox: {
    backgroundColor: "#ffffff",
    borderRadius: 20,
    padding: 18,
    borderWidth: 1,
    borderColor: "#e2e8f0",
  },
  modalHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 10,
    paddingBottom: 8,
    borderBottomWidth: 1,
    borderBottomColor: "#f1f5f9",
  },
  modalTitle: { fontSize: 15, fontWeight: "800", color: "#0f172a" },
  modalPatientBanner: {
    backgroundColor: "#f8fafc",
    padding: 10,
    borderRadius: 10,
    marginBottom: 8,
  },
  modalPatientName: { fontSize: 13, fontWeight: "800", color: "#0f172a" },
  modalPatientSub: { fontSize: 11, color: "#64748b", fontWeight: "600", marginTop: 2 },
  modalActions: {
    flexDirection: "row",
    justifyContent: "flex-end",
    gap: 10,
    marginTop: 16,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: "#f1f5f9",
  },
  cancelBtn: { paddingHorizontal: 16, paddingVertical: 10, borderRadius: 10 },
  cancelBtnText: { fontSize: 12.5, fontWeight: "800", color: "#64748b" },
  saveBtn: {
    backgroundColor: "#0284c7",
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: 10,
  },
  saveBtnText: { fontSize: 12.5, fontWeight: "800", color: "#ffffff" },
  dateSelectorBtn: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#ffffff",
    borderWidth: 1,
    borderColor: "#cbd5e1",
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 11,
    marginBottom: 12,
  },
  dateSelectorBtnText: {
    fontWeight: "800",
    color: "#0f172a",
    fontSize: 13.5,
    flex: 1,
    marginLeft: 8,
  },
  emptyBox: {
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 40,
    paddingHorizontal: 24,
    gap: 8,
  },
  emptyText: {
    fontSize: 12.5,
    color: "#64748b",
    textAlign: "center",
    fontWeight: "600",
  },
  monthFilterRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  monthFilterBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: "#ffffff",
    borderWidth: 1,
    borderColor: "#e2e8f0",
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  monthFilterBtnActive: {
    backgroundColor: "#f0f9ff",
    borderColor: "#bae6fd",
  },
  monthFilterBtnText: {
    flex: 1,
    fontSize: 12,
    fontWeight: "700",
    color: "#334155",
  },
  monthClearBtn: {
    backgroundColor: "#ffffff",
    borderWidth: 1,
    borderColor: "#e2e8f0",
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  monthClearBtnText: {
    fontSize: 12,
    fontWeight: "700",
    color: "#475569",
  },
  paginationBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: "#ffffff",
    borderWidth: 1,
    borderColor: "#e2e8f0",
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginTop: 4,
    marginBottom: 16,
  },
  paginationBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: "#f8fafc",
    borderWidth: 1,
    borderColor: "#e2e8f0",
  },
  paginationBtnDisabled: {
    opacity: 0.5,
  },
  paginationBtnText: {
    fontSize: 12,
    fontWeight: "700",
    color: "#0f172a",
  },
  paginationInfoText: {
    fontSize: 12,
    fontWeight: "700",
    color: "#475569",
  },
  calModalOverlay: {
    flex: 1,
    backgroundColor: "rgba(15, 23, 42, 0.55)",
    justifyContent: "center",
    alignItems: "center",
    padding: 20,
  },
  calModalContainer: {
    width: "100%",
    maxWidth: 350,
    backgroundColor: "#ffffff",
    borderRadius: 20,
    padding: 16,
    shadowColor: "#0f172a",
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.2,
    shadowRadius: 20,
    elevation: 20,
  },
  calNavHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 12,
  },
  calMonthTitle: {
    fontWeight: "800",
    fontSize: 16,
    color: "#0f172a",
  },
  calWeekdaysRow: {
    flexDirection: "row",
    justifyContent: "space-around",
    marginBottom: 8,
  },
  calWeekdayText: {
    fontSize: 12,
    fontWeight: "700",
    color: "#64748b",
    width: 38,
    textAlign: "center",
  },
  calDaysGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
  },
  calDayCell: {
    width: "14.28%",
    height: 38,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 10,
    marginVertical: 2,
  },
  calDayCellSelected: {
    backgroundColor: "#0284c7",
  },
  calDayText: {
    fontSize: 13,
    fontWeight: "600",
    color: "#1e293b",
  },
  calDayTextSelected: {
    color: "#ffffff",
    fontWeight: "800",
  },
  calQuickActionsRow: {
    flexDirection: "row",
    justifyContent: "flex-end",
    gap: 8,
    marginTop: 14,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: "#f1f5f9",
  },
  calQuickBtn: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: "#e0f2fe",
  },
  calQuickBtnText: {
    fontSize: 11.5,
    fontWeight: "800",
    color: "#0284c7",
  },
  // Reception-style Follow-Up Card Styles
  followUpCard: {
    backgroundColor: "#ffffff",
    borderRadius: 10,
    borderWidth: 1,
    borderColor: "#e2e8f0",
    padding: 9,
    shadowColor: "#000",
    shadowOpacity: 0.02,
    shadowRadius: 4,
    elevation: 1,
  },
  cardHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  fuPatientName: {
    fontSize: 13,
    fontWeight: "800",
    color: "#0f172a",
    maxWidth: 160,
  },
  mrnBadge: {
    backgroundColor: "#f1f5f9",
    paddingHorizontal: 5,
    paddingVertical: 1,
    borderRadius: 4,
  },
  mrnBadgeText: {
    fontSize: 9.5,
    fontWeight: "800",
    color: "#475569",
  },
  phoneText: {
    fontSize: 10.5,
    color: "#64748b",
    fontWeight: "600",
    marginTop: 2,
  },
  statusBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 3,
    paddingHorizontal: 6,
    paddingVertical: 2.5,
    borderRadius: 6,
  },
  statusToday: {
    backgroundColor: "#fef3c7",
    borderWidth: 1,
    borderColor: "#fde68a",
  },
  statusTomorrow: {
    backgroundColor: "#ecfdf5",
    borderWidth: 1,
    borderColor: "#a7f3d0",
  },
  statusOverdue: {
    backgroundColor: "#ffe4e6",
    borderWidth: 1,
    borderColor: "#fecdd3",
  },
  statusUpcoming: {
    backgroundColor: "#f0f9ff",
    borderWidth: 1,
    borderColor: "#bae6fd",
  },
  statusText: {
    fontSize: 9.5,
    fontWeight: "800",
  },
  statusTextToday: {
    color: "#b45309",
  },
  statusTextTomorrow: {
    color: "#047857",
  },
  statusTextOverdue: {
    color: "#e11d48",
  },
  statusTextUpcoming: {
    color: "#0369a1",
  },
  cardMetaRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: "#f8fafc",
    paddingHorizontal: 7,
    paddingVertical: 4,
    borderRadius: 6,
    marginTop: 6,
  },
  metaDoctorText: {
    fontSize: 10.5,
    fontWeight: "700",
    color: "#1e293b",
  },
  intervalChipSmall: {
    backgroundColor: "#e0f2fe",
    paddingHorizontal: 5,
    paddingVertical: 1,
    borderRadius: 4,
    marginHorizontal: 4,
  },
  intervalChipSmallText: {
    fontSize: 9.5,
    fontWeight: "800",
    color: "#0284c7",
  },
  metaBranchText: {
    fontSize: 10,
    fontWeight: "600",
    color: "#64748b",
  },
  cardActionsRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    marginTop: 7,
    paddingTop: 6,
    borderTopWidth: 1,
    borderTopColor: "#f1f5f9",
  },
  rescheduleBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: "#2563eb",
    paddingHorizontal: 9,
    paddingVertical: 4.5,
    borderRadius: 6,
  },
  rescheduleBtnText: {
    color: "#ffffff",
    fontSize: 10.5,
    fontWeight: "800",
  },
  bookAppointmentBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: "#0284c7",
    paddingHorizontal: 9,
    paddingVertical: 4.5,
    borderRadius: 6,
  },
  bookAppointmentBtnText: {
    color: "#ffffff",
    fontSize: 10.5,
    fontWeight: "800",
  },
  callIconBtn: {
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: "#f0f9ff",
    borderWidth: 1,
    borderColor: "#bae6fd",
    alignItems: "center",
    justifyContent: "center",
    marginLeft: "auto",
  },
  whatsAppIconBtn: {
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: "#f0fdf4",
    borderWidth: 1,
    borderColor: "#bbf7d0",
    alignItems: "center",
    justifyContent: "center",
  },
});
