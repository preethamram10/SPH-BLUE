import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  View,
  Text,
  ScrollView,
  StyleSheet,
  TextInput,
  TouchableOpacity,
  ActivityIndicator,
  Alert,
  Modal,
  Platform,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useFocusEffect, useLocalSearchParams } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import {
  getPatientProfile,
  getSavedPatientProfiles,
  patientFetch,
  SavedPatientProfile,
  savePatientProfileEntry,
  syncPatientProfilesFromServer,
} from "../../../services/auth";

const DEFAULT_BRANCHES = [
  "KPHB Branch",
  "Chandanagar Branch",
  "Dilshuknagar Branch",
  "Nallagandla Branch",
];

const HEAR_ABOUT_SOURCES = [
  "Google Search",
  "Instagram",
  "Facebook",
  "YouTube",
  "Friend / Family",
  "Clinic Banner",
  "Walk-in / Nearby",
  "Patient App",
  "Old Patient",
  "Other",
];

const DAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTH_NAMES = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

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
  qualification: string;
  specialty: string;
  branch: string;
  branchSchedules: DoctorBranchSchedule[];
}

interface SlotItem {
  time: string;
  bookedCount: number;
  capacity: number;
  remaining: number;
  isFull: boolean;
}

function toIsoDate(d: Date): string {
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}`;
}

function getDayShortFromIso(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  if (!y || !m || !d) return "Mon";
  return DAY_NAMES[new Date(y, m - 1, d).getDay()];
}

function formatReadableDate(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  if (!y || !m || !d) return iso;
  const dt = new Date(y, m - 1, d);
  return `${DAY_NAMES[dt.getDay()]}, ${String(d).padStart(2, "0")} ${MONTH_NAMES[m - 1].slice(0, 3)} ${y}`;
}

function normalizeBranch(name: string): string {
  return name.toLowerCase().replace(/\s*branch$/i, "").trim();
}

export default function BookAppointmentScreen() {
  const params = useLocalSearchParams<{ doctorId?: string; doctorName?: string; branch?: string }>();
  const todayIso = useMemo(() => toIsoDate(new Date()), []);

  // Saved profiles & patient details
  const [savedProfiles, setSavedProfiles] = useState<SavedPatientProfile[]>([]);
  const [selectedProfileId, setSelectedProfileId] = useState<string | null>(null);
  const [selectedRegistrationId, setSelectedRegistrationId] = useState<string | null>(null);
  const [patientName, setPatientName] = useState("");
  const [phone, setPhone] = useState("");
  const [diseases, setDiseases] = useState("");

  // Calendar & appointment options (no defaults pre-selected; show placeholders)
  const [selectedDate, setSelectedDate] = useState("");
  const [calendarMonth, setCalendarMonth] = useState(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), 1);
  });
  const [showCalendarModal, setShowCalendarModal] = useState(false);

  const [consultationMode, setConsultationMode] = useState<"In-Clinic" | "Online" | "">("");
  const [branches, setBranches] = useState<string[]>(DEFAULT_BRANCHES);
  const [selectedBranch, setSelectedBranch] = useState(params.branch || "");

  const [doctors, setDoctors] = useState<DoctorItem[]>([]);
  const [selectedDoctorId, setSelectedDoctorId] = useState<string>(params.doctorId || "");
  const [slotItems, setSlotItems] = useState<SlotItem[]>([]);
  const [slotsLoading, setSlotsLoading] = useState(false);
  const [timeSlot, setTimeSlot] = useState<string>("");
  const [source, setSource] = useState("");
  const selectedProfileIdRef = useRef<string | null>(null);
  const sourceRef = useRef("");
  selectedProfileIdRef.current = selectedProfileId;
  sourceRef.current = source;

  // Pickers & submission
  const [showBranchModal, setShowBranchModal] = useState(false);
  const [showDoctorModal, setShowDoctorModal] = useState(false);
  const [showSourceModal, setShowSourceModal] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const loadAndSyncProfiles = useCallback(async () => {
    const [localProfiles, session] = await Promise.all([
      getSavedPatientProfiles(),
      getPatientProfile(),
    ]);

    let initialList = localProfiles;
    if (initialList.length === 0 && session?.patientName && session?.phone) {
      initialList = await savePatientProfileEntry({
        patientName: session.patientName,
        phone: session.phone,
        diseases: "",
        registrationId: session.registrationId,
      });
    }

    if (initialList.length > 0) {
      setSavedProfiles(initialList);
      const chosenInit =
        (selectedProfileIdRef.current &&
          initialList.find((p) => p.id === selectedProfileIdRef.current)) ||
        initialList[0];
      setSelectedProfileId(chosenInit.id);
      setSelectedRegistrationId(chosenInit.registrationId || null);
      setPatientName((curr) => curr || chosenInit.patientName);
      setPhone((curr) => curr || chosenInit.phone);
      setDiseases((curr) => curr || chosenInit.diseases);
      if (chosenInit.marketingSource && !sourceRef.current) {
        setSource(chosenInit.marketingSource);
      }
    }

    const syncedList = await syncPatientProfilesFromServer(session?.phone);
    setSavedProfiles(syncedList);

    if (syncedList.length > 0) {
      const chosen =
        (selectedProfileIdRef.current &&
          syncedList.find((p) => p.id === selectedProfileIdRef.current)) ||
        syncedList[0];
      setSelectedProfileId(chosen.id);
      setSelectedRegistrationId(chosen.registrationId || null);
      setPatientName((curr) => curr || chosen.patientName);
      setPhone((curr) => curr || chosen.phone);
      setDiseases((curr) => curr || chosen.diseases);
      if (chosen.marketingSource && !sourceRef.current) {
        setSource(chosen.marketingSource);
      }
    } else if (session) {
      setPatientName((curr) => curr || session.patientName || "");
      setPhone((curr) => curr || session.phone || "");
      setSelectedRegistrationId(session.registrationId || null);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      loadAndSyncProfiles();
    }, [loadAndSyncProfiles])
  );

  useEffect(() => {
    patientFetch<any>("/branches")
      .then((res) => {
        const raw = Array.isArray(res?.data) ? res.data : Array.isArray(res?.branches) ? res.branches : [];
        const names = raw
          .map((b: any) => (typeof b === "string" ? b.trim() : b?.name?.trim()))
          .filter(Boolean);
        if (names.length > 0) {
          setBranches(names);
        }
      })
      .catch(() => {});

    patientFetch<any>("/patient-app/doctors")
      .then((res) => {
        if (res?.success && Array.isArray(res.doctors)) {
          setDoctors(res.doctors);
        }
      })
      .catch(() => {});
  }, [params.branch]);

  const selectedDayShort = useMemo(
    () => (selectedDate ? getDayShortFromIso(selectedDate) : ""),
    [selectedDate]
  );

  // Helper to get slots for a doctor on the selected branch + day
  const getSlotsForDoctor = (doc: DoctorItem, branchName: string, dayShort: string): string[] => {
    if (!branchName || !dayShort) return [];
    const targetBranch = normalizeBranch(branchName);
    const matchedBranch = (doc.branchSchedules || []).find(
      (bs) => normalizeBranch(bs.branchName) === targetBranch
    );
    if (!matchedBranch) return [];
    const matchedDay = (matchedBranch.availableDays || []).find((d) => d.day === dayShort);
    return matchedDay?.slots || [];
  };

  // Doctors annotated with availability for selected branch & day
  const doctorsForBranchAndDay = useMemo(() => {
    return doctors.map((doc) => {
      if (!selectedDayShort || !consultationMode || (consultationMode === "In-Clinic" && !selectedBranch)) {
        return { ...doc, availableSlots: [] as string[], isAvailable: false };
      }
      const slots =
        consultationMode === "Online"
          ? (doc.branchSchedules || [])
              .flatMap((bs) => bs.availableDays || [])
              .filter((d) => d.day === selectedDayShort)
              .flatMap((d) => d.slots || [])
          : getSlotsForDoctor(doc, selectedBranch, selectedDayShort);

      const uniqueSlots = Array.from(new Set(slots));
      return {
        ...doc,
        availableSlots: uniqueSlots,
        isAvailable: uniqueSlots.length > 0,
      };
    });
  }, [doctors, selectedBranch, selectedDayShort, consultationMode]);

  const selectedDoctorObj = useMemo(
    () => doctorsForBranchAndDay.find((d) => d.id === selectedDoctorId) || null,
    [doctorsForBranchAndDay, selectedDoctorId]
  );

  // Fetch 15-minute slots synced with Reception capacity (3 per slot)
  useEffect(() => {
    const ready =
      !!consultationMode &&
      (consultationMode === "Online" || !!selectedBranch) &&
      !!selectedDate &&
      !!selectedDoctorId;

    if (!ready) {
      setSlotItems([]);
      setTimeSlot("");
      return;
    }

    let cancelled = false;
    setSlotsLoading(true);
    const qs = new URLSearchParams({
      branch: consultationMode === "Online" ? "Online" : selectedBranch,
      date: selectedDate,
      doctorId: selectedDoctorId,
      mode: consultationMode,
    }).toString();

    patientFetch<any>(`/patient-app/slots?${qs}`)
      .then((res) => {
        if (cancelled) return;
        const list: SlotItem[] = Array.isArray(res?.slots) ? res.slots : [];
        setSlotItems(list);
        setTimeSlot((prev) => {
          const stillValid = list.some((s) => s.time === prev && !s.isFull);
          return stillValid ? prev : "";
        });
      })
      .catch(() => {
        if (!cancelled) setSlotItems([]);
      })
      .finally(() => {
        if (!cancelled) setSlotsLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [consultationMode, selectedBranch, selectedDate, selectedDoctorId]);

  // Calendar grid cells for current calendarMonth
  const calendarCells = useMemo(() => {
    const year = calendarMonth.getFullYear();
    const month = calendarMonth.getMonth();
    const firstDayIdx = new Date(year, month, 1).getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const cells: { day: number | null; iso: string | null; isPast: boolean }[] = [];

    for (let i = 0; i < firstDayIdx; i++) {
      cells.push({ day: null, iso: null, isPast: false });
    }
    for (let d = 1; d <= daysInMonth; d++) {
      const iso = toIsoDate(new Date(year, month, d));
      cells.push({
        day: d,
        iso,
        isPast: iso < todayIso,
      });
    }
    return cells;
  }, [calendarMonth, todayIso]);

  const handleSelectProfile = (prof: SavedPatientProfile) => {
    setSelectedProfileId(prof.id);
    setSelectedRegistrationId(prof.registrationId || null);
    setPatientName(prof.patientName);
    setPhone(prof.phone);
    setDiseases(prof.diseases);
    setSource(prof.marketingSource || "");
  };

  const handleNewProfile = () => {
    setSelectedProfileId(null);
    setSelectedRegistrationId(null);
    setPatientName("");
    setPhone("");
    setDiseases("");
    setSource("");
  };

  const handleSaveProfileManual = async () => {
    const cleanPhone = phone.replace(/\D/g, "").slice(-10);
    if (!patientName.trim()) {
      Alert.alert("Name Required", "Please enter patient name.");
      return;
    }
    if (cleanPhone.length !== 10) {
      Alert.alert("Valid Phone Required", "Please enter a 10-digit phone number.");
      return;
    }
    const updated = await savePatientProfileEntry({
      patientName: patientName.trim(),
      phone: cleanPhone,
      diseases: diseases.trim(),
    });
    setSavedProfiles(updated);
    const matched = updated.find(
      (p) =>
        p.patientName.toLowerCase() === patientName.trim().toLowerCase() &&
        p.phone === cleanPhone
    );
    if (matched) setSelectedProfileId(matched.id);
    Alert.alert("Profile Saved", `${patientName.trim()} has been saved to your profiles.`);
  };

  const handleBookAppointment = async () => {
    const cleanPhone = phone.replace(/\D/g, "").slice(-10);
    if (!patientName.trim()) {
      Alert.alert("Patient Name Required", "Please enter the patient name.");
      return;
    }
    if (cleanPhone.length !== 10) {
      Alert.alert("Phone Required", "Please enter a valid 10-digit phone number.");
      return;
    }
    if (!diseases.trim()) {
      Alert.alert("Health Concern Required", "Please enter the diseases / health concern.");
      return;
    }
    if (!source) {
      Alert.alert("Source Required", "Please select how you heard about us.");
      return;
    }
    if (!consultationMode) {
      Alert.alert("Mode Required", "Please select a mode of consultation.");
      return;
    }
    if (consultationMode === "In-Clinic" && !selectedBranch) {
      Alert.alert("Branch Required", "Please select a clinic branch.");
      return;
    }
    if (!selectedDate) {
      Alert.alert("Date Required", "Please select an appointment date.");
      return;
    }
    if (!selectedDoctorObj) {
      Alert.alert("Doctor Required", "Please select a doctor.");
      return;
    }
    if (!timeSlot) {
      Alert.alert(
        "Time Slot Required",
        `Please select an available time slot for ${selectedDoctorObj.name}.`
      );
      return;
    }

    try {
      setSubmitting(true);

      const activeProfile = savedProfiles.find((p) => p.id === selectedProfileId);
      const regIdToSend = selectedRegistrationId || activeProfile?.registrationId || "";

      const resolvedBranch = selectedBranch || branches[0] || "KPHB Branch";
      const res = await patientFetch<any>("/patient-app/appointments", {
        method: "POST",
        body: JSON.stringify({
          patientName: patientName.trim(),
          phone: cleanPhone,
          diseases: diseases.trim(),
          appointmentDate: selectedDate,
          timeSlot,
          source,
          consultationMode,
          branch: resolvedBranch,
          doctorId: selectedDoctorObj.id,
          doctorName: selectedDoctorObj.name,
          registrationId: regIdToSend || undefined,
        }),
      });

      if (res.success && res.appointment) {
        const assignedRegId = res.appointment.registrationId || regIdToSend || undefined;
        const updatedProfiles = await savePatientProfileEntry({
          patientName: patientName.trim(),
          phone: cleanPhone,
          diseases: diseases.trim(),
          registrationId: assignedRegId,
          branch: resolvedBranch,
        });
        setSavedProfiles(updatedProfiles);
        if (assignedRegId) {
          setSelectedRegistrationId(assignedRegId);
          const matched = updatedProfiles.find(
            (p) => p.registrationId?.toUpperCase() === assignedRegId.toUpperCase()
          );
          if (matched) setSelectedProfileId(matched.id);
        }

        Alert.alert(
          "Appointment Booked!",
          `ID: ${assignedRegId || "—"}\nToken: ${res.appointment.token}\nPatient: ${patientName.trim()}\nDoctor: ${selectedDoctorObj.name}\nDate: ${formatReadableDate(selectedDate)}\nSlot: ${timeSlot}`
        );
      } else {
        Alert.alert("Booking Failed", res.error || "Unable to book appointment.");
      }
    } catch (e: any) {
      Alert.alert("Error", e.message || "Could not complete booking.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <SafeAreaView style={styles.safe} edges={["top"]}>
      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        {/* Header */}
        <View style={styles.header}>
          <Text style={styles.heading}>Book Appointment</Text>
          <Text style={styles.sub}>Schedule your clinic or online consultation</Text>
        </View>

        {/* Saved Profiles Section */}
        <View style={styles.card}>
          <View style={styles.cardTitleRow}>
            <View style={styles.titleIconGroup}>
              <Ionicons name="people-outline" size={18} color="#268ec8" />
              <Text style={styles.cardTitle}>Select Saved Profile</Text>
            </View>
            <TouchableOpacity style={styles.newProfileBtn} onPress={handleNewProfile}>
              <Ionicons name="add" size={14} color="#65a30d" />
              <Text style={styles.newProfileText}>New</Text>
            </TouchableOpacity>
          </View>

          {savedProfiles.length > 0 ? (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.profileChipsRow}
            >
              {savedProfiles.map((prof) => {
                const active = selectedProfileId === prof.id;
                return (
                  <TouchableOpacity
                    key={prof.id}
                    style={[styles.profileChip, active && styles.profileChipActive]}
                    onPress={() => handleSelectProfile(prof)}
                  >
                    <Ionicons
                      name="person-circle"
                      size={18}
                      color={active ? "#ffffff" : "#268ec8"}
                    />
                    <View>
                      <Text
                        style={[
                          styles.profileChipName,
                          active && styles.profileChipNameActive,
                        ]}
                      >
                        {prof.patientName}
                      </Text>
                      <Text
                        style={[
                          styles.profileChipPhone,
                          active && styles.profileChipPhoneActive,
                        ]}
                      >
                        {prof.phone}
                      </Text>
                      <View
                        style={[
                          styles.profileIdBadge,
                          active && styles.profileIdBadgeActive,
                        ]}
                      >
                        <Text
                          style={[
                            styles.profileIdText,
                            active && styles.profileIdTextActive,
                          ]}
                        >
                          {prof.registrationId ? `ID: ${prof.registrationId}` : "New Profile"}
                        </Text>
                      </View>
                    </View>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
          ) : (
            <Text style={styles.helperText}>
              Enter patient details below — it will auto-save as a profile for quick reuse.
            </Text>
          )}
        </View>

        {/* Patient Details Card */}
        <View style={styles.card}>
          <View style={styles.cardTitleRow}>
            <View style={styles.titleIconGroup}>
              <Ionicons name="person-outline" size={18} color="#7ea831" />
              <Text style={styles.cardTitle}>Patient Details</Text>
            </View>
            <TouchableOpacity style={styles.saveLinkBtn} onPress={handleSaveProfileManual}>
              <Ionicons name="bookmark-outline" size={13} color="#268ec8" />
              <Text style={styles.saveLinkText}>Save Profile</Text>
            </TouchableOpacity>
          </View>

          <View style={styles.fieldGroup}>
            <Text style={styles.fieldLabel}>Patient Name *</Text>
            <View style={styles.inputBox}>
              <Ionicons name="person-outline" size={17} color="#94a3b8" />
              <TextInput
                style={styles.textInput}
                placeholder="Enter full name"
                placeholderTextColor="#94a3b8"
                value={patientName}
                onChangeText={setPatientName}
              />
            </View>
          </View>

          <View style={styles.rowGap}>
            <View style={[styles.fieldGroup, { flex: 1.45 }]}>
              <Text style={styles.fieldLabel}>Phone Number *</Text>
              <View style={styles.inputBox}>
                <Text style={styles.countryCode}>+91</Text>
                <TextInput
                  style={styles.textInput}
                  placeholder="10-digit number"
                  placeholderTextColor="#94a3b8"
                  value={phone}
                  onChangeText={(t) => setPhone(t.replace(/\D/g, "").slice(0, 10))}
                  keyboardType="phone-pad"
                  maxLength={10}
                />
              </View>
            </View>

            <View style={[styles.fieldGroup, { flex: 0.95 }]}>
              <Text style={styles.fieldLabel} numberOfLines={1}>
                Source *
              </Text>
              <TouchableOpacity
                style={styles.dropdownBox}
                onPress={() => setShowSourceModal(true)}
              >
                <View style={styles.dropdownLeft}>
                  <Ionicons name="megaphone-outline" size={16} color="#7ea831" />
                  <Text
                    style={[
                      styles.dropdownValue,
                      !source && { color: "#94a3b8", fontWeight: "500" },
                    ]}
                    numberOfLines={1}
                  >
                    {source || "Source..."}
                  </Text>
                </View>
                <Ionicons name="chevron-down" size={16} color="#64748b" />
              </TouchableOpacity>
            </View>
          </View>

          <View style={styles.fieldGroup}>
            <Text style={styles.fieldLabel}>Diseases / Health Concern *</Text>
            <View style={styles.inputBox}>
              <Ionicons name="medkit-outline" size={17} color="#94a3b8" />
              <TextInput
                style={styles.textInput}
                placeholder="e.g., Skin allergy, Hair fall, Thyroid..."
                placeholderTextColor="#94a3b8"
                value={diseases}
                onChangeText={setDiseases}
              />
            </View>
          </View>
        </View>

        {/* Consultation, Calendar, Branch, Doctor & Slots Card */}
        <View style={styles.card}>
          <View style={styles.titleIconGroup}>
            <Ionicons name="calendar-outline" size={18} color="#268ec8" />
            <Text style={styles.cardTitle}>Appointment Details</Text>
          </View>

          {/* Mode of Consultation */}
          <View style={styles.fieldGroup}>
            <Text style={styles.fieldLabel}>Mode of Consultation *</Text>
            <View style={styles.rowGap}>
              {[
                { key: "In-Clinic" as const, title: "In-Clinic", sub: "Visit clinic branch", icon: "business-outline" as const },
                { key: "Online" as const, title: "Online", sub: "Video / Audio call", icon: "videocam-outline" as const },
              ].map((item) => {
                const active = consultationMode === item.key;
                return (
                  <TouchableOpacity
                    key={item.key}
                    style={[styles.modeCard, active && styles.modeCardActive]}
                    activeOpacity={0.82}
                    onPress={() => setConsultationMode(item.key)}
                  >
                    <View style={[styles.modeIconCircle, active && styles.modeIconCircleActive]}>
                      <Ionicons
                        name={item.icon}
                        size={18}
                        color={active ? "#ffffff" : "#268ec8"}
                      />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.modeCardTitle, active && styles.modeCardTitleActive]}>
                        {item.title}
                      </Text>
                      <Text style={[styles.modeCardSub, active && styles.modeCardSubActive]}>
                        {item.sub}
                      </Text>
                    </View>
                    {active && <Ionicons name="checkmark-circle" size={17} color="#65a30d" />}
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>

          {/* Select Branch */}
          {consultationMode !== "Online" && (
            <View style={styles.fieldGroup}>
              <Text style={styles.fieldLabel}>Select Branch *</Text>
              <TouchableOpacity
                style={styles.dropdownBox}
                onPress={() => setShowBranchModal(true)}
              >
                <View style={styles.dropdownLeft}>
                  <Ionicons name="location-outline" size={18} color="#268ec8" />
                  <Text
                    style={[
                      styles.dropdownValue,
                      !selectedBranch && { color: "#94a3b8", fontWeight: "500" },
                    ]}
                  >
                    {selectedBranch || "Select clinic branch..."}
                  </Text>
                </View>
                <Ionicons name="chevron-down" size={18} color="#64748b" />
              </TouchableOpacity>
            </View>
          )}

          {/* Calendar Date Picker */}
          <View style={styles.fieldGroup}>
            <Text style={styles.fieldLabel}>Select Date (Calendar) *</Text>
            <TouchableOpacity
              style={styles.dropdownBox}
              onPress={() => setShowCalendarModal(true)}
            >
              <View style={styles.dropdownLeft}>
                <Ionicons name="calendar-outline" size={18} color="#7ea831" />
                <Text
                  style={[
                    styles.dropdownValue,
                    !selectedDate && { color: "#94a3b8", fontWeight: "500" },
                  ]}
                >
                  {selectedDate ? formatReadableDate(selectedDate) : "Select appointment date..."}
                </Text>
              </View>
              <Ionicons name="chevron-down" size={18} color="#64748b" />
            </TouchableOpacity>
          </View>

          {/* Select Doctor */}
          <View style={styles.fieldGroup}>
            <Text style={styles.fieldLabel}>Select Doctor *</Text>
            <TouchableOpacity
              style={styles.dropdownBox}
              onPress={() => setShowDoctorModal(true)}
            >
              <View style={styles.dropdownLeft}>
                <Ionicons name="medkit-outline" size={18} color="#268ec8" />
                <Text
                  style={[
                    styles.dropdownValue,
                    !selectedDoctorObj && { color: "#94a3b8", fontWeight: "500" },
                  ]}
                  numberOfLines={1}
                >
                  {selectedDoctorObj ? selectedDoctorObj.name : "Select doctor..."}
                </Text>
              </View>
              <Ionicons name="chevron-down" size={18} color="#64748b" />
            </TouchableOpacity>
          </View>

          {/* Available 15-Min Slots synced with Reception */}
          <View style={styles.fieldGroup}>
            <Text style={styles.fieldLabel}>Available 15-Min Slots *</Text>
            {!consultationMode || (consultationMode === "In-Clinic" && !selectedBranch) || !selectedDate || !selectedDoctorObj ? (
              <View style={styles.placeholderSlotBox}>
                <Ionicons name="time-outline" size={16} color="#94a3b8" />
                <Text style={styles.placeholderSlotText}>
                  Select mode, branch, date, and doctor to view available slots...
                </Text>
              </View>
            ) : slotsLoading ? (
              <View style={styles.placeholderSlotBox}>
                <ActivityIndicator size="small" color="#268ec8" />
                <Text style={styles.placeholderSlotText}>Loading 15-min slots...</Text>
              </View>
            ) : slotItems.length > 0 ? (
              <View style={styles.slotsGrid}>
                {slotItems.map((slot) => {
                  const active = timeSlot === slot.time;
                  return (
                    <TouchableOpacity
                      key={slot.time}
                      disabled={slot.isFull}
                      style={[
                        styles.slotChip,
                        active && styles.slotChipActive,
                        slot.isFull && styles.slotChipFull,
                      ]}
                      onPress={() => setTimeSlot(slot.time)}
                    >
                      <Text
                        style={[
                          styles.slotChipText,
                          active && styles.slotChipTextActive,
                          slot.isFull && styles.slotChipTextFull,
                        ]}
                      >
                        {slot.time}
                      </Text>
                      <Text
                        style={[
                          styles.slotCapText,
                          active && styles.slotCapTextActive,
                          slot.isFull && styles.slotCapTextFull,
                        ]}
                      >
                        {slot.isFull ? "Full" : `${slot.remaining}/${slot.capacity} left`}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            ) : (
              <View style={styles.noSlotsBox}>
                <Ionicons name="alert-circle-outline" size={16} color="#d97706" />
                <Text style={styles.noSlotsText}>
                  No slots available on {selectedDayShort}
                  {consultationMode === "In-Clinic" ? ` at ${selectedBranch}` : ""} for this doctor.
                </Text>
              </View>
            )}
          </View>
        </View>

        {/* Submit CTA */}
        <TouchableOpacity
          style={styles.submitBtn}
          activeOpacity={0.85}
          disabled={submitting}
          onPress={handleBookAppointment}
        >
          {submitting ? (
            <ActivityIndicator color="#ffffff" />
          ) : (
            <>
              <Ionicons name="checkmark-circle-outline" size={20} color="#ffffff" />
              <Text style={styles.submitBtnText}>Confirm Appointment</Text>
            </>
          )}
        </TouchableOpacity>
      </ScrollView>

      {/* Calendar Picker Modal */}
      <Modal
        visible={showCalendarModal}
        transparent
        animationType="fade"
        onRequestClose={() => setShowCalendarModal(false)}
      >
        <TouchableOpacity
          style={styles.modalBackdrop}
          activeOpacity={1}
          onPress={() => setShowCalendarModal(false)}
        >
          <View style={styles.modalCard} onStartShouldSetResponder={() => true}>
            <View style={styles.calHeader}>
              <TouchableOpacity
                style={styles.calNavBtn}
                onPress={() =>
                  setCalendarMonth(
                    (prev) => new Date(prev.getFullYear(), prev.getMonth() - 1, 1)
                  )
                }
              >
                <Ionicons name="chevron-back" size={18} color="#1e293b" />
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
                <Ionicons name="chevron-forward" size={18} color="#1e293b" />
              </TouchableOpacity>
            </View>

            <View style={styles.calWeekRow}>
              {DAY_NAMES.map((dn) => (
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
                      setShowCalendarModal(false);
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
        </TouchableOpacity>
      </Modal>

      {/* Branch Picker Modal */}
      <Modal
        visible={showBranchModal}
        transparent
        animationType="fade"
        onRequestClose={() => setShowBranchModal(false)}
      >
        <TouchableOpacity
          style={styles.modalBackdrop}
          activeOpacity={1}
          onPress={() => setShowBranchModal(false)}
        >
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Select Clinic Branch</Text>
            {branches.map((b) => {
              const active = selectedBranch === b;
              return (
                <TouchableOpacity
                  key={b}
                  style={[styles.modalOption, active && styles.modalOptionActive]}
                  onPress={() => {
                    setSelectedBranch(b);
                    setShowBranchModal(false);
                  }}
                >
                  <Text style={[styles.modalOptionText, active && styles.modalOptionTextActive]}>
                    {b}
                  </Text>
                  {active && <Ionicons name="checkmark" size={18} color="#268ec8" />}
                </TouchableOpacity>
              );
            })}
          </View>
        </TouchableOpacity>
      </Modal>

      {/* Doctor Picker Modal */}
      <Modal
        visible={showDoctorModal}
        transparent
        animationType="fade"
        onRequestClose={() => setShowDoctorModal(false)}
      >
        <TouchableOpacity
          style={styles.modalBackdrop}
          activeOpacity={1}
          onPress={() => setShowDoctorModal(false)}
        >
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>
              Available Doctors ({selectedDayShort || "Select Date"}
              {consultationMode === "Online" ? " • Online" : selectedBranch ? ` • ${selectedBranch}` : ""})
            </Text>
            {doctorsForBranchAndDay.filter((d) => d.isAvailable).length > 0 ? (
              doctorsForBranchAndDay
                .filter((d) => d.isAvailable)
                .map((doc) => {
                  const active = selectedDoctorId === doc.id;
                  return (
                    <TouchableOpacity
                      key={doc.id}
                      style={[styles.modalOption, active && styles.modalOptionActive]}
                      onPress={() => {
                        setSelectedDoctorId(doc.id);
                        setShowDoctorModal(false);
                      }}
                    >
                      <View style={{ flex: 1 }}>
                        <Text
                          style={[
                            styles.modalOptionText,
                            active && styles.modalOptionTextActive,
                          ]}
                        >
                          {doc.name}
                        </Text>
                        <Text style={styles.docModalSub}>{doc.specialty}</Text>
                      </View>
                      <View style={[styles.availPill, styles.availPillGreen]}>
                        <Text style={[styles.availPillText, { color: "#15803d" }]}>
                          Available
                        </Text>
                      </View>
                    </TouchableOpacity>
                  );
                })
            ) : (
              <View style={styles.noSlotsBox}>
                <Ionicons name="alert-circle-outline" size={16} color="#d97706" />
                <Text style={styles.noSlotsText}>
                  {!consultationMode || !selectedDate || (consultationMode === "In-Clinic" && !selectedBranch)
                    ? "Please select consultation mode, branch, and date first."
                    : `No doctors available on ${selectedDayShort}${consultationMode === "In-Clinic" ? ` at ${selectedBranch}` : ""}.`}
                </Text>
              </View>
            )}
          </View>
        </TouchableOpacity>
      </Modal>

      {/* Source Picker Modal */}
      <Modal
        visible={showSourceModal}
        transparent
        animationType="fade"
        onRequestClose={() => setShowSourceModal(false)}
      >
        <TouchableOpacity
          style={styles.modalBackdrop}
          activeOpacity={1}
          onPress={() => setShowSourceModal(false)}
        >
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>How did you hear about us?</Text>
            {HEAR_ABOUT_SOURCES.map((item) => {
              const active = source === item;
              return (
                <TouchableOpacity
                  key={item}
                  style={[styles.modalOption, active && styles.modalOptionActive]}
                  onPress={() => {
                    setSource(item);
                    setShowSourceModal(false);
                  }}
                >
                  <Text style={[styles.modalOptionText, active && styles.modalOptionTextActive]}>
                    {item}
                  </Text>
                  {active && <Ionicons name="checkmark" size={18} color="#65a30d" />}
                </TouchableOpacity>
              );
            })}
          </View>
        </TouchableOpacity>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: "#f8fafc" },
  content: {
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 34,
    gap: 14,
  },
  header: { gap: 2 },
  heading: { fontSize: 23, fontWeight: "800", color: "#1e293b" },
  sub: { fontSize: 13, color: "#64748b" },
  card: {
    backgroundColor: "#ffffff",
    borderRadius: 18,
    padding: 15,
    gap: 12,
    borderWidth: 1,
    borderColor: "#eef2f6",
    shadowColor: "#0f172a",
    shadowOpacity: 0.04,
    shadowOffset: { width: 0, height: 2 },
    shadowRadius: 8,
    elevation: 1,
  },
  cardTitleRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  titleIconGroup: {
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
  },
  cardTitle: {
    fontSize: 15,
    fontWeight: "800",
    color: "#1e293b",
  },
  newProfileBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 3,
    backgroundColor: "#f7fee7",
    borderWidth: 1,
    borderColor: "#d9f99d",
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 10,
  },
  newProfileText: { fontSize: 11.5, fontWeight: "700", color: "#4d7c0f" },
  saveLinkBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: "#eff6ff",
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 8,
  },
  saveLinkText: { fontSize: 11.5, fontWeight: "700", color: "#268ec8" },
  profileChipsRow: { gap: 8 },
  profileChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: "#f8fafc",
    borderWidth: 1,
    borderColor: "#e2e8f0",
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  profileChipActive: {
    backgroundColor: "#268ec8",
    borderColor: "#268ec8",
  },
  profileChipName: { fontSize: 12.5, fontWeight: "800", color: "#1e293b" },
  profileChipNameActive: { color: "#ffffff" },
  profileChipPhone: { fontSize: 11, color: "#64748b" },
  profileChipPhoneActive: { color: "#e0f2fe" },
  profileIdBadge: {
    marginTop: 3,
    alignSelf: "flex-start",
    backgroundColor: "#e0f2fe",
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
  },
  profileIdBadgeActive: {
    backgroundColor: "rgba(255,255,255,0.22)",
  },
  profileIdText: {
    fontSize: 10,
    fontWeight: "800",
    color: "#0369a1",
  },
  profileIdTextActive: {
    color: "#ffffff",
  },
  helperText: { fontSize: 12, color: "#64748b", lineHeight: 17 },
  fieldGroup: { gap: 6 },
  fieldLabel: { fontSize: 12, fontWeight: "700", color: "#475569" },
  inputBox: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#f8fafc",
    borderWidth: 1,
    borderColor: "#e2e8f0",
    borderRadius: 12,
    paddingHorizontal: 12,
    height: 44,
    gap: 8,
  },
  multilineBox: {
    height: 76,
    alignItems: "flex-start",
    paddingVertical: 8,
  },
  countryCode: {
    fontSize: 13,
    fontWeight: "700",
    color: "#334155",
    paddingRight: 6,
    borderRightWidth: 1,
    borderRightColor: "#cbd5e1",
  },
  textInput: {
    flex: 1,
    fontSize: 13.5,
    color: "#1e293b",
  },
  multilineInput: {
    textAlignVertical: "top",
    height: "100%",
  },
  rowGap: { flexDirection: "row", gap: 8 },
  modeCard: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 9,
    paddingHorizontal: 10,
    paddingVertical: 10,
    borderRadius: 13,
    backgroundColor: "#f8fafc",
    borderWidth: 1.2,
    borderColor: "#e2e8f0",
  },
  modeCardActive: {
    backgroundColor: "#f7fee7",
    borderColor: "#8ab82d",
  },
  modeIconCircle: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: "#eff6ff",
    alignItems: "center",
    justifyContent: "center",
  },
  modeIconCircleActive: {
    backgroundColor: "#8ab82d",
  },
  modeCardTitle: {
    fontSize: 12.5,
    fontWeight: "800",
    color: "#1e293b",
  },
  modeCardTitleActive: {
    color: "#3f6212",
  },
  modeCardSub: {
    fontSize: 10.5,
    color: "#64748b",
    marginTop: 1,
  },
  modeCardSubActive: {
    color: "#4d7c0f",
  },
  placeholderSlotBox: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: "#f8fafc",
    borderWidth: 1,
    borderColor: "#e2e8f0",
    paddingHorizontal: 12,
    paddingVertical: 11,
    borderRadius: 12,
  },
  placeholderSlotText: {
    flex: 1,
    fontSize: 12.5,
    color: "#94a3b8",
  },
  dropdownBox: {
    height: 44,
    borderRadius: 12,
    backgroundColor: "#f8fafc",
    borderWidth: 1,
    borderColor: "#e2e8f0",
    paddingHorizontal: 12,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  dropdownLeft: { flexDirection: "row", alignItems: "center", gap: 8, flex: 1 },
  dropdownValue: { fontSize: 13.5, fontWeight: "700", color: "#1e293b", flexShrink: 1 },
  changeText: { fontSize: 12, fontWeight: "700", color: "#268ec8" },
  slotsGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 6,
  },
  slotChip: {
    width: "23.4%",
    alignItems: "center",
    backgroundColor: "#f1f5f9",
    borderWidth: 1,
    borderColor: "#cbd5e1",
    paddingHorizontal: 3,
    paddingVertical: 7,
    borderRadius: 10,
    gap: 2,
  },
  slotChipActive: {
    backgroundColor: "#268ec8",
    borderColor: "#268ec8",
  },
  slotChipFull: {
    backgroundColor: "#f8fafc",
    borderColor: "#e2e8f0",
    opacity: 0.6,
  },
  slotChipText: {
    fontSize: 11,
    fontWeight: "800",
    color: "#334155",
  },
  slotChipTextActive: {
    color: "#ffffff",
  },
  slotChipTextFull: {
    color: "#94a3b8",
  },
  slotCapText: {
    fontSize: 9.5,
    fontWeight: "600",
    color: "#64748b",
  },
  slotCapTextActive: {
    color: "#e0f2fe",
  },
  slotCapTextFull: {
    color: "#ef4444",
  },
  noSlotsBox: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: "#fffbeb",
    borderWidth: 1,
    borderColor: "#fde68a",
    padding: 11,
    borderRadius: 12,
  },
  noSlotsText: {
    flex: 1,
    fontSize: 12,
    color: "#92400e",
    lineHeight: 17,
  },
  submitBtn: {
    height: 48,
    borderRadius: 14,
    backgroundColor: "#8ab82d",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    marginTop: 4,
    shadowColor: "#8ab82d",
    shadowOpacity: 0.25,
    shadowOffset: { width: 0, height: 4 },
    shadowRadius: 8,
    elevation: 2,
  },
  submitBtnText: { fontSize: 15, fontWeight: "800", color: "#ffffff" },
  modalBackdrop: {
    flex: 1,
    backgroundColor: "rgba(15, 23, 42, 0.45)",
    justifyContent: "center",
    paddingHorizontal: 20,
  },
  modalCard: {
    backgroundColor: "#ffffff",
    borderRadius: 18,
    padding: 16,
    gap: 6,
  },
  modalTitle: {
    fontSize: 15.5,
    fontWeight: "800",
    color: "#1e293b",
    marginBottom: 6,
  },
  modalOption: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: 11,
    paddingHorizontal: 12,
    borderRadius: 10,
    gap: 8,
  },
  modalOptionActive: { backgroundColor: "#f0f9ff" },
  modalOptionText: { fontSize: 14, fontWeight: "600", color: "#334155" },
  modalOptionTextActive: { color: "#0369a1", fontWeight: "800" },
  docModalSub: { fontSize: 11.5, color: "#64748b", marginTop: 2 },
  availPill: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 8 },
  availPillGreen: { backgroundColor: "#dcfce7" },
  availPillMuted: { backgroundColor: "#f1f5f9" },
  availPillText: { fontSize: 10.5, fontWeight: "700" },
  calHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 10,
  },
  calNavBtn: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: "#f1f5f9",
    alignItems: "center",
    justifyContent: "center",
  },
  calMonthTitle: {
    fontSize: 15,
    fontWeight: "800",
    color: "#1e293b",
  },
  calWeekRow: {
    flexDirection: "row",
    marginBottom: 6,
  },
  calWeekDay: {
    width: "14.28%",
    textAlign: "center",
    fontSize: 11.5,
    fontWeight: "700",
    color: "#64748b",
  },
  calGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
  },
  calCell: {
    width: "14.28%",
    height: 40,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 10,
  },
  calCellSelected: {
    backgroundColor: "#8ab82d",
  },
  calCellPast: {
    opacity: 0.35,
  },
  calDayText: {
    fontSize: 13.5,
    fontWeight: "700",
    color: "#1e293b",
  },
  calDayTextSelected: {
    color: "#ffffff",
  },
  calDayTextPast: {
    color: "#94a3b8",
  },
});
