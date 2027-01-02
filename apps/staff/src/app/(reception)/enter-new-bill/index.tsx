import React, { useState, useEffect, useCallback } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TextInput,
  TouchableOpacity,
  Modal,
  Alert,
  ActivityIndicator,
  Linking,
} from "react-native";
import { useRouter } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import * as Sharing from "expo-sharing";
import { File, Paths } from "expo-file-system";
import { API_BASE_URL } from "../../../config/api";
import { CustomDateCalendarModal } from "../../../components/payment/CustomDateCalendarModal";
import {
  apiFetch,
  getActiveBranch,
  getAssignedBranch,
  getActiveStaff,
} from "../../../services/auth";
import { ReceptionBottomNav } from "../../../components/reception/ReceptionBottomNav";

interface ProfileMatch {
  regId: string;
  name: string;
  phone: string;
  branch?: string;
}

interface MedicineRow {
  id: string;
  name: string;
  type: string;
  timing: string;
  amount: number;
}

interface ManualBillRecord {
  id: string;
  invoiceId: string;
  patientName: string;
  registrationId: string;
  phone: string;
  branch: string;
  doctorName: string;
  appointmentDate: string;
  timeSlot: string;
  billType: "consultation" | "medicine" | "consult_and_med" | "acute";
  consultationFee: number;
  medicineFee: number;
  discount?: number;
  medicineDuration: string;
  medicinesList: MedicineRow[];
  totalAmount: number;
  paymentMethod: string;
  createdBy: string;
  createdAt: string;
}

const DURATION_OPTIONS = ["1 Month", "2 Months", "3 Months", "4 Months", "6 Months"];
const PAYMENT_MODES = ["Cash", "Counter UPI", "UPI / QR Code", "Card", "Split", "Free", "Acute"];
const MEDICINE_TYPE_OPTIONS = [
  "Pills",
  "Drops",
  "Dilution",
  "Reserve",
  "Syrup",
  "Powder",
  "Tablet",
  "Ointment",
  "Oil",
  "Kit",
  "Other",
];
const TIMING_OPTIONS = [
  "M - N - N",
  "M - A - N",
  "M - N",
  "1 - 0 - 1",
  "1 - 1 - 1",
  "Reserve",
  "M only",
  "N only",
  "SOS",
  "M - A",
  "A - N",
];

function formatDDMMYYYY(val: string): string {
  const s = String(val || "").trim().split("T")[0];
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return m ? `${m[3]}-${m[2]}-${m[1]}` : s;
}

export default function EnterNewBillScreen() {
  const router = useRouter();
  const [branchName, setBranchName] = useState("Clinic Branch");
  const [createdBy, setCreatedBy] = useState("Reception");
  const [doctors, setDoctors] = useState<string[]>([]);

  // Default screen shows Created Bills list directly; + button opens Collect-Fee modal
  const [createModalVisible, setCreateModalVisible] = useState(false);

  // Form state
  const [phone, setPhone] = useState("");
  const [patientName, setPatientName] = useState("");
  const [registrationId, setRegistrationId] = useState("");
  const [apptDateStr, setApptDateStr] = useState<string>(() => {
    const d = new Date();
    return `${String(d.getDate()).padStart(2, "0")}-${String(d.getMonth() + 1).padStart(2, "0")}-${d.getFullYear()}`;
  });
  const [calendarVisible, setCalendarVisible] = useState(false);
  const [calendarMonth, setCalendarMonth] = useState<Date>(() => {
    const n = new Date();
    return new Date(n.getFullYear(), n.getMonth(), 1);
  });

  const [timeSlot, setTimeSlot] = useState("10:00 AM");
  const [doctorName, setDoctorName] = useState("");
  const [billType, setBillType] = useState<
    "consultation" | "medicine" | "consult_and_med"
  >("consult_and_med");
  const [combinedFee, setCombinedFee] = useState("");
  const [consultationFee, setConsultationFee] = useState("");
  const [medicineFee, setMedicineFee] = useState("");
  const [showMedicineDetails, setShowMedicineDetails] = useState(false);
  const [discount, setDiscount] = useState("");
  const [medicineDuration, setMedicineDuration] = useState("");
  const [showMedDateCal, setShowMedDateCal] = useState(false);
  const [medicinesList, setMedicinesList] = useState<MedicineRow[]>([]);
  const [paymentMethod, setPaymentMethod] = useState("Cash");

  // Medicine type/timing picker modals
  const [activeTypeMedId, setActiveTypeMedId] = useState<string | null>(null);
  const [activeTimingMedId, setActiveTimingMedId] = useState<string | null>(null);

  // Analog Clock State
  const [clockVisible, setClockVisible] = useState(false);
  const [clockMode, setClockMode] = useState<"hour" | "minute">("hour");
  const [clockHour, setClockHour] = useState(10);
  const [clockMinute, setClockMinute] = useState(0);
  const [clockAmPm, setClockAmPm] = useState<"AM" | "PM">("AM");

  // Modals & Lookup
  const [lookingUp, setLookingUp] = useState(false);
  const [matchingProfiles, setMatchingProfiles] = useState<ProfileMatch[]>([]);
  const [profileModalVisible, setProfileModalVisible] = useState(false);
  const [doctorModalVisible, setDoctorModalVisible] = useState(false);
  const [activeInvoice, setActiveInvoice] = useState<ManualBillRecord | null>(null);
  const [saving, setSaving] = useState(false);

  // 3-Month Log
  const [historyRecords, setHistoryRecords] = useState<ManualBillRecord[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(true);

  const loadHistory = useCallback(async (branch: string) => {
    setLoadingHistory(true);
    try {
      const qs = branch && branch !== "Clinic Branch" ? `?branch=${encodeURIComponent(branch)}` : "";
      const res = await apiFetch<any>(`/reception/manual-bills${qs}`);
      if (res?.success && Array.isArray(res.records)) {
        setHistoryRecords(res.records);
      }
    } catch { }
    finally {
      setLoadingHistory(false);
    }
  }, []);

  useEffect(() => {
    (async () => {
      const [activeB, assignedB, staff] = await Promise.all([
        getActiveBranch(),
        getAssignedBranch(),
        getActiveStaff(),
      ]);
      const bName = activeB?.name || assignedB?.name || "Clinic Branch";
      setBranchName(bName);
      if (staff?.name) setCreatedBy(staff.name);
      loadHistory(bName);

      apiFetch<any>("/admin/employees?category=DOCTOR")
        .then((res) => {
          const list = Array.isArray(res) ? res : res?.employees || [];
          const names = list.filter((e: any) => !e.isDeleted && e.name).map((e: any) => String(e.name).trim());
          setDoctors(names);
          if (names.length > 0) setDoctorName((prev) => prev || names[0]);
        })
        .catch(() => { });
    })();
  }, [loadHistory]);

  const resetForm = () => {
    setPhone("");
    setPatientName("");
    setRegistrationId("");
    const d = new Date();
    setApptDateStr(`${String(d.getDate()).padStart(2, "0")}-${String(d.getMonth() + 1).padStart(2, "0")}-${d.getFullYear()}`);
    setTimeSlot("10:00 AM");
    setBillType("consult_and_med");
    setCombinedFee("");
    setConsultationFee("");
    setMedicineFee("");
    setShowMedicineDetails(false);
    setDiscount("");
    setMedicineDuration("");
    setMedicinesList([]);
    setPaymentMethod("Cash");
  };

  const handleLookupPhone = async (digits: string) => {
    const clean = digits.replace(/\D/g, "").slice(-10);
    if (clean.length !== 10) return;
    setLookingUp(true);
    try {
      const data = await apiFetch<any>(`/reception/patients/by-phone?phone=${encodeURIComponent(clean)}`);
      const list: ProfileMatch[] = Array.isArray(data?.profiles)
        ? data.profiles
        : Array.isArray(data?.patients)
          ? data.patients
          : [];
      if (list.length > 0) {
        setMatchingProfiles(list);
        setProfileModalVisible(true);
      } else {
        Alert.alert("No Profile Found", "No existing profiles for this mobile number. Enter details manually.");
      }
    } catch { }
    finally {
      setLookingUp(false);
    }
  };

  const handleAddMedicine = () => {
    setShowMedicineDetails(true);
    setMedicinesList((prev) => [
      ...prev,
      { id: `med-${Date.now()}-${prev.length}`, name: "", type: "Pills", timing: "M - N - N", amount: 0 },
    ]);
  };

  const handleUpdateMedicine = (id: string, field: keyof MedicineRow, value: any) => {
    setMedicinesList((prev) => {
      const next = prev.map((m) => (m.id === id ? { ...m, [field]: value } : m));
      if (field === "amount") {
        const sum = next.reduce((acc, item) => acc + (Number(item.amount) || 0), 0);
        if (sum > 0) {
          if (billType === "consult_and_med") setCombinedFee(String(sum));
          else setMedicineFee(String(sum));
        }
      }
      return next;
    });
  };

  const handleRemoveMedicine = (id: string) => {
    setMedicinesList((prev) => {
      const next = prev.filter((m) => m.id !== id);
      const sum = next.reduce((acc, item) => acc + (Number(item.amount) || 0), 0);
      if (sum > 0) {
        if (billType === "consult_and_med") setCombinedFee(String(sum));
        else setMedicineFee(String(sum));
      }
      return next;
    });
  };

  const cFee = billType === "consultation" ? Number(consultationFee) || 0 : 0;
  const mFee =
    billType === "consult_and_med"
      ? Number(combinedFee) || 0
      : billType === "medicine"
        ? Number(medicineFee) || 0
        : 0;
  const disc = Number(discount) || 0;
  const totalAmount = Math.max(0, cFee + mFee - disc);

  const handleGenerateInvoice = async () => {
    const cleanPhone = phone.replace(/\D/g, "").slice(-10);
    if (cleanPhone.length !== 10 || !patientName.trim()) {
      Alert.alert("Missing Info", "Please enter a valid 10-digit mobile number and patient name.");
      return;
    }

    setSaving(true);
    try {
      const payload = {
        invoiceId: `INV-M-${Date.now().toString().slice(-6)}`,
        patientName: patientName.trim(),
        registrationId: registrationId.trim(),
        phone: cleanPhone,
        branch: branchName,
        doctorName: doctorName || "Consultant Doctor",
        appointmentDate: apptDateStr,
        timeSlot,
        billType,
        consultationFee: cFee,
        medicineFee: mFee,
        discount: disc,
        medicineDuration: billType === "consultation" ? "" : medicineDuration,
        medicinesList: billType === "consultation" ? [] : medicinesList.filter((m) => m.name.trim().length > 0),
        totalAmount,
        paymentMethod,
        createdBy,
      };

      const data = await apiFetch<any>("/reception/manual-bills", {
        method: "POST",
        body: JSON.stringify(payload),
      });

      if (data?.success && data.record) {
        setCreateModalVisible(false);
        setActiveInvoice(data.record);
        setHistoryRecords((prev) => [data.record, ...prev]);
        resetForm();
      } else {
        Alert.alert("Error", data?.error || "Failed to generate invoice.");
      }
    } catch (e: any) {
      Alert.alert("Error", e?.message || "Failed to generate invoice.");
    } finally {
      setSaving(false);
    }
  };

  const handleShareInvoicePdf = async (inv: ManualBillRecord) => {
    const pdfUrl = `${API_BASE_URL}/reception/manual-bills/pdf?id=${encodeURIComponent(inv.id)}&download=1`;
    try {
      const destFile = new File(Paths.cache, `Invoice_${inv.invoiceId || inv.id}.pdf`);
      const downloaded = await File.downloadFileAsync(pdfUrl, destFile, { idempotent: true });
      const canShare = await Sharing.isAvailableAsync();
      if (canShare) {
        await Sharing.shareAsync(downloaded.uri, {
          mimeType: "application/pdf",
          dialogTitle: `Share Invoice ${inv.invoiceId}`,
          UTI: "com.adobe.pdf",
        });
      } else {
        await Linking.openURL(pdfUrl);
      }
    } catch {
      Linking.openURL(pdfUrl).catch(() => {
        Alert.alert("PDF Error", "Could not open PDF invoice.");
      });
    }
  };

  const clockNumbers =
    clockMode === "hour"
      ? [12, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]
      : [0, 5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55];

  const year = calendarMonth.getFullYear();
  const monthIdx = calendarMonth.getMonth();
  const daysInMonth = new Date(year, monthIdx + 1, 0).getDate();
  const firstDayOfWeek = new Date(year, monthIdx, 1).getDay();
  const calendarCells: Array<number | null> = [
    ...Array(firstDayOfWeek).fill(null),
    ...Array.from({ length: daysInMonth }, (_, i) => i + 1),
  ];

  return (
    <SafeAreaView style={styles.safeArea} edges={["top", "left", "right"]}>
      {/* Header with + Create New Bill button */}
      <View style={styles.header}>
        <TouchableOpacity style={styles.backBtn} onPress={() => router.back()} activeOpacity={0.7}>
          <Ionicons name="arrow-back" size={22} color="#0284c7" />
        </TouchableOpacity>
        <View style={{ flex: 1 }}>
          <Text style={styles.headerTitle}>Enter New Bill</Text>
          <Text style={styles.headerSub} numberOfLines={1}>
            Last 3 months ({historyRecords.length}) • {branchName}
          </Text>
        </View>
        <TouchableOpacity
          style={styles.headerPlusBtn}
          onPress={() => {
            resetForm();
            setCreateModalVisible(true);
          }}
          activeOpacity={0.8}
        >
          <Ionicons name="add" size={18} color="#ffffff" />
          <Text style={styles.headerPlusText}>New Bill</Text>
        </TouchableOpacity>
      </View>

      {/* Direct 3-Month Created Bills List */}
      <ScrollView contentContainerStyle={styles.scrollContent}>
        <View style={styles.card}>
          <Text style={styles.sectionTitle}>Created Bills (Last 3 Months)</Text>
          <Text style={styles.sectionSub}>Auto-deletes after 3 months. Does not affect clinic revenue.</Text>

          {loadingHistory ? (
            <ActivityIndicator size="small" color="#0284c7" style={{ marginVertical: 24 }} />
          ) : historyRecords.length === 0 ? (
            <View style={{ alignItems: "center", paddingVertical: 32, gap: 6 }}>
              <Ionicons name="receipt-outline" size={38} color="#cbd5e1" />
              <Text style={{ fontSize: 13, fontWeight: "700", color: "#475569" }}>
                No manual bills created yet
              </Text>
              <Text style={{ fontSize: 11.5, color: "#94a3b8" }}>
                Tap &quot;+ New Bill&quot; above to generate a replacement invoice.
              </Text>
            </View>
          ) : (
            historyRecords.map((rec) => (
              <View key={rec.id} style={styles.historyRow}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.historyName}>{rec.patientName}</Text>
                  <Text style={styles.historyMeta}>
                    {rec.phone} • {formatDDMMYYYY(rec.createdAt)} • By {rec.createdBy}
                  </Text>
                </View>
                <TouchableOpacity style={styles.historyViewBtn} onPress={() => setActiveInvoice(rec)}>
                  <Text style={styles.historyViewText}>₹{rec.totalAmount} • View</Text>
                </TouchableOpacity>
              </View>
            ))
          )}
        </View>
      </ScrollView>

      <ReceptionBottomNav activeTab="dashboard" />

      {/* Collect-Fee Style Create New Bill Modal */}
      <Modal
        visible={createModalVisible}
        animationType="slide"
        onRequestClose={() => setCreateModalVisible(false)}
      >
        <SafeAreaView style={{ flex: 1, backgroundColor: "#f8fafc" }}>
          <View style={styles.collectHeader}>
            <View style={{ flex: 1 }}>
              <Text style={styles.collectHeaderTitle}>Collect Fee &amp; Generate Bill</Text>
              <Text style={styles.collectHeaderSub}>{branchName} • Replacement invoice</Text>
            </View>
            <TouchableOpacity onPress={() => setCreateModalVisible(false)} style={{ padding: 6 }}>
              <Ionicons name="close" size={24} color="#ffffff" />
            </TouchableOpacity>
          </View>

          <ScrollView contentContainerStyle={styles.scrollContent} keyboardShouldPersistTaps="handled">
            {/* 1. Patient & Schedule */}
            <View style={styles.card}>
              <Text style={styles.stepTitle}>1. PATIENT &amp; APPOINTMENT DETAILS</Text>
              <Text style={styles.label}>Mobile Number *</Text>
              <View style={styles.rowGap}>
                <TextInput
                  style={[styles.input, { flex: 1 }]}
                  keyboardType="phone-pad"
                  maxLength={10}
                  value={phone}
                  onChangeText={(v) => {
                    const digits = v.replace(/\D/g, "").slice(0, 10);
                    setPhone(digits);
                    if (digits.length === 10) handleLookupPhone(digits);
                  }}
                  placeholder="10-digit mobile number"
                  placeholderTextColor="#94a3b8"
                />
                <TouchableOpacity
                  style={styles.lookupBtn}
                  onPress={() => handleLookupPhone(phone)}
                  disabled={lookingUp || phone.length < 10}
                >
                  {lookingUp ? (
                    <ActivityIndicator size="small" color="#0284c7" />
                  ) : (
                    <Text style={styles.lookupBtnText}>Find</Text>
                  )}
                </TouchableOpacity>
              </View>

              <Text style={styles.label}>Patient Name *</Text>
              <TextInput
                style={styles.input}
                value={patientName}
                onChangeText={setPatientName}
                placeholder="Enter patient name"
                placeholderTextColor="#94a3b8"
              />

              <Text style={styles.label}>Patient Reg ID</Text>
              <TextInput
                style={styles.input}
                value={registrationId}
                onChangeText={setRegistrationId}
                placeholder="e.g. SPH-KPB-0001"
                placeholderTextColor="#94a3b8"
              />

              <View style={styles.rowGap}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.label}>Appointment Date</Text>
                  <TouchableOpacity style={styles.pickerBtn} onPress={() => setCalendarVisible(true)}>
                    <Ionicons name="calendar-outline" size={16} color="#0284c7" />
                    <Text style={styles.pickerBtnText}>{apptDateStr}</Text>
                  </TouchableOpacity>
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.label}>Appointment Time</Text>
                  <TouchableOpacity
                    style={styles.pickerBtn}
                    onPress={() => {
                      setClockMode("hour");
                      setClockVisible(true);
                    }}
                  >
                    <Ionicons name="time-outline" size={16} color="#0284c7" />
                    <Text style={styles.pickerBtnText}>{timeSlot}</Text>
                  </TouchableOpacity>
                </View>
              </View>

              <Text style={styles.label}>Select Doctor</Text>
              <TouchableOpacity style={styles.pickerBtn} onPress={() => setDoctorModalVisible(true)}>
                <Ionicons name="medkit-outline" size={16} color="#0284c7" />
                <Text style={[styles.pickerBtnText, { flex: 1 }]} numberOfLines={1}>
                  {doctorName || "Select Doctor"}
                </Text>
                <Ionicons name="chevron-down" size={16} color="#64748b" />
              </TouchableOpacity>
            </View>

            {/* 2. Collect Fee 3-Tab Layout (Matching Screenshot) */}
            <View style={{ gap: 10 }}>
              <View style={styles.threeTabRow}>
                {[
                  { key: "consultation" as const, label: "Consultation" },
                  { key: "consult_and_med" as const, label: "Consultation &\nMedicine" },
                  { key: "medicine" as const, label: "Prescribed\nMedicines" },
                ].map((opt) => {
                  const active = billType === opt.key;
                  return (
                    <TouchableOpacity
                      key={opt.key}
                      style={[styles.threeTabBtn, active && styles.threeTabBtnActive]}
                      onPress={() => setBillType(opt.key)}
                      activeOpacity={0.8}
                    >
                      <Text style={[styles.threeTabText, active && styles.threeTabTextActive]}>
                        {opt.label}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>

              <View style={styles.feeCardBox}>
                <View style={styles.feeCardTopRow}>
                  <View style={styles.feeCheckCircle}>
                    <Ionicons name="checkmark" size={14} color="#ffffff" />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.feeCardTitle}>
                      {billType === "consultation"
                        ? "Consultation Fee"
                        : billType === "consult_and_med"
                          ? "Consultation & Medicine Fee"
                          : "Prescribed Medicines"}
                    </Text>
                    <Text style={styles.feeCardSub}>
                      {billType === "consultation"
                        ? "Doctor Consultation Fee"
                        : billType === "consult_and_med"
                          ? "Combined Doctor Consultation & Prescribed Remedies Fee"
                          : "Prescribed Remedies / Pharmacy Fee"}
                    </Text>
                  </View>
                  <View style={styles.feeInputBox}>
                    <Text style={styles.feeRupee}>₹</Text>
                    <TextInput
                      style={styles.feeInputText}
                      keyboardType="numeric"
                      value={
                        billType === "consultation"
                          ? consultationFee
                          : billType === "consult_and_med"
                            ? combinedFee
                            : medicineFee
                      }
                      onChangeText={(v) => {
                        if (billType === "consultation") setConsultationFee(v);
                        else if (billType === "consult_and_med") setCombinedFee(v);
                        else setMedicineFee(v);
                      }}
                      placeholder="0"
                      placeholderTextColor="#64748b"
                    />
                  </View>
                </View>

                {billType !== "consultation" && (
                  <View style={styles.feeCardDivider}>
                    <View style={styles.medHeaderRow}>
                      <Text style={styles.medSectionTitle}>Prescribed Medicines</Text>
                      <TouchableOpacity style={styles.addMedOutlineBtn} onPress={handleAddMedicine}>
                        <Text style={styles.addMedOutlineText}>+ Add Medicine</Text>
                      </TouchableOpacity>
                    </View>

                    <View style={styles.chipRow}>
                      {DURATION_OPTIONS.map((dur) => {
                        const active = medicineDuration === dur;
                        return (
                          <TouchableOpacity
                            key={dur}
                            style={[styles.chip, active && styles.chipActive]}
                            onPress={() => setMedicineDuration((prev) => (prev === dur ? "" : dur))}
                          >
                            <Text style={[styles.chipText, active && styles.chipTextActive]}>{dur}</Text>
                          </TouchableOpacity>
                        );
                      })}
                      <TouchableOpacity
                        style={[
                          styles.chip,
                          /^\d{2}-\d{2}-\d{4}$/.test(medicineDuration || "") && styles.chipActive,
                        ]}
                        onPress={() => setShowMedDateCal(true)}
                      >
                        <Text
                          style={[
                            styles.chipText,
                            /^\d{2}-\d{2}-\d{4}$/.test(medicineDuration || "") && styles.chipTextActive,
                          ]}
                        >
                          {/^\d{2}-\d{2}-\d{4}$/.test(medicineDuration || "")
                            ? `Custom: ${medicineDuration}`
                            : "Custom Date"}
                        </Text>
                      </TouchableOpacity>
                    </View>
                    <CustomDateCalendarModal
                      visible={showMedDateCal}
                      initialDate={medicineDuration}
                      onClose={() => setShowMedDateCal(false)}
                      onSelectDate={(dmy) => setMedicineDuration(dmy)}
                    />

                    <View style={styles.medDetailsToggleRow}>
                      <Text style={styles.medStandardText}>
                        {medicinesList.length > 0
                          ? `${medicinesList.length} medicine item(s) added`
                          : "Standard prescription remedies"}
                      </Text>
                      <TouchableOpacity onPress={() => setShowMedicineDetails((prev) => !prev)}>
                        <Text style={styles.viewDetailsText}>
                          {showMedicineDetails ? "Hide Details ▴" : "View Details ▾"}
                        </Text>
                      </TouchableOpacity>
                    </View>

                    {showMedicineDetails && medicinesList.map((med, idx) => (
                      <View key={med.id} style={styles.medCard}>
                        <View style={styles.rowGap}>
                          <TextInput
                            style={[styles.input, { flex: 1 }]}
                            value={med.name}
                            onChangeText={(v) => handleUpdateMedicine(med.id, "name", v)}
                            placeholder={`Medicine #${idx + 1} name`}
                            placeholderTextColor="#94a3b8"
                          />
                          <TextInput
                            style={[styles.input, { width: 78 }]}
                            keyboardType="numeric"
                            value={med.amount ? String(med.amount) : ""}
                            onChangeText={(v) => handleUpdateMedicine(med.id, "amount", Number(v) || 0)}
                            placeholder="₹ Amt"
                            placeholderTextColor="#94a3b8"
                          />
                          <TouchableOpacity onPress={() => handleRemoveMedicine(med.id)} style={{ padding: 4 }}>
                            <Ionicons name="trash-outline" size={18} color="#dc2626" />
                          </TouchableOpacity>
                        </View>
                        <View style={[styles.rowGap, { marginTop: 6 }]}>
                          <TouchableOpacity
                            style={[styles.pickerBtn, { flex: 1, paddingVertical: 7 }]}
                            onPress={() => setActiveTypeMedId(med.id)}
                          >
                            <Text style={{ fontSize: 11.5, fontWeight: "700", color: "#334155", flex: 1 }}>
                              Type: {med.type}
                            </Text>
                            <Ionicons name="chevron-down" size={14} color="#64748b" />
                          </TouchableOpacity>
                          <TouchableOpacity
                            style={[styles.pickerBtn, { flex: 1, paddingVertical: 7 }]}
                            onPress={() => setActiveTimingMedId(med.id)}
                          >
                            <Text style={{ fontSize: 11.5, fontWeight: "700", color: "#334155", flex: 1 }}>
                              {med.timing}
                            </Text>
                            <Ionicons name="chevron-down" size={14} color="#64748b" />
                          </TouchableOpacity>
                        </View>
                      </View>
                    ))}
                  </View>
                )}
              </View>

              <View style={[styles.rowGap, { justifyContent: "flex-end" }]}>
                <Text style={{ fontSize: 11.5, fontWeight: "700", color: "#64748b" }}>Discount (₹):</Text>
                <TextInput
                  style={[styles.input, { width: 90, textAlign: "right", color: "#dc2626" }]}
                  keyboardType="numeric"
                  value={discount}
                  onChangeText={setDiscount}
                  placeholder="0"
                  placeholderTextColor="#94a3b8"
                />
              </View>
            </View>

            {/* 4. Payment Method */}
            <View style={styles.card}>
              <Text style={styles.stepTitle}>4. PAYMENT METHOD</Text>
              <View style={styles.chipRow}>
                {PAYMENT_MODES.map((m) => {
                  const active = paymentMethod === m;
                  return (
                    <TouchableOpacity
                      key={m}
                      style={[styles.chip, active && { backgroundColor: "#0f172a", borderColor: "#0f172a" }]}
                      onPress={() => setPaymentMethod(m)}
                    >
                      <Text style={[styles.chipText, active && styles.chipTextActive]}>{m}</Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>
          </ScrollView>

          {/* Sticky Bottom Collect-Fee Footer */}
          <View style={styles.stickyFooter}>
            <View>
              <Text style={{ fontSize: 11, color: "#64748b", fontWeight: "700" }}>TOTAL AMOUNT</Text>
              <Text style={{ fontSize: 19, color: "#16a34a", fontWeight: "900" }}>₹{totalAmount}</Text>
            </View>
            <TouchableOpacity
              style={styles.generateBtn}
              onPress={handleGenerateInvoice}
              disabled={saving}
              activeOpacity={0.8}
            >
              {saving ? (
                <ActivityIndicator size="small" color="#ffffff" />
              ) : (
                <>
                  <Ionicons name="receipt-outline" size={16} color="#ffffff" />
                  <Text style={styles.generateBtnText}>Generate Invoice</Text>
                </>
              )}
            </TouchableOpacity>
          </View>
        </SafeAreaView>
      </Modal>

      {/* Calendar Picker Modal */}
      <Modal visible={calendarVisible} transparent animationType="fade" onRequestClose={() => setCalendarVisible(false)}>
        <TouchableOpacity style={styles.modalOverlay} activeOpacity={1} onPress={() => setCalendarVisible(false)}>
          <TouchableOpacity activeOpacity={1} style={styles.modalCard} onPress={() => { }}>
            <View style={styles.modalHeader}>
              <TouchableOpacity
                onPress={() => setCalendarMonth(new Date(year, monthIdx - 1, 1))}
                style={{ padding: 4 }}
              >
                <Ionicons name="chevron-back" size={20} color="#0284c7" />
              </TouchableOpacity>
              <Text style={styles.modalTitle}>
                {calendarMonth.toLocaleDateString("en-IN", { month: "long", year: "numeric" })}
              </Text>
              <TouchableOpacity
                onPress={() => setCalendarMonth(new Date(year, monthIdx + 1, 1))}
                style={{ padding: 4 }}
              >
                <Ionicons name="chevron-forward" size={20} color="#0284c7" />
              </TouchableOpacity>
            </View>

            <View style={styles.weekHeaderRow}>
              {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((d) => (
                <Text key={d} style={styles.weekHeaderText}>
                  {d}
                </Text>
              ))}
            </View>

            <View style={styles.calGrid}>
              {calendarCells.map((day, i) => {
                if (!day) return <View key={`empty-${i}`} style={styles.calCell} />;
                const formatted = `${String(day).padStart(2, "0")}-${String(monthIdx + 1).padStart(2, "0")}-${year}`;
                const isSelected = apptDateStr === formatted;
                return (
                  <TouchableOpacity
                    key={formatted}
                    style={[styles.calCell, isSelected && styles.calCellActive]}
                    onPress={() => {
                      setApptDateStr(formatted);
                      setCalendarVisible(false);
                    }}
                  >
                    <Text style={[styles.calCellText, isSelected && styles.calCellTextActive]}>{day}</Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </TouchableOpacity>
        </TouchableOpacity>
      </Modal>

      {/* Profile Picker Modal */}
      <Modal visible={profileModalVisible} transparent animationType="fade" onRequestClose={() => setProfileModalVisible(false)}>
        <TouchableOpacity style={styles.modalOverlay} activeOpacity={1} onPress={() => setProfileModalVisible(false)}>
          <TouchableOpacity activeOpacity={1} style={styles.modalCard} onPress={() => { }}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Select Patient Profile</Text>
              <TouchableOpacity onPress={() => setProfileModalVisible(false)}>
                <Ionicons name="close" size={20} color="#64748b" />
              </TouchableOpacity>
            </View>
            <ScrollView style={{ maxHeight: 260 }}>
              {matchingProfiles.map((p, idx) => (
                <TouchableOpacity
                  key={p.regId || idx}
                  style={styles.profileOption}
                  onPress={() => {
                    setPatientName(p.name || "");
                    setRegistrationId(p.regId || "");
                    setProfileModalVisible(false);
                  }}
                >
                  <Text style={styles.profileOptionName}>{p.name}</Text>
                  <Text style={styles.profileOptionSub}>
                    {p.regId} • {p.branch || branchName}
                  </Text>
                </TouchableOpacity>
              ))}
            </ScrollView>
          </TouchableOpacity>
        </TouchableOpacity>
      </Modal>

      {/* Doctor Picker Modal */}
      <Modal visible={doctorModalVisible} transparent animationType="fade" onRequestClose={() => setDoctorModalVisible(false)}>
        <TouchableOpacity style={styles.modalOverlay} activeOpacity={1} onPress={() => setDoctorModalVisible(false)}>
          <TouchableOpacity activeOpacity={1} style={styles.modalCard} onPress={() => { }}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Select Doctor</Text>
              <TouchableOpacity onPress={() => setDoctorModalVisible(false)}>
                <Ionicons name="close" size={20} color="#64748b" />
              </TouchableOpacity>
            </View>
            <ScrollView style={{ maxHeight: 280 }}>
              {doctors.map((d) => (
                <TouchableOpacity
                  key={d}
                  style={styles.profileOption}
                  onPress={() => {
                    setDoctorName(d);
                    setDoctorModalVisible(false);
                  }}
                >
                  <Text style={styles.profileOptionName}>{d}</Text>
                </TouchableOpacity>
              ))}
            </ScrollView>
          </TouchableOpacity>
        </TouchableOpacity>
      </Modal>

      {/* Medicine Type Picker Modal */}
      <Modal visible={activeTypeMedId !== null} transparent animationType="fade" onRequestClose={() => setActiveTypeMedId(null)}>
        <TouchableOpacity style={styles.modalOverlay} activeOpacity={1} onPress={() => setActiveTypeMedId(null)}>
          <TouchableOpacity activeOpacity={1} style={styles.modalCard} onPress={() => { }}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Select Medicine Type</Text>
              <TouchableOpacity onPress={() => setActiveTypeMedId(null)}>
                <Ionicons name="close" size={20} color="#64748b" />
              </TouchableOpacity>
            </View>
            <ScrollView style={{ maxHeight: 280 }}>
              {MEDICINE_TYPE_OPTIONS.map((t) => (
                <TouchableOpacity
                  key={t}
                  style={styles.profileOption}
                  onPress={() => {
                    if (activeTypeMedId) handleUpdateMedicine(activeTypeMedId, "type", t);
                    setActiveTypeMedId(null);
                  }}
                >
                  <Text style={styles.profileOptionName}>{t}</Text>
                </TouchableOpacity>
              ))}
            </ScrollView>
          </TouchableOpacity>
        </TouchableOpacity>
      </Modal>

      {/* Medicine Timing Picker Modal */}
      <Modal visible={activeTimingMedId !== null} transparent animationType="fade" onRequestClose={() => setActiveTimingMedId(null)}>
        <TouchableOpacity style={styles.modalOverlay} activeOpacity={1} onPress={() => setActiveTimingMedId(null)}>
          <TouchableOpacity activeOpacity={1} style={styles.modalCard} onPress={() => { }}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Select Dosage Timing</Text>
              <TouchableOpacity onPress={() => setActiveTimingMedId(null)}>
                <Ionicons name="close" size={20} color="#64748b" />
              </TouchableOpacity>
            </View>
            <ScrollView style={{ maxHeight: 280 }}>
              {TIMING_OPTIONS.map((tm) => (
                <TouchableOpacity
                  key={tm}
                  style={styles.profileOption}
                  onPress={() => {
                    if (activeTimingMedId) handleUpdateMedicine(activeTimingMedId, "timing", tm);
                    setActiveTimingMedId(null);
                  }}
                >
                  <Text style={styles.profileOptionName}>{tm}</Text>
                </TouchableOpacity>
              ))}
            </ScrollView>
          </TouchableOpacity>
        </TouchableOpacity>
      </Modal>

      {/* Analog Clock Time Picker Modal */}
      <Modal visible={clockVisible} transparent animationType="fade" onRequestClose={() => setClockVisible(false)}>
        <TouchableOpacity style={styles.modalOverlay} activeOpacity={1} onPress={() => setClockVisible(false)}>
          <TouchableOpacity activeOpacity={1} style={styles.modalCard} onPress={() => { }}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Select Time</Text>
              <TouchableOpacity onPress={() => setClockVisible(false)}>
                <Ionicons name="close" size={20} color="#64748b" />
              </TouchableOpacity>
            </View>

            <View style={styles.clockReadout}>
              <TouchableOpacity onPress={() => setClockMode("hour")}>
                <Text style={[styles.clockDigit, clockMode === "hour" && styles.clockDigitActive]}>
                  {String(clockHour).padStart(2, "0")}
                </Text>
              </TouchableOpacity>
              <Text style={styles.clockDigit}>:</Text>
              <TouchableOpacity onPress={() => setClockMode("minute")}>
                <Text style={[styles.clockDigit, clockMode === "minute" && styles.clockDigitActive]}>
                  {String(clockMinute).padStart(2, "0")}
                </Text>
              </TouchableOpacity>
              <View style={{ marginLeft: 10, gap: 4 }}>
                {(["AM", "PM"] as const).map((p) => (
                  <TouchableOpacity
                    key={p}
                    style={[styles.ampmBtn, clockAmPm === p && styles.ampmBtnActive]}
                    onPress={() => setClockAmPm(p)}
                  >
                    <Text style={[styles.ampmText, clockAmPm === p && styles.ampmTextActive]}>{p}</Text>
                  </TouchableOpacity>
                ))}
              </View>
            </View>

            <View style={styles.clockDial}>
              <View style={styles.clockCenterDot} />
              {clockNumbers.map((val, idx) => {
                const rad = ((idx * 30 - 90) * Math.PI) / 180;
                const r = 82;
                const left = 105 + r * Math.cos(rad) - 16;
                const top = 105 + r * Math.sin(rad) - 16;
                const selected = (clockMode === "hour" ? clockHour : clockMinute) === val;
                return (
                  <TouchableOpacity
                    key={val}
                    style={[styles.clockNumBtn, { left, top }, selected && styles.clockNumBtnActive]}
                    onPress={() => {
                      if (clockMode === "hour") {
                        setClockHour(val);
                        setClockMode("minute");
                      } else {
                        setClockMinute(val);
                      }
                    }}
                  >
                    <Text style={[styles.clockNumText, selected && styles.clockNumTextActive]}>
                      {clockMode === "minute" ? String(val).padStart(2, "0") : val}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            <TouchableOpacity
              style={[styles.generateBtn, { justifyContent: "center", marginTop: 12 }]}
              onPress={() => {
                setTimeSlot(`${String(clockHour).padStart(2, "0")}:${String(clockMinute).padStart(2, "0")} ${clockAmPm}`);
                setClockVisible(false);
              }}
            >
              <Text style={styles.generateBtnText}>
                Set {String(clockHour).padStart(2, "0")}:{String(clockMinute).padStart(2, "0")} {clockAmPm}
              </Text>
            </TouchableOpacity>
          </TouchableOpacity>
        </TouchableOpacity>
      </Modal>

      {/* Invoice Preview & Share Modal */}
      <Modal visible={activeInvoice !== null} transparent animationType="fade" onRequestClose={() => setActiveInvoice(null)}>
        <TouchableOpacity style={styles.modalOverlay} activeOpacity={1} onPress={() => setActiveInvoice(null)}>
          <TouchableOpacity activeOpacity={1} style={styles.modalCard} onPress={() => { }}>
            {activeInvoice && (
              <>
                <View style={styles.modalHeader}>
                  <Text style={styles.modalTitle}>Invoice {activeInvoice.invoiceId}</Text>
                  <TouchableOpacity onPress={() => setActiveInvoice(null)}>
                    <Ionicons name="close" size={20} color="#64748b" />
                  </TouchableOpacity>
                </View>

                <View style={{ gap: 6, paddingVertical: 6 }}>
                  <Text style={{ fontSize: 14, fontWeight: "800", color: "#0f172a" }}>
                    {activeInvoice.patientName}
                  </Text>
                  {!!activeInvoice.registrationId && (
                    <Text style={{ fontSize: 12, fontWeight: "700", color: "#0284c7" }}>
                      Reg ID: {activeInvoice.registrationId}
                    </Text>
                  )}
                  <Text style={{ fontSize: 12, color: "#475569" }}>
                    Phone: +91 {activeInvoice.phone} • {activeInvoice.branch}
                  </Text>
                  <Text style={{ fontSize: 12, color: "#475569" }}>Doctor: {activeInvoice.doctorName}</Text>
                  <Text style={{ fontSize: 12, color: "#475569" }}>
                    Schedule: {activeInvoice.appointmentDate} at {activeInvoice.timeSlot}
                  </Text>
                  <View style={{ borderTopWidth: 1, borderTopColor: "#e2e8f0", marginTop: 6, paddingTop: 8, gap: 4 }}>
                    {activeInvoice.consultationFee > 0 && (
                      <Text style={{ fontSize: 12, color: "#0f172a", fontWeight: "600" }}>
                        Consultation Fee: ₹{activeInvoice.consultationFee}
                      </Text>
                    )}
                    {activeInvoice.medicineFee > 0 && (
                      <Text style={{ fontSize: 12, color: "#0f172a", fontWeight: "600" }}>
                        Medicine Fee{activeInvoice.medicineDuration ? ` (${activeInvoice.medicineDuration})` : ""}: ₹
                        {activeInvoice.medicineFee}
                      </Text>
                    )}
                    {activeInvoice.medicinesList?.map((m) => (
                      <Text key={m.id} style={{ fontSize: 11, color: "#475569", paddingLeft: 8 }}>
                        • {m.name} ({m.type}, {m.timing}){m.amount > 0 ? ` — ₹${m.amount}` : ""}
                      </Text>
                    ))}
                    {!!activeInvoice.discount && activeInvoice.discount > 0 && (
                      <Text style={{ fontSize: 12, color: "#dc2626", fontWeight: "600" }}>
                        Discount: -₹{activeInvoice.discount}
                      </Text>
                    )}
                    <Text style={{ fontSize: 15, fontWeight: "900", color: "#16a34a", marginTop: 4 }}>
                      Total Paid ({activeInvoice.paymentMethod}): ₹{activeInvoice.totalAmount}
                    </Text>
                  </View>
                </View>

                <TouchableOpacity
                  style={[styles.generateBtn, { justifyContent: "center", marginTop: 12, backgroundColor: "#16a34a" }]}
                  onPress={() => handleShareInvoicePdf(activeInvoice)}
                >
                  <Ionicons name="document-text-outline" size={16} color="#ffffff" />
                  <Text style={styles.generateBtnText}>Share / Download PDF Invoice</Text>
                </TouchableOpacity>
              </>
            )}
          </TouchableOpacity>
        </TouchableOpacity>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: "#f8fafc" },
  header: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 14,
    paddingVertical: 11,
    backgroundColor: "#ffffff",
    borderBottomWidth: 1,
    borderBottomColor: "#e2e8f0",
    gap: 10,
  },
  backBtn: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: "#f0f6fc",
    alignItems: "center",
    justifyContent: "center",
  },
  headerTitle: { fontSize: 16, fontWeight: "800", color: "#0f172a" },
  headerSub: { fontSize: 11, color: "#64748b", marginTop: 1 },
  headerPlusBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: "#0284c7",
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
  },
  headerPlusText: { fontSize: 12, fontWeight: "800", color: "#ffffff" },
  collectHeader: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#0284c7",
    paddingHorizontal: 16,
    paddingVertical: 14,
  },
  collectHeaderTitle: { fontSize: 15, fontWeight: "800", color: "#ffffff" },
  collectHeaderSub: { fontSize: 11, color: "#e0f2fe", marginTop: 1 },
  scrollContent: { padding: 14, paddingBottom: 90, gap: 12 },
  card: {
    backgroundColor: "#ffffff",
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: "#e2e8f0",
    gap: 8,
  },
  stepTitle: {
    fontSize: 10.5,
    fontWeight: "800",
    color: "#64748b",
    letterSpacing: 0.6,
  },
  label: { fontSize: 11.5, fontWeight: "800", color: "#334155", marginTop: 2 },
  input: {
    borderWidth: 1,
    borderColor: "#e2e8f0",
    borderRadius: 10,
    paddingHorizontal: 11,
    paddingVertical: 8,
    fontSize: 13,
    fontWeight: "600",
    color: "#0f172a",
    backgroundColor: "#ffffff",
  },
  rowGap: { flexDirection: "row", alignItems: "center", gap: 8 },
  lookupBtn: {
    backgroundColor: "#e0f2fe",
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderWidth: 1,
    borderColor: "#bae6fd",
  },
  lookupBtnText: { fontSize: 12, fontWeight: "800", color: "#0284c7" },
  pickerBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    borderWidth: 1,
    borderColor: "#e2e8f0",
    borderRadius: 10,
    paddingHorizontal: 11,
    paddingVertical: 10,
    backgroundColor: "#ffffff",
  },
  pickerBtnText: { fontSize: 13, fontWeight: "700", color: "#0f172a" },
  chipRow: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  chip: {
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: "#e2e8f0",
    backgroundColor: "#f8fafc",
  },
  chipActive: { backgroundColor: "#0284c7", borderColor: "#0284c7" },
  chipText: { fontSize: 11.5, fontWeight: "700", color: "#334155" },
  chipTextActive: { color: "#ffffff" },
  threeTabRow: { flexDirection: "row", gap: 8 },
  threeTabBtn: {
    flex: 1,
    paddingVertical: 10,
    paddingHorizontal: 6,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: "#cbd5e1",
    backgroundColor: "#ffffff",
    alignItems: "center",
    justifyContent: "center",
  },
  threeTabBtnActive: {
    borderColor: "#0284c7",
    backgroundColor: "#e0f2fe",
  },
  threeTabText: { fontSize: 11.5, fontWeight: "800", color: "#334155", textAlign: "center" },
  threeTabTextActive: { color: "#0284c7" },
  feeCardBox: {
    backgroundColor: "#ffffff",
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "#bae6fd",
    padding: 14,
    gap: 12,
  },
  feeCardTopRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  feeCheckCircle: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: "#0284c7",
    alignItems: "center",
    justifyContent: "center",
  },
  feeCardTitle: { fontSize: 13.5, fontWeight: "800", color: "#0f172a" },
  feeCardSub: { fontSize: 10.5, color: "#64748b", marginTop: 1 },
  feeInputBox: {
    flexDirection: "row",
    alignItems: "center",
    borderWidth: 1,
    borderColor: "#cbd5e1",
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 6,
    width: 96,
    backgroundColor: "#ffffff",
  },
  feeRupee: { fontSize: 13, fontWeight: "800", color: "#0284c7", marginRight: 4 },
  feeInputText: { flex: 1, textAlign: "right", fontSize: 14, fontWeight: "900", color: "#0f172a", padding: 0 },
  feeCardDivider: { borderTopWidth: 1, borderTopColor: "#f1f5f9", paddingTop: 10, gap: 10 },
  medHeaderRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  medSectionTitle: { fontSize: 12.5, fontWeight: "800", color: "#0f172a" },
  addMedOutlineBtn: {
    borderWidth: 1,
    borderColor: "#bae6fd",
    backgroundColor: "#f0f9ff",
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
  },
  addMedOutlineText: { fontSize: 11.5, fontWeight: "800", color: "#0284c7" },
  medDetailsToggleRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  medStandardText: { fontSize: 11.5, color: "#64748b", fontWeight: "600" },
  viewDetailsText: { fontSize: 11.5, fontWeight: "800", color: "#0284c7" },
  addMedBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    alignSelf: "flex-start",
    paddingVertical: 4,
  },
  addMedBtnText: { fontSize: 12, fontWeight: "800", color: "#0284c7" },
  medCard: {
    backgroundColor: "#f8fafc",
    borderRadius: 10,
    padding: 8,
    borderWidth: 1,
    borderColor: "#e2e8f0",
  },
  stickyFooter: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: "#ffffff",
    borderTopWidth: 1,
    borderTopColor: "#e2e8f0",
  },
  generateBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: "#0284c7",
    paddingHorizontal: 18,
    paddingVertical: 11,
    borderRadius: 10,
  },
  generateBtnText: { fontSize: 13, fontWeight: "800", color: "#ffffff" },
  sectionTitle: { fontSize: 14, fontWeight: "800", color: "#0f172a" },
  sectionSub: { fontSize: 11, color: "#64748b", marginBottom: 4 },
  historyRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: 8,
    borderTopWidth: 1,
    borderTopColor: "#f1f5f9",
    gap: 8,
  },
  historyName: { fontSize: 13, fontWeight: "800", color: "#0f172a" },
  historyMeta: { fontSize: 11, color: "#64748b", marginTop: 1 },
  historyViewBtn: {
    backgroundColor: "#e0f2fe",
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
  },
  historyViewText: { fontSize: 11, fontWeight: "800", color: "#0284c7" },
  modalOverlay: {
    flex: 1,
    backgroundColor: "rgba(15, 23, 42, 0.5)",
    justifyContent: "center",
    alignItems: "center",
    padding: 18,
  },
  modalCard: {
    width: "100%",
    maxWidth: 380,
    backgroundColor: "#ffffff",
    borderRadius: 16,
    padding: 16,
  },
  modalHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingBottom: 10,
    borderBottomWidth: 1,
    borderBottomColor: "#f1f5f9",
    marginBottom: 10,
  },
  modalTitle: { fontSize: 15, fontWeight: "800", color: "#0f172a" },
  profileOption: {
    paddingVertical: 10,
    paddingHorizontal: 10,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: "#e2e8f0",
    marginBottom: 8,
  },
  profileOptionName: { fontSize: 13, fontWeight: "800", color: "#0f172a" },
  profileOptionSub: { fontSize: 11, fontWeight: "700", color: "#0284c7", marginTop: 2 },
  weekHeaderRow: { flexDirection: "row", justifyContent: "space-between", marginBottom: 6 },
  weekHeaderText: { width: "14.2%", textAlign: "center", fontSize: 10.5, fontWeight: "800", color: "#64748b" },
  calGrid: { flexDirection: "row", flexWrap: "wrap" },
  calCell: {
    width: "14.28%",
    aspectRatio: 1,
    justifyContent: "center",
    alignItems: "center",
    borderRadius: 8,
  },
  calCellActive: { backgroundColor: "#0284c7" },
  calCellText: { fontSize: 12, fontWeight: "700", color: "#0f172a" },
  calCellTextActive: { color: "#ffffff", fontWeight: "800" },
  clockReadout: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#f0f9ff",
    borderRadius: 12,
    paddingVertical: 10,
    marginBottom: 12,
  },
  clockDigit: { fontSize: 26, fontWeight: "900", color: "#0f172a", paddingHorizontal: 6 },
  clockDigitActive: { backgroundColor: "#0284c7", color: "#ffffff", borderRadius: 8 },
  ampmBtn: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    backgroundColor: "#ffffff",
    borderWidth: 1,
    borderColor: "#cbd5e1",
  },
  ampmBtnActive: { backgroundColor: "#0284c7", borderColor: "#0284c7" },
  ampmText: { fontSize: 10, fontWeight: "800", color: "#475569" },
  ampmTextActive: { color: "#ffffff" },
  clockDial: {
    width: 210,
    height: 210,
    borderRadius: 105,
    backgroundColor: "#f1f5f9",
    alignSelf: "center",
    position: "relative",
    justifyContent: "center",
    alignItems: "center",
  },
  clockCenterDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: "#0284c7" },
  clockNumBtn: {
    position: "absolute",
    width: 32,
    height: 32,
    borderRadius: 16,
    justifyContent: "center",
    alignItems: "center",
  },
  clockNumBtnActive: { backgroundColor: "#0284c7" },
  clockNumText: { fontSize: 12, fontWeight: "800", color: "#334155" },
  clockNumTextActive: { color: "#ffffff" },
});
