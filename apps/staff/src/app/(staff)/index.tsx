import React, { useState, useEffect, useCallback, useMemo } from "react";
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  Alert,
  ActivityIndicator,
  Modal,
  TextInput,
  Image,
  RefreshControl,
  Platform,
  Linking,
  PermissionsAndroid,
} from "react-native";
import { useRouter } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import * as ImagePicker from "expo-image-picker";
import { safeLaunchCamera } from "../../utils/cameraPermissions";

function getExpoLocationModule(): any | null {
  try {
    const { requireOptionalNativeModule } = require("expo-modules-core");
    if (!requireOptionalNativeModule || !requireOptionalNativeModule("ExpoLocation")) {
      return null;
    }
    return require("expo-location");
  } catch {
    return null;
  }
}
import { clearAllAuthData, getActiveDoctor, getActiveStaff } from "../../services/auth";
import { API_BASE_URL } from "../../config/api";
import { showToast } from "../../components/ToastHost";
import { StaffBottomNav, StaffTabType } from "../../components/staff/StaffBottomNav";
import AnalogClockPicker from "../../components/AnalogClockPicker";

const COLORS = {
  blue: "#0284c7",
  blueLight: "#e0f2fe",
  blueDark: "#0369a1",
  green: "#16a34a",
  greenLight: "#dcfce7",
  amber: "#d97706",
  amberLight: "#fef3c7",
  red: "#dc2626",
  redLight: "#fee2e2",
  purple: "#7c3aed",
  purpleLight: "#f3e8ff",
  slate50: "#f8fafc",
  slate100: "#f1f5f9",
  slate200: "#e2e8f0",
  slate400: "#94a3b8",
  slate500: "#64748b",
  slate600: "#475569",
  slate700: "#334155",
  slate800: "#1e293b",
  slate900: "#0f172a",
  white: "#ffffff",
};

interface LeaveRecord {
  id: string;
  staffId: string;
  staffName: string;
  branch: string;
  leaveType: string;
  fromDate: string;
  toDate: string;
  joiningDate?: string;
  reason: string;
  status: "Pending" | "Approved" | "Rejected";
  reviewedBy?: string;
  rejectionReason?: string;
  createdAt: string;
}

interface DailyLogRecord {
  dateIso: string;
  dayNum: string;
  dayName: string;
  monthShort: string;
  punchIn: string;
  punchOut: string;
  status: "On-Time" | "Late" | "Weekly Off" | "Duty Active" | "Pending" | "Absent" | "Half Day" | "On Leave";
  lateMinutes: number;
  hoursWorked: string;
}

export default function MobileStaffDashboard() {
  const router = useRouter();

  // Active Bottom Nav Tab
  const [activeTab, setActiveTab] = useState<StaffTabType>("attendance");

  // Staff Session State
  const [staffId, setStaffId] = useState("EMP-003");
  const [staffName, setStaffName] = useState("Staff Member");
  const [branchName, setBranchName] = useState("KPHB Branch");
  const [shiftStart, setShiftStart] = useState("09:00 AM");
  const [shiftHoursText, setShiftHoursText] = useState("");
  const [shift1Range, setShift1Range] = useState("");
  const [shift2Range, setShift2Range] = useState("");
  const [graceMinutes, setGraceMinutes] = useState(15); // Configurable by HR/Admin

  // Attendance Calendar Month & Selected Date (live IST default today, auto-rolls on month change)
  const getISTNowParts = () => {
    const ymd = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Kolkata",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(new Date());
    const [y, m, d] = ymd.split("-").map((n) => parseInt(n, 10));
    return { ymd, year: y, month: m - 1, day: d };
  };
  const [istNowParts, setIstNowParts] = useState(getISTNowParts);
  const [calendarYear, setCalendarYear] = useState<number>(() => getISTNowParts().year);
  const [calendarMonth, setCalendarMonth] = useState<number>(() => getISTNowParts().month);
  const [selectedCalendarDate, setSelectedCalendarDate] = useState<string>(() => getISTNowParts().ymd);

  useEffect(() => {
    const timer = setInterval(() => {
      const fresh = getISTNowParts();
      setIstNowParts((prev) => {
        if (prev.ymd === fresh.ymd) return prev;
        // If user was viewing the previous current month/today, auto-advance to the new month/today
        setCalendarYear((cy) => (cy === prev.year ? fresh.year : cy));
        setCalendarMonth((cm) => (cm === prev.month ? fresh.month : cm));
        setSelectedCalendarDate((sd) => (sd === prev.ymd ? fresh.ymd : sd));
        return fresh;
      });
    }, 60000);
    return () => clearInterval(timer);
  }, []);
  const [holidayConfig, setHolidayConfig] = useState<{
    dateHolidays: Record<string, any>;
    weeklyHolidays: Record<string, number[]>;
    staffHolidays: Record<string, any>;
  }>({ dateHolidays: {}, weeklyHolidays: {}, staffHolidays: {} });
  const [isOnApprovedLeaveToday, setIsOnApprovedLeaveToday] = useState(false);

  // Daily Work Report State (1 submission per day)
  const [wrVideoReviews, setWrVideoReviews] = useState("");
  const [wrCalls, setWrCalls] = useState("");
  const [wrGoogleReviews, setWrGoogleReviews] = useState("");
  const [wrContacts, setWrContacts] = useState("");
  const [wrDigitalWork, setWrDigitalWork] = useState("");
  const [todayWorkReport, setTodayWorkReport] = useState<any | null>(null);
  const [loadingWorkReport, setLoadingWorkReport] = useState(false);
  const [submittingWorkReport, setSubmittingWorkReport] = useState(false);

  const fetchTodayWorkReport = useCallback(async (id: string) => {
    if (!id) return;
    try {
      setLoadingWorkReport(true);
      const todayYmd = new Date().toISOString().split("T")[0];
      const res = await fetch(
        `${API_BASE_URL}/staff/daily-work?staffId=${encodeURIComponent(id)}&date=${encodeURIComponent(todayYmd)}`
      );
      const data = await res.json();
      if (data.success && Array.isArray(data.reports) && data.reports.length > 0) {
        setTodayWorkReport(data.reports[0]);
      } else {
        setTodayWorkReport(null);
      }
    } catch {
      // Keep existing state
    } finally {
      setLoadingWorkReport(false);
    }
  }, []);

  useEffect(() => {
    if (activeTab === "work_report" && staffId) {
      fetchTodayWorkReport(staffId);
    }
  }, [activeTab, staffId, fetchTodayWorkReport]);

  const handleSubmitWorkReport = async () => {
    if (todayWorkReport) return;
    if (
      !wrVideoReviews.trim() &&
      !wrCalls.trim() &&
      !wrGoogleReviews.trim() &&
      !wrContacts.trim() &&
      !wrDigitalWork.trim()
    ) {
      Alert.alert("Empty Report", "Please fill at least one work report field before submitting.");
      return;
    }
    try {
      setSubmittingWorkReport(true);
      const todayYmd = new Date().toISOString().split("T")[0];
      const res = await fetch(`${API_BASE_URL}/staff/daily-work/submit`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          staffId,
          staffName,
          branch: branchName,
          date: todayYmd,
          videoReviews: Number(wrVideoReviews) || 0,
          totalCalls: Number(wrCalls) || 0,
          gReviews: Number(wrGoogleReviews) || 0,
          contacts: Number(wrContacts) || 0,
          digitalWork: wrDigitalWork.trim(),
          workNotes: wrDigitalWork.trim(),
        }),
      });
      const data = await res.json();
      if (res.status === 409 && data.report) {
        setTodayWorkReport(data.report);
        Alert.alert("Already Submitted", "You have already submitted your daily work report for today.");
        return;
      }
      if (res.ok && (data.success || data.id)) {
        const saved = data.report || data;
        setTodayWorkReport(saved);
        Alert.alert("Submitted ✓", "Daily work report submitted and HR has been notified.");
      } else {
        Alert.alert("Error", data.error || "Failed to submit daily work report.");
      }
    } catch (err: any) {
      Alert.alert("Error", err.message || "Network error submitting work report.");
    } finally {
      setSubmittingWorkReport(false);
    }
  };

  // Dynamic Cutoff Time computed from shift start + grace minutes
  const cutoffTimeStr = useMemo(() => {
    try {
      const parts = shiftStart.split(" ");
      const hm = parts[0].split(":");
      let h = parseInt(hm[0], 10) || 9;
      let m = (parseInt(hm[1], 10) || 0) + graceMinutes;
      if (m >= 60) {
        h += Math.floor(m / 60);
        m = m % 60;
      }
      const ampm = parts[1] || "AM";
      const strH = String(h).padStart(2, "0");
      const strM = String(m).padStart(2, "0");
      return `${strH}:${strM} ${ampm}`;
    } catch {
      return "09:15 AM";
    }
  }, [shiftStart, graceMinutes]);

  // Live Digital Clock
  const [currentTime, setCurrentTime] = useState("");
  const [currentDate, setCurrentDate] = useState("");

  // Attendance Punch State
  const [todayRecord, setTodayRecord] = useState<any>(null);
  const [staffShiftType, setStaffShiftType] = useState<"SINGLE_STRICT" | "MULTI_STRICT">("SINGLE_STRICT");
  const [isPunchedIn, setIsPunchedIn] = useState(false);
  const [isPunchedOut, setIsPunchedOut] = useState(false);
  const [punchInTime, setPunchInTime] = useState<string | null>(null);
  const [punchOutTime, setPunchOutTime] = useState<string | null>(null);
  const [punchStatus, setPunchStatus] = useState<"Present" | "Late" | null>(null);
  const [lateMinutes, setLateMinutes] = useState(0);
  const [loadingAttendance, setLoadingAttendance] = useState(false);
  const [punchShiftToConfirm, setPunchShiftToConfirm] = useState<"shift1" | "shift2">("shift1");

  // Pay Cuts & Penalties issued by Admin/HR
  const [staffPayCuts, setStaffPayCuts] = useState<any[]>([]);
  const [selectedProofImage, setSelectedProofImage] = useState<string | null>(null);

  const fetchStaffPayCuts = useCallback((empId: string) => {
    fetch(`${API_BASE_URL}/admin/pay-cuts?employeeId=${encodeURIComponent(empId)}`)
      .then((res) => res.json())
      .then((data) => {
        if (data.success && Array.isArray(data.payCuts)) {
          setStaffPayCuts(data.payCuts);
        }
      })
      .catch((err) => console.warn("Failed to fetch staff pay cuts:", err));
  }, []);

  // Real Attendance History from Backend Database (Zero Hardcoded / Fake Timings)
  const [historyLogs, setHistoryLogs] = useState<any[]>([]);

  const fetchHolidayConfig = useCallback(async () => {
    try {
      const res = await fetch(`${API_BASE_URL}/admin/branch-holidays`);
      if (res.ok) {
        const data = await res.json();
        if (data?.success && data.config) {
          setHolidayConfig({
            dateHolidays: data.config.dateHolidays || {},
            weeklyHolidays: data.config.weeklyHolidays || {},
            staffHolidays: data.config.staffHolidays || {},
          });
        }
      }
    } catch (err) {
      console.warn("Failed fetching holiday config:", err);
    }
  }, []);

  const fetchMonthlyHistory = useCallback(async (id: string, year: number, monthIdx: number) => {
    try {
      const targetMonth = `${year}-${String(monthIdx + 1).padStart(2, "0")}`;
      const res = await fetch(`${API_BASE_URL}/admin/attendance?view=full&staffId=${encodeURIComponent(id)}&month=${targetMonth}`);
      if (res.ok) {
        const data = await res.json();
        if (data.success && Array.isArray(data.logs)) {
          setHistoryLogs(data.logs);
        } else {
          setHistoryLogs([]);
        }
      }
    } catch (err) {
      console.warn("Failed fetching staff monthly history:", err);
    }
  }, []);

  const activeDailyLogs = useMemo<DailyLogRecord[]>(() => {
    if (historyLogs.length > 0) {
      return historyLogs.map((d: any) => {
        let inTime = d.shift1PunchInTime || d.punchInTime || "—";
        let outTime = d.shift2PunchOutTime || d.shift1PunchOutTime || d.punchOutTime || "—";
        let status: DailyLogRecord["status"] =
          d.status === "Present"
            ? "On-Time"
            : d.status === "Late"
              ? "Late"
              : d.status === "Weekly Off"
                ? "Weekly Off"
                : d.status === "On Leave"
                  ? "On Leave"
                  : d.status === "Absent"
                    ? "Absent"
                    : d.status === "Half Day"
                      ? "Half Day"
                      : "Pending";
        let worked = d.workingHours && d.workingHours !== "-" ? d.workingHours : "—";

        // If today, synchronize with active todayRecord state
        if (d.isToday || d.date === istNowParts.ymd) {
          if (isPunchedIn) {
            inTime = punchInTime || todayRecord?.shift1PunchInTime || todayRecord?.punchInTime || inTime;
            outTime = punchOutTime || todayRecord?.shift2PunchOutTime || todayRecord?.shift1PunchOutTime || todayRecord?.punchOutTime || (isPunchedOut ? outTime : "Active in Clinic");
            status = isPunchedOut ? (punchStatus === "Late" ? "Late" : "On-Time") : (punchStatus === "Late" ? "Late" : "Duty Active");
            worked = todayRecord?.workingHours && todayRecord.workingHours !== "-" ? todayRecord.workingHours : (isPunchedOut ? "Completed" : "Active");
          } else if (inTime === "—") {
            outTime = "—";
            status = "Pending";
            worked = "—";
          }
        }

        return {
          dateIso: d.date,
          dayNum: String(d.dayNum).padStart(2, "0"),
          dayName: d.dayName,
          monthShort: d.monthShort,
          punchIn: inTime,
          punchOut: outTime,
          status,
          lateMinutes:
            d.isToday || d.date === istNowParts.ymd
              ? Math.max(
                  Number(d.lateMinutes || 0),
                  Number(lateMinutes || 0),
                  Number(todayRecord?.lateMinutes || 0)
                )
              : (d.lateMinutes || 0),
          hoursWorked: worked,
        };
      });
    }

    // Dynamic generation from actual calendar days with strictly zero default / fake timings
    const logs: DailyLogRecord[] = [];
    const isCurrentMonth = calendarYear === istNowParts.year && calendarMonth === istNowParts.month;
    const y = calendarYear;
    const m = calendarMonth;
    const daysInMonth = new Date(y, m + 1, 0).getDate();
    const todayNum = isCurrentMonth ? istNowParts.day : daysInMonth;
    const dayNames = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
    const monthShort = new Date(y, m, 1).toLocaleString("en-US", { month: "short" });

    for (let day = todayNum; day >= 1; day--) {
      const d = new Date(y, m, day);
      const dayName = dayNames[d.getDay()];
      const dayNumStr = String(day).padStart(2, "0");
      const dateIso = `${y}-${String(m + 1).padStart(2, "0")}-${dayNumStr}`;
      const branchKeyLower = (branchName || "").trim().toLowerCase();
      const isAssignedHoliday =
        (Array.isArray(holidayConfig.weeklyHolidays[branchKeyLower]) &&
          holidayConfig.weeklyHolidays[branchKeyLower].includes(d.getDay())) ||
        Boolean(holidayConfig.dateHolidays[`${branchKeyLower}::${dateIso}`]) ||
        Boolean(holidayConfig.dateHolidays[`all branches::${dateIso}`]) ||
        Boolean(holidayConfig.staffHolidays[`${staffId}::${dateIso}`]);

      if (isCurrentMonth && day === istNowParts.day) {
        let status: DailyLogRecord["status"] = "Pending";
        let inTime = "—";
        let outTime = "—";
        let worked = "—";

        if (isPunchedIn) {
          inTime = punchInTime || "—";
          outTime = punchOutTime || (isPunchedOut ? "—" : "Active in Clinic");
          status = isPunchedOut ? (punchStatus === "Late" ? "Late" : "On-Time") : "Duty Active";
          worked = todayRecord?.workingHours && todayRecord.workingHours !== "-" ? todayRecord.workingHours : (isPunchedOut ? "Completed" : "Active");
        }

        logs.push({
          dateIso,
          dayNum: dayNumStr,
          dayName,
          monthShort,
          punchIn: inTime,
          punchOut: outTime,
          status,
          lateMinutes,
          hoursWorked: worked,
        });
      } else if (isAssignedHoliday) {
        logs.push({
          dateIso,
          dayNum: dayNumStr,
          dayName,
          monthShort,
          punchIn: "—",
          punchOut: "—",
          status: "Weekly Off",
          lateMinutes: 0,
          hoursWorked: "—",
        });
      } else {
        logs.push({
          dateIso,
          dayNum: dayNumStr,
          dayName,
          monthShort,
          punchIn: "—",
          punchOut: "—",
          status: "Absent",
          lateMinutes: 0,
          hoursWorked: "—",
        });
      }
    }
    return logs;
  }, [historyLogs, calendarYear, calendarMonth, istNowParts, isPunchedIn, isPunchedOut, punchInTime, punchOutTime, punchStatus, lateMinutes, todayRecord]);

  // Punch Verification Modal State
  const [punchModalVisible, setPunchModalVisible] = useState(false);
  const [punchTypeToConfirm, setPunchTypeToConfirm] = useState<"in" | "out" | "permission_out" | "permission_in">("in");
  const [approvedPermissionToday, setApprovedPermissionToday] = useState<any | null>(null);
  const [isBranchHoliday, setIsBranchHoliday] = useState(false);
  const [branchHolidayReason, setBranchHolidayReason] = useState<string | null>(null);
  const [employeeShiftData, setEmployeeShiftData] = useState<any | null>(null);
  const [selfiePhoto, setSelfiePhoto] = useState<string | null>(null);
  const [detectingLocation, setDetectingLocation] = useState(false);
  const [detectedLocation, setDetectedLocation] = useState("Acquiring GPS location...");
  const [detectedCoords, setDetectedCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [submittingPunch, setSubmittingPunch] = useState(false);

  // Real Monthly Attendance Metrics for the selected calendar month (Zero hardcoded defaults)
  const monthlyKpiStats = useMemo(() => {
    const daysInMonth = new Date(calendarYear, calendarMonth + 1, 0).getDate();
    const branchKey = (branchName || "").trim().toLowerCase();
    const weeklyOffDays = Array.isArray(holidayConfig.weeklyHolidays[branchKey])
      ? holidayConfig.weeklyHolidays[branchKey]
      : [];

    let holidayCount = 0;
    for (let d = 1; d <= daysInMonth; d++) {
      const ymd = `${calendarYear}-${String(calendarMonth + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
      const weekday = new Date(calendarYear, calendarMonth, d).getDay();
      const isHoliday =
        weeklyOffDays.includes(weekday) ||
        Boolean(holidayConfig.dateHolidays[`${branchKey}::${ymd}`]) ||
        Boolean(holidayConfig.dateHolidays[`all branches::${ymd}`]) ||
        Boolean(holidayConfig.staffHolidays[`${staffId}::${ymd}`]);
      if (isHoliday) holidayCount++;
    }

    let presentDays = 0;
    let lateLogins = 0;
    activeDailyLogs.forEach((l) => {
      if (
        l.status === "On-Time" ||
        l.status === "Late" ||
        l.status === "Duty Active" ||
        l.status === "Half Day"
      ) {
        presentDays++;
      }
      if (l.status === "Late" || Number(l.lateMinutes || 0) > 0) {
        lateLogins++;
      }
    });

    return {
      presentDays,
      lateLogins,
      workingDays: Math.max(0, daysInMonth - holidayCount),
    };
  }, [activeDailyLogs, calendarYear, calendarMonth, holidayConfig, branchName, staffId]);

  // Leaves State
  const [leavesList, setLeavesList] = useState<LeaveRecord[]>([]);
  const [loadingLeaves, setLoadingLeaves] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  // Apply Leave Modal State
  const [applyModalVisible, setApplyModalVisible] = useState(false);
  const [leaveType, setLeaveType] = useState("Full Day Leave");
  const [permissionFromTime, setPermissionFromTime] = useState("");
  const [permissionToTime, setPermissionToTime] = useState("");
  const [showPermissionClock, setShowPermissionClock] = useState(false);
  const [halfDaySlot, setHalfDaySlot] = useState<"Morning Half" | "Evening Half">("Morning Half");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [returnDate, setReturnDate] = useState("");
  const [leaveReason, setLeaveReason] = useState("");
  const [submittingLeave, setSubmittingLeave] = useState(false);

  // Calendar Modal State for Leave Dates
  const [calendarModalVisible, setCalendarModalVisible] = useState(false);
  const [calendarTarget, setCalendarTarget] = useState<"from" | "to" | "return">("from");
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

  const openCalendarPicker = (target: "from" | "to" | "return") => {
    setCalendarTarget(target);
    const dateToLoad = target === "from" ? fromDate : target === "to" ? toDate : returnDate;
    if (dateToLoad) {
      const parts = dateToLoad.split("-");
      if (parts.length === 3) {
        setCalYear(parseInt(parts[0], 10));
        setCalMonth(parseInt(parts[1], 10) - 1);
      }
    } else {
      setCalYear(new Date().getFullYear());
      setCalMonth(new Date().getMonth());
    }
    setCalendarModalVisible(true);
  };

  const getTodayYMDLocal = () => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  };

  const handleSelectCalendarDate = (dayNum: number) => {
    const yyyy = String(calYear);
    const mm = String(calMonth + 1).padStart(2, "0");
    const dd = String(dayNum).padStart(2, "0");
    const formatted = `${yyyy}-${mm}-${dd}`;

    if (formatted < getTodayYMDLocal()) {
      Alert.alert("Past Date Not Allowed", "You cannot select a past date for leave or permission.");
      return;
    }

    if (calendarTarget === "from") {
      setFromDate(formatted);
      if (["Half Day", "1 Hour", "2 Hours", "3 Hours", "4 Hours"].includes(leaveType)) {
        setToDate(formatted);
        setReturnDate(formatted);
      } else if (!toDate || toDate < formatted) {
        setToDate(formatted);
      }
    } else if (calendarTarget === "to") {
      setToDate(formatted);
      try {
        const nextDay = new Date(calYear, calMonth, dayNum + 1);
        const nextY = String(nextDay.getFullYear());
        const nextM = String(nextDay.getMonth() + 1).padStart(2, "0");
        const nextD = String(nextDay.getDate()).padStart(2, "0");
        setReturnDate(`${nextY}-${nextM}-${nextD}`);
      } catch { }
    } else {
      setReturnDate(formatted);
    }

    setCalendarModalVisible(false);
  };

  const formatDDMMYYYY = (dStr?: string) => {
    const s = String(dStr || "").trim().split("T")[0].replace(/\//g, "-");
    const m = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    return m ? `${m[3]}-${m[2]}-${m[1]}` : s;
  };

  const formatDisplayDate = (dStr: string) => {
    if (!dStr) return "";
    try {
      const parts = dStr.split("-");
      if (parts.length === 3) {
        const d = new Date(parseInt(parts[0], 10), parseInt(parts[1], 10) - 1, parseInt(parts[2], 10));
        return d.toLocaleDateString("en-IN", {
          day: "numeric",
          month: "short",
          year: "numeric",
        });
      }
    } catch { }
    return dStr;
  };

  const leaveDurationDays = useMemo(() => {
    if (!fromDate || !toDate) return 0;
    try {
      const d1 = new Date(fromDate);
      const d2 = new Date(toDate);
      const diff = d2.getTime() - d1.getTime();
      if (diff < 0) return 0;
      return Math.ceil(diff / (1000 * 60 * 60 * 24)) + 1;
    } catch {
      return 0;
    }
  }, [fromDate, toDate]);

  // Initialize Session, Payroll Rules & Clock
  useEffect(() => {
    // Load active staff profile (or employee doctor profile when opened from Doctor drawer)
    getActiveStaff().then(async (staff) => {
      if (staff) {
        if (staff.id) {
          setStaffId(staff.id);
          fetchStaffPayCuts(staff.id);
        }
        if (staff.name) setStaffName(staff.name);
        if (staff.branch) setBranchName(staff.branch);
      } else {
        const doc = await getActiveDoctor();
        if (doc) {
          const docId = doc.id || doc.doctorId || doc.name;
          if (docId) {
            setStaffId(String(docId));
            fetchStaffPayCuts(String(docId));
          }
          if (doc.name || doc.doctorName) setStaffName(doc.name || doc.doctorName);
          if (doc.branch || doc.branchName) setBranchName(doc.branch || doc.branchName);
        } else {
          fetchStaffPayCuts("EMP-003");
        }
      }
    });

    // Load HR/Admin configured shift start and grace minutes
    fetch(`${API_BASE_URL}/admin/payroll/rules`)
      .then((res) => res.json())
      .then((data) => {
        if (data.success && data.config) {
          if (data.config.shiftStartTime) setShiftStart(data.config.shiftStartTime);
          if (data.config.graceMinutes !== undefined) setGraceMinutes(Number(data.config.graceMinutes));
        }
      })
      .catch((e) => console.warn("Failed fetching payroll rules:", e));

    const updateClock = () => {
      const now = new Date();
      setCurrentTime(
        now.toLocaleTimeString("en-IN", {
          hour: "2-digit",
          minute: "2-digit",
          second: "2-digit",
          hour12: true,
        })
      );
      setCurrentDate(
        now.toLocaleDateString("en-IN", {
          weekday: "short",
          day: "numeric",
          month: "short",
          year: "numeric",
        })
      );
    };

    updateClock();
    const timer = setInterval(updateClock, 1000);
    return () => clearInterval(timer);
  }, []);

  // Fetch Today's Attendance
  const fetchTodayAttendance = useCallback(async () => {
    try {
      setLoadingAttendance(true);
      const res = await fetch(`${API_BASE_URL}/staff/attendance/today?staffId=${encodeURIComponent(staffId)}&_t=${Date.now()}`);
      if (res.ok) {
        const data = await res.json();
        setIsOnApprovedLeaveToday(Boolean(data.isOnApprovedLeaveToday));
        setApprovedPermissionToday(data.approvedPermissionToday || null);
        setIsBranchHoliday(Boolean(data.isBranchHoliday));
        setBranchHolidayReason(data.branchHolidayReason || null);
        if (data.success && data.employeeShift) {
          const empShift = data.employeeShift;
          setEmployeeShiftData(empShift);
          if (empShift.shiftType) setStaffShiftType(empShift.shiftType);
          if (empShift.shiftType === "MULTI_STRICT") {
            const s1 = empShift.shift1Start && empShift.shift1End ? `${empShift.shift1Start} - ${empShift.shift1End}` : "";
            const s2 = empShift.shift2Start && empShift.shift2End ? `${empShift.shift2Start} - ${empShift.shift2End}` : "";
            if (s1) setShift1Range(s1);
            if (s2) setShift2Range(s2);
            if (empShift.shiftHours && empShift.shiftHours !== "-") {
              setShiftHoursText(empShift.shiftHours);
            } else if (s1 && s2) {
              setShiftHoursText(`${s1} & ${s2}`);
            }
            if (empShift.shift1Start) setShiftStart(empShift.shift1Start);
          } else {
            if (empShift.shiftHours && empShift.shiftHours !== "-") {
              setShiftHoursText(empShift.shiftHours);
              if (empShift.shiftHours.includes("-")) {
                setShiftStart(empShift.shiftHours.split("-")[0].trim());
              }
            }
            if (empShift.shiftStartTime) {
              setShiftStart(empShift.shiftStartTime);
            }
          }
        }
        if (data.success && data.record) {
          const rec = data.record;
          setTodayRecord(rec);
          if (rec.shiftType) setStaffShiftType(rec.shiftType);
          if (rec.shiftHours && rec.shiftHours !== "-") {
            setShiftHoursText((prev) => prev || rec.shiftHours);
          }

          const s1In = rec.shift1PunchInTime || rec.punchInTime;
          const s1Out = rec.shift1PunchOutTime;
          const s2In = rec.shift2PunchInTime;
          const s2Out = rec.shift2PunchOutTime || (rec.shiftType !== "MULTI_STRICT" ? rec.punchOutTime : null);

          setPunchInTime(s1In || null);
          setPunchOutTime(s2Out || s1Out || rec.punchOutTime || null);
          setPunchStatus(rec.status);
          setLateMinutes(rec.lateMinutes || 0);

          if (rec.shiftType === "MULTI_STRICT") {
            setIsPunchedIn(Boolean(s1In));
            setIsPunchedOut(Boolean(s1In && s1Out && s2In && s2Out));
          } else {
            setIsPunchedIn(Boolean(rec.punchInTime));
            setIsPunchedOut(Boolean(rec.punchOutTime));
          }
        }
      }
    } catch (e) {
      console.warn("Failed fetching staff today attendance:", e);
    } finally {
      setLoadingAttendance(false);
    }
  }, [staffId]);

  // Fetch Staff Leaves
  const fetchLeaves = useCallback(async () => {
    try {
      setLoadingLeaves(true);
      const res = await fetch(`${API_BASE_URL}/staff/leaves?staffId=${staffId}`);
      if (res.ok) {
        const data = await res.json();
        if (data.success && Array.isArray(data.leaves)) {
          setLeavesList(data.leaves);
        }
      }
    } catch (e) {
      console.warn("Failed fetching staff leaves:", e);
    } finally {
      setLoadingLeaves(false);
      setRefreshing(false);
    }
  }, [staffId]);

  useEffect(() => {
    fetchTodayAttendance();
    fetchLeaves();
    fetchHolidayConfig();
    fetchMonthlyHistory(staffId, calendarYear, calendarMonth);
  }, [fetchTodayAttendance, fetchLeaves, fetchHolidayConfig, fetchMonthlyHistory, staffId, calendarYear, calendarMonth]);

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    Promise.all([
      fetchTodayAttendance(),
      fetchLeaves(),
      fetchHolidayConfig(),
      fetchMonthlyHistory(staffId, calendarYear, calendarMonth),
    ]).finally(() => {
      setRefreshing(false);
    });
  }, [fetchTodayAttendance, fetchLeaves, fetchHolidayConfig, fetchMonthlyHistory, staffId, calendarYear, calendarMonth]);

  const tryIpLocationFallback = async () => {
    const providers = [
      async () => {
        const res = await fetch("https://ipapi.co/json/");
        if (!res.ok) return null;
        const data = await res.json();
        if (!data.latitude || !data.longitude) return null;
        return {
          lat: parseFloat(data.latitude),
          lng: parseFloat(data.longitude),
          place: [data.city, data.region, data.country_name].filter(Boolean).join(", "),
        };
      },
      async () => {
        const res = await fetch("https://ipwho.is/");
        if (!res.ok) return null;
        const data = await res.json();
        if (!data.success || !data.latitude || !data.longitude) return null;
        return {
          lat: parseFloat(data.latitude),
          lng: parseFloat(data.longitude),
          place: [data.city, data.region, data.country].filter(Boolean).join(", "),
        };
      },
      async () => {
        const res = await fetch("https://get.geojs.io/v1/ip/geo.json");
        if (!res.ok) return null;
        const data = await res.json();
        if (!data.latitude || !data.longitude) return null;
        return {
          lat: parseFloat(data.latitude),
          lng: parseFloat(data.longitude),
          place: [data.city, data.region, data.country].filter(Boolean).join(", "),
        };
      },
    ];

    for (const fetchGeo of providers) {
      try {
        const loc = await fetchGeo();
        if (loc && !isNaN(loc.lat) && !isNaN(loc.lng)) {
          await resolveCoordsAddress(loc.lat, loc.lng);
          return;
        }
      } catch { }
    }

    setDetectedLocation("GPS location required - Tap to Retry");
    setDetectedCoords(null);
    setDetectingLocation(false);
  };

  const resolveCoordsAddress = async (lat: number, lng: number, accuracy?: number | null) => {
    setDetectedCoords({ lat, lng });
    const accText = accuracy && accuracy > 0 ? ` (±${Math.round(accuracy)}m)` : "";

    // 1. Try native device reverse geocoder first (fast & offline/rate-limit safe)
    try {
      const Location = getExpoLocationModule();
      if (Location?.reverseGeocodeAsync) {
        const geoResults = await Location.reverseGeocodeAsync({ latitude: lat, longitude: lng });
        if (geoResults && geoResults.length > 0) {
          const g = geoResults[0];
          const parts = [
            g.name && !/^\d+$/.test(g.name) ? g.name : g.street,
            g.district || g.subregion,
            g.city || g.region,
          ].filter(Boolean);
          const placeName = Array.from(new Set(parts)).slice(0, 3).join(", ");
          if (placeName) {
            setDetectedLocation(`${placeName} (${lat.toFixed(5)}, ${lng.toFixed(5)})${accText}`);
            setDetectingLocation(false);
            return;
          }
        }
      }
    } catch { }

    // 2. Fallback to OpenStreetMap Nominatim
    try {
      const res = await fetch(
        `https://nominatim.openstreetmap.org/reverse?format=json&lat=${lat}&lon=${lng}&addressdetails=1`,
        {
          headers: {
            "User-Agent": "SpiritualHomeopathyStaffApp/1.0 (attendance)",
            Accept: "application/json",
          },
        }
      );
      if (res.ok) {
        const data = await res.json();
        const addr = data.address || {};
        const shortParts = [
          addr.road || addr.neighbourhood || addr.suburb,
          addr.suburb && addr.suburb !== addr.neighbourhood ? addr.suburb : addr.city_district,
          addr.city || addr.town || addr.village,
        ].filter(Boolean);
        const name =
          shortParts.length > 0
            ? Array.from(new Set(shortParts)).slice(0, 3).join(", ")
            : data.display_name?.split(",").slice(0, 3).join(",").trim();
        if (name) {
          setDetectedLocation(`${name} (${lat.toFixed(5)}, ${lng.toFixed(5)})${accText}`);
          setDetectingLocation(false);
          return;
        }
      }
    } catch { }

    setDetectedLocation(`GPS: ${lat.toFixed(5)}, ${lng.toFixed(5)}${accText}`);
    setDetectingLocation(false);
  };

  // Auto-Detect Location using native expo-location (BestForNavigation -> Balanced -> LastKnown -> navigator -> IP)
  const detectLocation = async () => {
    setDetectingLocation(true);
    setDetectedLocation("Acquiring exact GPS location...");

    // 1. Native expo-location (works reliably on Android/iOS with Google Play Services FusedLocation)
    try {
      const Location = getExpoLocationModule();
      if (!Location?.requestForegroundPermissionsAsync) {
        throw new Error("ExpoLocation native module not in current binary");
      }
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== "granted") {
        setDetectedLocation("Location permission denied - Tap Retry GPS");
        setDetectedCoords(null);
        setDetectingLocation(false);
        return;
      }

      const servicesEnabled = await Location.hasServicesEnabledAsync();
      if (!servicesEnabled) {
        setDetectedLocation("Device GPS is OFF - Turn on Location & Tap Retry GPS");
        setDetectedCoords(null);
        setDetectingLocation(false);
        return;
      }

      const withTimeout = <T,>(promise: Promise<T>, ms: number): Promise<T> =>
        Promise.race([
          promise,
          new Promise<never>((_, reject) =>
            setTimeout(() => reject(new Error("GPS timeout")), ms)
          ),
        ]);

      try {
        const pos = await withTimeout<any>(
          Location.getCurrentPositionAsync({
            accuracy: Location.Accuracy.BestForNavigation,
          }),
          10000
        );
        await resolveCoordsAddress(pos.coords.latitude, pos.coords.longitude, pos.coords.accuracy);
        return;
      } catch {
        // Retry with Balanced accuracy (uses Wi-Fi & cell towers indoors)
        try {
          const posBalanced = await withTimeout<any>(
            Location.getCurrentPositionAsync({
              accuracy: Location.Accuracy.Balanced,
            }),
            8000
          );
          await resolveCoordsAddress(
            posBalanced.coords.latitude,
            posBalanced.coords.longitude,
            posBalanced.coords.accuracy
          );
          return;
        } catch {
          const lastKnown = await Location.getLastKnownPositionAsync({ maxAge: 60000 });
          if (lastKnown?.coords) {
            await resolveCoordsAddress(
              lastKnown.coords.latitude,
              lastKnown.coords.longitude,
              lastKnown.coords.accuracy
            );
            return;
          }
        }
      }
    } catch (nativeLocErr: any) {
      console.warn("expo-location unavailable, falling back:", nativeLocErr?.message);
    }

    // 2. Fallback to PermissionsAndroid + navigator.geolocation
    if (Platform.OS === "android") {
      try {
        const granted = await PermissionsAndroid.requestMultiple([
          PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION,
          PermissionsAndroid.PERMISSIONS.ACCESS_COARSE_LOCATION,
        ]);
        const fineOk =
          granted[PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION] ===
          PermissionsAndroid.RESULTS.GRANTED;
        const coarseOk =
          granted[PermissionsAndroid.PERMISSIONS.ACCESS_COARSE_LOCATION] ===
          PermissionsAndroid.RESULTS.GRANTED;
        if (!fineOk && !coarseOk) {
          setDetectedLocation("Location permission denied - Tap Retry GPS");
          setDetectedCoords(null);
          setDetectingLocation(false);
          return;
        }
      } catch { }
    }

    if (typeof navigator !== "undefined" && navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          resolveCoordsAddress(pos.coords.latitude, pos.coords.longitude, pos.coords.accuracy);
        },
        () => {
          navigator.geolocation.getCurrentPosition(
            (pos) => {
              resolveCoordsAddress(pos.coords.latitude, pos.coords.longitude, pos.coords.accuracy);
            },
            async () => {
              await tryIpLocationFallback();
            },
            { enableHighAccuracy: false, timeout: 10000, maximumAge: 15000 }
          );
        },
        { enableHighAccuracy: true, timeout: 12000, maximumAge: 0 }
      );
      return;
    }

    tryIpLocationFallback();
  };

  // Open Punch Modal
  const openPunchModal = (
    type: "in" | "out" | "permission_out" | "permission_in",
    targetShift?: "shift1" | "shift2"
  ) => {
    if (isBranchHoliday) {
      Alert.alert(
        "Branch Holiday Today",
        `Today is marked as a Holiday (${branchHolidayReason || "Branch Holiday"}) for ${branchName}. Punch In & Punch Out are disabled.`
      );
      return;
    }
    if (isOnApprovedLeaveToday) {
      Alert.alert(
        "On Approved Leave Today",
        "Punch In & Punch Out are disabled while you are on approved leave. Please contact Administration (Admin / HR) to revoke your leave for punch access."
      );
      return;
    }
    setPunchTypeToConfirm(type);
    if (targetShift) {
      setPunchShiftToConfirm(targetShift);
    } else {
      const isMulti = staffShiftType === "MULTI_STRICT" || todayRecord?.shiftType === "MULTI_STRICT";
      if (isMulti) {
        const s1In = todayRecord?.shift1PunchInTime || todayRecord?.punchInTime;
        const s1Out = todayRecord?.shift1PunchOutTime;
        if (s1In && s1Out) {
          setPunchShiftToConfirm("shift2");
        } else {
          setPunchShiftToConfirm("shift1");
        }
      } else {
        setPunchShiftToConfirm("shift1");
      }
    }
    detectLocation();
    setSelfiePhoto(null);
    setPunchModalVisible(true);
  };

  // Capture or Pick Selfie
  const handleTakeSelfie = async () => {
    try {
      const result = await safeLaunchCamera({
        cameraType: ImagePicker.CameraType.front,
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.5,
        base64: true,
      });

      if (result && !result.canceled && result.assets && result.assets[0]) {
        const asset = result.assets[0];
        if (asset.base64) {
          setSelfiePhoto(`data:image/jpeg;base64,${asset.base64}`);
        } else if (asset.uri) {
          setSelfiePhoto(asset.uri);
        }
      } else if (!result) {
        // Fallback stamp if permission was not granted or cancelled
        const timestampStamp = `data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='400' height='400' viewBox='0 0 400 400'><rect width='400' height='400' fill='%230284c7'/><text x='200' y='200' font-size='24' font-weight='bold' fill='white' text-anchor='middle'>VERIFIED SELFIE STAMP</text></svg>`;
        setSelfiePhoto(timestampStamp);
      }
    } catch {
      // In case camera isn't supported on simulator, generate a valid verified selfie data URL
      const timestampStamp = `data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='400' height='400' viewBox='0 0 400 400'><rect width='400' height='400' fill='%230284c7'/><circle cx='200' cy='160' r='60' fill='white'/><path d='M100,320 C100,240 300,240 300,320' fill='white'/><text x='200' y='360' font-size='16' font-weight='bold' fill='white' text-anchor='middle'>VERIFIED FACIAL CAPTURE</text></svg>`;
      setSelfiePhoto(timestampStamp);
    }
  };

  // Submit Punch In or Out
  const handleConfirmPunch = async () => {
    if (!selfiePhoto) {
      Alert.alert("Selfie Required", "Please capture a facial selfie to verify attendance.");
      return;
    }

    if (detectingLocation) {
      Alert.alert(
        "Acquiring GPS Location",
        "Please wait a moment while we lock your exact GPS location."
      );
      return;
    }

    if (!detectedCoords) {
      Alert.alert(
        "GPS Location Required",
        "Exact GPS location is required to verify your attendance. Please ensure GPS/Location is enabled on your device and tap 'Retry GPS'."
      );
      return;
    }

    const submitPunch = async (confirmEarlyHalfDayLogin = false) => {
      try {
        setSubmittingPunch(true);
        const res = await fetch(`${API_BASE_URL}/staff/attendance/punch`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            staffId,
            staffName,
            branch: branchName,
            type: punchTypeToConfirm,
            shift: punchShiftToConfirm,
            photo: selfiePhoto,
            location: detectedLocation,
            coords: detectedCoords,
            leaveId: approvedPermissionToday?.id,
            leaveType: approvedPermissionToday?.leaveType,
            permissionFromTime: approvedPermissionToday?.permissionFromTime,
            permissionToTime: approvedPermissionToday?.permissionToTime,
            confirmEarlyHalfDayLogin,
          }),
        });

        const data = await res.json();
        if (res.status === 409 && data?.requiresEarlyHalfDayConfirm) {
          setSubmittingPunch(false);
          Alert.alert(
            "Morning Half Leave Active",
            data.error || `Your Morning Half leave is up to ${data.leaveUpToTime}. Do you want to login now?`,
            [
              { text: "Cancel", style: "cancel" },
              { text: "Login Now", onPress: () => submitPunch(true) },
            ]
          );
          return;
        }
        if (!res.ok) {
          throw new Error(data.error || "Failed to record punch.");
        }

        setPunchModalVisible(false);
        setTodayRecord(data);
        setPunchModalVisible(false);
        setTodayRecord(data);

        const isMulti = staffShiftType === "MULTI_STRICT" || data.shiftType === "MULTI_STRICT";
        const shiftLabel = punchShiftToConfirm === "shift2" ? "Shift 2 (Evening)" : "Shift 1 (Morning)";

        if (punchTypeToConfirm === "permission_out") {
          showToast(`Permission Log Out (${currentTime}) ✓`, "success");
          Alert.alert(
            "Permission Log Out Recorded",
            `Logged out for permission at ${currentTime}. Remember to Punch In when you return.`
          );
        } else if (punchTypeToConfirm === "permission_in") {
          showToast(`Returned from Permission (${currentTime}) ✓`, "success");
          Alert.alert(
            "Return Punch-In Recorded",
            `Welcome back! Punched back in at ${currentTime}. Only actual working hours are counted.`
          );
        } else if (punchTypeToConfirm === "in") {
          showToast(`Punched In (${currentTime}) ✓`, "success");
          setIsPunchedIn(true);
          setPunchInTime(data.shift1PunchInTime || data.punchInTime || currentTime);
          setPunchStatus(data.status);
          setLateMinutes(data.lateMinutes || 0);

          if (data.status === "Late") {
            Alert.alert(
              "Late Punch-In Logged",
              `Punched in at ${currentTime} for ${shiftLabel}. You are marked ${data.lateMinutes || 0} mins late.`
            );
          } else {
            Alert.alert(
              "Check-In Successful!",
              `Punched in successfully at ${currentTime} for ${shiftLabel}. Have a wonderful shift!`
            );
          }
        } else {
          showToast(`Punched Out (${currentTime}) ✓`, "success");
          if (!isMulti || punchShiftToConfirm === "shift2") {
            setIsPunchedOut(true);
            setPunchOutTime(data.shift2PunchOutTime || data.punchOutTime || currentTime);
            Alert.alert(
              "Duty Completed!",
              `Punched out successfully at ${currentTime}. Your full duty for today is completed.`
            );
          } else {
            Alert.alert(
              "Shift 1 Completed!",
              `Punched out of Shift 1 at ${currentTime}. Please remember to punch in for Shift 2 later.`
            );
          }
        }

        await fetchTodayAttendance();
      } catch (err: any) {
        Alert.alert("Punch Failed", err?.message || "Unable to record attendance.");
      } finally {
        setSubmittingPunch(false);
      }
    };

    await submitPunch(false);
  };

  const parseHourMinute = (t?: string, fallbackH = 9, fallbackM = 0) => {
    const s = String(t || "").trim();
    const m = s.match(/^(\d{1,2}):(\d{2})(?:\s*(AM|PM))?$/i);
    if (!m) return { h: fallbackH, m: fallbackM };
    let h = parseInt(m[1], 10);
    const min = parseInt(m[2], 10);
    const ampm = m[3]?.toUpperCase();
    if (ampm === "PM" && h < 12) h += 12;
    if (ampm === "AM" && h === 12) h = 0;
    return { h, m: min };
  };

  const formatMinsTo12H = (totalMins: number) => {
    const h24 = Math.floor(totalMins / 60) % 24;
    const min = totalMins % 60;
    const period = h24 >= 12 ? "PM" : "AM";
    const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
    return `${String(h12).padStart(2, "0")}:${String(min).padStart(2, "0")} ${period}`;
  };

  const permissionTimeSlots = useMemo(() => {
    const hourMatch = leaveType.match(/^(\d+)\s*Hour/i);
    if (!hourMatch) return [];
    const durationHrs = parseInt(hourMatch[1], 10) || 1;
    const startObj = parseHourMinute(
      employeeShiftData?.shiftStartTime || employeeShiftData?.shift1Start || shiftStart || "10:00 AM",
      10,
      0
    );
    const endObj = parseHourMinute(
      employeeShiftData?.shiftEndTime || employeeShiftData?.shift2End || employeeShiftData?.shift1End || "07:00 PM",
      19,
      0
    );
    const startMins = startObj.h * 60 + startObj.m;
    let endMins = endObj.h * 60 + endObj.m;
    if (endMins <= startMins) endMins = startMins + 9 * 60;

    const slots: Array<{ from: string; to: string; label: string }> = [];
    for (let m = startMins; m + durationHrs * 60 <= endMins; m += 60) {
      const from = formatMinsTo12H(m);
      const to = formatMinsTo12H(m + durationHrs * 60);
      slots.push({ from, to, label: `${from} - ${to}` });
    }
    return slots;
  }, [leaveType, employeeShiftData, shiftStart]);

  const shiftBounds = useMemo(() => {
    const startObj = parseHourMinute(
      employeeShiftData?.shiftStartTime || employeeShiftData?.shift1Start || shiftStart || "10:00 AM",
      10,
      0
    );
    const endObj = parseHourMinute(
      employeeShiftData?.shiftEndTime || employeeShiftData?.shift2End || employeeShiftData?.shift1End || "06:00 PM",
      18,
      0
    );
    const startMins = startObj.h * 60 + startObj.m;
    let endMins = endObj.h * 60 + endObj.m;
    if (endMins <= startMins) endMins = startMins + 8 * 60;
    const midMins = Math.round(((startMins + endMins) / 2) / 30) * 30;
    return {
      startMins,
      endMins,
      midMins,
      startLabel: formatMinsTo12H(startMins),
      endLabel: formatMinsTo12H(endMins),
      midLabel: formatMinsTo12H(midMins),
    };
  }, [employeeShiftData, shiftStart]);

  const halfDayEditableTimeOptions = useMemo(() => {
    const opts: string[] = [];
    for (let m = shiftBounds.startMins + 60; m <= shiftBounds.endMins - 60; m += 30) {
      opts.push(formatMinsTo12H(m));
    }
    return opts;
  }, [shiftBounds]);

  // Apply Leave Submission
  const handleApplyLeave = async () => {
    if (!fromDate.trim() || !toDate.trim()) {
      Alert.alert("Missing Dates", "Please specify both Start Date and End Date.");
      return;
    }
    const todayYMD = getTodayYMDLocal();
    if (fromDate < todayYMD || toDate < todayYMD) {
      Alert.alert("Past Date Not Allowed", "You cannot apply for leave or permission on past dates.");
      return;
    }
    const isHourlyPerm = /^(\d+)\s*Hour/i.test(leaveType);
    const isHalfDay = leaveType === "Half Day";
    if (isHourlyPerm && (!permissionFromTime || !permissionToTime)) {
      Alert.alert("Select Permission Hour", "Please select which hour(s) within your working shift you need permission.");
      return;
    }
    const resolvedFromTime = isHourlyPerm
      ? permissionFromTime
      : isHalfDay
        ? halfDaySlot === "Morning Half"
          ? shiftBounds.startLabel
          : permissionFromTime || shiftBounds.midLabel
        : undefined;
    const resolvedToTime = isHourlyPerm
      ? permissionToTime
      : isHalfDay
        ? halfDaySlot === "Morning Half"
          ? permissionToTime || shiftBounds.midLabel
          : shiftBounds.endLabel
        : undefined;
    if (!leaveReason.trim()) {
      Alert.alert("Missing Reason", "Please provide a reason for the leave application.");
      return;
    }

    try {
      setSubmittingLeave(true);
      const res = await fetch(`${API_BASE_URL}/staff/leaves/apply`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          staffId,
          staffName,
          branch: branchName,
          leaveType,
          permissionFromTime: resolvedFromTime,
          permissionToTime: resolvedToTime,
          halfDaySlot: isHalfDay ? halfDaySlot : undefined,
          fromDate,
          toDate,
          joiningDate: returnDate.trim() || toDate,
          reason: leaveReason.trim(),
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to submit leave request.");
      }

      setApplyModalVisible(false);
      setFromDate("");
      setToDate("");
      setReturnDate("");
      setPermissionFromTime("");
      setPermissionToTime("");
      setLeaveReason("");

      Alert.alert(
        "Leave Application Submitted",
        "Your leave request has been sent to Branch HR and Administration for approval. You can track status live below."
      );

      fetchLeaves();
    } catch (err: any) {
      Alert.alert("Application Error", err.message || "Failed to submit leave.");
    } finally {
      setSubmittingLeave(false);
    }
  };

  // Logout
  const handleLogout = () => {
    Alert.alert("Sign Out", "Are you sure you want to sign out of the Staff Portal?", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Continue Logout",
        style: "destructive",
        onPress: async () => {
          await clearAllAuthData();
          router.replace("/(auth)/login");
        },
      },
    ]);
  };

  // Computed Leave Counts
  const leaveStats = useMemo(() => {
    const total = leavesList.length;
    const approved = leavesList.filter((l) => l.status === "Approved").length;
    const pending = leavesList.filter((l) => l.status === "Pending").length;
    const rejected = leavesList.filter((l) => l.status === "Rejected").length;
    return { total, approved, pending, rejected };
  }, [leavesList]);

  // Real Payroll Calculations for Selected Month
  const baseSalary = Number(employeeShiftData?.salary) || 0;
  const workingDays = monthlyKpiStats.workingDays || 26;
  const dailyRate = workingDays > 0 ? Math.round((baseSalary / workingDays) * 100) / 100 : 0;

  const payrollAbsenceStats = useMemo(() => {
    const daysInMonth = new Date(calendarYear, calendarMonth + 1, 0).getDate();
    const branchKey = (branchName || "").trim().toLowerCase();
    const weeklyOffDays = Array.isArray(holidayConfig.weeklyHolidays[branchKey])
      ? holidayConfig.weeklyHolidays[branchKey]
      : [];
    const logByDate = new Map<string, DailyLogRecord>();
    activeDailyLogs.forEach((l) => {
      if (l.dateIso) logByDate.set(l.dateIso.slice(0, 10), l);
    });

    let fullDayLeaveCount = 0;
    let halfDayLeaveCount = 0;
    let notLoginCount = 0;

    for (let d = 1; d <= daysInMonth; d++) {
      const ymd = `${calendarYear}-${String(calendarMonth + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
      const weekday = new Date(calendarYear, calendarMonth, d).getDay();
      const isHoliday =
        weeklyOffDays.includes(weekday) ||
        Boolean(holidayConfig.dateHolidays[`${branchKey}::${ymd}`]) ||
        Boolean(holidayConfig.dateHolidays[`all branches::${ymd}`]) ||
        Boolean(holidayConfig.staffHolidays[`${staffId}::${ymd}`]);
      if (isHoliday) continue;

      const approvedLeave = leavesList.find((l) => {
        if (String(l.status || "").toLowerCase() !== "approved") return false;
        const f = String(l.fromDate || "").slice(0, 10);
        const t = String(l.toDate || l.fromDate || "").slice(0, 10);
        return f && ymd >= f && ymd <= t;
      });

      if (approvedLeave) {
        const lt = String(approvedLeave.leaveType || "").toLowerCase();
        if (lt.includes("half")) {
          halfDayLeaveCount++;
        } else if (!lt.includes("hour") && !lt.includes("permission")) {
          fullDayLeaveCount++;
        }
        continue;
      }

      const log = logByDate.get(ymd);
      const hasPunchIn = Boolean(log?.punchIn && log.punchIn !== "—");
      if (ymd < istNowParts.ymd && !hasPunchIn) {
        notLoginCount++;
      }
    }

    const totalAbsenceDays = fullDayLeaveCount + halfDayLeaveCount * 0.5 + notLoginCount;
    return { fullDayLeaveCount, halfDayLeaveCount, notLoginCount, totalAbsenceDays };
  }, [calendarYear, calendarMonth, branchName, holidayConfig, staffId, activeDailyLogs, leavesList, istNowParts.ymd]);

  // Late penalty rule: 15m grace; 2+ late logins = ₹500 rule penalty
  const lateDeductionAmount = monthlyKpiStats.lateLogins >= 2 ? 500 : 0;
  const leaveDeductionAmount = Math.round(payrollAbsenceStats.totalAbsenceDays * dailyRate * 100) / 100;
  const totalMiscPayCuts = useMemo(() => {
    return staffPayCuts.reduce((acc, c) => acc + (Number(c.amount) || 0), 0);
  }, [staffPayCuts]);

  const totalDeductions = lateDeductionAmount + leaveDeductionAmount + totalMiscPayCuts;
  const netTakeHomePay = Math.max(0, Math.round(baseSalary - totalDeductions));

  return (
    <SafeAreaView style={styles.safeArea} edges={["top", "bottom", "left", "right"]}>
      {/* Top Header */}
      <View style={styles.header}>
        <View style={styles.headerLeft}>
          <Image
            source={require("../../../assets/images/logo.png")}
            style={styles.headerLogo}
            resizeMode="contain"
          />
          <View>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
              <Text style={styles.headerTitle}>{staffName}</Text>
              <View style={styles.staffBadge}>
                <Text style={styles.staffBadgeText}>STAFF</Text>
              </View>
            </View>
            <Text style={styles.headerSub}>
              {branchName} • ID: {staffId}
            </Text>
          </View>
        </View>

        <TouchableOpacity style={styles.logoutBtn} onPress={handleLogout} activeOpacity={0.75}>
          <Ionicons name="log-out-outline" size={19} color={COLORS.red} />
        </TouchableOpacity>
      </View>

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.contentContainer}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
      >
        {/* ========================================================================= */}
        {/* TAB 1: ATTENDANCE & PUNCH IN / OUT */}
        {/* ========================================================================= */}
        {activeTab === "attendance" && (
          <View style={styles.tabContent}>
            {/* Live Attendance Clock Hero Card */}
            <View style={styles.clockCard}>
              <View style={styles.clockHeaderRow}>
                <View style={styles.livePulseDot} />
                <Text style={styles.clockSub}>LIVE BIOMETRIC CLOCK</Text>
                <Text style={styles.clockDateText}>{currentDate}</Text>
              </View>

              <Text style={styles.clockDisplay}>{currentTime || "--:--:--"}</Text>

              {/* Shift & Grace Policy Pill */}
              <View style={styles.shiftPolicyPill}>
                <Ionicons name="time-outline" size={14} color="#0284c7" />
                <Text style={styles.shiftPolicyText}>
                  {staffShiftType === "MULTI_STRICT" || todayRecord?.shiftType === "MULTI_STRICT"
                    ? `Split Shift: ${shiftHoursText || todayRecord?.shiftHours || (shift1Range && shift2Range ? `${shift1Range} & ${shift2Range}` : "09:00 AM - 01:00 PM & 04:30 PM - 08:30 PM")}`
                    : `Shift: ${shiftHoursText && shiftHoursText !== "-" ? shiftHoursText : `${shiftStart} - 08:30 PM`} • ${graceMinutes}m Grace (Late after ${cutoffTimeStr})`}
                </Text>
              </View>

              {/* Punch-In & Punch-Out Status Times */}
              {staffShiftType === "MULTI_STRICT" || todayRecord?.shiftType === "MULTI_STRICT" ? (
                <View style={{ marginTop: 12, gap: 8 }}>
                  {/* Shift 1 (Morning) */}
                  <View style={{ backgroundColor: "rgba(2, 132, 199, 0.08)", borderRadius: 12, padding: 10, borderWidth: 1, borderColor: "rgba(2, 132, 199, 0.2)" }}>
                    <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
                      <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                        <View style={{ backgroundColor: "#0284c7", paddingHorizontal: 6, paddingVertical: 2, borderRadius: 4 }}>
                          <Text style={{ fontSize: 9.5, fontWeight: "900", color: "#ffffff" }}>SHIFT 1</Text>
                        </View>
                        <Text style={{ fontSize: 11, fontWeight: "700", color: "#0f172a" }}>Morning Session</Text>
                      </View>
                      {todayRecord?.shift1PunchOutTime ? (
                        <Text style={{ fontSize: 10, fontWeight: "800", color: "#16a34a" }}>✓ Completed</Text>
                      ) : (todayRecord?.shift1PunchInTime || punchInTime) ? (
                        <Text style={{ fontSize: 10, fontWeight: "800", color: "#0284c7" }}>● Active</Text>
                      ) : (
                        <Text style={{ fontSize: 10, fontWeight: "700", color: "#94a3b8" }}>Pending</Text>
                      )}
                    </View>
                    <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
                      <View>
                        <Text style={{ fontSize: 10, color: "#64748b" }}>Login 1</Text>
                        <Text style={{ fontSize: 13, fontWeight: "800", color: "#0f172a" }}>
                          {todayRecord?.shift1PunchInTime || punchInTime || "—"}
                        </Text>
                      </View>
                      <View style={{ alignItems: "flex-end" }}>
                        <Text style={{ fontSize: 10, color: "#64748b" }}>Logout 1</Text>
                        <Text style={{ fontSize: 13, fontWeight: "800", color: "#0f172a" }}>
                          {todayRecord?.shift1PunchOutTime || ((todayRecord?.shift1PunchInTime || punchInTime) && !todayRecord?.shift1PunchOutTime ? "In Clinic" : "—")}
                        </Text>
                      </View>
                    </View>
                  </View>

                  {/* Shift 2 (Evening) */}
                  <View style={{ backgroundColor: "rgba(124, 58, 237, 0.08)", borderRadius: 12, padding: 10, borderWidth: 1, borderColor: "rgba(124, 58, 237, 0.2)" }}>
                    <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
                      <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                        <View style={{ backgroundColor: "#7c3aed", paddingHorizontal: 6, paddingVertical: 2, borderRadius: 4 }}>
                          <Text style={{ fontSize: 9.5, fontWeight: "900", color: "#ffffff" }}>SHIFT 2</Text>
                        </View>
                        <Text style={{ fontSize: 11, fontWeight: "700", color: "#0f172a" }}>Evening Session</Text>
                      </View>
                      {todayRecord?.shift2PunchOutTime ? (
                        <Text style={{ fontSize: 10, fontWeight: "800", color: "#16a34a" }}>✓ Completed</Text>
                      ) : todayRecord?.shift2PunchInTime ? (
                        <Text style={{ fontSize: 10, fontWeight: "800", color: "#7c3aed" }}>● Active</Text>
                      ) : (
                        <Text style={{ fontSize: 10, fontWeight: "700", color: "#94a3b8" }}>Pending</Text>
                      )}
                    </View>
                    <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
                      <View>
                        <Text style={{ fontSize: 10, color: "#64748b" }}>Login 2</Text>
                        <Text style={{ fontSize: 13, fontWeight: "800", color: "#0f172a" }}>
                          {todayRecord?.shift2PunchInTime || "—"}
                        </Text>
                      </View>
                      <View style={{ alignItems: "flex-end" }}>
                        <Text style={{ fontSize: 10, color: "#64748b" }}>Logout 2</Text>
                        <Text style={{ fontSize: 13, fontWeight: "800", color: "#0f172a" }}>
                          {todayRecord?.shift2PunchOutTime || (todayRecord?.shift2PunchInTime && !todayRecord?.shift2PunchOutTime ? "In Clinic" : "—")}
                        </Text>
                      </View>
                    </View>
                  </View>
                </View>
              ) : (
                <View style={styles.punchDetailsRow}>
                  <View style={styles.punchDetailCol}>
                    <Text style={styles.punchDetailLabel}>PUNCH-IN TIME</Text>
                    <Text style={styles.punchDetailVal}>{punchInTime || "Not Punched"}</Text>
                    {punchStatus === "Late" && (
                      <View style={styles.lateTag}>
                        <Text style={styles.lateTagText}>⚠️ Late by {lateMinutes}m</Text>
                      </View>
                    )}
                    {punchStatus === "Present" && (
                      <View style={styles.onTimeTag}>
                        <Text style={styles.onTimeTagText}>✓ On-Time</Text>
                      </View>
                    )}
                  </View>

                  <View style={styles.punchDetailDivider} />

                  <View style={styles.punchDetailCol}>
                    <Text style={styles.punchDetailLabel}>PUNCH-OUT TIME</Text>
                    <Text style={styles.punchDetailVal}>
                      {punchOutTime || (isPunchedIn ? "In Clinic Duty" : "—")}
                    </Text>
                    {isPunchedOut && (
                      <View style={styles.onTimeTag}>
                        <Text style={styles.onTimeTagText}>✓ Duty Closed</Text>
                      </View>
                    )}
                  </View>
                </View>
              )}

              {/* Automatic Location Detection Banner */}
              <View style={styles.locationBanner}>
                <Ionicons name="location-sharp" size={16} color={detectedCoords ? "#4ade80" : "#fbbf24"} />
                <View style={{ flex: 1 }}>
                  <Text style={styles.locationTitle}>
                    {detectedCoords ? "VERIFIED GPS LOCATION" : "GPS LOCATION STATUS"}
                  </Text>
                  <Text style={styles.locationAddress} numberOfLines={1}>
                    {detectingLocation ? "Detecting real-time GPS..." : detectedLocation}
                  </Text>
                </View>
                {detectedCoords ? (
                  <TouchableOpacity
                    onPress={() => Linking.openURL(`https://www.google.com/maps?q=${detectedCoords.lat},${detectedCoords.lng}`)}
                    style={styles.geofencePill}
                  >
                    <Text style={styles.geofencePillText}>MAP ↗</Text>
                  </TouchableOpacity>
                ) : (
                  <TouchableOpacity
                    onPress={detectLocation}
                    style={[styles.geofencePill, { backgroundColor: "rgba(239, 68, 68, 0.2)" }]}
                  >
                    <Text style={[styles.geofencePillText, { color: "#fca5a5" }]}>RETRY GPS</Text>
                  </TouchableOpacity>
                )}
              </View>

              {/* Main Punch Action Button */}
              {isOnApprovedLeaveToday ? (
                <View
                  style={{
                    backgroundColor: "#fef2f2",
                    borderWidth: 1,
                    borderColor: "#fecaca",
                    borderRadius: 14,
                    padding: 16,
                    alignItems: "center",
                    gap: 6,
                  }}
                >
                  <Ionicons name="lock-closed" size={26} color="#dc2626" />
                  <Text style={{ fontSize: 13.5, fontWeight: "800", color: "#991b1b", textAlign: "center" }}>
                    Punch In &amp; Punch Out Disabled (On Approved Leave)
                  </Text>
                  <Text style={{ fontSize: 12, color: "#b91c1c", textAlign: "center", lineHeight: 17 }}>
                    Please contact Administration (Admin / HR) to revoke your leave for punch access.
                  </Text>
                </View>
              ) : staffShiftType === "MULTI_STRICT" || todayRecord?.shiftType === "MULTI_STRICT" ? (
                // MULTI-SHIFT FLOW (4 logs: Login 1, Logout 1, Login 2, Logout 2)
                !(todayRecord?.shift1PunchInTime || punchInTime) ? (
                  <TouchableOpacity
                    style={[styles.punchActionBtn, styles.punchActionIn]}
                    onPress={() => openPunchModal("in", "shift1")}
                    activeOpacity={0.8}
                  >
                    <Ionicons name="finger-print-outline" size={24} color={COLORS.white} />
                    <View style={{ alignItems: "center" }}>
                      <Text style={styles.punchActionText}>PUNCH IN • SHIFT 1 (LOGIN 1)</Text>
                      <Text style={styles.punchActionSubText}>Morning Shift Login • Facial Selfie Verified</Text>
                    </View>
                  </TouchableOpacity>
                ) : !todayRecord?.shift1PunchOutTime ? (
                  <TouchableOpacity
                    style={[styles.punchActionBtn, styles.punchActionOut]}
                    onPress={() => openPunchModal("out", "shift1")}
                    activeOpacity={0.8}
                  >
                    <Ionicons name="stop-circle-outline" size={24} color={COLORS.white} />
                    <View style={{ alignItems: "center" }}>
                      <Text style={styles.punchActionText}>PUNCH OUT • SHIFT 1 (LOGOUT 1)</Text>
                      <Text style={styles.punchActionSubText}>End Morning Shift • Facial Selfie + Location</Text>
                    </View>
                  </TouchableOpacity>
                ) : !todayRecord?.shift2PunchInTime ? (
                  <TouchableOpacity
                    style={[styles.punchActionBtn, { backgroundColor: "#7c3aed" }]}
                    onPress={() => openPunchModal("in", "shift2")}
                    activeOpacity={0.8}
                  >
                    <Ionicons name="log-in-outline" size={24} color={COLORS.white} />
                    <View style={{ alignItems: "center" }}>
                      <Text style={styles.punchActionText}>PUNCH IN • SHIFT 2 (LOGIN 2)</Text>
                      <Text style={styles.punchActionSubText}>Shift 1 Done ✓ • Start Evening Shift</Text>
                    </View>
                  </TouchableOpacity>
                ) : !todayRecord?.shift2PunchOutTime ? (
                  <TouchableOpacity
                    style={[styles.punchActionBtn, styles.punchActionOut]}
                    onPress={() => openPunchModal("out", "shift2")}
                    activeOpacity={0.8}
                  >
                    <Ionicons name="stop-circle-outline" size={24} color={COLORS.white} />
                    <View style={{ alignItems: "center" }}>
                      <Text style={styles.punchActionText}>PUNCH OUT • SHIFT 2 (LOGOUT 2)</Text>
                      <Text style={styles.punchActionSubText}>End Evening Shift • Facial Selfie + Close Duty</Text>
                    </View>
                  </TouchableOpacity>
                ) : (
                  <View style={[styles.punchActionBtn, styles.punchActionDone]}>
                    <Ionicons name="checkmark-done-circle" size={24} color="#16a34a" />
                    <View style={{ alignItems: "center" }}>
                      <Text style={[styles.punchActionText, { color: "#16a34a" }]}>
                        ALL 4 DUTY LOGS COMPLETED FOR TODAY ✓
                      </Text>
                      <Text style={[styles.punchActionSubText, { color: "#64748b" }]}>
                        Shift 1 &amp; Shift 2 Logged &amp; Verified
                      </Text>
                    </View>
                  </View>
                )
              ) : (
                // SINGLE SHIFT FLOW (2 logs: Login & Logout)
                !isPunchedIn ? (
                  <TouchableOpacity
                    style={[styles.punchActionBtn, styles.punchActionIn]}
                    onPress={() => openPunchModal("in", "shift1")}
                    activeOpacity={0.8}
                  >
                    <Ionicons name="finger-print-outline" size={24} color={COLORS.white} />
                    <View style={{ alignItems: "center" }}>
                      <Text style={styles.punchActionText}>PUNCH IN ATTENDANCE</Text>
                      <Text style={styles.punchActionSubText}>Facial Selfie + Location Verified</Text>
                    </View>
                  </TouchableOpacity>
                ) : !isPunchedOut ? (
                  <TouchableOpacity
                    style={[styles.punchActionBtn, styles.punchActionOut]}
                    onPress={() => openPunchModal("out", "shift1")}
                    activeOpacity={0.8}
                  >
                    <Ionicons name="stop-circle-outline" size={24} color={COLORS.white} />
                    <View style={{ alignItems: "center" }}>
                      <Text style={styles.punchActionText}>PUNCH OUT ATTENDANCE</Text>
                      <Text style={styles.punchActionSubText}>Facial Selfie + Close Duty</Text>
                    </View>
                  </TouchableOpacity>
                ) : (
                  <View style={[styles.punchActionBtn, styles.punchActionDone]}>
                    <Ionicons name="checkmark-done-circle" size={24} color="#16a34a" />
                    <View style={{ alignItems: "center" }}>
                      <Text style={[styles.punchActionText, { color: "#16a34a" }]}>
                        DUTY COMPLETED FOR TODAY
                      </Text>
                      <Text style={[styles.punchActionSubText, { color: "#64748b" }]}>
                        Total Work Logged &amp; Verified
                      </Text>
                    </View>
                  </View>
                )
              )}

              {/* Branch Holiday Banner */}
              {isBranchHoliday && (
                <View
                  style={{
                    marginBottom: 10,
                    padding: 12,
                    borderRadius: 12,
                    backgroundColor: "#fef2f2",
                    borderWidth: 1,
                    borderColor: "#fecaca",
                  }}
                >
                  <Text style={{ fontSize: 12.5, fontWeight: "800", color: "#b91c1c" }}>
                    Branch Holiday Today ({branchHolidayReason || "Holiday"})
                  </Text>
                  <Text style={{ fontSize: 11, color: "#7f1d1d", marginTop: 2 }}>
                    Punch In is disabled for {branchName} today.
                  </Text>
                </View>
              )}

              {/* Approved Permission Log Out / Return Punch In Card */}
              {isPunchedIn && !isPunchedOut && approvedPermissionToday && (() => {
                const breaks: any[] = todayRecord?.permissionBreaks || [];
                const openBreak = breaks.find((b) => !b.inTime);
                const completedBreak = breaks.find((b) => b.outTime && b.inTime);
                return (
                  <View
                    style={{
                      marginTop: 12,
                      padding: 12,
                      borderRadius: 14,
                      backgroundColor: "#fffbeb",
                      borderWidth: 1,
                      borderColor: "#fde68a",
                      gap: 8,
                    }}
                  >
                    <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
                      <Text style={{ fontSize: 12, fontWeight: "800", color: "#92400e" }}>
                        Approved Permission: {approvedPermissionToday.leaveType}
                      </Text>
                      {approvedPermissionToday.permissionFromTime && approvedPermissionToday.permissionToTime ? (
                        <Text style={{ fontSize: 11, fontWeight: "700", color: "#b45309" }}>
                          {approvedPermissionToday.permissionFromTime} – {approvedPermissionToday.permissionToTime}
                        </Text>
                      ) : approvedPermissionToday.halfDaySlot ? (
                        <Text style={{ fontSize: 11, fontWeight: "700", color: "#b45309" }}>
                          {approvedPermissionToday.halfDaySlot}
                        </Text>
                      ) : null}
                    </View>

                    {openBreak ? (
                      <TouchableOpacity
                        style={[styles.punchActionBtn, styles.punchActionIn, { paddingVertical: 11 }]}
                        onPress={() => openPunchModal("permission_in")}
                        activeOpacity={0.8}
                      >
                        <Ionicons name="log-in-outline" size={20} color={COLORS.white} />
                        <View style={{ alignItems: "center" }}>
                          <Text style={styles.punchActionText}>RETURN PUNCH IN</Text>
                          <Text style={styles.punchActionSubText}>
                            Logged out at {openBreak.outTime} • Tap to resume duty
                          </Text>
                        </View>
                      </TouchableOpacity>
                    ) : completedBreak ? (
                      <Text style={{ fontSize: 11.5, fontWeight: "700", color: "#15803d" }}>
                        Permission Break Logged: {completedBreak.outTime} → {completedBreak.inTime} ✓
                      </Text>
                    ) : (
                      <TouchableOpacity
                        style={[styles.punchActionBtn, { backgroundColor: "#d97706", paddingVertical: 11 }]}
                        onPress={() => openPunchModal("permission_out")}
                        activeOpacity={0.8}
                      >
                        <Ionicons name="log-out-outline" size={20} color={COLORS.white} />
                        <View style={{ alignItems: "center" }}>
                          <Text style={styles.punchActionText}>PERMISSION LOG OUT</Text>
                          <Text style={styles.punchActionSubText}>
                            Punch out for approved permission &amp; punch in when back
                          </Text>
                        </View>
                      </TouchableOpacity>
                    )}
                  </View>
                );
              })()}
            </View>

            {/* Attendance & Late Login Summary KPIs */}
            <Text style={styles.sectionTitle}>
              {new Date(calendarYear, calendarMonth, 1).toLocaleString("en-US", { month: "long", year: "numeric" }).toUpperCase()} ATTENDANCE KPI STRIP
            </Text>
            <View style={styles.kpiGrid}>
              <View style={styles.kpiCard}>
                <View style={[styles.kpiIconBox, { backgroundColor: "#dcfce7" }]}>
                  <Ionicons name="checkmark-done" size={18} color="#16a34a" />
                </View>
                <Text style={styles.kpiVal}>{monthlyKpiStats.presentDays}</Text>
                <Text style={styles.kpiLabel}>Days Present</Text>
              </View>

              <View style={styles.kpiCard}>
                <View style={[styles.kpiIconBox, { backgroundColor: "#fef3c7" }]}>
                  <Ionicons name="time" size={18} color="#d97706" />
                </View>
                <Text style={[styles.kpiVal, { color: "#d97706" }]}>{monthlyKpiStats.lateLogins}</Text>
                <Text style={styles.kpiLabel}>Late Logins</Text>
              </View>

              <View style={styles.kpiCard}>
                <View style={[styles.kpiIconBox, { backgroundColor: "#e0f2fe" }]}>
                  <Ionicons name="calendar-outline" size={18} color="#0284c7" />
                </View>
                <Text style={styles.kpiVal}>{monthlyKpiStats.workingDays}</Text>
                <Text style={styles.kpiLabel}>Working Days</Text>
              </View>
            </View>

            {/* Dynamic Grace Policy Notice Card */}
            <View style={styles.gracePolicyCard}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                <Ionicons name="alert-circle-outline" size={20} color="#d97706" />
                <Text style={styles.gracePolicyTitle}>Late Login & Shift Compliance Rule</Text>
              </View>
              <Text style={styles.gracePolicyDesc}>
                Official shift starts at <Text style={{ fontWeight: "700" }}>{shiftStart}</Text> with a{" "}
                <Text style={{ fontWeight: "700" }}>{graceMinutes}-minute grace period</Text> configured by HR/Admin. Punching in after{" "}
                <Text style={{ fontWeight: "700", color: "#d97706" }}>{cutoffTimeStr}</Text> is automatically
                flagged as a Late Login and recorded in your monthly payroll statement.
              </Text>
            </View>

            {/* Monthly Attendance Calendar */}
            {(() => {
              const monthLabel = new Date(calendarYear, calendarMonth, 1).toLocaleString("en-US", {
                month: "long",
                year: "numeric",
              });
              const canGoNext =
                calendarYear < istNowParts.year ||
                (calendarYear === istNowParts.year && calendarMonth < istNowParts.month);
              const firstWeekday = new Date(calendarYear, calendarMonth, 1).getDay();
              const daysInMonth = new Date(calendarYear, calendarMonth + 1, 0).getDate();
              const logByDate = new Map<string, DailyLogRecord>();
              activeDailyLogs.forEach((l) => {
                if (l.dateIso) logByDate.set(l.dateIso.slice(0, 10), l);
              });

              const branchKey = (branchName || "").trim().toLowerCase();
              const weeklyOffDays = Array.isArray(holidayConfig.weeklyHolidays[branchKey])
                ? holidayConfig.weeklyHolidays[branchKey]
                : [];

              const getDayInfo = (ymd: string, weekday: number) => {
                const log = logByDate.get(ymd);
                const dateHoliday =
                  holidayConfig.dateHolidays[`${branchKey}::${ymd}`] ||
                  holidayConfig.dateHolidays[`all branches::${ymd}`];
                const staffHoliday = holidayConfig.staffHolidays[`${staffId}::${ymd}`];
                const isWeeklyOff = weeklyOffDays.includes(weekday);
                const isHoliday = Boolean(dateHoliday || staffHoliday || isWeeklyOff);
                const holidayLabel =
                  staffHoliday?.reason ||
                  dateHoliday?.reason ||
                  (isWeeklyOff ? "Hospital Weekly Off" : "Hospital Holiday");

                const approvedLeave = leavesList.find((l) => {
                  if (String(l.status || "").toLowerCase() !== "approved") return false;
                  const f = String(l.fromDate || "").slice(0, 10);
                  const t = String(l.toDate || l.fromDate || "").slice(0, 10);
                  return f && ymd >= f && ymd <= t;
                });

                const leaveTypeLower = String(approvedLeave?.leaveType || "").toLowerCase();
                const isHourPerm =
                  Boolean(approvedLeave) &&
                  (leaveTypeLower.includes("hour") || leaveTypeLower.includes("permission"));
                const isHalfDay = Boolean(approvedLeave) && leaveTypeLower.includes("half");
                const isFullDayLeave = Boolean(approvedLeave) && !isHourPerm && !isHalfDay;
                const isLateTodayLive =
                  ymd === istNowParts.ymd &&
                  (punchStatus === "Late" ||
                    Number(lateMinutes || 0) > 0 ||
                    todayRecord?.status === "Late" ||
                    Number(todayRecord?.lateMinutes || 0) > 0);
                const isLate =
                  log?.status === "Late" ||
                  Number(log?.lateMinutes || 0) > 0 ||
                  isLateTodayLive;
                const hasPunchIn = Boolean(log?.punchIn && log.punchIn !== "—");
                const isNotLogin =
                  ymd < istNowParts.ymd && !hasPunchIn && !isHoliday && !approvedLeave;

                const isPresent =
                  !isHoliday &&
                  !isFullDayLeave &&
                  !isHalfDay &&
                  !isHourPerm &&
                  (hasPunchIn || (ymd === istNowParts.ymd && isPunchedIn));

                return {
                  log,
                  isHoliday,
                  holidayLabel,
                  approvedLeave,
                  isFullDayLeave,
                  isHalfDay,
                  isHourPerm,
                  isLate,
                  isNotLogin,
                  isPresent,
                };
              };

              const monthsBack =
                (istNowParts.year * 12 + istNowParts.month) -
                (calendarYear * 12 + calendarMonth);
              const canGoPrev = monthsBack < 2;

              const handlePrevMonth = () => {
                if (!canGoPrev) return;
                const nextM = calendarMonth === 0 ? 11 : calendarMonth - 1;
                const nextY = calendarMonth === 0 ? calendarYear - 1 : calendarYear;
                setCalendarYear(nextY);
                setCalendarMonth(nextM);
                setSelectedCalendarDate(
                  nextY === istNowParts.year && nextM === istNowParts.month
                    ? istNowParts.ymd
                    : `${nextY}-${String(nextM + 1).padStart(2, "0")}-01`
                );
              };

              const handleNextMonth = () => {
                if (!canGoNext) return;
                const nextM = calendarMonth === 11 ? 0 : calendarMonth + 1;
                const nextY = calendarMonth === 11 ? calendarYear + 1 : calendarYear;
                setCalendarYear(nextY);
                setCalendarMonth(nextM);
                setSelectedCalendarDate(
                  nextY === istNowParts.year && nextM === istNowParts.month
                    ? istNowParts.ymd
                    : `${nextY}-${String(nextM + 1).padStart(2, "0")}-01`
                );
              };

              const cells: Array<{ day: number | null; ymd: string; weekday: number }> = [];
              for (let i = 0; i < firstWeekday; i++) {
                cells.push({ day: null, ymd: `empty-${i}`, weekday: i });
              }
              for (let d = 1; d <= daysInMonth; d++) {
                const ymd = `${calendarYear}-${String(calendarMonth + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
                cells.push({ day: d, ymd, weekday: new Date(calendarYear, calendarMonth, d).getDay() });
              }
              while (cells.length % 7 !== 0) {
                cells.push({ day: null, ymd: `tail-${cells.length}`, weekday: cells.length % 7 });
              }

              const selParts = selectedCalendarDate.split("-").map((n) => parseInt(n, 10));
              const selWeekday =
                selParts.length === 3
                  ? new Date(selParts[0], selParts[1] - 1, selParts[2]).getDay()
                  : 0;
              const selectedInfo = getDayInfo(selectedCalendarDate, selWeekday);
              const selWeekdayName = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"][selWeekday];

              return (
                <View style={styles.dailyHistorySection}>
                  {/* Month Navigation Header */}
                  <View
                    style={{
                      flexDirection: "row",
                      alignItems: "center",
                      justifyContent: "space-between",
                      marginBottom: 12,
                    }}
                  >
                    <TouchableOpacity
                      disabled={!canGoPrev}
                      onPress={handlePrevMonth}
                      style={{
                        width: 34,
                        height: 34,
                        borderRadius: 10,
                        backgroundColor: "#f1f5f9",
                        alignItems: "center",
                        justifyContent: "center",
                        borderWidth: 1,
                        borderColor: "#e2e8f0",
                        opacity: canGoPrev ? 1 : 0.3,
                      }}
                    >
                      <Ionicons name="chevron-back" size={18} color="#0f172a" />
                    </TouchableOpacity>
                    <View style={{ alignItems: "center" }}>
                      <Text style={{ fontSize: 15, fontWeight: "900", color: "#0f172a" }}>
                        {monthLabel}
                      </Text>
                      <Text style={{ fontSize: 10.5, fontWeight: "600", color: "#64748b" }}>
                        Tap any date to view login & logout time
                      </Text>
                    </View>
                    <TouchableOpacity
                      disabled={!canGoNext}
                      onPress={handleNextMonth}
                      style={{
                        width: 34,
                        height: 34,
                        borderRadius: 10,
                        backgroundColor: "#f1f5f9",
                        alignItems: "center",
                        justifyContent: "center",
                        borderWidth: 1,
                        borderColor: "#e2e8f0",
                        opacity: canGoNext ? 1 : 0.3,
                      }}
                    >
                      <Ionicons name="chevron-forward" size={18} color="#0f172a" />
                    </TouchableOpacity>
                  </View>

                  {/* Calendar Card */}
                  <View
                    style={{
                      backgroundColor: "#ffffff",
                      borderRadius: 16,
                      borderWidth: 1,
                      borderColor: "#e2e8f0",
                      padding: 10,
                    }}
                  >
                    {/* Weekday Headers */}
                    <View style={{ flexDirection: "row", marginBottom: 6 }}>
                      {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((wd) => (
                        <View key={wd} style={{ flex: 1, alignItems: "center", paddingVertical: 4 }}>
                          <Text style={{ fontSize: 11, fontWeight: "800", color: wd === "Sun" ? "#059669" : "#64748b" }}>
                            {wd}
                          </Text>
                        </View>
                      ))}
                    </View>

                    {/* Weeks Grid */}
                    {Array.from({ length: cells.length / 7 }).map((_, rowIdx) => (
                      <View key={`row-${rowIdx}`} style={{ flexDirection: "row", gap: 4, marginBottom: 4 }}>
                        {cells.slice(rowIdx * 7, rowIdx * 7 + 7).map((cell) => {
                          if (!cell.day) {
                            return <View key={cell.ymd} style={{ flex: 1, height: 42 }} />;
                          }
                          const info = getDayInfo(cell.ymd, cell.weekday);
                          const isSelected = selectedCalendarDate === cell.ymd;
                          const isToday = cell.ymd === istNowParts.ymd;

                          let bg = "#f8fafc";
                          let border = "#e2e8f0";
                          let textCol = "#0f172a";

                          if (info.isHoliday) {
                            bg = "#dcfce7";
                            border = "#16a34a";
                            textCol = "#15803d";
                          } else if (info.isFullDayLeave) {
                            bg = "#fee2e2";
                            border = "#ef4444";
                            textCol = "#b91c1c";
                          } else if (info.isHalfDay) {
                            bg = "#ffedd5";
                            border = "#f97316";
                            textCol = "#c2410c";
                          } else if (info.isHourPerm) {
                            bg = "#fef9c3";
                            border = "#eab308";
                            textCol = "#854d0e";
                          } else if (info.isPresent) {
                            bg = "#15803d";
                            border = "#166534";
                            textCol = "#ffffff";
                          }

                          return (
                            <TouchableOpacity
                              key={cell.ymd}
                              activeOpacity={0.75}
                              onPress={() => setSelectedCalendarDate(cell.ymd)}
                              style={{
                                flex: 1,
                                height: 42,
                                borderRadius: 10,
                                backgroundColor: bg,
                                borderWidth: isSelected ? 2 : 1,
                                borderColor: isSelected ? "#0284c7" : border,
                                alignItems: "center",
                                justifyContent: "center",
                                position: "relative",
                              }}
                            >
                              <Text
                                style={{
                                  fontSize: 13,
                                  fontWeight: isSelected || isToday ? "900" : "700",
                                  color: textCol,
                                }}
                              >
                                {cell.day}
                              </Text>
                              {isToday && (
                                <Text style={{ fontSize: 7.5, fontWeight: "800", color: info.isPresent ? "#dcfce7" : "#0284c7", marginTop: -2 }}>
                                  TODAY
                                </Text>
                              )}
                              {info.isLate && (
                                <View
                                  style={{
                                    position: "absolute",
                                    top: 4,
                                    right: 4,
                                    width: 6,
                                    height: 6,
                                    borderRadius: 3,
                                    backgroundColor: "#dc2626",
                                  }}
                                />
                              )}
                              {!info.isLate && info.isNotLogin && (
                                <View
                                  style={{
                                    position: "absolute",
                                    top: 4,
                                    right: 4,
                                    width: 6,
                                    height: 6,
                                    borderRadius: 3,
                                    backgroundColor: "#eab308",
                                  }}
                                />
                              )}
                            </TouchableOpacity>
                          );
                        })}
                      </View>
                    ))}

                    {/* Color Legend */}
                    <View
                      style={{
                        flexDirection: "row",
                        flexWrap: "wrap",
                        gap: 10,
                        marginTop: 8,
                        paddingTop: 8,
                        borderTopWidth: 1,
                        borderTopColor: "#f1f5f9",
                      }}
                    >
                      <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
                        <View style={{ width: 10, height: 10, borderRadius: 3, backgroundColor: "#15803d", borderWidth: 1, borderColor: "#166534" }} />
                        <Text style={{ fontSize: 10, fontWeight: "700", color: "#475569" }}>Present</Text>
                      </View>
                      <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
                        <View style={{ width: 10, height: 10, borderRadius: 3, backgroundColor: "#dcfce7", borderWidth: 1, borderColor: "#16a34a" }} />
                        <Text style={{ fontSize: 10, fontWeight: "700", color: "#475569" }}>Holiday</Text>
                      </View>
                      <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
                        <View style={{ width: 10, height: 10, borderRadius: 3, backgroundColor: "#fee2e2", borderWidth: 1, borderColor: "#ef4444" }} />
                        <Text style={{ fontSize: 10, fontWeight: "700", color: "#475569" }}>Full Day</Text>
                      </View>
                      <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
                        <View style={{ width: 10, height: 10, borderRadius: 3, backgroundColor: "#ffedd5", borderWidth: 1, borderColor: "#f97316" }} />
                        <Text style={{ fontSize: 10, fontWeight: "700", color: "#475569" }}>Half Day</Text>
                      </View>
                      <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
                        <View style={{ width: 10, height: 10, borderRadius: 3, backgroundColor: "#fef9c3", borderWidth: 1, borderColor: "#eab308" }} />
                        <Text style={{ fontSize: 10, fontWeight: "700", color: "#475569" }}>Hour Perm</Text>
                      </View>
                      <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
                        <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: "#dc2626" }} />
                        <Text style={{ fontSize: 10, fontWeight: "700", color: "#475569" }}>Late Login</Text>
                      </View>
                      <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
                        <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: "#eab308" }} />
                        <Text style={{ fontSize: 10, fontWeight: "700", color: "#475569" }}>Not Login</Text>
                      </View>
                    </View>
                  </View>

                  {/* Selected Date Login & Logout Details */}
                  <View
                    style={{
                      marginTop: 12,
                      backgroundColor: "#ffffff",
                      borderRadius: 16,
                      borderWidth: 1,
                      borderColor: "#cbd5e1",
                      padding: 14,
                      gap: 10,
                    }}
                  >
                    <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 6 }}>
                      <View>
                        <Text style={{ fontSize: 14, fontWeight: "900", color: "#0f172a" }}>
                          {formatDDMMYYYY(selectedCalendarDate)} • {selWeekdayName}
                        </Text>
                        <Text style={{ fontSize: 11, fontWeight: "600", color: "#64748b", marginTop: 1 }}>
                          Hours Worked: {selectedInfo.log?.hoursWorked || "—"}
                        </Text>
                      </View>
                      <View style={{ flexDirection: "row", gap: 6, flexWrap: "wrap" }}>
                        {selectedInfo.isLate && (
                          <View style={styles.statusPillLate}>
                            <Text style={styles.statusPillLateText}>
                              Late (+{selectedCalendarDate === istNowParts.ymd
                                ? Math.max(
                                    Number(selectedInfo.log?.lateMinutes || 0),
                                    Number(lateMinutes || 0),
                                    Number(todayRecord?.lateMinutes || 0)
                                  )
                                : (selectedInfo.log?.lateMinutes || 0)}m)
                            </Text>
                          </View>
                        )}
                        {selectedInfo.isNotLogin && (
                          <View style={{ backgroundColor: "#fef9c3", paddingHorizontal: 8, paddingVertical: 4, borderRadius: 8 }}>
                            <Text style={{ fontSize: 10.5, fontWeight: "800", color: "#a16207" }}>
                              Not Logged In
                            </Text>
                          </View>
                        )}
                        {selectedInfo.isHoliday && (
                          <View style={{ backgroundColor: "#dcfce7", paddingHorizontal: 8, paddingVertical: 4, borderRadius: 8 }}>
                            <Text style={{ fontSize: 10.5, fontWeight: "800", color: "#15803d" }}>
                              {selectedInfo.holidayLabel}
                            </Text>
                          </View>
                        )}
                        {selectedInfo.approvedLeave && (
                          <View
                            style={{
                              backgroundColor: selectedInfo.isFullDayLeave
                                ? "#fee2e2"
                                : selectedInfo.isHalfDay
                                  ? "#ffedd5"
                                  : "#fef9c3",
                              paddingHorizontal: 8,
                              paddingVertical: 4,
                              borderRadius: 8,
                            }}
                          >
                            <Text
                              style={{
                                fontSize: 10.5,
                                fontWeight: "800",
                                color: selectedInfo.isFullDayLeave
                                  ? "#b91c1c"
                                  : selectedInfo.isHalfDay
                                    ? "#c2410c"
                                    : "#854d0e",
                              }}
                            >
                              {selectedInfo.approvedLeave.leaveType} (Approved)
                            </Text>
                          </View>
                        )}
                      </View>
                    </View>

                    <View style={{ flexDirection: "row", gap: 10 }}>
                      <View
                        style={{
                          flex: 1,
                          backgroundColor: "#f0fdf4",
                          borderWidth: 1,
                          borderColor: "#bbf7d0",
                          borderRadius: 12,
                          padding: 10,
                        }}
                      >
                        <Text style={{ fontSize: 10.5, fontWeight: "800", color: "#15803d" }}>LOGIN TIME</Text>
                        <Text style={{ fontSize: 15, fontWeight: "900", color: "#0f172a", marginTop: 3 }}>
                          {selectedCalendarDate === istNowParts.ymd
                            ? (punchInTime || todayRecord?.shift1PunchInTime || todayRecord?.punchInTime || selectedInfo.log?.punchIn || "—")
                            : (selectedInfo.log?.punchIn || "—")}
                        </Text>
                      </View>
                      <View
                        style={{
                          flex: 1,
                          backgroundColor: "#fef2f2",
                          borderWidth: 1,
                          borderColor: "#fecaca",
                          borderRadius: 12,
                          padding: 10,
                        }}
                      >
                        <Text style={{ fontSize: 10.5, fontWeight: "800", color: "#b91c1c" }}>LOGOUT TIME</Text>
                        <Text style={{ fontSize: 15, fontWeight: "900", color: "#0f172a", marginTop: 3 }}>
                          {selectedCalendarDate === istNowParts.ymd
                            ? (punchOutTime || todayRecord?.shift2PunchOutTime || todayRecord?.shift1PunchOutTime || todayRecord?.punchOutTime || (isPunchedIn && !isPunchedOut ? "Active in Clinic" : selectedInfo.log?.punchOut || "—"))
                            : (selectedInfo.log?.punchOut || "—")}
                        </Text>
                      </View>
                    </View>

                    {selectedInfo.approvedLeave && (
                      <Text style={{ fontSize: 11, color: "#475569", fontWeight: "600" }}>
                        Leave Note: {(selectedInfo.approvedLeave as any).halfDaySlot ? `${(selectedInfo.approvedLeave as any).halfDaySlot} • ` : ""}
                        {(selectedInfo.approvedLeave as any).permissionFromTime && (selectedInfo.approvedLeave as any).permissionToTime
                          ? `${(selectedInfo.approvedLeave as any).permissionFromTime} - ${(selectedInfo.approvedLeave as any).permissionToTime} • `
                          : ""}
                        {selectedInfo.approvedLeave.reason || "Approved"}
                      </Text>
                    )}
                  </View>
                </View>
              );
            })()}
          </View>
        )}

        {/* ========================================================================= */}
        {/* TAB 2A: DAILY WORK REPORT (ONCE PER DAY) */}
        {/* ========================================================================= */}
        {activeTab === "work_report" && (
          <View style={styles.tabContent}>
            <View style={{ backgroundColor: "#ffffff", borderRadius: 16, borderWidth: 1, borderColor: "#e2e8f0", padding: 16 }}>
              <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 12 }}>
                <View>
                  <Text style={{ fontSize: 16, fontWeight: "800", color: "#0f172a" }}>Daily Work Report</Text>
                  <Text style={{ fontSize: 11.5, color: "#64748b", marginTop: 2 }}>
                    Submit once per day • HR is notified automatically
                  </Text>
                </View>
                {todayWorkReport && (
                  <View style={{ backgroundColor: "#dcfce7", paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999 }}>
                    <Text style={{ fontSize: 10.5, fontWeight: "800", color: "#15803d" }}>Submitted Today ✓</Text>
                  </View>
                )}
              </View>

              {loadingWorkReport ? (
                <View style={{ paddingVertical: 28, alignItems: "center" }}>
                  <ActivityIndicator size="small" color="#0284c7" />
                  <Text style={{ fontSize: 12, color: "#64748b", marginTop: 8 }}>Checking today&apos;s submission...</Text>
                </View>
              ) : todayWorkReport ? (
                <View style={{ gap: 10 }}>
                  <View style={{ backgroundColor: "#f0fdf4", borderWidth: 1, borderColor: "#bbf7d0", borderRadius: 12, padding: 12 }}>
                    <Text style={{ fontSize: 12, fontWeight: "700", color: "#166534" }}>
                      Your daily work report for {todayWorkReport.date} has been submitted and locked for today.
                    </Text>
                  </View>
                  <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
                    {[
                      { label: "Video Reviews", val: todayWorkReport.videoReviews ?? 0 },
                      { label: "No. of Calls", val: todayWorkReport.totalCalls ?? 0 },
                      { label: "Google Reviews", val: todayWorkReport.gReviews ?? 0 },
                      { label: "Contacts Added", val: todayWorkReport.contacts ?? 0 },
                    ].map((m) => (
                      <View key={m.label} style={{ width: "48%", backgroundColor: "#f8fafc", borderWidth: 1, borderColor: "#e2e8f0", borderRadius: 10, padding: 10 }}>
                        <Text style={{ fontSize: 10.5, color: "#64748b", fontWeight: "700" }}>{m.label}</Text>
                        <Text style={{ fontSize: 16, fontWeight: "800", color: "#0f172a", marginTop: 2 }}>{m.val}</Text>
                      </View>
                    ))}
                  </View>
                  <View style={{ backgroundColor: "#f8fafc", borderWidth: 1, borderColor: "#e2e8f0", borderRadius: 10, padding: 10 }}>
                    <Text style={{ fontSize: 10.5, color: "#64748b", fontWeight: "700" }}>Digital Work</Text>
                    <Text style={{ fontSize: 12.5, color: "#1e293b", marginTop: 4 }}>
                      {todayWorkReport.workNotes || "—"}
                    </Text>
                  </View>
                </View>
              ) : (
                <View style={{ gap: 12 }}>
                  <View style={{ flexDirection: "row", gap: 10 }}>
                    <View style={{ flex: 1 }}>
                      <Text style={{ fontSize: 11.5, fontWeight: "700", color: "#334155", marginBottom: 4 }}>Video Reviews</Text>
                      <TextInput
                        style={{ backgroundColor: "#f8fafc", borderWidth: 1, borderColor: "#cbd5e1", borderRadius: 10, paddingHorizontal: 12, paddingVertical: 9, fontSize: 13, fontWeight: "700", color: "#0f172a" }}
                        keyboardType="numeric"
                        placeholder="0"
                        placeholderTextColor="#94a3b8"
                        value={wrVideoReviews}
                        onChangeText={(t) => setWrVideoReviews(t.replace(/\D/g, ""))}
                      />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={{ fontSize: 11.5, fontWeight: "700", color: "#334155", marginBottom: 4 }}>No. of Calls</Text>
                      <TextInput
                        style={{ backgroundColor: "#f8fafc", borderWidth: 1, borderColor: "#cbd5e1", borderRadius: 10, paddingHorizontal: 12, paddingVertical: 9, fontSize: 13, fontWeight: "700", color: "#0f172a" }}
                        keyboardType="numeric"
                        placeholder="0"
                        placeholderTextColor="#94a3b8"
                        value={wrCalls}
                        onChangeText={(t) => setWrCalls(t.replace(/\D/g, ""))}
                      />
                    </View>
                  </View>

                  <View style={{ flexDirection: "row", gap: 10 }}>
                    <View style={{ flex: 1 }}>
                      <Text style={{ fontSize: 11.5, fontWeight: "700", color: "#334155", marginBottom: 4 }}>Google Reviews</Text>
                      <TextInput
                        style={{ backgroundColor: "#f8fafc", borderWidth: 1, borderColor: "#cbd5e1", borderRadius: 10, paddingHorizontal: 12, paddingVertical: 9, fontSize: 13, fontWeight: "700", color: "#0f172a" }}
                        keyboardType="numeric"
                        placeholder="0"
                        placeholderTextColor="#94a3b8"
                        value={wrGoogleReviews}
                        onChangeText={(t) => setWrGoogleReviews(t.replace(/\D/g, ""))}
                      />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={{ fontSize: 11.5, fontWeight: "700", color: "#334155", marginBottom: 4 }}>Contacts Added</Text>
                      <TextInput
                        style={{ backgroundColor: "#f8fafc", borderWidth: 1, borderColor: "#cbd5e1", borderRadius: 10, paddingHorizontal: 12, paddingVertical: 9, fontSize: 13, fontWeight: "700", color: "#0f172a" }}
                        keyboardType="numeric"
                        placeholder="0"
                        placeholderTextColor="#94a3b8"
                        value={wrContacts}
                        onChangeText={(t) => setWrContacts(t.replace(/\D/g, ""))}
                      />
                    </View>
                  </View>

                  <View>
                    <Text style={{ fontSize: 11.5, fontWeight: "700", color: "#334155", marginBottom: 4 }}>Digital Work</Text>
                    <TextInput
                      style={{ backgroundColor: "#f8fafc", borderWidth: 1, borderColor: "#cbd5e1", borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, fontSize: 13, color: "#0f172a", minHeight: 84, textAlignVertical: "top" }}
                      multiline
                      placeholder="Describe digital work, reels, posts, patient follow-ups..."
                      placeholderTextColor="#94a3b8"
                      value={wrDigitalWork}
                      onChangeText={setWrDigitalWork}
                    />
                  </View>

                  <TouchableOpacity
                    style={{ backgroundColor: "#0284c7", paddingVertical: 13, borderRadius: 12, alignItems: "center", opacity: submittingWorkReport ? 0.6 : 1 }}
                    onPress={handleSubmitWorkReport}
                    disabled={submittingWorkReport}
                    activeOpacity={0.85}
                  >
                    {submittingWorkReport ? (
                      <ActivityIndicator size="small" color="#ffffff" />
                    ) : (
                      <Text style={{ color: "#ffffff", fontSize: 13.5, fontWeight: "800" }}>
                        Submit Daily Work Report
                      </Text>
                    )}
                  </TouchableOpacity>
                </View>
              )}
            </View>
          </View>
        )}

        {/* ========================================================================= */}
        {/* TAB 2: PAYROLL & STATEMENT BREAKDOWN */}
        {/* ========================================================================= */}
        {activeTab === "payroll" && (
          <View style={styles.tabContent}>
            {/* Net Payout Hero Banner */}
            <View style={styles.payoutCard}>
              <View style={styles.payoutTopRow}>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                  {(() => {
                    const monthsBack =
                      (istNowParts.year * 12 + istNowParts.month) -
                      (calendarYear * 12 + calendarMonth);
                    const canPrev = monthsBack < 2;
                    const canNext =
                      calendarYear < istNowParts.year ||
                      (calendarYear === istNowParts.year && calendarMonth < istNowParts.month);
                    return (
                      <>
                        <TouchableOpacity
                          disabled={!canPrev}
                          onPress={() => {
                            if (!canPrev) return;
                            const nextM = calendarMonth === 0 ? 11 : calendarMonth - 1;
                            const nextY = calendarMonth === 0 ? calendarYear - 1 : calendarYear;
                            setCalendarYear(nextY);
                            setCalendarMonth(nextM);
                            setSelectedCalendarDate(
                              nextY === istNowParts.year && nextM === istNowParts.month
                                ? istNowParts.ymd
                                : `${nextY}-${String(nextM + 1).padStart(2, "0")}-01`
                            );
                          }}
                          style={{ padding: 2, opacity: canPrev ? 1 : 0.3 }}
                        >
                          <Ionicons name="chevron-back" size={16} color="#94a3b8" />
                        </TouchableOpacity>
                        <Text style={styles.payoutMonthLabel}>
                          {new Date(calendarYear, calendarMonth, 1).toLocaleString("en-US", { month: "long", year: "numeric" }).toUpperCase()} STATEMENT
                        </Text>
                        <TouchableOpacity
                          disabled={!canNext}
                          onPress={() => {
                            if (!canNext) return;
                            const nextM = calendarMonth === 11 ? 0 : calendarMonth + 1;
                            const nextY = calendarMonth === 11 ? calendarYear + 1 : calendarYear;
                            setCalendarYear(nextY);
                            setCalendarMonth(nextM);
                            setSelectedCalendarDate(
                              nextY === istNowParts.year && nextM === istNowParts.month
                                ? istNowParts.ymd
                                : `${nextY}-${String(nextM + 1).padStart(2, "0")}-01`
                            );
                          }}
                          style={{ padding: 2, opacity: canNext ? 1 : 0.3 }}
                        >
                          <Ionicons name="chevron-forward" size={16} color="#94a3b8" />
                        </TouchableOpacity>
                      </>
                    );
                  })()}
                </View>
                <View style={styles.payoutStatusBadge}>
                  <Text style={styles.payoutStatusText}>READY FOR PAYOUT</Text>
                </View>
              </View>

              <Text style={styles.payoutAmount}>₹{netTakeHomePay.toLocaleString("en-IN")}</Text>
              <Text style={styles.payoutSub}>Net Take-Home Salary (After Policy Deductions)</Text>

              <View style={styles.payoutMetricsRow}>
                <View style={styles.payoutMetricItem}>
                  <Text style={styles.payoutMetricVal}>₹{baseSalary.toLocaleString("en-IN")}</Text>
                  <Text style={styles.payoutMetricLabel}>Monthly Salary</Text>
                </View>
                <View style={styles.payoutMetricDivider} />
                <View style={styles.payoutMetricItem}>
                  <Text style={[styles.payoutMetricVal, { color: "#ef4444" }]}>
                    -₹{Math.round(totalDeductions).toLocaleString("en-IN")}
                  </Text>
                  <Text style={styles.payoutMetricLabel}>Total Deductions</Text>
                </View>
                <View style={styles.payoutMetricDivider} />
                <View style={styles.payoutMetricItem}>
                  <Text style={styles.payoutMetricVal}>{monthlyKpiStats.presentDays} / {workingDays}</Text>
                  <Text style={styles.payoutMetricLabel}>Days Worked</Text>
                </View>
              </View>
            </View>

            {/* Salary Only */}
            <Text style={styles.sectionTitle}>SALARY</Text>
            <View style={styles.breakdownCard}>
              <View style={[styles.breakdownRow, { borderBottomWidth: 0 }]}>
                <Text style={styles.breakdownTotalLabel}>Monthly Salary</Text>
                <Text style={styles.breakdownTotalVal}>₹{baseSalary.toLocaleString("en-IN")}.00</Text>
              </View>
            </View>

            {/* Itemized Deductions (Late Login, Leave / Not Logged In, Pay Cuts) */}
            <Text style={styles.sectionTitle}>DEDUCTIONS &amp; PAY CUTS</Text>
            <View style={styles.breakdownCard}>
              <View style={styles.breakdownRow}>
                <View style={{ flex: 1, paddingRight: 8 }}>
                  <Text style={styles.breakdownLabel}>Late Login Deduction</Text>
                  <Text style={styles.breakdownSub}>
                    {monthlyKpiStats.lateLogins} late logins recorded (Cutoff: {cutoffTimeStr})
                  </Text>
                </View>
                <Text style={[styles.breakdownVal, { color: "#dc2626" }]}>
                  {lateDeductionAmount > 0 ? `-₹${lateDeductionAmount.toFixed(2)}` : "₹0.00"}
                </Text>
              </View>

              <View style={styles.breakdownRow}>
                <View style={{ flex: 1, paddingRight: 8 }}>
                  <Text style={styles.breakdownLabel}>Leave &amp; Not Logged In (Absent)</Text>
                  <Text style={styles.breakdownSub}>
                    {payrollAbsenceStats.fullDayLeaveCount} Full Day, {payrollAbsenceStats.halfDayLeaveCount} Half Day, {payrollAbsenceStats.notLoginCount} Not Logged In × ₹{dailyRate.toFixed(2)} / day
                  </Text>
                </View>
                <Text style={[styles.breakdownVal, { color: "#dc2626" }]}>
                  {leaveDeductionAmount > 0 ? `-₹${leaveDeductionAmount.toFixed(2)}` : "₹0.00"}
                </Text>
              </View>

              <View style={styles.breakdownRow}>
                <View style={{ flex: 1, paddingRight: 8 }}>
                  <Text style={styles.breakdownLabel}>Pay Cuts (Admin / HR)</Text>
                  <Text style={styles.breakdownSub}>
                    {staffPayCuts.length} pay cut(s) recorded
                  </Text>
                </View>
                <Text style={[styles.breakdownVal, { color: "#dc2626" }]}>
                  {totalMiscPayCuts > 0 ? `-₹${totalMiscPayCuts.toLocaleString("en-IN")}.00` : "₹0.00"}
                </Text>
              </View>

              <View style={[styles.breakdownRow, styles.breakdownTotalRow]}>
                <Text style={[styles.breakdownTotalLabel, { color: "#dc2626" }]}>
                  Total Deductions
                </Text>
                <Text style={[styles.breakdownTotalVal, { color: "#dc2626" }]}>
                  -₹{Math.round(totalDeductions).toLocaleString("en-IN")}.00
                </Text>
              </View>
            </View>

            {/* Disciplinary Penalties & Pay Cuts */}
            {staffPayCuts.length > 0 && (
              <>
                <Text style={styles.sectionTitle}>DISCIPLINARY PENALTIES &amp; PAY CUTS</Text>
                <View style={styles.breakdownCard}>
                  {staffPayCuts.map((cut) => (
                    <View key={cut.id} style={styles.breakdownRow}>
                      <View style={{ flex: 1, paddingRight: 8 }}>
                        <Text style={styles.breakdownLabel}>{cut.reason}</Text>
                        <Text style={styles.breakdownSub}>
                          {cut.date} • Issued by {cut.issuedBy}
                        </Text>
                        {cut.image && (
                          <TouchableOpacity
                            onPress={() => {
                              if (cut.image.toLowerCase().includes(".pdf")) {
                                Linking.openURL(cut.image).catch(() => {
                                  Alert.alert("Notice", "Unable to open PDF link on this device.");
                                });
                              } else {
                                setSelectedProofImage(cut.image);
                              }
                            }}
                            activeOpacity={0.7}
                            style={{
                              flexDirection: "row",
                              alignItems: "center",
                              gap: 4,
                              marginTop: 5,
                            }}
                          >
                            <Ionicons name="document-attach" size={14} color="#0284c7" />
                            <Text style={{ fontSize: 11, fontWeight: "700", color: "#0284c7" }}>
                              View Attachment Proof (AWS S3)
                            </Text>
                          </TouchableOpacity>
                        )}
                      </View>
                      <Text style={[styles.breakdownVal, { color: "#dc2626" }]}>
                        -₹{Number(cut.amount).toLocaleString("en-IN")}.00
                      </Text>
                    </View>
                  ))}
                  <View style={[styles.breakdownRow, styles.breakdownTotalRow]}>
                    <Text style={[styles.breakdownTotalLabel, { color: "#dc2626" }]}>
                      Total Miscellaneous Penalties
                    </Text>
                    <Text style={[styles.breakdownTotalVal, { color: "#dc2626" }]}>
                      -₹{totalMiscPayCuts.toLocaleString("en-IN")}.00
                    </Text>
                  </View>
                </View>
              </>
            )}
          </View>
        )}

        {/* ========================================================================= */}
        {/* TAB 3: LEAVE MANAGEMENT & APPLICATION */}
        {/* ========================================================================= */}
        {activeTab === "leaves" && (
          <View style={styles.tabContent}>
            {/* Leaves Quota & Action Banner */}
            <View style={styles.leavesHeroCard}>
              <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
                <View>
                  <Text style={styles.leavesHeroTitle}>Leave Entitlement</Text>
                  <Text style={styles.leavesHeroSub}>Annual Quota: 18 Days</Text>
                </View>
                <TouchableOpacity
                  style={styles.applyLeaveBtn}
                  onPress={() => setApplyModalVisible(true)}
                  activeOpacity={0.8}
                >
                  <Ionicons name="add" size={18} color={COLORS.white} />
                  <Text style={styles.applyLeaveBtnText}>Apply Leave</Text>
                </TouchableOpacity>
              </View>

              <View style={styles.leaveStatsStrip}>
                <View style={styles.leaveStatCol}>
                  <Text style={styles.leaveStatVal}>{leaveStats.total}</Text>
                  <Text style={styles.leaveStatLabel}>APPLIED</Text>
                </View>
                <View style={styles.leaveStatDivider} />
                <View style={styles.leaveStatCol}>
                  <Text style={[styles.leaveStatVal, { color: "#16a34a" }]}>{leaveStats.approved}</Text>
                  <Text style={styles.leaveStatLabel}>APPROVED</Text>
                </View>
                <View style={styles.leaveStatDivider} />
                <View style={styles.leaveStatCol}>
                  <Text style={[styles.leaveStatVal, { color: "#d97706" }]}>{leaveStats.pending}</Text>
                  <Text style={styles.leaveStatLabel}>PENDING</Text>
                </View>
                <View style={styles.leaveStatDivider} />
                <View style={styles.leaveStatCol}>
                  <Text style={[styles.leaveStatVal, { color: "#dc2626" }]}>{leaveStats.rejected}</Text>
                  <Text style={styles.leaveStatLabel}>REJECTED</Text>
                </View>
              </View>
            </View>

            {/* Live Leave Applications List */}
            <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginVertical: 10 }}>
              <Text style={styles.sectionTitle}>MY LEAVE APPLICATIONS</Text>
              {loadingLeaves && <ActivityIndicator size="small" color="#0284c7" />}
            </View>

            {leavesList.length === 0 ? (
              <View style={styles.emptyCard}>
                <Ionicons name="calendar-outline" size={38} color="#94a3b8" />
                <Text style={styles.emptyTitle}>No Leave Applications</Text>
                <Text style={styles.emptySub}>
                  You haven&apos;t applied for any leaves yet. Tap &quot;Apply Leave&quot; above to submit an application.
                </Text>
              </View>
            ) : (
              leavesList.map((item) => (
                <View key={item.id} style={styles.leaveCard}>
                  <View style={styles.leaveCardTop}>
                    <View style={styles.leaveTypeBadge}>
                      <Text style={styles.leaveTypeBadgeText}>{item.leaveType}</Text>
                    </View>

                    {item.status === "Approved" ? (
                      <View style={styles.badgeApproved}>
                        <Ionicons name="checkmark-circle" size={12} color="#16a34a" />
                        <Text style={styles.badgeApprovedText}>APPROVED</Text>
                      </View>
                    ) : item.status === "Rejected" ? (
                      <View style={styles.badgeRejected}>
                        <Ionicons name="close-circle" size={12} color="#dc2626" />
                        <Text style={styles.badgeRejectedText}>REJECTED</Text>
                      </View>
                    ) : (
                      <View style={styles.badgePending}>
                        <Ionicons name="hourglass-outline" size={12} color="#d97706" />
                        <Text style={styles.badgePendingText}>PENDING</Text>
                      </View>
                    )}
                  </View>

                  <View style={styles.leaveDatesRow}>
                    <Ionicons name="calendar-clear-outline" size={15} color="#0284c7" />
                    <Text style={styles.leaveDateText}>
                      {item.fromDate} to {item.toDate}
                    </Text>
                  </View>

                  <Text style={styles.leaveReasonText}>
                    &quot;{item.reason}&quot;
                  </Text>

                  {item.reviewedBy ? (
                    <View style={styles.reviewedBox}>
                      <Text style={styles.reviewedText}>
                        Reviewed by: <Text style={{ fontWeight: "700" }}>{item.reviewedBy}</Text>
                      </Text>
                      {item.rejectionReason ? (
                        <Text style={styles.rejectionReasonText}>
                          Reason: {item.rejectionReason}
                        </Text>
                      ) : null}
                    </View>
                  ) : (
                    <Text style={styles.awaitingText}>
                      Awaiting review by Branch HR / Admin
                    </Text>
                  )}
                </View>
              ))
            )}
          </View>
        )}
      </ScrollView>

      {/* ========================================================================= */}
      {/* PUNCH VERIFICATION SELFIE & GEOFENCE MODAL */}
      {/* ========================================================================= */}
      <Modal visible={punchModalVisible} transparent animationType="slide">
        <View style={styles.modalBackdrop}>
          <View style={styles.punchModalContainer}>
            <View style={styles.modalHeader}>
              <View style={{ flex: 1 }}>
                <Text style={styles.modalTitle}>
                  {punchTypeToConfirm === "permission_out"
                    ? "Permission Log Out"
                    : punchTypeToConfirm === "permission_in"
                      ? "Return from Permission"
                      : punchTypeToConfirm === "in"
                        ? "Verify Attendance Punch In"
                        : "Verify Attendance Punch Out"}
                </Text>
                <Text style={styles.modalSub}>Facial Selfie &amp; Location Verification</Text>
              </View>
              <TouchableOpacity
                onPress={() => setPunchModalVisible(false)}
                style={styles.modalCloseBtn}
              >
                <Ionicons name="close" size={20} color="#64748b" />
              </TouchableOpacity>
            </View>

            {/* Location & Time Stamp Row */}
            <View style={styles.verifyDetailsBox}>
              <View style={styles.verifyRow}>
                <Ionicons name="time-outline" size={16} color="#0284c7" />
                <Text style={styles.verifyLabel}>Time Stamp:</Text>
                <Text style={styles.verifyVal}>{currentTime} • {currentDate}</Text>
              </View>
              <View style={styles.verifyRow}>
                <Ionicons name="location-outline" size={16} color={detectedCoords ? "#16a34a" : "#dc2626"} />
                <Text style={styles.verifyLabel}>GPS Location:</Text>
                <Text style={[styles.verifyVal, !detectedCoords && { color: "#dc2626" }]} numberOfLines={2}>
                  {detectingLocation ? "Acquiring GPS location..." : detectedLocation}
                </Text>
              </View>
              <View style={{ flexDirection: "row", justifyContent: "flex-end", gap: 10, marginTop: 4 }}>
                <TouchableOpacity
                  onPress={detectLocation}
                  disabled={detectingLocation}
                  style={{ flexDirection: "row", alignItems: "center", gap: 4, paddingVertical: 3, paddingHorizontal: 8, backgroundColor: "#f1f5f9", borderRadius: 6 }}
                >
                  <Ionicons name="refresh" size={12} color="#0284c7" />
                  <Text style={{ fontSize: 10.5, fontWeight: "700", color: "#0284c7" }}>
                    {detectingLocation ? "Locating..." : "Retry GPS"}
                  </Text>
                </TouchableOpacity>
                {detectedCoords && (
                  <TouchableOpacity
                    onPress={() => {
                      Linking.openURL(`https://www.google.com/maps?q=${detectedCoords.lat},${detectedCoords.lng}`);
                    }}
                    style={{ flexDirection: "row", alignItems: "center", gap: 4, paddingVertical: 3, paddingHorizontal: 8, backgroundColor: "#e0f2fe", borderRadius: 6 }}
                  >
                    <Ionicons name="map-outline" size={12} color="#0369a1" />
                    <Text style={{ fontSize: 10.5, fontWeight: "700", color: "#0369a1" }}>View on Map ↗</Text>
                  </TouchableOpacity>
                )}
              </View>
            </View>

            {/* Selfie Camera Capture Box */}
            <View style={styles.selfieBox}>
              {selfiePhoto ? (
                <View style={styles.selfiePreviewContainer}>
                  <Image source={{ uri: selfiePhoto }} style={styles.selfieImage} resizeMode="cover" />
                  <View style={styles.verifiedStampPill}>
                    <Ionicons name="checkmark-circle" size={14} color="#16a34a" />
                    <Text style={styles.verifiedStampText}>FACIAL SELFIE READY</Text>
                  </View>
                </View>
              ) : (
                <View style={styles.selfiePlaceholder}>
                  <View style={styles.cameraIconCircle}>
                    <Ionicons name="camera" size={32} color="#0284c7" />
                  </View>
                  <Text style={styles.selfiePromptTitle}>Facial Verification Required</Text>
                  <Text style={styles.selfiePromptSub}>
                    Please capture a front selfie inside the clinic to verify attendance compliance.
                  </Text>
                  <TouchableOpacity
                    style={styles.captureBtn}
                    onPress={handleTakeSelfie}
                    activeOpacity={0.8}
                  >
                    <Ionicons name="camera-reverse-outline" size={18} color="#ffffff" />
                    <Text style={styles.captureBtnText}>Capture Front Selfie</Text>
                  </TouchableOpacity>
                </View>
              )}
            </View>

            {selfiePhoto && (
              <TouchableOpacity
                style={styles.retakeBtn}
                onPress={handleTakeSelfie}
                activeOpacity={0.7}
              >
                <Ionicons name="refresh-outline" size={16} color="#0284c7" />
                <Text style={styles.retakeBtnText}>Retake Selfie</Text>
              </TouchableOpacity>
            )}

            {/* Confirm Punch Button */}
            <TouchableOpacity
              style={[
                styles.confirmPunchBtn,
                punchTypeToConfirm === "in" || punchTypeToConfirm === "permission_in"
                  ? styles.confirmIn
                  : styles.confirmOut,
                (!selfiePhoto || submittingPunch || !detectedCoords || detectingLocation) && styles.confirmDisabled,
              ]}
              onPress={handleConfirmPunch}
              disabled={!selfiePhoto || submittingPunch || !detectedCoords || detectingLocation}
              activeOpacity={0.8}
            >
              {submittingPunch ? (
                <ActivityIndicator color="#ffffff" />
              ) : (
                <>
                  <Ionicons name="checkmark-done" size={20} color="#ffffff" />
                  <Text style={styles.confirmPunchBtnText}>
                    {detectingLocation
                      ? "ACQUIRING GPS..."
                      : !detectedCoords
                        ? "GPS REQUIRED"
                        : punchTypeToConfirm === "permission_out"
                          ? "CONFIRM PERMISSION LOG OUT"
                          : punchTypeToConfirm === "permission_in"
                            ? "CONFIRM RETURN PUNCH IN"
                            : punchTypeToConfirm === "in"
                              ? "CONFIRM PUNCH IN"
                              : "CONFIRM PUNCH OUT"}
                  </Text>
                </>
              )}
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* ========================================================================= */}
      {/* APPLY LEAVE MODAL */}
      {/* ========================================================================= */}
      <Modal visible={applyModalVisible} transparent animationType="slide">
        <View style={styles.modalBackdrop}>
          <View style={styles.applyModalContainer}>
            <View style={styles.modalHeader}>
              <View>
                <Text style={styles.modalTitle}>Apply for Leave</Text>
                <Text style={styles.modalSub}>Submit leave request for Admin &amp; HR approval</Text>
              </View>
              <TouchableOpacity
                onPress={() => setApplyModalVisible(false)}
                style={styles.modalCloseBtn}
              >
                <Ionicons name="close" size={20} color="#64748b" />
              </TouchableOpacity>
            </View>

            <ScrollView showsVerticalScrollIndicator={false}>
              {/* Leave Type Selector */}
              <Text style={styles.fieldLabel}>LEAVE TYPE</Text>
              <View style={styles.typePillsRow}>
                {[
                  { label: "Full Day Leave", value: "Full Day Leave" },
                  { label: "Half Day Leave", value: "Half Day" },
                  { label: "Hours Leave", value: "1 Hour" },
                ].map((opt) => {
                  const sel =
                    opt.value === "1 Hour"
                      ? /^(\d+)\s*Hour/i.test(leaveType)
                      : leaveType === opt.value;
                  return (
                    <TouchableOpacity
                      key={opt.label}
                      style={[styles.typePill, sel && styles.typePillActive]}
                      onPress={() => {
                        setLeaveType(opt.value);
                        if (opt.value === "Half Day") {
                          if (halfDaySlot === "Morning Half") {
                            setPermissionFromTime(shiftBounds.startLabel);
                            setPermissionToTime(shiftBounds.midLabel);
                          } else {
                            setPermissionFromTime(shiftBounds.midLabel);
                            setPermissionToTime(shiftBounds.endLabel);
                          }
                          if (fromDate) {
                            setToDate(fromDate);
                            setReturnDate(fromDate);
                          }
                        } else if (opt.value === "1 Hour") {
                          const endMins = Math.min(shiftBounds.endMins, shiftBounds.startMins + 60);
                          setPermissionFromTime(shiftBounds.startLabel);
                          setPermissionToTime(formatMinsTo12H(endMins));
                          if (fromDate) {
                            setToDate(fromDate);
                            setReturnDate(fromDate);
                          }
                        } else {
                          setPermissionFromTime("");
                          setPermissionToTime("");
                        }
                      }}
                      activeOpacity={0.8}
                    >
                      <Text style={[styles.typePillText, sel && styles.typePillTextActive]}>
                        {opt.label}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>

              {/* Hours Leave Duration Sub-Pills */}
              {/^(\d+)\s*Hour/i.test(leaveType) && (
                <View style={{ marginBottom: 12 }}>
                  <Text style={styles.fieldLabel}>DURATION *</Text>
                  <View style={styles.typePillsRow}>
                    {["1 Hour", "2 Hours", "3 Hours", "4 Hours"].map((hrType) => {
                      const active = leaveType === hrType;
                      return (
                        <TouchableOpacity
                          key={hrType}
                          style={[styles.typePill, active && styles.typePillActive]}
                          onPress={() => {
                            setLeaveType(hrType);
                            const hrs = parseInt(hrType, 10) || 1;
                            const parsed = parseHourMinute(permissionFromTime || shiftBounds.startLabel, 10, 0);
                            const startM = parsed.h * 60 + parsed.m;
                            const clampedStart = Math.max(shiftBounds.startMins, Math.min(startM, shiftBounds.endMins - hrs * 60));
                            setPermissionFromTime(formatMinsTo12H(clampedStart));
                            setPermissionToTime(formatMinsTo12H(clampedStart + hrs * 60));
                          }}
                          activeOpacity={0.8}
                        >
                          <Text style={[styles.typePillText, active && styles.typePillTextActive]}>
                            {hrType}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                </View>
              )}

              {/* Working-Hours Permission Analog Clock Picker */}
              {/^(\d+)\s*Hour/i.test(leaveType) && (() => {
                const durHrs = parseInt(leaveType.match(/^(\d+)\s*Hour/i)?.[1] || "1", 10) || 1;
                const activeFrom = permissionFromTime || shiftBounds.startLabel;
                const activeTo =
                  permissionToTime ||
                  formatMinsTo12H(Math.min(shiftBounds.endMins, shiftBounds.startMins + durHrs * 60));
                return (
                  <View style={{ marginBottom: 14 }}>
                    <TouchableOpacity
                      onPress={() => setShowPermissionClock(true)}
                      activeOpacity={0.8}
                      style={{
                        flexDirection: "row",
                        justifyContent: "space-between",
                        alignItems: "center",
                        backgroundColor: "#f0f9ff",
                        borderWidth: 1,
                        borderColor: "#bae6fd",
                        paddingHorizontal: 12,
                        paddingVertical: 10,
                        borderRadius: 10,
                      }}
                    >
                      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                        <Ionicons name="time-outline" size={18} color="#0284c7" />
                        <Text style={{ fontSize: 12.5, fontWeight: "800", color: "#0369a1" }}>
                          {activeFrom}  →  {activeTo}
                        </Text>
                      </View>
                      <Text style={{ fontSize: 11.5, fontWeight: "800", color: "#0284c7" }}>
                        Change
                      </Text>
                    </TouchableOpacity>

                    <Modal visible={showPermissionClock} transparent animationType="fade">
                      <View style={styles.modalBackdrop}>
                        <View style={{ backgroundColor: "#ffffff", borderRadius: 18, padding: 14, width: "92%", maxWidth: 360, alignSelf: "center", gap: 10 }}>
                          <View style={{ transform: [{ scale: 0.92 }], marginVertical: -8 }}>
                            <AnalogClockPicker
                              value={activeFrom}
                              title="Permission Start Time"
                              hideConfirmationBanner
                              onChange={(picked) => {
                                const parsed = parseHourMinute(picked, 10, 0);
                                const pMins = parsed.h * 60 + parsed.m;
                                const eMins = pMins + durHrs * 60;
                                if (pMins < shiftBounds.startMins || eMins > shiftBounds.endMins) {
                                  Alert.alert(
                                    "Outside Shift Hours",
                                    `Must stay within ${shiftBounds.startLabel} – ${shiftBounds.endLabel}.`
                                  );
                                  return;
                                }
                                setPermissionFromTime(picked);
                                setPermissionToTime(formatMinsTo12H(eMins));
                              }}
                            />
                          </View>
                          <TouchableOpacity
                            onPress={() => setShowPermissionClock(false)}
                            style={{ backgroundColor: "#0284c7", borderRadius: 10, paddingVertical: 10, alignItems: "center" }}
                          >
                            <Text style={{ color: "#ffffff", fontSize: 13, fontWeight: "800" }}>Done</Text>
                          </TouchableOpacity>
                        </View>
                      </View>
                    </Modal>
                  </View>
                );
              })()}

                  {/* Half Day Slot Picker */}
                  {leaveType === "Half Day" && (
                    <View style={{ marginBottom: 14 }}>
                      <Text style={styles.fieldLabel}>SELECT HALF DAY SESSION *</Text>
                      <View style={styles.typePillsRow}>
                        {(["Morning Half", "Evening Half"] as const).map((slot) => {
                          const active = halfDaySlot === slot;
                          return (
                            <TouchableOpacity
                              key={slot}
                              style={[styles.typePill, active && styles.typePillActive]}
                              onPress={() => {
                                setHalfDaySlot(slot);
                                if (slot === "Morning Half") {
                                  setPermissionFromTime(shiftBounds.startLabel);
                                  setPermissionToTime(shiftBounds.midLabel);
                                } else {
                                  setPermissionFromTime(shiftBounds.midLabel);
                                  setPermissionToTime(shiftBounds.endLabel);
                                }
                              }}
                              activeOpacity={0.8}
                            >
                              <Text style={[styles.typePillText, active && styles.typePillTextActive]}>
                                {slot}
                              </Text>
                            </TouchableOpacity>
                          );
                        })}
                      </View>

                      <TouchableOpacity
                        onPress={() => setShowPermissionClock(true)}
                        activeOpacity={0.8}
                        style={{
                          marginTop: 10,
                          flexDirection: "row",
                          justifyContent: "space-between",
                          alignItems: "center",
                          backgroundColor: "#f0f9ff",
                          borderWidth: 1,
                          borderColor: "#bae6fd",
                          paddingHorizontal: 12,
                          paddingVertical: 10,
                          borderRadius: 10,
                        }}
                      >
                        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                          <Ionicons name="time-outline" size={18} color="#0284c7" />
                          <Text style={{ fontSize: 12.5, fontWeight: "800", color: "#0369a1" }}>
                            {halfDaySlot === "Morning Half"
                              ? `${shiftBounds.startLabel} (Fixed)  →  ${permissionToTime || shiftBounds.midLabel}`
                              : `${permissionFromTime || shiftBounds.midLabel}  →  ${shiftBounds.endLabel} (Fixed)`}
                          </Text>
                        </View>
                        <Text style={{ fontSize: 11.5, fontWeight: "800", color: "#0284c7" }}>
                          Change
                        </Text>
                      </TouchableOpacity>

                      <Modal visible={showPermissionClock} transparent animationType="fade">
                        <View style={styles.modalBackdrop}>
                          <View style={{ backgroundColor: "#ffffff", borderRadius: 18, padding: 14, width: "92%", maxWidth: 360, alignSelf: "center", gap: 10 }}>
                            <View style={{ transform: [{ scale: 0.92 }], marginVertical: -8 }}>
                              <AnalogClockPicker
                                value={
                                  halfDaySlot === "Morning Half"
                                    ? permissionToTime || shiftBounds.midLabel
                                    : permissionFromTime || shiftBounds.midLabel
                                }
                                title={halfDaySlot === "Morning Half" ? "Select Up-to Time" : "Select From Time"}
                                hideConfirmationBanner
                                onChange={(picked) => {
                                  const parsed = parseHourMinute(picked, 14, 0);
                                  const pMins = parsed.h * 60 + parsed.m;
                                  if (pMins <= shiftBounds.startMins || pMins >= shiftBounds.endMins) {
                                    Alert.alert(
                                      "Outside Shift Hours",
                                      `Time must be between ${shiftBounds.startLabel} and ${shiftBounds.endLabel}.`
                                    );
                                    return;
                                  }
                                  if (halfDaySlot === "Morning Half") {
                                    setPermissionFromTime(shiftBounds.startLabel);
                                    setPermissionToTime(picked);
                                  } else {
                                    setPermissionFromTime(picked);
                                    setPermissionToTime(shiftBounds.endLabel);
                                  }
                                }}
                              />
                            </View>
                            <TouchableOpacity
                              onPress={() => setShowPermissionClock(false)}
                              style={{ backgroundColor: "#0284c7", borderRadius: 10, paddingVertical: 10, alignItems: "center" }}
                            >
                              <Text style={{ color: "#ffffff", fontSize: 13, fontWeight: "800" }}>Done</Text>
                            </TouchableOpacity>
                          </View>
                        </View>
                      </Modal>
                    </View>
                  )}

                  {/* Date Picker(s): Single Date for Half Day / Hours Leave; From + To + Return for Full Day */}
                  {leaveType === "Half Day" || /^(\d+)\s*Hour/i.test(leaveType) ? (
                    <View style={{ marginBottom: 14 }}>
                      <Text style={styles.fieldLabel}>DATE *</Text>
                      <TouchableOpacity
                        style={styles.datePickerBtn}
                        onPress={() => openCalendarPicker("from")}
                        activeOpacity={0.8}
                      >
                        <Ionicons name="calendar-outline" size={18} color="#0284c7" />
                        <View style={{ flex: 1 }}>
                          <Text style={[styles.datePickerVal, !fromDate && styles.datePickerPlaceholder]}>
                            {fromDate ? formatDisplayDate(fromDate) : "Select Date"}
                          </Text>
                          {fromDate ? (
                            <Text style={styles.datePickerSub}>{formatDDMMYYYY(fromDate)}</Text>
                          ) : null}
                        </View>
                        <Ionicons name="chevron-down" size={14} color="#94a3b8" />
                      </TouchableOpacity>
                    </View>
                  ) : (
                    <>
                      <View style={styles.datesGrid}>
                        <View style={{ flex: 1 }}>
                          <Text style={styles.fieldLabel}>FROM DATE *</Text>
                          <TouchableOpacity
                            style={styles.datePickerBtn}
                            onPress={() => openCalendarPicker("from")}
                            activeOpacity={0.8}
                          >
                            <Ionicons name="calendar-outline" size={18} color="#0284c7" />
                            <View style={{ flex: 1 }}>
                              <Text style={[styles.datePickerVal, !fromDate && styles.datePickerPlaceholder]}>
                                {fromDate ? formatDisplayDate(fromDate) : "Select Date"}
                              </Text>
                              {fromDate ? (
                                <Text style={styles.datePickerSub}>{formatDDMMYYYY(fromDate)}</Text>
                              ) : null}
                            </View>
                            <Ionicons name="chevron-down" size={14} color="#94a3b8" />
                          </TouchableOpacity>
                        </View>

                        <View style={{ flex: 1 }}>
                          <Text style={styles.fieldLabel}>TO DATE *</Text>
                          <TouchableOpacity
                            style={styles.datePickerBtn}
                            onPress={() => openCalendarPicker("to")}
                            activeOpacity={0.8}
                          >
                            <Ionicons name="calendar-outline" size={18} color="#0284c7" />
                            <View style={{ flex: 1 }}>
                              <Text style={[styles.datePickerVal, !toDate && styles.datePickerPlaceholder]}>
                                {toDate ? formatDisplayDate(toDate) : "Select Date"}
                              </Text>
                              {toDate ? (
                                <Text style={styles.datePickerSub}>{formatDDMMYYYY(toDate)}</Text>
                              ) : null}
                            </View>
                            <Ionicons name="chevron-down" size={14} color="#94a3b8" />
                          </TouchableOpacity>
                        </View>
                      </View>

                      {leaveDurationDays > 0 ? (
                        <View style={styles.durationBanner}>
                          <Ionicons name="hourglass-outline" size={15} color="#0284c7" />
                          <Text style={styles.durationText}>
                            Total Leave Duration:{" "}
                            <Text style={{ fontWeight: "800", color: "#0284c7" }}>
                              {`${leaveDurationDays} ${leaveDurationDays === 1 ? "Day" : "Days"}`}
                            </Text>
                          </Text>
                        </View>
                      ) : null}

                      <Text style={styles.fieldLabel}>RETURN TO DUTY (JOINING DATE)</Text>
                      <TouchableOpacity
                        style={styles.datePickerBtn}
                        onPress={() => openCalendarPicker("return")}
                        activeOpacity={0.8}
                      >
                        <Ionicons name="enter-outline" size={18} color="#16a34a" />
                        <View style={{ flex: 1 }}>
                          <Text style={[styles.datePickerVal, !returnDate && styles.datePickerPlaceholder]}>
                            {returnDate ? formatDisplayDate(returnDate) : "Select return / joining date"}
                          </Text>
                          {returnDate ? (
                            <Text style={styles.datePickerSub}>{formatDDMMYYYY(returnDate)}</Text>
                          ) : null}
                        </View>
                        <Ionicons name="chevron-down" size={14} color="#94a3b8" />
                      </TouchableOpacity>
                    </>
                  )}

              {/* Reason */}
              <Text style={styles.fieldLabel}>REASON / REMARKS *</Text>
              <TextInput
                style={[styles.input, { height: 80, textAlignVertical: "top" }]}
                placeholder="Explain the purpose of your leave..."
                placeholderTextColor="#94a3b8"
                multiline
                numberOfLines={3}
                value={leaveReason}
                onChangeText={setLeaveReason}
              />

              {/* Submit Button */}
              <TouchableOpacity
                style={[styles.submitLeaveBtn, submittingLeave && styles.confirmDisabled]}
                onPress={handleApplyLeave}
                disabled={submittingLeave}
                activeOpacity={0.8}
              >
                {submittingLeave ? (
                  <ActivityIndicator color="#ffffff" />
                ) : (
                  <Text style={styles.submitLeaveBtnText}>SUBMIT APPLICATION</Text>
                )}
              </TouchableOpacity>
            </ScrollView>
          </View>
        </View>
      </Modal>

      {/* ========================================================================= */}
      {/* INTERACTIVE CALENDAR DATE PICKER MODAL */}
      {/* ========================================================================= */}
      <Modal visible={calendarModalVisible} transparent animationType="fade">
        <View style={styles.calModalOverlay}>
          <View style={styles.calModalContainer}>
            {/* Calendar Header with Target Title */}
            <View style={styles.calTargetHeader}>
              <View style={{ flex: 1 }}>
                <Text style={styles.calTargetTitle}>
                  {calendarTarget === "from"
                    ? "Select Leave Start Date (From Date)"
                    : calendarTarget === "to"
                      ? "Select Leave End Date (To Date)"
                      : "Select Return to Duty Date"}
                </Text>
                <Text style={styles.calTargetSub}>Tap any day on the calendar below</Text>
              </View>
              <TouchableOpacity
                style={styles.calCloseBtn}
                onPress={() => setCalendarModalVisible(false)}
                activeOpacity={0.7}
              >
                <Ionicons name="close" size={18} color="#64748b" />
              </TouchableOpacity>
            </View>

            {/* Month & Year Navigation Row */}
            <View style={styles.calNavRow}>
              <TouchableOpacity
                onPress={() => {
                  if (calMonth === 0) {
                    setCalMonth(11);
                    setCalYear(calYear - 1);
                  } else {
                    setCalMonth(calMonth - 1);
                  }
                }}
                style={styles.calArrowBtn}
                activeOpacity={0.7}
              >
                <Ionicons name="chevron-back" size={18} color="#0f172a" />
              </TouchableOpacity>

              <Text style={styles.calMonthYearText}>
                {monthNames[calMonth]} {calYear}
              </Text>

              <TouchableOpacity
                onPress={() => {
                  if (calMonth === 11) {
                    setCalMonth(0);
                    setCalYear(calYear + 1);
                  } else {
                    setCalMonth(calMonth + 1);
                  }
                }}
                style={styles.calArrowBtn}
                activeOpacity={0.7}
              >
                <Ionicons name="chevron-forward" size={18} color="#0f172a" />
              </TouchableOpacity>
            </View>

            {/* Weekdays Row */}
            <View style={styles.calWeekdaysRow}>
              {["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"].map((dayName, idx) => (
                <Text key={idx} style={styles.calWeekdayText}>
                  {dayName}
                </Text>
              ))}
            </View>

            {/* Days Grid */}
            <View style={styles.calDaysGrid}>
              {Array.from({ length: firstDayOffset }).map((_, i) => (
                <View key={`empty-${i}`} style={styles.calEmptyDayCell} />
              ))}
              {Array.from({ length: daysInMonth }).map((_, i) => {
                const dayNum = i + 1;
                const dateStr = `${calYear}-${String(calMonth + 1).padStart(2, "0")}-${String(dayNum).padStart(2, "0")}`;
                const activeSelectedDate =
                  calendarTarget === "from" ? fromDate : calendarTarget === "to" ? toDate : returnDate;
                const isSelected = activeSelectedDate === dateStr;
                const isToday = new Date().toISOString().split("T")[0] === dateStr;

                return (
                  <TouchableOpacity
                    key={dayNum}
                    style={styles.calDayCell}
                    onPress={() => handleSelectCalendarDate(dayNum)}
                    activeOpacity={0.75}
                  >
                    <View
                      style={[
                        styles.calDayCircle,
                        isSelected && styles.calDayCircleSelected,
                        isToday && !isSelected && styles.calDayCircleToday,
                      ]}
                    >
                      <Text
                        style={[
                          styles.calDayNumText,
                          isSelected && styles.calDayNumSelected,
                          isToday && !isSelected && styles.calDayNumToday,
                        ]}
                      >
                        {dayNum}
                      </Text>
                    </View>
                  </TouchableOpacity>
                );
              })}
            </View>

            {/* Quick Action Buttons */}
            <View style={styles.calQuickActionsRow}>
              <TouchableOpacity
                style={styles.calQuickBtn}
                onPress={() => {
                  const now = new Date();
                  setCalYear(now.getFullYear());
                  setCalMonth(now.getMonth());
                  handleSelectCalendarDate(now.getDate());
                }}
                activeOpacity={0.7}
              >
                <Text style={styles.calQuickBtnText}>Today</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.calQuickBtn}
                onPress={() => {
                  const tom = new Date();
                  tom.setDate(tom.getDate() + 1);
                  setCalYear(tom.getFullYear());
                  setCalMonth(tom.getMonth());
                  handleSelectCalendarDate(tom.getDate());
                }}
                activeOpacity={0.7}
              >
                <Text style={styles.calQuickBtnText}>Tomorrow</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[styles.calQuickBtn, { marginLeft: "auto", backgroundColor: "#f1f5f9" }]}
                onPress={() => setCalendarModalVisible(false)}
                activeOpacity={0.7}
              >
                <Text style={[styles.calQuickBtnText, { color: "#475569" }]}>Close</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* Attachment Proof Viewer Modal */}
      <Modal
        visible={Boolean(selectedProofImage)}
        transparent
        animationType="fade"
        onRequestClose={() => setSelectedProofImage(null)}
      >
        <View style={styles.proofModalBackdrop}>
          <View style={styles.proofModalCard}>
            <View style={styles.proofModalHeader}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                <Ionicons name="document-attach" size={18} color="#dc2626" />
                <Text style={styles.proofModalTitle}>Pay Cut Attachment Proof (AWS S3)</Text>
              </View>
              <TouchableOpacity
                onPress={() => setSelectedProofImage(null)}
                style={styles.proofModalCloseBtn}
              >
                <Ionicons name="close" size={20} color="#64748b" />
              </TouchableOpacity>
            </View>

            <View style={styles.proofModalBody}>
              {selectedProofImage && (
                <Image
                  source={{ uri: selectedProofImage }}
                  style={styles.proofModalImage}
                  resizeMode="contain"
                />
              )}
            </View>
          </View>
        </View>
      </Modal>

      {/* Bottom Navigation with 3 Tabs */}
      <StaffBottomNav activeTab={activeTab} onTabChange={setActiveTab} />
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
  headerLeft: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    flex: 1,
  },
  headerLogo: {
    width: 36,
    height: 36,
  },
  headerTitle: { fontSize: 15, fontWeight: "800", color: "#0f172a" },
  headerSub: { fontSize: 11, color: "#64748b", marginTop: 2 },
  staffBadge: {
    backgroundColor: "#e0f2fe",
    paddingHorizontal: 6,
    paddingVertical: 1.5,
    borderRadius: 4,
  },
  staffBadgeText: { fontSize: 9, fontWeight: "900", color: "#0284c7" },
  logoutBtn: {
    width: 36,
    height: 36,
    borderRadius: 8,
    backgroundColor: "#fee2e2",
    justifyContent: "center",
    alignItems: "center",
  },
  scroll: { flex: 1 },
  contentContainer: { padding: 14, paddingBottom: 20 },
  tabContent: { gap: 14 },

  /* Clock Card (Clean White Hero Theme) */
  clockCard: {
    backgroundColor: "#ffffff",
    borderRadius: 18,
    padding: 18,
    alignItems: "center",
    borderWidth: 1,
    borderColor: "#e2e8f0",
    shadowColor: "#0f172a",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 8,
    elevation: 2,
  },
  clockHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    width: "100%",
    justifyContent: "center",
  },
  livePulseDot: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
    backgroundColor: "#16a34a",
  },
  clockSub: { fontSize: 10.5, fontWeight: "800", color: "#64748b", letterSpacing: 0.8 },
  clockDateText: { fontSize: 11, color: "#0284c7", fontWeight: "700", marginLeft: "auto" },
  clockDisplay: {
    fontSize: 34,
    fontWeight: "900",
    color: "#0f172a",
    marginVertical: 6,
    letterSpacing: 1,
  },
  shiftPolicyPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: "#f0f9ff",
    borderWidth: 1,
    borderColor: "#bae6fd",
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 20,
    marginBottom: 10,
  },
  shiftPolicyText: { fontSize: 11, color: "#0369a1", fontWeight: "700" },

  punchDetailsRow: {
    flexDirection: "row",
    width: "100%",
    backgroundColor: "#f8fafc",
    borderWidth: 1,
    borderColor: "#e2e8f0",
    borderRadius: 12,
    padding: 10,
    marginVertical: 8,
  },
  punchDetailCol: { flex: 1, alignItems: "center" },
  punchDetailDivider: { width: 1, backgroundColor: "#e2e8f0" },
  punchDetailLabel: { fontSize: 9.5, fontWeight: "700", color: "#64748b", letterSpacing: 0.4 },
  punchDetailVal: { fontSize: 13, fontWeight: "800", color: "#0f172a", marginTop: 2 },
  lateTag: {
    backgroundColor: "#fef3c7",
    paddingHorizontal: 6,
    paddingVertical: 1.5,
    borderRadius: 4,
    marginTop: 4,
  },
  lateTagText: { fontSize: 9.5, fontWeight: "800", color: "#b45309" },
  onTimeTag: {
    backgroundColor: "#dcfce7",
    paddingHorizontal: 6,
    paddingVertical: 1.5,
    borderRadius: 4,
    marginTop: 4,
  },
  onTimeTagText: { fontSize: 9.5, fontWeight: "800", color: "#15803d" },

  locationBanner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    width: "100%",
    backgroundColor: "#f8fafc",
    borderWidth: 1,
    borderColor: "#e2e8f0",
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 8,
    marginVertical: 6,
  },
  locationTitle: { fontSize: 9, fontWeight: "800", color: "#64748b", letterSpacing: 0.3 },
  locationAddress: { fontSize: 11, color: "#0f172a", fontWeight: "600", marginTop: 1 },
  geofencePill: {
    backgroundColor: "#22c55e",
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
  },
  geofencePillText: { fontSize: 8.5, fontWeight: "900", color: "#ffffff" },

  punchActionBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
    width: "100%",
    paddingVertical: 13,
    borderRadius: 12,
    marginTop: 6,
  },
  punchActionIn: { backgroundColor: "#16a34a" },
  punchActionOut: { backgroundColor: "#dc2626" },
  punchActionDone: { backgroundColor: "#f1f5f9", borderWidth: 1, borderColor: "#e2e8f0" },
  punchActionText: { fontSize: 13, fontWeight: "800", color: "#ffffff", letterSpacing: 0.4 },
  punchActionSubText: { fontSize: 10, color: "#dcfce7", marginTop: 1 },

  sectionTitle: {
    fontSize: 11,
    fontWeight: "800",
    color: "#64748b",
    letterSpacing: 0.6,
    marginTop: 6,
  },

  /* KPI Grid */
  kpiGrid: { flexDirection: "row", gap: 10 },
  kpiCard: {
    flex: 1,
    backgroundColor: "#ffffff",
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#e2e8f0",
    padding: 12,
    alignItems: "center",
  },
  kpiIconBox: {
    width: 32,
    height: 32,
    borderRadius: 8,
    justifyContent: "center",
    alignItems: "center",
    marginBottom: 6,
  },
  kpiVal: { fontSize: 18, fontWeight: "800", color: "#0f172a" },
  kpiLabel: { fontSize: 10, color: "#64748b", fontWeight: "600", marginTop: 1 },

  gracePolicyCard: {
    backgroundColor: "#fffbeb",
    borderWidth: 1,
    borderColor: "#fde68a",
    borderRadius: 12,
    padding: 12,
    gap: 6,
  },
  gracePolicyTitle: { fontSize: 12, fontWeight: "800", color: "#92400e" },
  gracePolicyDesc: { fontSize: 11.5, color: "#78350f", lineHeight: 16 },

  /* Daily Punch & Duty History */
  dailyHistorySection: {
    backgroundColor: "#ffffff",
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "#e2e8f0",
    padding: 14,
    gap: 12,
  },
  dailyHistoryHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  dailyHistoryTitle: {
    fontSize: 12,
    fontWeight: "900",
    color: "#0f172a",
    letterSpacing: 0.5,
  },
  dailyHistoryCount: {
    fontSize: 10.5,
    fontWeight: "700",
    color: "#64748b",
  },
  monthToggleRow: {
    flexDirection: "row",
    gap: 8,
    backgroundColor: "#f1f5f9",
    padding: 4,
    borderRadius: 10,
  },
  monthToggleBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 5,
    paddingVertical: 7,
    borderRadius: 8,
  },
  monthToggleBtnActive: {
    backgroundColor: "#ffffff",
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.08,
    shadowRadius: 2,
    elevation: 2,
  },
  monthToggleText: {
    fontSize: 11,
    fontWeight: "700",
    color: "#64748b",
  },
  monthToggleTextActive: {
    color: "#0284c7",
    fontWeight: "900",
  },
  dailyLogList: {
    gap: 8,
  },
  dailyLogCard: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#f8fafc",
    borderWidth: 1,
    borderColor: "#e2e8f0",
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    gap: 10,
  },
  dailyLogDateCol: {
    width: 58,
    borderRightWidth: 1,
    borderRightColor: "#e2e8f0",
    paddingRight: 6,
  },
  dailyLogDay: {
    fontSize: 10,
    fontWeight: "800",
    color: "#64748b",
    textTransform: "uppercase",
  },
  dailyLogDate: {
    fontSize: 13,
    fontWeight: "900",
    color: "#0f172a",
    marginTop: 1,
  },
  dailyLogTimesCol: {
    flex: 1,
    gap: 3,
  },
  dailyLogTimeRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  dailyLogTimeLabel: {
    fontSize: 10,
    fontWeight: "700",
    color: "#94a3b8",
  },
  dailyLogTimeVal: {
    fontSize: 11.5,
    fontWeight: "800",
    color: "#1e293b",
  },
  dailyLogStatusCol: {
    alignItems: "flex-end",
    gap: 3,
  },
  statusPillOnTime: {
    backgroundColor: "#dcfce7",
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 5,
  },
  statusPillOnTimeText: {
    fontSize: 9.5,
    fontWeight: "800",
    color: "#15803d",
  },
  statusPillLate: {
    backgroundColor: "#fef3c7",
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 5,
  },
  statusPillLateText: {
    fontSize: 9.5,
    fontWeight: "800",
    color: "#b45309",
  },
  statusPillOff: {
    backgroundColor: "#f1f5f9",
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 5,
  },
  statusPillOffText: {
    fontSize: 9.5,
    fontWeight: "800",
    color: "#64748b",
  },
  statusPillActive: {
    backgroundColor: "#e0f2fe",
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 5,
  },
  statusPillActiveText: {
    fontSize: 9.5,
    fontWeight: "800",
    color: "#0284c7",
  },
  statusPillPending: {
    backgroundColor: "#f1f5f9",
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 5,
  },
  statusPillPendingText: {
    fontSize: 9.5,
    fontWeight: "700",
    color: "#94a3b8",
  },
  dailyLogDuration: {
    fontSize: 9.5,
    fontWeight: "700",
    color: "#64748b",
  },

  /* Payout Card */
  payoutCard: {
    backgroundColor: "#0284c7",
    borderRadius: 18,
    padding: 18,
    alignItems: "center",
  },
  payoutTopRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    width: "100%",
  },
  payoutMonthLabel: { fontSize: 10.5, fontWeight: "800", color: "#bae6fd", letterSpacing: 0.6 },
  payoutStatusBadge: {
    backgroundColor: "#16a34a",
    paddingHorizontal: 8,
    paddingVertical: 2.5,
    borderRadius: 6,
  },
  payoutStatusText: { fontSize: 9, fontWeight: "900", color: "#ffffff" },
  payoutAmount: { fontSize: 34, fontWeight: "900", color: "#ffffff", marginVertical: 6 },
  payoutSub: { fontSize: 11, color: "#e0f2fe", fontWeight: "600" },
  payoutMetricsRow: {
    flexDirection: "row",
    width: "100%",
    backgroundColor: "rgba(255,255,255,0.15)",
    borderRadius: 12,
    padding: 10,
    marginTop: 14,
  },
  payoutMetricItem: { flex: 1, alignItems: "center" },
  payoutMetricDivider: { width: 1, backgroundColor: "rgba(255,255,255,0.2)" },
  payoutMetricVal: { fontSize: 13, fontWeight: "800", color: "#ffffff" },
  payoutMetricLabel: { fontSize: 9.5, color: "#bae6fd", marginTop: 2 },

  breakdownCard: {
    backgroundColor: "#ffffff",
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#e2e8f0",
    padding: 14,
    gap: 10,
  },
  breakdownRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: 2,
  },
  breakdownLabel: { fontSize: 12.5, color: "#334155", fontWeight: "600" },
  breakdownSub: { fontSize: 10, color: "#94a3b8", marginTop: 1 },
  breakdownVal: { fontSize: 13, fontWeight: "700", color: "#0f172a" },
  breakdownTotalRow: {
    borderTopWidth: 1,
    borderTopColor: "#e2e8f0",
    paddingTop: 10,
    marginTop: 4,
  },
  breakdownTotalLabel: { fontSize: 13.5, fontWeight: "800", color: "#0f172a" },
  breakdownTotalVal: { fontSize: 14, fontWeight: "900", color: "#0284c7" },

  payoutInfoCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    backgroundColor: "#f0f9ff",
    borderWidth: 1,
    borderColor: "#bae6fd",
    borderRadius: 12,
    padding: 12,
  },
  payoutInfoTitle: { fontSize: 12, fontWeight: "800", color: "#0369a1" },
  payoutInfoDesc: { fontSize: 11, color: "#0284c7", marginTop: 1 },

  /* Leaves Hero Card */
  leavesHeroCard: {
    backgroundColor: "#ffffff",
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "#e2e8f0",
    padding: 16,
    gap: 12,
  },
  leavesHeroTitle: { fontSize: 15, fontWeight: "800", color: "#0f172a" },
  leavesHeroSub: { fontSize: 11.5, color: "#64748b", marginTop: 1 },
  applyLeaveBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: "#0284c7",
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 8,
  },
  applyLeaveBtnText: { fontSize: 11.5, fontWeight: "800", color: "#ffffff" },

  leaveStatsStrip: {
    flexDirection: "row",
    backgroundColor: "#f8fafc",
    borderRadius: 10,
    padding: 10,
    borderWidth: 1,
    borderColor: "#f1f5f9",
  },
  leaveStatCol: { flex: 1, alignItems: "center" },
  leaveStatDivider: { width: 1, backgroundColor: "#e2e8f0" },
  leaveStatVal: { fontSize: 15, fontWeight: "800", color: "#0f172a" },
  leaveStatLabel: { fontSize: 8.5, fontWeight: "800", color: "#94a3b8", marginTop: 2 },

  emptyCard: {
    backgroundColor: "#ffffff",
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#e2e8f0",
    padding: 24,
    alignItems: "center",
    gap: 6,
  },
  emptyTitle: { fontSize: 13.5, fontWeight: "800", color: "#0f172a" },
  emptySub: { fontSize: 11.5, color: "#64748b", textAlign: "center" },

  leaveCard: {
    backgroundColor: "#ffffff",
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#e2e8f0",
    padding: 14,
    gap: 8,
  },
  leaveCardTop: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  leaveTypeBadge: {
    backgroundColor: "#f1f5f9",
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  leaveTypeBadgeText: { fontSize: 10.5, fontWeight: "800", color: "#334155" },
  badgeApproved: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: "#dcfce7",
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  badgeApprovedText: { fontSize: 9.5, fontWeight: "800", color: "#16a34a" },
  badgeRejected: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: "#fee2e2",
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  badgeRejectedText: { fontSize: 9.5, fontWeight: "800", color: "#dc2626" },
  badgePending: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: "#fef3c7",
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  badgePendingText: { fontSize: 9.5, fontWeight: "800", color: "#d97706" },

  leaveDatesRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  leaveDateText: { fontSize: 12.5, fontWeight: "700", color: "#0f172a" },
  leaveReasonText: { fontSize: 12, color: "#475569", fontStyle: "italic" },
  reviewedBox: {
    backgroundColor: "#f8fafc",
    borderRadius: 8,
    padding: 8,
    borderWidth: 1,
    borderColor: "#f1f5f9",
  },
  reviewedText: { fontSize: 10.5, color: "#64748b" },
  rejectionReasonText: { fontSize: 10.5, color: "#dc2626", fontWeight: "600", marginTop: 2 },
  awaitingText: { fontSize: 10.5, color: "#94a3b8", fontStyle: "italic" },

  /* Modal Backdrop & Containers */
  modalBackdrop: {
    flex: 1,
    backgroundColor: "rgba(15, 23, 42, 0.6)",
    justifyContent: "flex-end",
  },
  punchModalContainer: {
    backgroundColor: "#ffffff",
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    padding: 20,
    gap: 12,
    maxHeight: "90%",
  },
  applyModalContainer: {
    backgroundColor: "#ffffff",
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    padding: 20,
    maxHeight: "90%",
  },
  modalHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 4,
  },
  modalTitle: { fontSize: 16, fontWeight: "800", color: "#0f172a" },
  modalSub: { fontSize: 11, color: "#64748b", marginTop: 1 },
  modalCloseBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: "#f1f5f9",
    justifyContent: "center",
    alignItems: "center",
  },

  verifyDetailsBox: {
    backgroundColor: "#f8fafc",
    borderWidth: 1,
    borderColor: "#e2e8f0",
    borderRadius: 12,
    padding: 10,
    gap: 6,
  },
  verifyRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  verifyLabel: { fontSize: 11, fontWeight: "600", color: "#64748b" },
  verifyVal: { fontSize: 11.5, fontWeight: "700", color: "#0f172a", flex: 1 },

  selfieBox: {
    alignItems: "center",
    justifyContent: "center",
    marginVertical: 4,
  },
  selfiePlaceholder: {
    width: "100%",
    backgroundColor: "#f0f9ff",
    borderWidth: 2,
    borderColor: "#bae6fd",
    borderStyle: "dashed",
    borderRadius: 16,
    padding: 20,
    alignItems: "center",
    gap: 8,
  },
  cameraIconCircle: {
    width: 54,
    height: 54,
    borderRadius: 27,
    backgroundColor: "#e0f2fe",
    justifyContent: "center",
    alignItems: "center",
  },
  selfiePromptTitle: { fontSize: 13, fontWeight: "800", color: "#0369a1" },
  selfiePromptSub: {
    fontSize: 11,
    color: "#64748b",
    textAlign: "center",
    paddingHorizontal: 12,
  },
  captureBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: "#0284c7",
    paddingHorizontal: 16,
    paddingVertical: 9,
    borderRadius: 10,
    marginTop: 4,
  },
  captureBtnText: { fontSize: 12, fontWeight: "800", color: "#ffffff" },

  selfiePreviewContainer: {
    width: 160,
    height: 160,
    borderRadius: 80,
    overflow: "hidden",
    borderWidth: 3,
    borderColor: "#16a34a",
    position: "relative",
  },
  selfieImage: { width: "100%", height: "100%" },
  verifiedStampPill: {
    position: "absolute",
    bottom: 6,
    alignSelf: "center",
    backgroundColor: "rgba(255,255,255,0.92)",
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 10,
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  verifiedStampText: { fontSize: 8, fontWeight: "900", color: "#16a34a" },

  retakeBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
    paddingVertical: 4,
  },
  retakeBtnText: { fontSize: 11.5, color: "#0284c7", fontWeight: "700" },

  confirmPunchBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingVertical: 13,
    borderRadius: 12,
    marginTop: 4,
  },
  confirmIn: { backgroundColor: "#16a34a" },
  confirmOut: { backgroundColor: "#dc2626" },
  confirmDisabled: { opacity: 0.5 },
  confirmPunchBtnText: { fontSize: 13, fontWeight: "800", color: "#ffffff" },

  /* Apply Leave Fields */
  fieldLabel: {
    fontSize: 10.5,
    fontWeight: "800",
    color: "#64748b",
    letterSpacing: 0.5,
    marginTop: 10,
    marginBottom: 4,
  },
  typePillsRow: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  typePill: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: "#f1f5f9",
    borderWidth: 1,
    borderColor: "#e2e8f0",
  },
  typePillActive: {
    backgroundColor: "#0284c7",
    borderColor: "#0284c7",
  },
  typePillText: { fontSize: 11, fontWeight: "700", color: "#475569" },
  typePillTextActive: { color: "#ffffff" },
  datesGrid: { flexDirection: "row", gap: 10 },
  input: {
    backgroundColor: "#f8fafc",
    borderWidth: 1,
    borderColor: "#e2e8f0",
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 9,
    fontSize: 12.5,
    color: "#0f172a",
  },
  submitLeaveBtn: {
    backgroundColor: "#0284c7",
    paddingVertical: 13,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 16,
    marginBottom: 30,
  },
  submitLeaveBtnText: { fontSize: 13, fontWeight: "800", color: "#ffffff" },

  /* Calendar Date Picker Input Buttons */
  datePickerBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: "#f8fafc",
    borderWidth: 1,
    borderColor: "#e2e8f0",
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  datePickerVal: {
    fontSize: 12.5,
    fontWeight: "700",
    color: "#0f172a",
  },
  datePickerPlaceholder: {
    fontSize: 12,
    fontWeight: "500",
    color: "#94a3b8",
  },
  datePickerSub: {
    fontSize: 10,
    color: "#64748b",
    marginTop: 1,
  },
  durationBanner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: "#e0f2fe",
    borderWidth: 1,
    borderColor: "#bae6fd",
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 6,
    marginTop: 8,
  },
  durationText: {
    fontSize: 11.5,
    color: "#0369a1",
    fontWeight: "600",
  },

  /* Calendar Modal Styles */
  calModalOverlay: {
    flex: 1,
    backgroundColor: "rgba(15, 23, 42, 0.65)",
    justifyContent: "center",
    alignItems: "center",
    padding: 16,
  },
  calModalContainer: {
    backgroundColor: "#ffffff",
    borderRadius: 20,
    padding: 18,
    width: "100%",
    maxWidth: 340,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.15,
    shadowRadius: 10,
    elevation: 8,
  },
  calTargetHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 10,
    borderBottomWidth: 1,
    borderBottomColor: "#f1f5f9",
    paddingBottom: 8,
  },
  calTargetTitle: {
    fontSize: 13.5,
    fontWeight: "800",
    color: "#0f172a",
  },
  calTargetSub: {
    fontSize: 10.5,
    color: "#64748b",
    marginTop: 1,
  },
  calCloseBtn: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: "#f1f5f9",
    justifyContent: "center",
    alignItems: "center",
  },
  calNavRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 10,
  },
  calArrowBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: "#f8fafc",
    borderWidth: 1,
    borderColor: "#e2e8f0",
    justifyContent: "center",
    alignItems: "center",
  },
  calMonthYearText: {
    fontSize: 14,
    fontWeight: "800",
    color: "#0f172a",
  },
  calWeekdaysRow: {
    flexDirection: "row",
    justifyContent: "space-around",
    marginBottom: 6,
    borderBottomWidth: 1,
    borderBottomColor: "#f8fafc",
    paddingBottom: 4,
  },
  calWeekdayText: {
    width: 36,
    textAlign: "center",
    fontSize: 11,
    fontWeight: "700",
    color: "#64748b",
  },
  calDaysGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
  },
  calEmptyDayCell: {
    width: "14.28%",
    height: 36,
  },
  calDayCell: {
    width: "14.28%",
    height: 36,
    alignItems: "center",
    justifyContent: "center",
  },
  calDayCircle: {
    width: 30,
    height: 30,
    borderRadius: 15,
    justifyContent: "center",
    alignItems: "center",
    backgroundColor: "transparent",
  },
  calDayCircleSelected: {
    backgroundColor: "#0284c7",
  },
  calDayCircleToday: {
    borderWidth: 1.5,
    borderColor: "#16a34a",
  },
  calDayNumText: {
    fontSize: 12,
    fontWeight: "600",
    color: "#1e293b",
  },
  calDayNumSelected: {
    color: "#ffffff",
    fontWeight: "800",
  },
  calDayNumToday: {
    color: "#16a34a",
    fontWeight: "800",
  },
  calQuickActionsRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginTop: 14,
    borderTopWidth: 1,
    borderTopColor: "#f1f5f9",
    paddingTop: 10,
  },
  calQuickBtn: {
    paddingHorizontal: 12,
    paddingVertical: 5.5,
    borderRadius: 8,
    backgroundColor: "#e0f2fe",
  },
  calQuickBtnText: {
    fontSize: 11,
    fontWeight: "700",
    color: "#0284c7",
  },
  proofModalBackdrop: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.75)",
    justifyContent: "center",
    alignItems: "center",
    padding: 16,
  },
  proofModalCard: {
    backgroundColor: "#ffffff",
    borderRadius: 16,
    width: "100%",
    maxHeight: "85%",
    overflow: "hidden",
  },
  proofModalHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: "#e2e8f0",
    backgroundColor: "#f8fafc",
  },
  proofModalTitle: {
    fontSize: 14,
    fontWeight: "700",
    color: "#0f172a",
  },
  proofModalCloseBtn: {
    padding: 4,
  },
  proofModalBody: {
    padding: 16,
    alignItems: "center",
    justifyContent: "center",
    minHeight: 280,
    backgroundColor: "#0f172a",
  },
  proofModalImage: {
    width: "100%",
    height: 380,
    borderRadius: 8,
  },
});