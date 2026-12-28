import React, { useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Linking,
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { patientFetch } from "../services/auth";

export interface ActionableAppointment {
  id: string;
  token?: string;
  patientName: string;
  doctorId?: string;
  doctorName?: string;
  branch?: string;
  consultationMode?: string;
  appointmentDate: string;
  timeSlot: string;
  diseases?: string;
  status: string;
}

interface SlotItem {
  time: string;
  bookedCount: number;
  capacity: number;
  remaining: number;
  isFull: boolean;
}

interface BranchDayTiming {
  day: string;
  slots: string[];
}

interface DoctorBranchSchedule {
  branchName: string;
  availableDays: BranchDayTiming[];
}

interface DoctorItem {
  id: string;
  name: string;
  qualification?: string;
  specialty?: string;
  branchSchedules?: DoctorBranchSchedule[];
}

const MONTH_NAMES = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

function normalizeBranchName(name?: string): string {
  return String(name || "")
    .toLowerCase()
    .replace(/\s*branch$/i, "")
    .trim();
}

function getDayShortFromIso(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  if (!y || !m || !d) return "Mon";
  return DAY_SHORT[new Date(y, m - 1, d).getDay()];
}

const DEFAULT_BRANCH_PHONES: Record<string, string> = {
  kphb: "+91 90301 76176",
  chandanagar: "+91 95531 76176",
  dilshuknagar: "+91 98041 76176",
  dilsukhnagar: "+91 98041 76176",
  nallagandla: "+91 91321 76176",
};

function normalizeBranchKey(name?: string): string {
  const key = String(name || "")
    .toLowerCase()
    .replace(/\s*branch$/i, "")
    .trim();
  if (key === "dilsukhnagar") return "dilshuknagar";
  return key;
}

export async function fetchBranchPhoneMap(): Promise<Record<string, string>> {
  const map: Record<string, string> = { ...DEFAULT_BRANCH_PHONES };
  try {
    const res = await patientFetch<any>("/branches");
    const list = Array.isArray(res?.branches)
      ? res.branches
      : Array.isArray(res?.data)
        ? res.data
        : [];
    for (const b of list) {
      const key = normalizeBranchKey(typeof b === "string" ? b : b?.name);
      const phone = typeof b === "object" && b?.phone ? String(b.phone).trim() : "";
      if (key && phone) {
        map[key] = phone;
      }
    }
  } catch {
    // Keep fallback numbers
  }
  return map;
}

export function getBranchPhone(branchName: string | undefined, phoneMap: Record<string, string>): string {
  const key = normalizeBranchKey(branchName);
  if (!key) return "";
  return phoneMap[key] || DEFAULT_BRANCH_PHONES[key] || "";
}

export function dialBranchPhone(branchName: string | undefined, phoneMap: Record<string, string>) {
  const phone = getBranchPhone(branchName, phoneMap);
  if (!phone) {
    Alert.alert("Contact Branch", "Branch phone number is not available.");
    return;
  }
  Linking.openURL(`tel:${phone.replace(/\s+/g, "")}`).catch(() => {
    Alert.alert("Contact Branch", `Branch Phone: ${phone}`);
  });
}

export function confirmAndCancelAppointment(
    apt: ActionableAppointment,
    onCancelled: () => void
  ) {
    Alert.alert(
      "Cancel Appointment",
      `Are you sure you want to cancel ${apt.patientName}'s appointment (${apt.timeSlot})?`,
      [
        { text: "Keep", style: "cancel" },
        {
          text: "Cancel Appointment",
          style: "destructive",
          onPress: async () => {
            try {
              const res = await patientFetch<any>("/patient-app/appointments", {
                method: "PATCH",
                body: JSON.stringify({ id: apt.id, action: "cancel" }),
              });
              if (res?.success) {
                Alert.alert("Cancelled", "Your appointment has been cancelled.");
                onCancelled();
              } else {
                Alert.alert("Error", res?.error || "Could not cancel appointment.");
              }
            } catch (e: any) {
              Alert.alert("Error", e.message || "Could not cancel appointment.");
            }
          },
        },
      ]
    );
  }

  export function UpcomingActionButtons({
    appointment,
    branchPhones,
    onReschedulePress,
    onCancelled,
  }: {
    appointment: ActionableAppointment;
    branchPhones: Record<string, string>;
    onReschedulePress: (apt: ActionableAppointment) => void;
    onCancelled: () => void;
  }) {
    const [showCancelModal, setShowCancelModal] = useState(false);
    const [cancelling, setCancelling] = useState(false);

    const handleConfirmCancel = async () => {
      try {
        setCancelling(true);
        const res = await patientFetch<any>("/patient-app/appointments", {
          method: "PATCH",
          body: JSON.stringify({ id: appointment.id, action: "cancel" }),
        });
        if (res?.success) {
          setShowCancelModal(false);
          onCancelled();
        } else {
          Alert.alert("Error", res?.error || "Could not cancel appointment.");
        }
      } catch (e: any) {
        Alert.alert("Error", e.message || "Could not cancel appointment.");
      } finally {
        setCancelling(false);
      }
    };

    const branchLabel = appointment.branch || "Kphb Branch";
    const branchPhone = getBranchPhone(branchLabel, branchPhones);

    return (
      <>
        {Boolean(branchPhone) && (
          <View style={styles.branchPhoneStrip}>
            <Ionicons name="call-outline" size={12.5} color="#0369a1" />
            <Text style={styles.branchPhoneText} numberOfLines={1}>
              {branchLabel}: {branchPhone}
            </Text>
          </View>
        )}

        <View style={styles.actionsRow}>
          <TouchableOpacity
            style={[styles.actionBtn, styles.callBtn, { flex: 1.28 }]}
            activeOpacity={0.8}
            onPress={() => dialBranchPhone(branchLabel, branchPhones)}
          >
            <Ionicons name="call-outline" size={13} color="#ffffff" />
            <Text style={styles.actionText} numberOfLines={1}>Contact Branch</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.actionBtn, styles.rescheduleBtn]}
            activeOpacity={0.8}
            onPress={() => onReschedulePress(appointment)}
          >
            <Ionicons name="calendar-outline" size={13} color="#ffffff" />
            <Text style={styles.actionText}>Reschedule</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.actionBtn, styles.cancelBtn]}
            activeOpacity={0.8}
            onPress={() => setShowCancelModal(true)}
          >
            <Ionicons name="close-circle-outline" size={13} color="#ffffff" />
            <Text style={styles.actionText}>Cancel</Text>
          </TouchableOpacity>
        </View>

        <Modal
          visible={showCancelModal}
          transparent
          animationType="fade"
          onRequestClose={() => {
            if (!cancelling) setShowCancelModal(false);
          }}
        >
          <TouchableOpacity
            style={styles.modalBackdrop}
            activeOpacity={1}
            onPress={() => {
              if (!cancelling) setShowCancelModal(false);
            }}
          >
            <View style={styles.cancelModalCard} onStartShouldSetResponder={() => true}>
              <View style={styles.cancelIconCircle}>
                <Ionicons name="alert-circle-outline" size={28} color="#dc2626" />
              </View>
              <Text style={styles.cancelModalTitle}>Cancel Appointment</Text>
              <Text style={styles.cancelModalBody}>
                Are you sure you want to cancel{" "}
                <Text style={{ fontWeight: "800", color: "#0f172a" }}>
                  {appointment.patientName}
                </Text>
                &apos;s appointment ({appointment.timeSlot})?
              </Text>

              <View style={styles.modalActions}>
                <TouchableOpacity
                  style={styles.cancelKeepBtn}
                  disabled={cancelling}
                  onPress={() => setShowCancelModal(false)}
                >
                  <Text style={styles.cancelKeepText}>Keep</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.cancelConfirmBtn, cancelling && { opacity: 0.65 }]}
                  disabled={cancelling}
                  onPress={handleConfirmCancel}
                >
                  {cancelling ? (
                    <ActivityIndicator size="small" color="#ffffff" />
                  ) : (
                    <Text style={styles.cancelConfirmText}>Yes, Cancel</Text>
                  )}
                </TouchableOpacity>
              </View>
            </View>
          </TouchableOpacity>
        </Modal>
      </>
    );
  }

  function toIsoDate(d: Date): string {
    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, "0");
    const dd = String(d.getDate()).padStart(2, "0");
    return `${yyyy}-${mm}-${dd}`;
  }

  function formatDDMMYYYY(iso: string): string {
    const [yyyy, mm, dd] = iso.split("-");
    return yyyy && mm && dd ? `${dd}-${mm}-${yyyy}` : iso;
  }

  const DAY_SHORT = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

  export function RescheduleAppointmentModal({
    appointment,
    onClose,
    onRescheduled,
  }: {
    appointment: ActionableAppointment | null;
    onClose: () => void;
    onRescheduled: () => void;
  }) {
    const todayIso = useMemo(() => toIsoDate(new Date()), []);
    const [selectedDate, setSelectedDate] = useState("");
    const [calendarMonth, setCalendarMonth] = useState(() => {
      const now = new Date();
      return new Date(now.getFullYear(), now.getMonth(), 1);
    });
    const [showCalendar, setShowCalendar] = useState(false);

    const [doctors, setDoctors] = useState<DoctorItem[]>([]);
    const [branches, setBranches] = useState<string[]>([
      "KPHB Branch",
      "Chandanagar Branch",
      "Dilshuknagar Branch",
      "Nallagandla Branch",
    ]);
    const [rescheduleMode, setRescheduleMode] = useState<"In-Clinic" | "Online">("In-Clinic");
    const [rescheduleBranch, setRescheduleBranch] = useState("KPHB Branch");
    const [selectedDoctorId, setSelectedDoctorId] = useState("");
    const [slots, setSlots] = useState<SlotItem[]>([]);
    const [slotsLoading, setSlotsLoading] = useState(false);
    const [selectedSlot, setSelectedSlot] = useState("");
    const [saving, setSaving] = useState(false);

    const hasLoadedMetaRef = React.useRef(false);

    useEffect(() => {
      if (!appointment || hasLoadedMetaRef.current) return;
      hasLoadedMetaRef.current = true;
      patientFetch<any>("/patient-app/doctors")
        .then((res) => {
          if (res?.success && Array.isArray(res.doctors)) {
            setDoctors(res.doctors);
          }
        })
        .catch(() => { });

      patientFetch<any>("/branches")
        .then((res) => {
          if (res?.success && Array.isArray(res.branches) && res.branches.length > 0) {
            const names = res.branches
              .map((b: any) => b?.name || b?.branchName || (typeof b === "string" ? b : ""))
              .filter(Boolean);
            if (names.length > 0) setBranches(names);
          }
        })
        .catch(() => { });
    }, [appointment]);

    useEffect(() => {
      if (appointment) {
        const initDate = appointment.appointmentDate || todayIso;
        setSelectedDate(initDate);
        const [y, m] = initDate.split("-").map(Number);
        if (y && m) {
          setCalendarMonth(new Date(y, m - 1, 1));
        }
        const initMode = appointment.consultationMode === "Online" ? "Online" : "In-Clinic";
        setRescheduleMode(initMode);
        const matchedDoc = doctors.find((d) => d.id === appointment.doctorId);
        const docFirstBranch = matchedDoc?.branchSchedules?.[0]?.branchName;
        const initBranch =
          appointment.branch && appointment.branch !== "Online"
            ? appointment.branch
            : docFirstBranch || "KPHB Branch";
        setRescheduleBranch(initBranch);
        setShowCalendar(false);
        setSelectedDoctorId(appointment.doctorId || "");
        setSelectedSlot("");
        setSlots([]);
      }
    }, [appointment, todayIso]);

    const calendarCells = useMemo(() => {
      const year = calendarMonth.getFullYear();
      const month = calendarMonth.getMonth();
      const firstDayOfWeek = new Date(year, month, 1).getDay();
      const daysInMonth = new Date(year, month + 1, 0).getDate();
      const cells: { day: number | null; iso: string | null; isPast: boolean }[] = [];
      for (let i = 0; i < firstDayOfWeek; i++) {
        cells.push({ day: null, iso: null, isPast: false });
      }
      for (let d = 1; d <= daysInMonth; d++) {
        const iso = toIsoDate(new Date(year, month, d));
        cells.push({ day: d, iso, isPast: iso < todayIso });
      }
      return cells;
    }, [calendarMonth, todayIso]);

    const availableDoctors = useMemo(() => {
      if (!appointment || !selectedDate) return [];
      const dayShort = getDayShortFromIso(selectedDate);
      const mode = rescheduleMode;
      const targetBranch = normalizeBranchName(rescheduleBranch);

      return doctors.filter((doc) => {
        const schedules = doc.branchSchedules || [];
        if (mode === "Online") {
          return schedules.some((bs) =>
            (bs.availableDays || []).some((d) => d.day === dayShort && (d.slots || []).length > 0)
          );
        }
        const matchedBranch = schedules.find(
          (bs) => normalizeBranchName(bs.branchName) === targetBranch
        );
        if (!matchedBranch) return false;
        const matchedDay = (matchedBranch.availableDays || []).find((d) => d.day === dayShort);
        return Boolean(matchedDay && (matchedDay.slots || []).length > 0);
      });
    }, [appointment, doctors, selectedDate, rescheduleMode, rescheduleBranch]);

    const displayedDoctors = useMemo(() => {
      const pinnedId = selectedDoctorId || appointment?.doctorId || "";
      if (!pinnedId || availableDoctors.some((d) => d.id === pinnedId)) {
        return availableDoctors;
      }
      const pinnedDoc = doctors.find((d) => d.id === pinnedId);
      return pinnedDoc ? [pinnedDoc, ...availableDoctors] : availableDoctors;
    }, [availableDoctors, doctors, selectedDoctorId, appointment]);

    useEffect(() => {
      if (!selectedDoctorId && availableDoctors.length > 0) {
        setSelectedDoctorId(availableDoctors[0].id);
        setSelectedSlot("");
      }
    }, [availableDoctors, selectedDoctorId]);

    const activeDoctor = useMemo(
      () =>
        displayedDoctors.find((d) => d.id === selectedDoctorId) ||
        doctors.find((d) => d.id === selectedDoctorId) ||
        null,
      [displayedDoctors, doctors, selectedDoctorId]
    );

    useEffect(() => {
      if (!appointment || !selectedDate || !selectedDoctorId) {
        setSlots([]);
        return;
      }
      let active = true;
      setSlotsLoading(true);
      const mode = rescheduleMode;
      const branch = mode === "Online" ? "Online" : rescheduleBranch || "KPHB Branch";
      const qs = new URLSearchParams({
        branch,
        date: selectedDate,
        doctorId: selectedDoctorId,
        mode,
      }).toString();

      patientFetch<any>(`/patient-app/slots?${qs}`)
        .then((res) => {
          if (!active) return;
          setSlots(res?.success && Array.isArray(res.slots) ? res.slots : []);
        })
        .catch(() => {
          if (active) setSlots([]);
        })
        .finally(() => {
          if (active) setSlotsLoading(false);
        });

      return () => {
        active = false;
      };
    }, [appointment, selectedDate, selectedDoctorId, rescheduleMode, rescheduleBranch]);

    const handleConfirm = async () => {
      if (!appointment || !selectedDate || !selectedSlot) {
        Alert.alert("Select Slot", "Please select a new date, doctor, and time slot.");
        return;
      }
      try {
        setSaving(true);
        const targetBranch =
          rescheduleMode === "Online" ? "Online" : rescheduleBranch || "KPHB Branch";
        const res = await patientFetch<any>("/patient-app/appointments", {
          method: "PATCH",
          body: JSON.stringify({
            id: appointment.id,
            action: "reschedule",
            appointmentDate: selectedDate,
            timeSlot: selectedSlot,
            doctorId: activeDoctor?.id || appointment.doctorId,
            doctorName: activeDoctor?.name || appointment.doctorName,
            consultationMode: rescheduleMode,
            branch: targetBranch,
          }),
        });
        if (res?.success) {
          Alert.alert(
            "Rescheduled",
            `Appointment moved to ${formatDDMMYYYY(selectedDate)} at ${selectedSlot} (${rescheduleMode === "Online" ? "Online" : targetBranch})${activeDoctor ? ` with ${activeDoctor.name}` : ""}.`
          );
          onRescheduled();
          onClose();
        } else {
          Alert.alert("Reschedule Failed", res?.error || "Unable to reschedule appointment.");
        }
      } catch (e: any) {
        Alert.alert("Error", e.message || "Unable to reschedule appointment.");
      } finally {
        setSaving(false);
      }
    };

    return (
      <Modal visible={appointment !== null} transparent animationType="fade" onRequestClose={onClose}>
        <TouchableOpacity style={styles.modalBackdrop} activeOpacity={1} onPress={onClose}>
          <View style={styles.modalCard} onStartShouldSetResponder={() => true}>
            <Text style={styles.modalTitle}>Reschedule Appointment</Text>
            {appointment ? (
              <Text style={styles.modalSub}>
                {appointment.patientName} •{" "}
                {rescheduleMode === "Online" ? "Online" : rescheduleBranch || "Clinic"}
              </Text>
            ) : null}

            <ScrollView showsVerticalScrollIndicator={false} style={{ maxHeight: 440 }}>
              <View style={{ gap: 10 }}>
                {/* Consultation Mode Selector */}
                <Text style={styles.sectionLabel}>Consultation Mode</Text>
                <View style={styles.modeRow}>
                  {(["In-Clinic", "Online"] as const).map((mode) => {
                    const active = rescheduleMode === mode;
                    return (
                      <TouchableOpacity
                        key={mode}
                        style={[styles.modeChip, active && styles.modeChipActive]}
                        onPress={() => {
                          if (rescheduleMode !== mode) {
                            setRescheduleMode(mode);
                            setSelectedSlot("");
                          }
                        }}
                      >
                        <Text style={[styles.modeChipText, active && { color: "#ffffff" }]}>
                          {mode === "In-Clinic" ? "In-Clinic (Offline)" : "Online"}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>

                {rescheduleMode === "In-Clinic" ? (
                  <>
                    <Text style={styles.sectionLabel}>Select Branch</Text>
                    <ScrollView
                      horizontal
                      showsHorizontalScrollIndicator={false}
                      contentContainerStyle={{ gap: 8 }}
                    >
                      {branches.map((branchNameOption) => {
                        const active =
                          normalizeBranchName(rescheduleBranch) ===
                          normalizeBranchName(branchNameOption);
                        return (
                          <TouchableOpacity
                            key={branchNameOption}
                            style={[styles.branchChip, active && styles.branchChipActive]}
                            onPress={() => {
                              if (rescheduleBranch !== branchNameOption) {
                                setRescheduleBranch(branchNameOption);
                                setSelectedSlot("");
                              }
                            }}
                          >
                            <Text style={[styles.branchChipText, active && { color: "#ffffff" }]}>
                              {branchNameOption}
                            </Text>
                          </TouchableOpacity>
                        );
                      })}
                    </ScrollView>
                  </>
                ) : null}

                {/* Calendar Date Picker */}
                <Text style={styles.sectionLabel}>Select Date</Text>
                <TouchableOpacity
                  style={styles.datePickerTrigger}
                  activeOpacity={0.8}
                  onPress={() => setShowCalendar((prev) => !prev)}
                >
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                    <Ionicons name="calendar-outline" size={16} color="#268ec8" />
                    <Text style={styles.datePickerText}>
                      {selectedDate ? `${getDayShortFromIso(selectedDate)}, ${formatDDMMYYYY(selectedDate)}` : "Select Date"}
                    </Text>
                  </View>
                  <Ionicons
                    name={showCalendar ? "chevron-up" : "chevron-down"}
                    size={16}
                    color="#64748b"
                  />
                </TouchableOpacity>

                {showCalendar ? (
                  <View style={styles.calBox}>
                    <View style={styles.calHeader}>
                      <TouchableOpacity
                        style={styles.calNavBtn}
                        onPress={() =>
                          setCalendarMonth(
                            (prev) => new Date(prev.getFullYear(), prev.getMonth() - 1, 1)
                          )
                        }
                      >
                        <Ionicons name="chevron-back" size={16} color="#1e293b" />
                      </TouchableOpacity>
                      <Text style={styles.calMonthTitle}>
                        {MONTH_NAMES[calendarMonth.getMonth()]} {calendarMonth.getFullYear()}
                      </Text>
                      <TouchableOpacity
                        style={styles.calNavBtn}
                        onPress={() =>
                          setCalendarMonth(
                            (prev) => new Date(prev.getFullYear(), prev.getMonth() + 1, 1)
                          )
                        }
                      >
                        <Ionicons name="chevron-forward" size={16} color="#1e293b" />
                      </TouchableOpacity>
                    </View>

                    <View style={styles.calWeekRow}>
                      {DAY_SHORT.map((dn) => (
                        <Text key={dn} style={styles.calWeekDay}>
                          {dn}
                        </Text>
                      ))}
                    </View>

                    <View style={styles.calGrid}>
                      {calendarCells.map((cell, idx) => {
                        if (!cell.day || !cell.iso) {
                          return <View key={`empty-${idx}`} style={styles.calCell} />;
                        }
                        const isSelected = cell.iso === selectedDate;
                        return (
                          <TouchableOpacity
                            key={cell.iso}
                            style={[
                              styles.calCell,
                              isSelected && styles.calCellSelected,
                              cell.isPast && styles.calCellPast,
                            ]}
                            disabled={cell.isPast}
                            onPress={() => {
                              setSelectedDate(cell.iso!);
                              setSelectedSlot("");
                              setShowCalendar(false);
                            }}
                          >
                            <Text
                              style={[
                                styles.calDayText,
                                isSelected && styles.calDayTextSelected,
                                cell.isPast && styles.calDayTextPast,
                              ]}
                            >
                              {cell.day}
                            </Text>
                          </TouchableOpacity>
                        );
                      })}
                    </View>
                  </View>
                ) : null}

                {/* Select Doctor */}
                <Text style={styles.sectionLabel}>Select Doctor</Text>
                {displayedDoctors.length === 0 ? (
                  <View style={styles.emptyBox}>
                    <Text style={styles.emptyText}>
                      No doctors available on {formatDDMMYYYY(selectedDate)}.
                    </Text>
                  </View>
                ) : (
                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    contentContainerStyle={styles.docChipsRow}
                  >
                    {displayedDoctors.map((doc) => {
                      const active = selectedDoctorId === doc.id;
                      return (
                        <TouchableOpacity
                          key={doc.id}
                          style={[styles.docChip, active && styles.docChipActive]}
                          onPress={() => {
                            setSelectedDoctorId(doc.id);
                            setSelectedSlot("");
                          }}
                        >
                          <Ionicons
                            name="medkit-outline"
                            size={14}
                            color={active ? "#ffffff" : "#268ec8"}
                          />
                          <View>
                            <Text style={[styles.docChipName, active && { color: "#ffffff" }]}>
                              {doc.name}
                            </Text>
                            {doc.specialty ? (
                              <Text style={[styles.docChipSpec, active && { color: "#e0f2fe" }]}>
                                {doc.specialty}
                              </Text>
                            ) : null}
                          </View>
                        </TouchableOpacity>
                      );
                    })}
                  </ScrollView>
                )}

                {/* Available Slots (4 per row) */}
                <Text style={styles.sectionLabel}>Available Time Slots (15 min)</Text>
                {slotsLoading ? (
                  <View style={styles.loadingBox}>
                    <ActivityIndicator size="small" color="#268ec8" />
                    <Text style={styles.loadingText}>Checking doctor availability...</Text>
                  </View>
                ) : slots.length === 0 ? (
                  <View style={styles.emptyBox}>
                    <Text style={styles.emptyText}>
                      No slots available on {formatDDMMYYYY(selectedDate)}. Try another date or doctor.
                    </Text>
                  </View>
                ) : (
                  <View style={styles.slotsGrid}>
                    {slots.map((s) => {
                      const active = selectedSlot === s.time;
                      return (
                        <TouchableOpacity
                          key={s.time}
                          disabled={s.isFull}
                          style={[
                            styles.slotChip,
                            active && styles.slotChipActive,
                            s.isFull && styles.slotChipFull,
                          ]}
                          onPress={() => setSelectedSlot(s.time)}
                        >
                          <Text
                            numberOfLines={1}
                            style={[
                              styles.slotText,
                              active && { color: "#ffffff" },
                              s.isFull && { color: "#94a3b8" },
                            ]}
                          >
                            {s.time}
                          </Text>
                          <Text
                            style={[
                              styles.slotCap,
                              active && { color: "#e0f2fe" },
                              s.isFull && { color: "#ef4444" },
                            ]}
                          >
                            {s.isFull ? "Full" : `${s.remaining}/${s.capacity}`}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                )}
              </View>
            </ScrollView>

            <View style={styles.modalActions}>
              <TouchableOpacity style={styles.modalCancelBtn} onPress={onClose}>
                <Text style={styles.modalCancelText}>Close</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.modalSaveBtn, (!selectedSlot || saving) && { opacity: 0.55 }]}
                disabled={!selectedSlot || saving}
                onPress={handleConfirm}
              >
                {saving ? (
                  <ActivityIndicator size="small" color="#ffffff" />
                ) : (
                  <Text style={styles.modalSaveText}>Confirm Reschedule</Text>
                )}
              </TouchableOpacity>
            </View>
          </View>
        </TouchableOpacity>
      </Modal>
    );
  }

  const styles = StyleSheet.create({
    branchPhoneStrip: {
      flexDirection: "row",
      alignItems: "center",
      gap: 5,
      paddingTop: 2,
    },
    branchPhoneText: {
      fontSize: 11.5,
      fontWeight: "700",
      color: "#0369a1",
    },
    actionsRow: {
      flexDirection: "row",
      gap: 8,
      paddingTop: 8,
      borderTopWidth: 1,
      borderTopColor: "#f1f5f9",
    },
    actionBtn: {
      flex: 1,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: 5,
      paddingVertical: 8,
      borderRadius: 10,
    },
    callBtn: {
      backgroundColor: "#0369a1",
    },
    rescheduleBtn: {
      backgroundColor: "#4d7c0f",
    },
    cancelBtn: {
      backgroundColor: "#dc2626",
    },
    actionText: {
      fontSize: 11.5,
      fontWeight: "800",
      color: "#ffffff",
    },
    modalBackdrop: {
      flex: 1,
      backgroundColor: "rgba(15, 23, 42, 0.5)",
      justifyContent: "center",
      padding: 18,
    },
    modalCard: {
      backgroundColor: "#ffffff",
      borderRadius: 20,
      padding: 18,
      gap: 10,
      maxHeight: "85%",
    },
    modalTitle: { fontSize: 17, fontWeight: "800", color: "#0f172a" },
    modalSub: { fontSize: 12.5, color: "#64748b", fontWeight: "600" },
    sectionLabel: { fontSize: 12, fontWeight: "700", color: "#334155", marginTop: 4 },
    datePickerTrigger: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      backgroundColor: "#f8fafc",
      borderWidth: 1,
      borderColor: "#cbd5e1",
      borderRadius: 12,
      paddingHorizontal: 12,
      paddingVertical: 10,
    },
    datePickerText: { fontSize: 13, fontWeight: "700", color: "#0f172a" },
    calBox: {
      backgroundColor: "#f8fafc",
      borderRadius: 14,
      padding: 10,
      borderWidth: 1,
      borderColor: "#e2e8f0",
    },
    calHeader: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      marginBottom: 8,
    },
    calNavBtn: {
      width: 30,
      height: 30,
      borderRadius: 8,
      backgroundColor: "#ffffff",
      alignItems: "center",
      justifyContent: "center",
      borderWidth: 1,
      borderColor: "#e2e8f0",
    },
    calMonthTitle: { fontSize: 13.5, fontWeight: "800", color: "#0f172a" },
    calWeekRow: { flexDirection: "row", marginBottom: 4 },
    calWeekDay: {
      width: "14.28%",
      textAlign: "center",
      fontSize: 10.5,
      fontWeight: "700",
      color: "#64748b",
    },
    calGrid: { flexDirection: "row", flexWrap: "wrap" },
    calCell: {
      width: "14.28%",
      aspectRatio: 1.05,
      alignItems: "center",
      justifyContent: "center",
      borderRadius: 8,
    },
    calCellSelected: { backgroundColor: "#268ec8" },
    calCellPast: { opacity: 0.32 },
    calDayText: { fontSize: 12, fontWeight: "700", color: "#1e293b" },
    calDayTextSelected: { color: "#ffffff" },
    calDayTextPast: { color: "#94a3b8" },
    docChipsRow: { gap: 8, paddingVertical: 2 },
    docChip: {
      flexDirection: "row",
      alignItems: "center",
      gap: 7,
      backgroundColor: "#f8fafc",
      borderWidth: 1,
      borderColor: "#e2e8f0",
      borderRadius: 12,
      paddingHorizontal: 11,
      paddingVertical: 8,
    },
    docChipActive: {
      backgroundColor: "#268ec8",
      borderColor: "#268ec8",
    },
    docChipName: { fontSize: 12, fontWeight: "800", color: "#0f172a" },
    docChipSpec: { fontSize: 10.5, color: "#64748b" },
    loadingBox: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: 8,
      paddingVertical: 20,
    },
    loadingText: { fontSize: 12.5, color: "#64748b", fontWeight: "600" },
    emptyBox: {
      backgroundColor: "#f8fafc",
      borderRadius: 12,
      padding: 14,
      alignItems: "center",
    },
    emptyText: { fontSize: 12.5, color: "#64748b", textAlign: "center" },
    slotsGrid: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
    slotChip: {
      width: "23.2%",
      backgroundColor: "#f8fafc",
      borderWidth: 1,
      borderColor: "#e2e8f0",
      borderRadius: 9,
      paddingVertical: 7,
      paddingHorizontal: 4,
      alignItems: "center",
    },
    slotChipActive: {
      backgroundColor: "#8ab82d",
      borderColor: "#8ab82d",
    },
    slotChipFull: {
      backgroundColor: "#f1f5f9",
      opacity: 0.65,
    },
    slotText: { fontSize: 10.5, fontWeight: "800", color: "#1e293b", textAlign: "center" },
    slotCap: { fontSize: 9.5, fontWeight: "600", color: "#64748b", marginTop: 1 },
    modalActions: {
      flexDirection: "row",
      gap: 10,
      marginTop: 6,
    },
    modalCancelBtn: {
      flex: 1,
      backgroundColor: "#f1f5f9",
      borderRadius: 12,
      paddingVertical: 11,
      alignItems: "center",
    },
    modalCancelText: { fontSize: 13, fontWeight: "700", color: "#334155" },
    modalSaveBtn: {
      flex: 1.5,
      backgroundColor: "#268ec8",
      borderRadius: 12,
      paddingVertical: 11,
      alignItems: "center",
    },
    modalSaveText: { fontSize: 13, fontWeight: "800", color: "#ffffff" },
    cancelModalCard: {
      backgroundColor: "#ffffff",
      borderRadius: 20,
      padding: 20,
      gap: 10,
      alignItems: "center",
      borderWidth: 1,
      borderColor: "#e2e8f0",
    },
    cancelIconCircle: {
      width: 52,
      height: 52,
      borderRadius: 26,
      backgroundColor: "#fef2f2",
      alignItems: "center",
      justifyContent: "center",
    },
    cancelModalTitle: {
      fontSize: 17,
      fontWeight: "800",
      color: "#0f172a",
      textAlign: "center",
    },
    cancelModalBody: {
      fontSize: 13.5,
      color: "#1e293b",
      textAlign: "center",
      lineHeight: 20,
    },
    cancelKeepBtn: {
      flex: 1,
      backgroundColor: "#f1f5f9",
      borderWidth: 1,
      borderColor: "#cbd5e1",
      borderRadius: 12,
      paddingVertical: 11,
      alignItems: "center",
    },
    cancelKeepText: {
      fontSize: 13,
      fontWeight: "800",
      color: "#0f172a",
    },
    cancelConfirmBtn: {
      flex: 1,
      backgroundColor: "#dc2626",
      borderRadius: 12,
      paddingVertical: 11,
      alignItems: "center",
    },
    cancelConfirmText: {
      fontSize: 13,
      fontWeight: "800",
      color: "#ffffff",
    },
    modeRow: {
      flexDirection: "row",
      gap: 8,
    },
    modeChip: {
      flex: 1,
      backgroundColor: "#f8fafc",
      borderWidth: 1,
      borderColor: "#cbd5e1",
      borderRadius: 10,
      paddingVertical: 9,
      alignItems: "center",
    },
    modeChipActive: {
      backgroundColor: "#268ec8",
      borderColor: "#268ec8",
    },
    modeChipText: {
      fontSize: 12,
      fontWeight: "800",
      color: "#0f172a",
    },
    branchChip: {
      backgroundColor: "#f8fafc",
      borderWidth: 1,
      borderColor: "#cbd5e1",
      borderRadius: 10,
      paddingHorizontal: 12,
      paddingVertical: 7,
    },
    branchChipActive: {
      backgroundColor: "#0f172a",
      borderColor: "#0f172a",
    },
    branchChipText: {
      fontSize: 11.5,
      fontWeight: "700",
      color: "#334155",
    },
  });
