import React, { useState, useEffect, useRef } from "react";
import {
  View,
  Text,
  StyleSheet,
  Modal,
  TouchableOpacity,
  ScrollView,
  TextInput,
  Alert,
  ActivityIndicator,
  Dimensions,
  Image,
  Linking,
  Share,
  Platform,
  KeyboardAvoidingView,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import * as ImagePicker from "expo-image-picker";
import * as FileSystem from "expo-file-system";
import { Image as ExpoImage } from "expo-image";
import { safeLaunchCamera, safeLaunchImageLibrary } from "../../utils/cameraPermissions";
import { apiFetch } from "../../services/auth";
import { getBranchPhone } from "../../app/(reception)/medical-requests/pdf/generateMedicineRequestPDF";
import { PrescriptionViewerModal } from "../patient-file/PrescriptionViewerModal";
import { resolvePrescriptionImageUrl } from "../patient-file/PatientFileView";
import { CustomDateCalendarModal } from "./CustomDateCalendarModal";

const mobilePaymentDraftCache = new Map<string, any>();

export type PaymentMethod = "Cash" | "Counter UPI" | "UPI / QR Code" | "Card" | "Split" | "Free" | "Send Pay to app" | "Acute";

export const MEDICINE_TYPE_OPTIONS = [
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

export const TIMING_OPTIONS = [
  { label: "M - N - N", desc: "Morning - Night - Night" },
  { label: "M - A - N", desc: "Morning - Afternoon - Night" },
  { label: "M - N", desc: "Morning - Night" },
  { label: "1 - 0 - 1", desc: "Morning & Night" },
  { label: "1 - 1 - 1", desc: "Three times a day" },
  { label: "Reserve", desc: "Reserve / SOS dose as directed" },
  { label: "M only", desc: "Morning only" },
  { label: "N only", desc: "Night only" },
  { label: "SOS", desc: "As needed / Emergency" },
  { label: "M - A", desc: "Morning - Afternoon" },
  { label: "A - N", desc: "Afternoon - Night" },
];

interface MedicineItem {
  id: string;
  name: string;
  type: string;
  timing: string;
  amount: number;
}

export interface MultiPayMember {
  appointmentId: string;
  patientName: string;
  phone: string;
  registrationId: string;
  token: string;
  doctorName: string;
  selected: boolean;
  targetAmount: number;
  paymentType: "consultation" | "consult_and_med" | "split";
  consultationFee: number;
  includeConsultFee: boolean;
  medicineFee: number;
  includeMedicineFee: boolean;
  medicineDuration: string;
  medicineItems: MedicineItem[];
  showDetailedMedicines?: boolean;
  otherCharges: number;
  discount: number;
  isPayLater?: boolean;
  payLaterAmountPaid?: number;
  payLaterNotes?: string;
  discountAmountRequest?: number;
  discountRequestNotes?: string;
  discountRequestStatus?: "IDLE" | "SUBMITTING" | "SENT";
  subtotal: number;
  isExpanded?: boolean;
}

export interface AppointmentPaymentModalProps {
  visible: boolean;
  appointment: any;
  allAppointments?: any[];
  onClose: () => void;
  onPaymentSuccess: (updatedAppt: any) => void;
  onOpenPatientFile?: () => void;
}

const { width: SCREEN_WIDTH } = Dimensions.get("window");

const EMPTY_ALL_APPOINTMENTS: any[] = [];

export const AppointmentPaymentModal: React.FC<AppointmentPaymentModalProps> = ({
  visible,
  appointment,
  allAppointments = EMPTY_ALL_APPOINTMENTS,
  onClose,
  onPaymentSuccess,
  onOpenPatientFile,
}) => {
  const [currentRxImages, setCurrentRxImages] = useState<string[]>(appointment?.prescriptionImages || []);
  const [isUploadingRx, setIsUploadingRx] = useState<boolean>(false);
  const [isViewerOpen, setIsViewerOpen] = useState<boolean>(false);
  const [viewerInitialIndex, setViewerInitialIndex] = useState<number>(0);
  const rxImages = currentRxImages.length > 0 ? currentRxImages : (appointment?.prescriptionImages || []);
  const isPreConsultOnline =
    String(appointment?.consultationMode || "").toLowerCase().includes("online") &&
    appointment?.status !== "COMPLETED" &&
    appointment?.status !== "COLLECT_FEE" &&
    !appointment?.isSentToReception;
  const hasPrescription =
    rxImages.length > 0 ||
    Boolean(appointment?.prescriptionText && String(appointment.prescriptionText).trim()) ||
    Boolean(appointment?.hasPackage) ||
    Boolean(appointment?.activePackage) ||
    isPreConsultOnline;

  const isTelecallerPrePaid = Boolean(appointment?.telecallerConsultationPaid);
  const telecallerConsultAmt = Number(appointment?.telecallerConsultationFee || appointment?.consultationFee || 0);

  // Initial Target Amount from Doctor (no hardcoded default - blank if not entered)
  const initialDoctorFee =
    typeof appointment?.consultationFee === "number" && appointment.consultationFee > 0
      ? appointment.consultationFee
      : 0;

  const [targetAmount, setTargetAmount] = useState<string>(
    initialDoctorFee > 0 ? String(initialDoctorFee) : ""
  );
  const [paymentType, setPaymentType] = useState<"consultation" | "consult_and_med" | "split" | "package">(
    "consult_and_med"
  );

  // Fees Breakdown
  const [includeConsult, setIncludeConsult] = useState(true);
  const [consultationFee, setConsultationFee] = useState<number>(initialDoctorFee);

  const [includeMedicine, setIncludeMedicine] = useState(false);
  const [medicineFee, setMedicineFee] = useState<number>(0);

  const [includeDiet, setIncludeDiet] = useState(false);
  const [dietFee, setDietFee] = useState<number>(0);
  const [showDetailedMedicines, setShowDetailedMedicines] = useState<boolean>(false);

  // Medicine Details
  const [medicineDuration, setMedicineDuration] = useState<string>("");
  const [customMedDateTarget, setCustomMedDateTarget] = useState<
    { type: "single" } | { type: "member"; appointmentId: string } | null
  >(null);
  const [medicines, setMedicines] = useState<MedicineItem[]>([
    {
      id: "med-1",
      name: "",
      type: "Pills",
      timing: "M-A-N",
      amount: 0,
    },
  ]);

  // Package Member installment state
  const isPackageMember = Boolean(
    appointment?.hasPackage ||
    (appointment?.activePackage && (appointment?.activePackage as any)?.status === "ACTIVE")
  );
  const pkgTotal = appointment?.packageTotalAmount ?? appointment?.activePackage?.totalAmount ?? 0;
  const pkgPaid = appointment?.packagePaidAmount ?? appointment?.activePackage?.paidAmount ?? 0;
  const pkgPending = typeof appointment?.packagePendingAmount === "number"
    ? appointment.packagePendingAmount
    : (typeof appointment?.activePackage?.pendingAmount === "number"
      ? appointment.activePackage.pendingAmount
      : Math.max(0, pkgTotal - pkgPaid));
  const pkgName = appointment?.packageName || appointment?.activePackage?.packageName || `${appointment?.packageDurationMonths || 3} Months Treatment Package`;
  const pkgEndDate = appointment?.packageEndDate || appointment?.activePackage?.endDate || "N/A";

  const [packageInstallmentAmount, setPackageInstallmentAmount] = useState<string>("");
  const [billingMode, setBillingMode] = useState<"package" | "regular">("regular");

  // Diet plan state from patient file - Diet Fee is ONLY enabled if prescribed in Patient File
  const hasPrescribedDiet = Boolean(
    (appointment?.dietPlan &&
      typeof appointment.dietPlan === "string" &&
      appointment.dietPlan.trim().length > 0) ||
    Number(appointment?.dietPlanFee || (appointment as any)?.dietFee || 0) > 0
  );
  const rawDietFee = Number(appointment?.dietPlanFee ?? (appointment as any)?.dietFee ?? 0);
  const canChargeDiet = rawDietFee > 0;

  // Medicine Discount
  const [discountStatus, setDiscountStatus] = useState<"NONE" | "PENDING" | "APPROVED" | "REJECTED">(
    appointment?.discountStatus || "NONE"
  );
  const [discountApprovedAmount, setDiscountApprovedAmount] = useState<number>(
    appointment?.discountApproved || 0
  );
  const [discountRequestedAmount, setDiscountRequestedAmount] = useState<string>("");
  const [discountNotes, setDiscountNotes] = useState<string>("");
  const [isDiscountModalOpen, setIsDiscountModalOpen] = useState(false);
  const [isRequestingDiscount, setIsRequestingDiscount] = useState(false);

  // Card payment details state
  const [cardNumber, setCardNumber] = useState("");
  const [cardExpiry, setCardExpiry] = useState("");
  const [cardCvv, setCardCvv] = useState("");

  // Selected Payment Method
  const [selectedMethod, setSelectedMethod] = useState<PaymentMethod | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isVerifyingUpi, setIsVerifyingUpi] = useState(false);
  const [isUpiPaid, setIsUpiPaid] = useState(false);
  const [upiPaymentId, setUpiPaymentId] = useState<string | null>(null);
  const [isGeneratingQr, setIsGeneratingQr] = useState(false);
  const [isQrFullscreenOpen, setIsQrFullscreenOpen] = useState(false);
  const [qrFullscreenAmount, setQrFullscreenAmount] = useState<number>(0);
  const [razorpayQrData, setRazorpayQrData] = useState<{
    qrId?: string;
    paymentLinkId?: string;
    qrImageUrl?: string;
    upiIntentUri?: string;
    shortUrl?: string;
    amount?: number;
  } | null>(null);
  const [cardPaymentLinkData, setCardPaymentLinkData] = useState<{
    orderId?: string;
    paymentLinkId?: string;
    paymentLinkUrl?: string;
    amount?: number;
  } | null>(null);
  const [isCheckingCardStatus, setIsCheckingCardStatus] = useState(false);
  const isPollingUpiRef = useRef(false);

  // Send Pay to App live status & acknowledgement
  const [appPayStatus, setAppPayStatus] = useState<"idle" | "waiting" | "paid">("idle");
  const [appPaidAppointment, setAppPaidAppointment] = useState<any>(null);
  const [isCancellingAppPay, setIsCancellingAppPay] = useState(false);

  useEffect(() => {
    if (!visible) {
      setAppPayStatus("idle");
      setAppPaidAppointment(null);
      return;
    }
    if (appointment?.pendingAppPayment) {
      setSelectedMethod("Send Pay to app");
      setAppPayStatus("waiting");
    } else {
      setAppPayStatus("idle");
      setAppPaidAppointment(null);
    }
  }, [visible, appointment?.id, appointment?.pendingAppPayment]);

  useEffect(() => {
    if (!visible || !appointment?.id || selectedMethod !== "Send Pay to app" || appPayStatus !== "waiting") {
      return;
    }
    let cancelled = false;
    const poll = async () => {
      try {
        const res = await apiFetch<any>(`/reception/payment?appointmentId=${encodeURIComponent(appointment.id)}`);
        if (!cancelled && res?.paid) {
          setAppPayStatus("paid");
          setAppPaidAppointment(res.appointment);
        }
      } catch { }
    };
    const interval = setInterval(poll, 3000);
    return () => {
      cancelled = true;
      clearInterval(interval);
    };
  }, [visible, appointment?.id, selectedMethod, appPayStatus]);

  // Split payment breakdown state
  const [splitUpi, setSplitUpi] = useState<number>(0);
  const [splitCash, setSplitCash] = useState<number>(0);
  const [splitCard, setSplitCard] = useState<number>(0);
  const [splitCounterUpi, setSplitCounterUpi] = useState<number>(0);
  const [showSplitRazorpayQr, setShowSplitRazorpayQr] = useState<boolean>(false);
  // Opted split payment modes: "cash" | "counterUpi" | "upi" | "card"
  const [optedSplitModes, setOptedSplitModes] = useState<string[]>(["cash", "upi"]);
  const [isSplitUpiPaid, setIsSplitUpiPaid] = useState<boolean>(false);
  const [splitUpiRef, setSplitUpiRef] = useState<string>("");
  const [isSplitCardPaid, setIsSplitCardPaid] = useState<boolean>(false);
  const [splitCardRef, setSplitCardRef] = useState<string>("");

  // Pay Later states
  const [isPayLater, setIsPayLater] = useState<boolean>(false);
  const [amountPaidNow, setAmountPaidNow] = useState<string>("");
  const [payLaterNotes, setPayLaterNotes] = useState<string>("");
  const [isPayLaterModalOpen, setIsPayLaterModalOpen] = useState<boolean>(false);
  const [previousPendingBalance, setPreviousPendingBalance] = useState<number>(0);
  const [includePreviousDue, setIncludePreviousDue] = useState<boolean>(false);

  // Timing and Type Picker Modal states
  const [activeTimingMedId, setActiveTimingMedId] = useState<string | null>(null);
  const [activeTypeMedId, setActiveTypeMedId] = useState<string | null>(null);

  // View state: 'collect_fee' vs 'invoice_receipt'
  const [currentView, setCurrentView] = useState<"collect_fee" | "transaction_success" | "invoice_receipt">("collect_fee");
  const [completedInvoice, setCompletedInvoice] = useState<any>(appointment);

  // --- FAMILY MULTI-PAY STATE & DETECTION ---
  const cleanPhone = (appointment?.phoneNumber || appointment?.phone || "").replace(/\D/g, "").slice(-10);

  const samePhoneFamilyAppts = React.useMemo(() => {
    if (!cleanPhone || cleanPhone.length < 10 || !allAppointments || allAppointments.length === 0) return EMPTY_ALL_APPOINTMENTS;
    const matched = allAppointments.filter((a: any) => {
      const p = (a.phoneNumber || a.phone || "").replace(/\D/g, "").slice(-10);
      if (p !== cleanPhone) return false;
      if (a.isDeleted || a.status === "CANCELLED") return false;
      const isPaidOrDone =
        Boolean(a.isFeeCollected) ||
        a.paymentStatus === "PAID" ||
        a.status === "COMPLETED" ||
        (Number(a.totalPaid) > 0 && Boolean(a.paidAt || a.invoiceId));
      if (isPaidOrDone && a.id !== appointment?.id) return false;
      return true;
    });
    return matched.length > 0 ? matched : EMPTY_ALL_APPOINTMENTS;
  }, [cleanPhone, allAppointments, appointment?.id]);

  const isMultiPayApplicable = samePhoneFamilyAppts.length > 1;
  const [isMultiPayEnabled, setIsMultiPayEnabled] = useState<boolean>(false);
  const [multiPayMembers, setMultiPayMembers] = useState<MultiPayMember[]>([]);

  const familyApptIdsKey = React.useMemo(() => {
    return samePhoneFamilyAppts.map((a: any) => a.id).sort().join(",");
  }, [samePhoneFamilyAppts]);

  useEffect(() => {
    if (samePhoneFamilyAppts.length > 1) {
      setMultiPayMembers((prev) => {
        const currentIds = prev.map((m) => m.appointmentId).sort().join(",");
        if (currentIds === familyApptIdsKey && prev.length === samePhoneFamilyAppts.length) {
          return prev;
        }
        return samePhoneFamilyAppts.map((a: any, idx: number) => {
          const isCurrent = a.id === appointment?.id;
          // Target Amount from doctor:
          const cFee = typeof a.consultationFee === "number" && a.consultationFee > 0 ? a.consultationFee : 0;

          // Existing prescribed medicines if already entered for this appointment
          const rawExistingMeds = a.medicines || a.medicinesList;
          const existingMeds: MedicineItem[] = Array.isArray(rawExistingMeds) && rawExistingMeds.length > 0
            ? rawExistingMeds
              .filter((m: any) => m !== null && m !== undefined)
              .map((m: any, mIdx: number) =>
                typeof m === "string"
                  ? {
                    id: `med-${idx}-${mIdx}`,
                    name: m,
                    type: "Pills",
                    timing: "1 - 0 - 1",
                    amount: 0,
                  }
                  : {
                    id: m.id || `med-${idx}-${mIdx}`,
                    name: m.name || "",
                    type: m.type || "Pills",
                    timing: m.timing || "1 - 0 - 1",
                    amount: Number(m.amount) || 0,
                  }
              )
            : [];
          const hasPrescribedMeds = existingMeds.length > 0;
          const mFee = typeof a.medicineFee === "number" && a.medicineFee > 0
            ? a.medicineFee
            : hasPrescribedMeds
              ? existingMeds.reduce((sum: number, mi: any) => sum + (Number(mi.amount) || 0), 0)
              : 0;

          const target = cFee + (hasPrescribedMeds ? mFee : 0);
          const defaultMedOnly = (hasPrescribedMeds && mFee > 0) || Boolean((a as any).firstConsultOnlyCompleted);

          return {
            appointmentId: a.id,
            patientName: a.patientName || a.name || `Family Member ${idx + 1}`,
            phone: cleanPhone,
            registrationId: a.registrationId || a.patientId || "SPH-GEN",
            token: a.token || a.tokenNumber || `#A-${idx + 1}`,
            doctorName: a.doctorName || "Consultant Doctor",
            selected: true,
            targetAmount: target,
            paymentType: (defaultMedOnly ? "split" : "consult_and_med") as "consultation" | "consult_and_med" | "split",
            consultationFee: defaultMedOnly ? 0 : cFee,
            includeConsultFee: !defaultMedOnly, // Target amount
            medicineFee: defaultMedOnly ? (mFee > 0 ? mFee : target) : mFee,
            includeMedicineFee: defaultMedOnly, // Prescribed medicines only when doctor prescribed meds or 1st consult completed
            medicineDuration: a.medicineDuration || "",
            medicineItems: existingMeds,
            showDetailedMedicines: false,
            otherCharges: 0,
            discount: 0,
            isPayLater: false,
            payLaterAmountPaid: target,
            payLaterNotes: "",
            discountAmountRequest: 0,
            discountRequestNotes: "",
            discountRequestStatus: "IDLE" as const,
            subtotal: target,
            isExpanded: isCurrent || idx === 0,
          };
        });
      });
    } else {
      setMultiPayMembers((prev) => (prev.length > 0 ? [] : prev));
      setIsMultiPayEnabled((prev) => (prev ? false : prev));
    }
  }, [familyApptIdsKey, appointment?.id, cleanPhone, samePhoneFamilyAppts]);

  const multiPayGrandTotal = React.useMemo(() => {
    if (!isMultiPayEnabled) return 0;
    return multiPayMembers
      .filter((m) => m.selected)
      .reduce((sum, m) => sum + (Number(m.subtotal) || 0), 0);
  }, [isMultiPayEnabled, multiPayMembers]);

  const handleToggleMemberSelect = (appointmentId: string) => {
    setMultiPayMembers((prev) =>
      prev.map((m) => (m.appointmentId === appointmentId ? { ...m, selected: !m.selected } : m))
    );
  };

  const handleToggleMemberExpand = (appointmentId: string) => {
    setMultiPayMembers((prev) =>
      prev.map((m) => (m.appointmentId === appointmentId ? { ...m, isExpanded: !m.isExpanded } : m))
    );
  };

  const computeMemberSubtotal = (m: {
    includeConsultFee: boolean;
    consultationFee: number;
    includeMedicineFee: boolean;
    medicineFee: number;
    medicineItems: MedicineItem[];
    otherCharges: number;
    discount: number;
    isPayLater?: boolean;
    payLaterAmountPaid?: number;
  }) => {
    const consult = m.includeConsultFee ? Number(m.consultationFee) || 0 : 0;
    const med = m.includeMedicineFee
      ? m.medicineItems.length > 0
        ? m.medicineItems.reduce((acc, mi) => acc + (Number(mi.amount) || 0), 0)
        : Number(m.medicineFee) || 0
      : 0;
    const billTotal = Math.max(0, consult + med + (Number(m.otherCharges) || 0) - (Number(m.discount) || 0));
    if (m.isPayLater) {
      return Math.max(0, Math.min(billTotal, Number(m.payLaterAmountPaid) || 0));
    }
    return billTotal;
  };

  const getMemberBillTotal = (m: MultiPayMember) => {
    const consult = m.includeConsultFee ? Number(m.consultationFee) || 0 : 0;
    const med = m.includeMedicineFee
      ? m.medicineItems.length > 0
        ? m.medicineItems.reduce((acc, mi) => acc + (Number(mi.amount) || 0), 0)
        : Number(m.medicineFee) || 0
      : 0;
    return Math.max(0, consult + med + (Number(m.otherCharges) || 0) - (Number(m.discount) || 0));
  };

  const handleRequestMemberDiscount = async (appointmentId: string) => {
    const member = multiPayMembers.find((m) => m.appointmentId === appointmentId);
    if (!member) return;
    const amt = Number(member.discountAmountRequest) || 0;
    if (amt <= 0) {
      Alert.alert("Invalid Amount", `Please enter a valid discount amount for ${member.patientName}.`);
      return;
    }

    setMultiPayMembers((prev) =>
      prev.map((m) => (m.appointmentId === appointmentId ? { ...m, discountRequestStatus: "SUBMITTING" } : m))
    );

    try {
      const res = await apiFetch<any>("/reception/discount-request", {
        method: "POST",
        body: JSON.stringify({
          appointmentId: member.appointmentId,
          discountAmount: amt,
          notes: member.discountRequestNotes || `Discount requested for ${member.patientName}`,
        }),
      });
      if (res && res.success) {
        setMultiPayMembers((prev) =>
          prev.map((m) =>
            m.appointmentId === appointmentId ? { ...m, discountRequestStatus: "SENT" } : m
          )
        );
      } else {
        Alert.alert("Error", res?.error || "Failed to send discount request.");
        setMultiPayMembers((prev) =>
          prev.map((m) => (m.appointmentId === appointmentId ? { ...m, discountRequestStatus: "IDLE" } : m))
        );
      }
    } catch {
      Alert.alert("Network Error", "Failed to send discount request.");
      setMultiPayMembers((prev) =>
        prev.map((m) => (m.appointmentId === appointmentId ? { ...m, discountRequestStatus: "IDLE" } : m))
      );
    }
  };

  const handleMemberTargetAmountChange = (appointmentId: string, val: number) => {
    setMultiPayMembers((prev) =>
      prev.map((m) => {
        if (m.appointmentId !== appointmentId) return m;
        const target = Math.max(0, val);
        let consult = m.consultationFee;
        let incConsult = m.includeConsultFee;
        let medFee = m.medicineFee;
        let incMed = m.includeMedicineFee;
        let items = [...m.medicineItems];

        if (m.paymentType === "consultation") {
          consult = target;
          incConsult = true;
          medFee = 0;
          incMed = false;
        } else if (m.paymentType === "consult_and_med") {
          consult = target;
          incConsult = true;
          medFee = 0;
          incMed = false;
        } else if (m.paymentType === "split") {
          const half = Math.round(target / 2);
          consult = half;
          incConsult = true;
          medFee = target - half;
          incMed = true;
          if (items.length <= 1) {
            items = [
              {
                id: (items[0] && items[0].id) || `med-${appointmentId}-split`,
                name: (items[0] && items[0].name) || "",
                type: (items[0] && items[0].type) || "Pills",
                timing: (items[0] && items[0].timing) || "1 - 0 - 1",
                amount: target - half,
              },
            ];
          } else {
            const diff = (target - half) - items.reduce((s, i) => s + (Number(i.amount) || 0), 0);
            items[0] = { ...items[0], amount: Math.max(0, (Number(items[0].amount) || 0) + diff) };
          }
        }

        const mVal = incMed ? (items.length > 0 ? items.reduce((s, i) => s + (Number(i.amount) || 0), 0) : medFee) : 0;
        const nextM = {
          ...m,
          targetAmount: target,
          consultationFee: consult,
          includeConsultFee: incConsult,
          medicineFee: mVal,
          includeMedicineFee: incMed,
          medicineItems: items,
        };
        return {
          ...nextM,
          subtotal: computeMemberSubtotal(nextM),
        };
      })
    );
  };

  const handleMemberPaymentTypeChange = (
    appointmentId: string,
    type: "consultation" | "consult_and_med" | "split"
  ) => {
    setMultiPayMembers((prev) =>
      prev.map((m) => {
        if (m.appointmentId !== appointmentId) return m;
        const target = Number(m.targetAmount) || 0;
        let consult = m.consultationFee;
        let incConsult = true;
        let medFee = 0;
        let incMed = false;
        let items = [...m.medicineItems];

        if (type === "consultation") {
          consult = target;
          incConsult = true;
          medFee = 0;
          incMed = false;
        } else if (type === "consult_and_med") {
          consult = target;
          incConsult = true;
          medFee = 0;
          incMed = false;
        } else if (type === "split") {
          const half = Math.round(target / 2);
          consult = half;
          incConsult = true;
          medFee = target - half;
          incMed = true;
          items = [
            {
              id: (items[0] && items[0].id) || `med-${appointmentId}-split`,
              name: (items[0] && items[0].name) || "",
              type: (items[0] && items[0].type) || "Pills",
              timing: (items[0] && items[0].timing) || "1 - 0 - 1",
              amount: target - half,
            },
          ];
        }

        const nextM = {
          ...m,
          paymentType: type,
          consultationFee: consult,
          includeConsultFee: incConsult,
          medicineFee: medFee,
          includeMedicineFee: incMed,
          medicineItems: items,
        };
        return {
          ...nextM,
          subtotal: computeMemberSubtotal(nextM),
        };
      })
    );
  };
  const handleUpdateMemberField = (appointmentId: string, field: keyof MultiPayMember, value: any) => {
    setMultiPayMembers((prev) =>
      prev.map((m) => {
        if (m.appointmentId !== appointmentId) return m;
        const updated = { ...m, [field]: value };
        if (field === "includeMedicineFee" && value === true && updated.medicineItems.length === 0) {
          updated.medicineItems = [
            {
              id: `med-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
              name: "",
              type: "Pills",
              timing: "1 - 0 - 1",
              amount: 0,
            },
          ];
        }
        updated.subtotal = computeMemberSubtotal(updated);
        return updated;
      })
    );
  };

  const handleAddMedicineToMember = (appointmentId: string) => {
    setMultiPayMembers((prev) =>
      prev.map((m) => {
        if (m.appointmentId !== appointmentId) return m;
        const newItem: MedicineItem = {
          id: `med-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
          name: "",
          type: "Pills",
          timing: "1 - 0 - 1",
          amount: 0,
        };
        const updatedItems = [...m.medicineItems, newItem];
        const medSum = updatedItems.reduce((acc, mi) => acc + (Number(mi.amount) || 0), 0);
        const nextM = {
          ...m,
          includeMedicineFee: m.paymentType === "split" ? true : m.includeMedicineFee,
          showDetailedMedicines: true,
          medicineItems: updatedItems,
          medicineFee: medSum,
        };
        return {
          ...nextM,
          subtotal: computeMemberSubtotal(nextM),
        };
      })
    );
  };

  const handleRemoveMedicineFromMember = (appointmentId: string, medId: string) => {
    setMultiPayMembers((prev) =>
      prev.map((m) => {
        if (m.appointmentId !== appointmentId) return m;
        const updatedItems = m.medicineItems.filter((mi) => mi.id !== medId);
        const medSum = updatedItems.reduce((acc, mi) => acc + (Number(mi.amount) || 0), 0);
        const nextM = {
          ...m,
          medicineItems: updatedItems,
          medicineFee: medSum,
        };
        return {
          ...nextM,
          subtotal: computeMemberSubtotal(nextM),
        };
      })
    );
  };

  const handleUpdateMedicineInMember = (
    appointmentId: string,
    medId: string,
    field: keyof MedicineItem,
    val: any
  ) => {
    setMultiPayMembers((prev) =>
      prev.map((m) => {
        if (m.appointmentId !== appointmentId) return m;
        const updatedItems = m.medicineItems.map((mi) =>
          mi.id === medId ? { ...mi, [field]: val } : mi
        );
        const medSum = updatedItems.reduce((acc, mi) => acc + (Number(mi.amount) || 0), 0);
        const nextM = {
          ...m,
          medicineItems: updatedItems,
          medicineFee: medSum,
        };
        return {
          ...nextM,
          subtotal: computeMemberSubtotal(nextM),
        };
      })
    );
  };

  const handleConfirmMultiPayment = async () => {
    const selected = multiPayMembers.filter((m) => m.selected);
    if (selected.length === 0) {
      Alert.alert("Selection Required", "Please select at least one family member to pay.");
      return;
    }
    if (multiPayGrandTotal <= 0) {
      Alert.alert("Invalid Amount", "Total payment amount cannot be zero.");
      return;
    }

    const method = selectedMethod || "Counter UPI";
    setIsSubmitting(true);
    try {
      const generatedMasterInvoiceId = `INV-FAM-${Date.now().toString().slice(-6)}`;
      const payload = {
        masterInvoiceId: generatedMasterInvoiceId,
        paymentMethod: method,
        paymentMode: method,
        totalGrandPaid: multiPayGrandTotal,
        splitDetails: (method === "Split") ? {
          cash: optedSplitModes.includes("cash") ? splitCash : 0,
          upi: optedSplitModes.includes("upi") ? splitUpi : 0,
          card: optedSplitModes.includes("card") ? splitCard : 0,
          counterUpi: optedSplitModes.includes("counterUpi") ? splitCounterUpi : 0,
        } : undefined,
        members: selected.map((m) => {
          const billTotal = getMemberBillTotal(m);
          const paidToday = Number(m.subtotal) || 0;
          const payLaterAmt = m.isPayLater ? Math.max(0, billTotal - paidToday) : 0;
          return {
            appointmentId: m.appointmentId,
            patientName: m.patientName,
            phone: m.phone,
            registrationId: m.registrationId,
            token: m.token,
            doctorName: m.doctorName,
            paymentType: m.paymentType || "consult_and_med",
            targetAmount: m.targetAmount || 0,
            consultationFee: m.includeConsultFee ? Number(m.consultationFee) || 0 : 0,
            medicineFee: m.includeMedicineFee ? Number(m.medicineFee) || 0 : 0,
            medicineDuration: m.medicineDuration,
            medicinesList: (m.includeMedicineFee || m.showDetailedMedicines) ? m.medicineItems : [],
            otherCharges: Number(m.otherCharges) || 0,
            discount: Number(m.discount) || 0,
            totalAmountDue: billTotal,
            totalPaid: paidToday,
            payLaterAmount: payLaterAmt,
            payLaterNotes: m.isPayLater ? m.payLaterNotes : undefined,
          };
        }),
      };

      const res = await apiFetch<any>("/reception/multi-payment", {
        method: "POST",
        body: JSON.stringify(payload),
      });

      if (!res || !res.success) {
        throw new Error(res?.error || "Failed to process Multi-Payment");
      }

      const updated = {
        ...appointment,
        isMultiPay: true,
        masterInvoiceId: res.masterInvoiceId || generatedMasterInvoiceId,
        totalPaid: multiPayGrandTotal,
        totalAmountDue: multiPayGrandTotal,
        paymentMode: method,
        paymentMethod: method,
        paidAt: new Date().toISOString(),
        familyMembers: payload.members,
      };

      setCompletedInvoice(updated);
      setCurrentView("invoice_receipt");
      if (onPaymentSuccess) {
        onPaymentSuccess(updated);
      }
    } catch (err: any) {
      console.error("Multi-Payment checkout error:", err);
      Alert.alert("Checkout Error", err.message || "Failed to record Multi-Payment. Please try again.");
    } finally {
      setIsSubmitting(false);
    }
  };

  // Initialize on modal open
  useEffect(() => {
    if (visible && appointment) {
      setCompletedInvoice(appointment);
      setCurrentRxImages(appointment.prescriptionImages || []);
      const isPaid = Boolean(
        appointment.isFeeCollected ||
        appointment.status === "COMPLETED" ||
        (appointment.totalPaid !== undefined && appointment.totalPaid > 0)
      );
      setCurrentView(isPaid ? "invoice_receipt" : "collect_fee");

      const docFee = Number(appointment.consultationFee) > 0 ? Number(appointment.consultationFee) : 0;
      setTargetAmount(docFee > 0 ? String(docFee) : "");
      setConsultationFee(appointment.telecallerConsultationPaid ? 0 : docFee);
      const isZeroConsult = appointment.consultationFee === 0;
      setIncludeConsult(appointment.telecallerConsultationPaid ? false : (isZeroConsult ? false : (docFee > 0 || !isPaid)));
      if (appointment.telecallerConsultationPaid) {
        setPaymentType("consult_and_med");
        setIncludeMedicine(true);
      }
      setMedicineDuration(String(appointment.medicineDuration || "").trim());

      // Pre-populate medicines if available in appointment or prescriptionText
      let loadedMeds: MedicineItem[] = [];
      const rawMeds = appointment.medicinesList || appointment.medicines;
      if (Array.isArray(rawMeds) && rawMeds.length > 0) {
        loadedMeds = rawMeds
          .filter((m: any) => m !== null && m !== undefined)
          .map((m: any, idx: number) =>
            typeof m === "string"
              ? {
                id: `med-${idx}-${Date.now()}`,
                name: m,
                type: "Pills",
                timing: "M - N - N",
                amount: 0,
              }
              : {
                id: m.id || `med-${idx}-${Date.now()}`,
                name: m.name || "",
                type: m.type || "Pills",
                timing: m.timing || "M - N - N",
                amount: typeof m.amount === "number" ? m.amount : Number(m.amount) || 0,
              }
          );
      } else if (appointment.prescriptionText && typeof appointment.prescriptionText === "string") {
        const remedyLines = appointment.prescriptionText
          .split("\n")
          .map((l: string) => l.trim())
          .filter((l: string) => l.includes("|") || l.includes("Timing:"));
        if (remedyLines.length > 0) {
          loadedMeds = remedyLines.map((line: string, idx: number) => {
            const parts = line.split("|").map((p: string) => p.trim());
            const namePart = parts[0]?.replace(/^\d+[\.\)]\s*/, "").trim() || "";
            let type = "Pills";
            const typeMatch = namePart.match(/\((.*?)\)/);
            if (typeMatch) type = typeMatch[1];
            const cleanName = namePart.replace(/\(.*?\)/, "").trim();

            let timing = "M - N - N";
            const timingPart = parts.find((p: string) => p.toLowerCase().includes("timing:"));
            if (timingPart) {
              timing = timingPart.replace(/timing:\s*/i, "").trim();
            }

            return {
              id: `med-${idx}-${Date.now()}`,
              name: cleanName,
              type,
              timing,
              amount: 0,
            };
          });
        }
      }

      if (loadedMeds.length > 0) {
        setMedicines(loadedMeds);
        const sumMeds = loadedMeds.reduce((acc, m) => acc + (m.amount || 0), 0);
        setMedicineFee(appointment.medicineFee || sumMeds || 0);
        setIncludeMedicine(true);
        setShowDetailedMedicines(true);
      } else {
        const medFee = appointment.medicineFee || 0;
        setMedicines([
          {
            id: "med-1",
            name: "",
            type: "Pills",
            timing: "M - N - N",
            amount: medFee,
          },
        ]);
        setMedicineFee(medFee);
        setIncludeMedicine(Boolean(medFee > 0));
        setShowDetailedMedicines(false);
      }

      // Diet plan fee: ONLY enable and prefill if entered and saved in Patient File
      if (canChargeDiet) {
        setDietFee(rawDietFee);
        setIncludeDiet(true);
      } else {
        setDietFee(0);
        setIncludeDiet(false);
      }
      setIsPayLater(false);
      setAmountPaidNow("");
      setPayLaterNotes("");
      setIsPayLaterModalOpen(false);
      setActiveTimingMedId(null);
      setActiveTypeMedId(null);
      setIncludePreviousDue(false);

      // Check previous pending balance scoped by registrationId + phone
      const cleanP = (appointment.phoneNumber || appointment.phone || "").replace(/\D/g, "").slice(-10);
      const regP = appointment.registrationId || "";
      if (cleanP) {
        const plUrl = regP
          ? `/pay-later?phone=${cleanP}&registrationId=${encodeURIComponent(regP)}`
          : `/pay-later?phone=${cleanP}`;
        apiFetch<any>(plUrl)
          .then((res) => {
            if (res && res.success && typeof res.pendingTotal === "number" && res.pendingTotal > 0) {
              setPreviousPendingBalance(res.pendingTotal);
            } else {
              setPreviousPendingBalance(0);
            }
          })
          .catch(() => setPreviousPendingBalance(0));
      } else {
        setPreviousPendingBalance(0);
      }

      if (isPackageMember) {
        setBillingMode("package");
        setPaymentType("package");
        setIncludeConsult(false);
        setConsultationFee(0);
        setIncludeMedicine(false);
        setMedicineFee(0);
        setIncludeDiet(false);
        setPackageInstallmentAmount(pkgPending > 0 ? String(pkgPending) : "");
      } else {
        setBillingMode("regular");
        const medFee = appointment.medicineFee || 0;
        const total = (docFee > 0 ? docFee : 0) + medFee;
        setTargetAmount(total > 0 ? String(total) : "");
        if ((appointment as any).firstConsultOnlyCompleted) {
          setConsultationFee(0);
          setMedicineFee(total > 0 ? total : 0);
          setIncludeConsult(false);
          setIncludeMedicine(true);
          setPaymentType("split");
        } else {
          setConsultationFee(total > 0 ? total : 0);
          setMedicineFee(0);
          setIncludeConsult(true);
          setIncludeMedicine(false);
          setPaymentType("consult_and_med");
        }
      }

      setSelectedMethod(null);
      setSplitUpi(0);
      setSplitCash(0);
      setSplitCard(0);
      setSplitCounterUpi(0);
      setOptedSplitModes(["cash", "upi"]);
      setIsSplitUpiPaid(false);
      setSplitUpiRef("");
      setIsSplitCardPaid(false);
      setSplitCardRef("");
      setDiscountStatus(appointment.discountStatus || "NONE");
      setDiscountApprovedAmount(appointment.discountApproved || 0);

      if (!isPaid && appointment.id && mobilePaymentDraftCache.has(appointment.id)) {
        const d = mobilePaymentDraftCache.get(appointment.id);
        const apptUpdatedAt = (appointment as any).updatedAt || "";
        if (d.sourceDocFee !== docFee || d.updatedAt !== apptUpdatedAt) {
          mobilePaymentDraftCache.delete(appointment.id);
        } else {
          const draftTargetNum = Number(d.targetAmount) || 0;
          if (d.targetAmount !== undefined && (draftTargetNum > 0 || docFee <= 0)) {
            setTargetAmount(d.targetAmount);
          }
          if (d.consultationFee !== undefined && (Number(d.consultationFee) > 0 || docFee <= 0)) {
            setConsultationFee(d.consultationFee);
          }
          if (d.includeConsult !== undefined && (draftTargetNum > 0 || docFee <= 0)) {
            setIncludeConsult(d.includeConsult);
          }
          if (d.includeMedicine !== undefined) setIncludeMedicine(d.includeMedicine);
          if (d.medicineFee !== undefined) setMedicineFee(d.medicineFee);
          if (Array.isArray(d.medicines)) setMedicines(d.medicines);
          if (d.medicineDuration !== undefined) setMedicineDuration(d.medicineDuration);
          if (d.includeDiet !== undefined) setIncludeDiet(d.includeDiet);
          if (d.dietFee !== undefined) setDietFee(d.dietFee);
          if (d.selectedMethod !== undefined) setSelectedMethod(d.selectedMethod);
          if (d.isPayLater !== undefined) setIsPayLater(d.isPayLater);
          if (d.amountPaidNow !== undefined) setAmountPaidNow(d.amountPaidNow);
          if (d.payLaterNotes !== undefined) setPayLaterNotes(d.payLaterNotes);
          if (d.packageInstallmentAmount !== undefined) setPackageInstallmentAmount(d.packageInstallmentAmount);
          if (d.billingMode !== undefined) setBillingMode(d.billingMode);
          if (d.paymentType !== undefined) setPaymentType(d.paymentType);
        }
      }
    }
  }, [visible, appointment]);

  useEffect(() => {
    if (!visible || !appointment?.id) return;
    if (currentView === "invoice_receipt") {
      mobilePaymentDraftCache.delete(appointment.id);
      return;
    }
    if (currentView === "collect_fee") {
      const sourceDocFee = Number(appointment.consultationFee) > 0 ? Number(appointment.consultationFee) : 0;
      mobilePaymentDraftCache.set(appointment.id, {
        sourceDocFee,
        updatedAt: (appointment as any).updatedAt || "",
        targetAmount,
        consultationFee,
        includeConsult,
        includeMedicine,
        medicineFee,
        medicines,
        medicineDuration,
        includeDiet,
        dietFee,
        selectedMethod,
        isPayLater,
        amountPaidNow,
        payLaterNotes,
        packageInstallmentAmount,
        billingMode,
        paymentType,
      });
    }
  }, [
    visible,
    appointment?.id,
    currentView,
    targetAmount,
    consultationFee,
    includeConsult,
    includeMedicine,
    medicineFee,
    medicines,
    medicineDuration,
    includeDiet,
    dietFee,
    selectedMethod,
    isPayLater,
    amountPaidNow,
    payLaterNotes,
    packageInstallmentAmount,
    billingMode,
    paymentType,
  ]);

  const handlePickImage = async (useCamera: boolean) => {
    if (!appointment?.id) return;
    try {
      const result = useCamera
        ? await safeLaunchCamera({
          mediaTypes: ImagePicker.MediaTypeOptions.Images,
          allowsEditing: false,
          quality: 0.7,
          base64: true,
        })
        : await safeLaunchImageLibrary({
          mediaTypes: ImagePicker.MediaTypeOptions.Images,
          allowsEditing: false,
          quality: 0.7,
          base64: true,
        });

      if (!result) return;
      if (result.canceled || !result.assets || result.assets.length === 0) return;

      setIsUploadingRx(true);

      const asset = result.assets[0];
      let base64String = asset.base64 || "";

      // Fallback: If base64 wasn't attached directly by the picker, read via expo-file-system
      if (!base64String && asset.uri) {
        try {
          const raw = await FileSystem.readAsStringAsync(asset.uri, {
            encoding: FileSystem.EncodingType.Base64,
          });
          if (raw) {
            base64String = raw;
          }
        } catch (fsErr) {
          console.warn("Failed to read image as base64 via FileSystem:", fsErr);
        }
      }

      if (!base64String) {
        throw new Error("Could not extract image data. Please select another image.");
      }

      const dataUri = base64String.startsWith("data:")
        ? base64String
        : `data:image/jpeg;base64,${base64String}`;

      const patientId = appointment.registrationId || appointment.patientId || "SPH-PATIENT";

      const uploadRes = await apiFetch<any>("/patient-file/upload", {
        method: "POST",
        body: JSON.stringify({
          base64: dataUri,
          fileData: dataUri,
          image: dataUri,
          contentType: "image/jpeg",
          patientId,
        }),
      });

      if (!uploadRes?.success || !uploadRes?.url) {
        throw new Error(uploadRes?.error || "Failed to upload prescription image.");
      }

      const finalUrl = uploadRes.url;
      const updatedList = [...(currentRxImages || []), finalUrl];

      await apiFetch<any>("/patient-file", {
        method: "POST",
        body: JSON.stringify({
          id: appointment.id,
          prescriptionImages: updatedList,
        }),
      });

      setCurrentRxImages(updatedList);
      Alert.alert("Success", "Prescription image attached successfully!");
    } catch (err: any) {
      Alert.alert("Upload Failed", err.message || "Failed to attach prescription.");
    } finally {
      setIsUploadingRx(false);
    }
  };

  const handleDeleteRxImage = (indexToDelete: number) => {
    Alert.alert(
      "Remove Prescription",
      "Are you sure you want to remove this prescription image?",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Delete",
          style: "destructive",
          onPress: async () => {
            try {
              const updatedList = (currentRxImages || []).filter((_, idx) => idx !== indexToDelete);
              setCurrentRxImages(updatedList);
              if (appointment?.id) {
                await apiFetch<any>("/patient-file", {
                  method: "POST",
                  body: JSON.stringify({
                    id: appointment.id,
                    prescriptionImages: updatedList,
                  }),
                });
              }
              if (updatedList.length === 0) {
                setIsViewerOpen(false);
              }
              Alert.alert("Success", "Prescription image removed.");
            } catch (err: any) {
              Alert.alert("Error", err.message || "Failed to remove prescription image.");
            }
          },
        },
      ]
    );
  };

  const handleSelectBillingMode = (mode: "package" | "regular") => {
    setBillingMode(mode);
    if (mode === "package") {
      setPaymentType("package");
      setIncludeConsult(false);
      setConsultationFee(0);
      setIncludeMedicine(false);
      setMedicineFee(0);
      setIncludeDiet(false);
      if (!packageInstallmentAmount) {
        setPackageInstallmentAmount(pkgPending > 0 ? String(pkgPending) : "0");
      }
    } else {
      setPaymentType("consult_and_med");
      const target = parseFloat(targetAmount) || 0;
      setIncludeConsult(true);
      setIncludeMedicine(true);
      const half = Math.round(target / 2);
      setConsultationFee(half);
      setMedicineFee(target - half);
      setMedicines([
        {
          id: "med-1",
          name: "",
          type: "Pills",
          timing: "M-A-N",
          amount: target - half,
        },
      ]);
    }
  };

  // Adjust Fees Based on Payment Type
  const handlePaymentTypeChange = (type: "consultation" | "consult_and_med" | "split" | "package") => {
    if (type === "package" && !isPackageMember) {
      Alert.alert(
        "Package Not Registered",
        "This patient is not enrolled in a treatment package. Packages must be registered from the Patient File first."
      );
      return;
    }
    setPaymentType(type);
    if (type === "package") {
      setBillingMode("package");
      setIncludeConsult(false);
      setConsultationFee(0);
      setIncludeMedicine(false);
      setMedicineFee(0);
      setIncludeDiet(false);
      if (!packageInstallmentAmount) {
        setPackageInstallmentAmount(pkgPending > 0 ? String(pkgPending) : "0");
      }
      return;
    }

    if (isPackageMember) {
      setBillingMode("regular");
    }

    const target = parseFloat(targetAmount) || 0;

    if (type === "consultation") {
      setIncludeConsult(true);
      setConsultationFee(target);
      setIncludeMedicine(false);
      setMedicineFee(0);
    } else if (type === "consult_and_med") {
      // Combined Consultation & Medicine box
      setIncludeConsult(true);
      setConsultationFee(target);
      setIncludeMedicine(false);
      setMedicineFee(0);
      if (medicines.length <= 1) {
        setMedicines([{ ...(medicines[0] || { id: `med-${Date.now()}`, name: "", type: "Pills", timing: "M - N - N" }), amount: target }]);
      }
    } else if (type === "split") {
      // Prescribed Medicines Only
      setIncludeConsult(false);
      setConsultationFee(0);
      setIncludeMedicine(true);
      setMedicineFee(target);
      if (medicines.length <= 1) {
        setMedicines([{ ...(medicines[0] || { id: `med-${Date.now()}`, name: "", type: "Pills", timing: "M - N - N" }), amount: target }]);
      }
    }
  };

  // Re-calculate when Target Amount changes
  const handleTargetAmountChange = (text: string) => {
    setTargetAmount(text);
    const target = parseFloat(text) || 0;
    if (paymentType === "consultation" || paymentType === "consult_and_med") {
      setConsultationFee(target);
      setMedicineFee(0);
      if (paymentType === "consult_and_med" && medicines.length <= 1) {
        setMedicines([{ ...(medicines[0] || { id: `med-${Date.now()}`, name: "", type: "Pills", timing: "M - N - N" }), amount: target }]);
      }
    } else if (paymentType === "split") {
      setConsultationFee(0);
      setMedicineFee(target);
      if (medicines.length <= 1) {
        setMedicines([{ ...(medicines[0] || { id: `med-${Date.now()}`, name: "", type: "Pills", timing: "M - N - N" }), amount: target }]);
      }
    }
  };

  // Toggling Consultation Fee checkbox
  const handleToggleConsult = () => {
    const next = !includeConsult;
    const target = parseFloat(targetAmount) || 0;
    setIncludeConsult(next);
    if (!next) {
      // Deselecting consultation: make consultation fee 0, and make medicine fee target amount
      setConsultationFee(0);
      if (includeMedicine) {
        setMedicineFee(target);
        if (medicines.length === 1) {
          setMedicines([{ ...medicines[0], amount: target }]);
        }
      }
    } else {
      // Selecting consultation
      if (includeMedicine) {
        const half = Math.round(target / 2);
        setConsultationFee(half);
        setMedicineFee(target - half);
        if (medicines.length === 1) {
          setMedicines([{ ...medicines[0], amount: target - half }]);
        }
      } else {
        setConsultationFee(target);
      }
    }
  };

  // Toggling Prescribed Medicine Fee checkbox
  const handleToggleMedicine = () => {
    const next = !includeMedicine;
    const target = parseFloat(targetAmount) || 0;
    setIncludeMedicine(next);
    if (!next) {
      // Deselecting medicine: make medicine fee 0, and make consultation fee target amount
      setMedicineFee(0);
      if (includeConsult) {
        setConsultationFee(target);
      }
    } else {
      // Selecting medicine
      if (includeConsult) {
        const half = Math.round(target / 2);
        setConsultationFee(half);
        setMedicineFee(target - half);
        if (medicines.length === 1) {
          setMedicines([{ ...medicines[0], amount: target - half }]);
        }
      } else {
        setMedicineFee(target);
        if (medicines.length === 1) {
          setMedicines([{ ...medicines[0], amount: target }]);
        }
      }
    }
  };

  // When Consultation Fee is adjusted
  const handleConsultFeeChange = (val: string) => {
    const rawConsult = parseFloat(val) || 0;
    const target = parseFloat(targetAmount) || 0;
    if (paymentType === "split") {
      const clampedConsult = Math.max(0, Math.min(rawConsult, target));
      setConsultationFee(clampedConsult);
      const remaining = Math.max(0, target - clampedConsult);
      setMedicineFee(remaining);
      if (medicines.length <= 1) {
        setMedicines([{ ...(medicines[0] || { id: `med-${Date.now()}`, name: "", type: "Pills", timing: "M - N - N" }), amount: remaining }]);
      }
      return;
    }
    const consult = target > 0 ? Math.min(rawConsult, target) : rawConsult;
    setConsultationFee(consult);
    if (paymentType === "consultation" || paymentType === "package") {
      if (target <= 0) setTargetAmount(val);
      return;
    }
  };

  // Medicine Item management
  const handleAddMedicine = () => {
    setMedicines((prev) => [
      ...prev,
      {
        id: `med-${Date.now()}`,
        name: "",
        type: "Pills",
        timing: "M-A-N",
        amount: 0,
      },
    ]);
  };

  const handleUpdateMedicine = (id: string, updates: Partial<MedicineItem>) => {
    setMedicines((prev) => prev.map((m) => (m.id === id ? { ...m, ...updates } : m)));
  };

  const handleRemoveMedicine = (id: string) => {
    setMedicines((prev) => prev.filter((m) => m.id !== id));
  };

  const isPackageMode = isPackageMember && billingMode === "package";
  const itemizedTotal = medicines.reduce((sum, m) => sum + (m.amount || 0), 0);
  const isMedicineTotalMatching = isPackageMode || !includeMedicine || medicineFee === 0 || !showDetailedMedicines || medicines.length === 0 || itemizedTotal === medicineFee;

  const getMedsToSend = () => {
    const validMeds = (Array.isArray(medicines) ? medicines : []).filter(
      (m) =>
        (m.name && m.name.trim().length > 0) ||
        Number(m.amount) > 0 ||
        (m.type && m.type.toLowerCase() === "reserve") ||
        (m.timing && m.timing.toLowerCase() === "reserve")
    );
    if (validMeds.length > 0) return validMeds;
    if (!isPackageMode && (includeMedicine || paymentType === "consult_and_med")) return medicines;
    return [];
  };

  const previousDueAmount = includePreviousDue ? Number(previousPendingBalance) || 0 : 0;

  // Total Due calculation with approved discount and previous due
  const baseTotal = (isTelecallerPrePaid ? 0 : (includeConsult ? consultationFee : 0)) + (includeMedicine ? medicineFee : 0) + (canChargeDiet && includeDiet ? dietFee : 0) + previousDueAmount;
  const totalAmountDue = isPackageMode
    ? Math.max(0, parseFloat(packageInstallmentAmount) || 0)
    : Math.max(0, baseTotal - (discountStatus === "APPROVED" ? discountApprovedAmount : 0));

  const effectivePaidToday = isPayLater ? Math.min(totalAmountDue, parseFloat(amountPaidNow) || 0) : totalAmountDue;
  const calculatedPayLater = isPayLater ? Math.max(0, totalAmountDue - effectivePaidToday) : 0;

  // Request Discount to HR / Admin
  const handleRequestDiscountSubmit = async () => {
    const numDisc = parseFloat(discountRequestedAmount) || 0;
    if (numDisc <= 0) {
      Alert.alert("Invalid Discount", "Please enter a valid discount amount.");
      return;
    }
    setIsRequestingDiscount(true);
    try {
      const res = await apiFetch<any>("/reception/discount-request", {
        method: "POST",
        body: JSON.stringify({
          appointmentId: appointment.id,
          discountAmount: numDisc,
          notes: discountNotes,
        }),
      });
      if (res.success) {
        setDiscountStatus("PENDING");
        setIsDiscountModalOpen(false);
        Alert.alert(
          "Request Sent to HR & Admin",
          `Discount request of ₹${numDisc} has been sent to HR & Admin. Payment is locked until approval.`
        );
      } else {
        Alert.alert("Error", res.error || "Failed to submit discount request.");
      }
    } catch (err: any) {
      Alert.alert("Error", err.message || "Failed to communicate with server.");
    } finally {
      setIsRequestingDiscount(false);
    }
  };

  // Confirm Payment & Generate Invoice
  const handleConfirmPayment = async () => {
    if (!hasPrescription) {
      Alert.alert(
        "Upload Prescription Required",
        "Prescription is mandatory to collect fee. Please upload or draw the prescription in the patient file first."
      );
      return;
    }

    if (!isPackageMode && includeMedicine && medicineFee > 0 && showDetailedMedicines && medicines.length > 0 && itemizedTotal !== medicineFee) {
      Alert.alert(
        "Medicine Amount Mismatch",
        `Allocated medicine amount is ₹${medicineFee}, but itemized medicines total ₹${itemizedTotal}.\nPlease balance the medicine amounts to match ₹${medicineFee}.`
      );
      return;
    }

    if (discountStatus === "PENDING") {
      Alert.alert(
        "Discount Pending HR Approval",
        "This payment has a discount request pending HR/Admin approval. Please wait for approval or cancel the discount request before proceeding."
      );
      return;
    }

    if (!selectedMethod) {
      Alert.alert("Payment Method Required", "Please tap an option to select how the patient is paying.");
      return;
    }

    if (selectedMethod === "Free" && effectivePaidToday > 0) {
      Alert.alert("Free Not Allowed", "Free payment option can only be used when the payable amount is ₹0.");
      return;
    }

    if (selectedMethod === "Split") {
      const activeCash = optedSplitModes.includes("cash") ? (splitCash || 0) : 0;
      const activeCounterUpi = optedSplitModes.includes("counterUpi") ? (splitCounterUpi || 0) : 0;
      const activeUpi = optedSplitModes.includes("upi") ? (splitUpi || 0) : 0;
      const activeCard = optedSplitModes.includes("card") ? (splitCard || 0) : 0;
      const splitAllocated = activeCash + activeCounterUpi + activeUpi + activeCard;

      if (splitAllocated !== effectivePaidToday) {
        Alert.alert(
          "Split Amount Mismatch",
          `Split amounts (₹${splitAllocated}) must equal amount paid today (₹${effectivePaidToday}). Difference: ₹${Math.abs(effectivePaidToday - splitAllocated)}.`
        );
        return;
      }

      if (optedSplitModes.includes("upi") && splitUpi > 0 && !isSplitUpiPaid) {
        Alert.alert("Online UPI Pending", `Online UPI payment of ₹${splitUpi} has not been verified yet. Please scan QR or tap Mark Paid.`);
        return;
      }

      if (optedSplitModes.includes("card") && splitCard > 0 && !isSplitCardPaid) {
        Alert.alert("Card Payment Pending", `Card payment of ₹${splitCard} has not been confirmed yet. Please swipe on POS or tap Mark Card Paid.`);
        return;
      }
    }

    // Reusable payment submission function to ensure DB record is saved and status set to COMPLETED
    const completePaymentWithPayload = async (overrideMethod?: PaymentMethod | string) => {
      const method = overrideMethod || selectedMethod || "Counter UPI";
      const payload = {
        appointmentId: appointment.id,
        paymentType: isPackageMode ? "package" : paymentType,
        consultationFee: isPackageMode ? 0 : isTelecallerPrePaid ? telecallerConsultAmt : (includeConsult ? consultationFee : 0),
        medicineFee: isPackageMode ? 0 : (includeMedicine ? medicineFee : 0),
        dietPlanFee: isPackageMode ? 0 : (canChargeDiet && includeDiet ? dietFee : 0),
        totalAmountDue,
        totalPaid: effectivePaidToday,
        payLaterAmount: calculatedPayLater,
        payLaterNotes: isPayLater ? payLaterNotes : undefined,
        previousDuePaid: previousDueAmount,
        hasPackage: isPackageMode,
        prescriptionImages: rxImages,
        isRegularBilling: !isPackageMode,
        skipPackagePayment: !isPackageMode,
        packageInstallmentPaid: isPackageMode ? effectivePaidToday : undefined,
        paymentMethod:
          method === "Cash"
            ? "CASH"
            : method === "Counter UPI"
              ? "COUNTER_UPI"
              : method === "UPI / QR Code"
                ? "ONLINE_UPI"
                : method === "Card"
                  ? "CARD"
                  : method === "Split"
                    ? "SPLIT"
                    : method === "Free"
                      ? "FREE"
                      : method === "Acute"
                        ? "ACUTE"
                        : "SEND_TO_APP",
        paymentMode: method,
        preConsultationPayment: isPreConsultOnline,
        status: isPreConsultOnline ? (appointment?.status || "CONFIRMED") : "COMPLETED",
        isFeeCollected: true,
        splitDetails: method === "Split" ? {
          upi: optedSplitModes.includes("upi") ? splitUpi : 0,
          cash: optedSplitModes.includes("cash") ? splitCash : 0,
          card: optedSplitModes.includes("card") ? splitCard : 0,
          counterUpi: optedSplitModes.includes("counterUpi") ? splitCounterUpi : 0,
          upiTxId: splitUpiRef || undefined,
          cardTxId: splitCardRef || undefined,
        } : undefined,
        medicinesList: getMedsToSend(),
        medicines: getMedsToSend(),
        medicineDuration,
        discountApproved: (!isPackageMode && discountStatus === "APPROVED") ? discountApprovedAmount : 0,
        discountNotes,
        discountStatus,
      };

      const res = await apiFetch<any>("/reception/payment", {
        method: "POST",
        body: JSON.stringify(payload),
      });

      if (res && res.success) {
        if (res.pendingAppPayment || method === "Send Pay to app") {
          setAppPayStatus("waiting");
          return res.appointment;
        }
        const medsToSend = getMedsToSend();
        const updated = res.appointment ? {
          ...res.appointment,
          medicines: res.appointment.medicines || res.appointment.medicinesList || medsToSend,
          medicinesList: res.appointment.medicinesList || res.appointment.medicines || medsToSend,
        } : {
          ...appointment,
          status: "COMPLETED",
          isFeeCollected: true,
          totalPaid: effectivePaidToday,
          totalAmountDue,
          payLaterAmount: calculatedPayLater,
          previousDuePaid: previousDueAmount,
          paymentMethod: method,
          paymentMode: method,
          paidAt: new Date().toISOString(),
          invoiceId: `INV-${Date.now().toString().slice(-6)}`,
          paymentType: isPackageMode ? "package" : paymentType,
          medicines: medsToSend,
          medicinesList: medsToSend,
        };
        setCompletedInvoice(updated);
        setCurrentView("invoice_receipt");
        onPaymentSuccess(updated);
        return updated;
      } else {
        throw new Error(res?.error || "Failed to process payment.");
      }
    };

    if (selectedMethod === "Send Pay to app" && appPayStatus === "paid" && appPaidAppointment) {
      setCompletedInvoice(appPaidAppointment);
      setCurrentView("invoice_receipt");
      onPaymentSuccess(appPaidAppointment);
      return;
    }

    setIsSubmitting(true);
    try {
      await completePaymentWithPayload();
    } catch (err: any) {
      Alert.alert("Submission Error", err.message || "Failed to communicate with server.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSendToPatientApp = async () => {
    if (!appointment?.id) return;
    setIsSubmitting(true);
    try {
      const payload = {
        appointmentId: appointment.id,
        paymentType: isPackageMode ? "package" : paymentType,
        consultationFee: isPackageMode ? 0 : isTelecallerPrePaid ? telecallerConsultAmt : (includeConsult ? consultationFee : 0),
        medicineFee: isPackageMode ? 0 : (includeMedicine ? medicineFee : 0),
        dietPlanFee: isPackageMode ? 0 : (canChargeDiet && includeDiet ? dietFee : 0),
        totalAmountDue,
        totalPaid: effectivePaidToday,
        hasPackage: isPackageMode,
        isRegularBilling: !isPackageMode,
        skipPackagePayment: !isPackageMode,
        paymentMethod: "SEND_TO_APP",
        paymentMode: "Send Pay to app",
        medicinesList: getMedsToSend(),
        medicines: getMedsToSend(),
        medicineDuration,
        discountApproved: (!isPackageMode && discountStatus === "APPROVED") ? discountApprovedAmount : 0,
        discountNotes,
        discountStatus,
      };
      const res = await apiFetch<any>("/reception/payment", {
        method: "POST",
        body: JSON.stringify(payload),
      });
      if (res?.success) {
        setAppPayStatus("waiting");
      } else {
        Alert.alert("Send Failed", res?.error || "Could not send payment request to Patient App.");
      }
    } catch (err: any) {
      Alert.alert("Send Failed", err?.message || "Could not send payment request to Patient App.");
    } finally {
      setIsSubmitting(false);
    }
  };

  // --- MOBILE RAZORPAY UPI VERIFICATION ---
  const handleCheckUpiStatus = async (force: boolean = false) => {
    const upiTargetAmount =
      selectedMethod === "Split"
        ? splitUpi
        : isMultiPayEnabled
          ? multiPayGrandTotal
          : isPayLater
            ? effectivePaidToday
            : totalAmountDue;
    if (!appointment?.id || upiTargetAmount <= 0 || isVerifyingUpi) return;
    setIsVerifyingUpi(true);
    try {
      const qrParams = new URLSearchParams({
        amount: String(upiTargetAmount),
        appointmentId: appointment.id,
        method: selectedMethod === "Card" ? "card" : "upi",
      });
      if (razorpayQrData?.qrId) qrParams.set("qrId", razorpayQrData.qrId);
      if (razorpayQrData?.paymentLinkId) qrParams.set("paymentLinkId", razorpayQrData.paymentLinkId);
      if (isPreConsultOnline) qrParams.set("preConsultationPayment", "true");
      if (force) qrParams.set("forceVerify", "true");
      qrParams.set("skipDbWrite", "true");

      const res = await apiFetch<any>(
        `/reception/razorpay/check-status?${qrParams.toString()}`
      );
      if (res.success && res.isPaid) {
        if (selectedMethod === "Split") {
          setIsSplitUpiPaid(true);
          setSplitUpiRef(res.payment?.id || `RZP-${Date.now().toString().slice(-4)}`);
          Alert.alert(
            "Split UPI Verified ✓",
            `Online UPI payment of ₹${res.payment?.amount || splitUpi} verified via Razorpay! Now complete any remaining split payment.`
          );
          return;
        }
        setIsUpiPaid(true);
        setUpiPaymentId(res.payment?.id || null);
        if (isMultiPayEnabled) {
          Alert.alert(
            "Family Payment Detected! ✓",
            `Payment of ₹${res.payment?.amount || upiTargetAmount} received via UPI (ID: ${res.payment?.id || 'Razorpay'}). Completing family checkout...`
          );
          await handleConfirmMultiPayment();
          return;
        }
        Alert.alert(
          "Payment Detected! ✓",
          `Payment of ₹${res.payment?.amount || upiTargetAmount} received via UPI (ID: ${res.payment?.id || 'Razorpay'}). Completing appointment...`
        );
        try {
          const method = selectedMethod || "Counter UPI";
          const payload = {
            appointmentId: appointment.id,
            paymentType: isPackageMode ? "package" : paymentType,
            consultationFee: isPackageMode ? 0 : (includeConsult ? consultationFee : 0),
            medicineFee: isPackageMode ? 0 : (includeMedicine ? medicineFee : 0),
            dietPlanFee: isPackageMode ? 0 : (canChargeDiet && includeDiet ? dietFee : 0),
            totalAmountDue,
            totalPaid: effectivePaidToday,
            payLaterAmount: calculatedPayLater,
            payLaterNotes: isPayLater ? payLaterNotes : undefined,
            previousDuePaid: previousDueAmount,
            hasPackage: isPackageMode,
            isRegularBilling: !isPackageMode,
            skipPackagePayment: !isPackageMode,
            packageInstallmentPaid: isPackageMode ? effectivePaidToday : undefined,
            paymentMethod: method === "UPI / QR Code" ? "ONLINE_UPI" : "COUNTER_UPI",
            paymentMode: method,
            preConsultationPayment: isPreConsultOnline,
            status: isPreConsultOnline ? (appointment?.status || "CONFIRMED") : "COMPLETED",
            isFeeCollected: true,
            medicinesList: getMedsToSend(),
            medicines: getMedsToSend(),
            medicineDuration,
            discountApproved: (!isPackageMode && discountStatus === "APPROVED") ? discountApprovedAmount : 0,
            discountNotes,
            discountStatus,
          };
          const saveRes = await apiFetch<any>("/reception/payment", {
            method: "POST",
            body: JSON.stringify(payload),
          });
          const medsToSend = getMedsToSend();
          const updated = (saveRes?.appointment || res.appointment) ? {
            ...(saveRes?.appointment || res.appointment),
            medicines: (saveRes?.appointment || res.appointment).medicines || (saveRes?.appointment || res.appointment).medicinesList || medsToSend,
            medicinesList: (saveRes?.appointment || res.appointment).medicinesList || (saveRes?.appointment || res.appointment).medicines || medsToSend,
          } : {
            ...appointment,
            status: "COMPLETED",
            isFeeCollected: true,
            totalPaid: effectivePaidToday,
            totalAmountDue,
            payLaterAmount: calculatedPayLater,
            paymentMethod: method,
            paymentMode: method,
            paidAt: new Date().toISOString(),
            invoiceId: `INV-${Date.now().toString().slice(-6)}`,
            paymentType: isPackageMode ? "package" : paymentType,
            medicines: medsToSend,
            medicinesList: medsToSend,
          };
          setCompletedInvoice(updated);
          setCurrentView("transaction_success");
          onPaymentSuccess(updated);
        } catch (finalizeErr: any) {
          Alert.alert("Finalize Error", finalizeErr.message || "Failed to save payment record.");
        }
      } else {
        Alert.alert(
          "Payment Pending",
          "Payment not detected yet in Razorpay. Please wait a few seconds after the patient completes payment and tap 'Verify Status' again."
        );
      }
    } catch (err: any) {
      Alert.alert("Verification Error", err.message || "Failed to check payment status.");
    } finally {
      setIsVerifyingUpi(false);
    }
  };

  const handleManualConfirmUpi = async () => {
    setIsVerifyingUpi(true);
    try {
      const upiTargetAmount = isPayLater ? effectivePaidToday : totalAmountDue;
      const res = await apiFetch<any>(
        `/reception/razorpay/check-status?amount=${upiTargetAmount}&appointmentId=${appointment?.id}&confirmManual=true`
      );
      if (res.success && res.isPaid) {
        if (selectedMethod === "Split") {
          setIsSplitUpiPaid(true);
          setSplitUpiRef(res.payment?.id || `RZP-${Date.now().toString().slice(-4)}`);
          Alert.alert(
            "Split UPI Verified ✓",
            `Online UPI payment of ₹${res.payment?.amount || splitUpi} verified via Razorpay! Now complete any remaining split payment.`
          );
          return;
        }
        setIsUpiPaid(true);
        const method = selectedMethod || "Counter UPI";
        const payload = {
          appointmentId: appointment.id,
          consultationFee: isPackageMode ? 0 : (includeConsult ? consultationFee : 0),
          medicineFee: isPackageMode ? 0 : (includeMedicine ? medicineFee : 0),
          dietPlanFee: isPackageMode ? 0 : (canChargeDiet && includeDiet ? dietFee : 0),
          totalAmountDue,
          totalPaid: effectivePaidToday,
          payLaterAmount: calculatedPayLater,
          payLaterNotes: isPayLater ? payLaterNotes : undefined,
          previousDuePaid: previousDueAmount,
          hasPackage: isPackageMode,
          isRegularBilling: !isPackageMode,
          skipPackagePayment: !isPackageMode,
          packageInstallmentPaid: isPackageMode ? effectivePaidToday : undefined,
          paymentMethod: method === "UPI / QR Code" ? "ONLINE_UPI" : "COUNTER_UPI",
          paymentMode: method,
          status: "COMPLETED",
          isFeeCollected: true,
          medicinesList: getMedsToSend(),
          medicines: getMedsToSend(),
          medicineDuration,
          discountApproved: (!isPackageMode && discountStatus === "APPROVED") ? discountApprovedAmount : 0,
          discountNotes,
          discountStatus,
        };
        const saveRes = await apiFetch<any>("/reception/payment", {
          method: "POST",
          body: JSON.stringify(payload),
        });
        const medsToSend = getMedsToSend();
        const updated = (saveRes?.appointment || res.appointment) ? {
          ...(saveRes?.appointment || res.appointment),
          medicines: (saveRes?.appointment || res.appointment).medicines || (saveRes?.appointment || res.appointment).medicinesList || medsToSend,
          medicinesList: (saveRes?.appointment || res.appointment).medicinesList || (saveRes?.appointment || res.appointment).medicines || medsToSend,
        } : {
          ...appointment,
          status: "COMPLETED",
          isFeeCollected: true,
          totalPaid: effectivePaidToday,
          totalAmountDue,
          payLaterAmount: calculatedPayLater,
          previousDuePaid: previousDueAmount,
          paymentMethod: method,
          paymentMode: method,
          paidAt: new Date().toISOString(),
          invoiceId: `INV-${Date.now().toString().slice(-6)}`,
          paymentType: isPackageMode ? "package" : paymentType,
          medicines: medsToSend,
          medicinesList: medsToSend,
        };
        setCompletedInvoice(updated);
        setCurrentView("invoice_receipt");
        onPaymentSuccess(updated);
      }
    } catch (err: any) {
      Alert.alert("Confirmation Error", err.message || "Could not confirm payment.");
    } finally {
      setIsVerifyingUpi(false);
    }
  };

  // Dedicated Card Payment Confirmation (Instantly completes appointment)
  const handleManualConfirmCard = async () => {
    if (selectedMethod === "Split") {
      setIsSplitCardPaid(true);
      setSplitCardRef(`POS-${Date.now().toString().slice(-4)}`);
      Alert.alert("Card Confirmed ✓", `Split Card payment of ₹${splitCard} marked as paid / swiped. Now complete any remaining split payment.`);
      return;
    }
    if (!hasPrescription) {
      Alert.alert(
        "Prescription Required (Mandatory)",
        "A prescription must be uploaded or written in the patient file before completing consultation."
      );
      return;
    }
    setIsSubmitting(true);
    try {
      const targetAmount = isPayLater ? effectivePaidToday : totalAmountDue;
      const payload = {
        appointmentId: appointment?.id,
        paymentType: isPackageMode ? "package" : paymentType,
        consultationFee: isPackageMode ? 0 : isTelecallerPrePaid ? telecallerConsultAmt : (includeConsult ? consultationFee : 0),
        medicineFee: isPackageMode ? 0 : (includeMedicine ? medicineFee : 0),
        dietPlanFee: isPackageMode ? 0 : (canChargeDiet && includeDiet ? dietFee : 0),
        totalAmountDue,
        totalPaid: effectivePaidToday,
        payLaterAmount: calculatedPayLater,
        payLaterNotes: isPayLater ? payLaterNotes : undefined,
        previousDuePaid: previousDueAmount,
        hasPackage: isPackageMode,
        prescriptionImages: rxImages,
        isRegularBilling: !isPackageMode,
        skipPackagePayment: !isPackageMode,
        packageInstallmentPaid: isPackageMode ? effectivePaidToday : undefined,
        paymentMethod: "CARD",
        paymentMode: "Card",
        preConsultationPayment: isPreConsultOnline,
        status: isPreConsultOnline ? (appointment?.status || "CONFIRMED") : "COMPLETED",
        isFeeCollected: true,
        medicinesList: getMedsToSend(),
        medicines: getMedsToSend(),
        medicineDuration,
        discountApproved: (!isPackageMode && discountStatus === "APPROVED") ? discountApprovedAmount : 0,
        discountNotes,
        discountStatus,
      };
      const saveRes = await apiFetch<any>("/reception/payment", {
        method: "POST",
        body: JSON.stringify(payload),
      });
      const medsToSend = getMedsToSend();
      const updated = saveRes?.appointment ? {
        ...saveRes.appointment,
        medicines: saveRes.appointment.medicines || saveRes.appointment.medicinesList || medsToSend,
        medicinesList: saveRes.appointment.medicinesList || saveRes.appointment.medicines || medsToSend,
      } : {
        ...appointment,
        status: "COMPLETED",
        isFeeCollected: true,
        totalPaid: effectivePaidToday,
        totalAmountDue,
        payLaterAmount: calculatedPayLater,
        previousDuePaid: previousDueAmount,
        paymentMethod: "Card",
        paymentMode: "Card",
        paidAt: new Date().toISOString(),
        invoiceId: `INV-${Date.now().toString().slice(-6)}`,
        paymentType: isPackageMode ? "package" : paymentType,
        medicines: medsToSend,
        medicinesList: medsToSend,
      };
      setCompletedInvoice(updated);
      setCurrentView("invoice_receipt");
      onPaymentSuccess(updated);
      Alert.alert("Card Payment Completed ✓", `Payment of ₹${targetAmount} recorded via Card. Consultation completed.`);
    } catch (err: any) {
      Alert.alert("Payment Error", err.message || "Failed to record card payment.");
    } finally {
      setIsSubmitting(false);
    }
  };

  // Create tracked Razorpay Dynamic QR Code when UPI / QR Code (or Split QR) is active
  useEffect(() => {
    const isDirectQr = selectedMethod === "UPI / QR Code";
    const isSplitQr = selectedMethod === "Split" && showSplitRazorpayQr && !isSplitUpiPaid;
    const qrTargetAmount = isSplitQr
      ? splitUpi
      : isMultiPayEnabled
        ? multiPayGrandTotal
        : isPayLater
          ? effectivePaidToday
          : totalAmountDue;

    if (!visible || !appointment?.id || currentView !== "collect_fee" || (!isDirectQr && !isSplitQr) || qrTargetAmount <= 0) {
      return;
    }

    let isMounted = true;
    setIsGeneratingQr(true);
    setRazorpayQrData(null);
    setCardPaymentLinkData(null);

    const createQr = async () => {
      try {
        const res = await apiFetch<any>("/reception/razorpay/create-qr", {
          method: "POST",
          body: JSON.stringify({
            appointmentId: appointment.id,
            amount: qrTargetAmount,
            patientName: appointment?.patientName || "Patient",
            phone: appointment?.phoneNumber || appointment?.phone || "",
            billingSnapshot: {
              paymentType: isPackageMode ? "package" : paymentType,
              consultationFee: isPackageMode ? 0 : (includeConsult ? consultationFee : 0),
              medicineFee: isPackageMode ? 0 : (includeMedicine ? medicineFee : 0),
              dietPlanFee: isPackageMode ? 0 : (canChargeDiet && includeDiet ? dietFee : 0),
              totalAmountDue,
              hasPackage: isPackageMode,
              isRegularBilling: !isPackageMode,
              skipPackagePayment: !isPackageMode,
              packageInstallmentPaid: isPackageMode ? effectivePaidToday : undefined,
              medicinesList: getMedsToSend(),
              medicineDuration,
            },
          }),
        });
        if (isMounted && res?.success) {
          setRazorpayQrData({
            qrId: res.qrId,
            paymentLinkId: res.paymentLinkId,
            qrImageUrl: res.qrImageUrl,
            upiIntentUri: res.upiIntentUri,
            shortUrl: res.shortUrl,
            amount: res.amount,
          });
        }
      } catch {
        // Fallback to direct UPI QR in UI
      } finally {
        if (isMounted) setIsGeneratingQr(false);
      }
    };

    createQr();
    return () => {
      isMounted = false;
    };
  }, [
    visible,
    appointment?.id,
    currentView,
    selectedMethod,
    showSplitRazorpayQr,
    isSplitUpiPaid,
    splitUpi,
    isMultiPayEnabled,
    multiPayGrandTotal,
    isPayLater,
    effectivePaidToday,
    totalAmountDue,
  ]);

  // Background polling for live payment detection on mobile (UPI, Split UPI QR, and Card)
  useEffect(() => {
    const isDirectUpiOrCard = (selectedMethod === "UPI / QR Code" || selectedMethod === "Card") && !isUpiPaid;
    const isSplitQrActive = selectedMethod === "Split" && showSplitRazorpayQr && !isSplitUpiPaid && splitUpi > 0;
    if (!visible || !appointment?.id || currentView !== "collect_fee") return;
    if (!isDirectUpiOrCard && !isSplitQrActive) return;

    let isMounted = true;
    isPollingUpiRef.current = false;

    const pollOnce = async () => {
      if (!isMounted || isPollingUpiRef.current) return;
      const upiTargetAmount = isSplitQrActive
        ? splitUpi
        : isMultiPayEnabled
          ? multiPayGrandTotal
          : isPayLater
            ? effectivePaidToday
            : totalAmountDue;
      if (upiTargetAmount <= 0) return;

      isPollingUpiRef.current = true;
      try {
        const qrParams = new URLSearchParams({
          amount: String(upiTargetAmount),
          appointmentId: appointment.id,
          method: selectedMethod === "Card" ? "card" : "upi",
        });
        if (razorpayQrData?.qrId) qrParams.set("qrId", razorpayQrData.qrId);
        if (razorpayQrData?.paymentLinkId) qrParams.set("paymentLinkId", razorpayQrData.paymentLinkId);
        if (selectedMethod === "Card" && cardPaymentLinkData?.orderId) {
          qrParams.set("orderId", cardPaymentLinkData.orderId);
        }
        if (selectedMethod === "Card" && cardPaymentLinkData?.paymentLinkId) {
          qrParams.set("paymentLinkId", cardPaymentLinkData.paymentLinkId);
        }
        if (isPreConsultOnline) qrParams.set("preConsultationPayment", "true");

        const res = await apiFetch<any>(
          `/reception/razorpay/check-status?${qrParams.toString()}`
        );
        if (isMounted && res.success && res.isPaid) {
          if (isSplitQrActive) {
            setIsSplitUpiPaid(true);
            setSplitUpiRef(res.payment?.id || `RZP-${Date.now().toString().slice(-4)}`);
            Alert.alert(
              "Split UPI Verified ✓",
              `Online UPI payment of ₹${res.payment?.amount || splitUpi} verified via Razorpay! Now complete any remaining split payment.`
            );
            return;
          }
          setIsUpiPaid(true);
          setUpiPaymentId(res.payment?.id || null);
          if (isMultiPayEnabled) {
            await handleConfirmMultiPayment();
            return;
          }
          const method = selectedMethod || "Card";
          const payload = {
            appointmentId: appointment.id,
            paymentType: isPackageMode ? "package" : paymentType,
            consultationFee: isPackageMode ? 0 : (includeConsult ? consultationFee : 0),
            medicineFee: isPackageMode ? 0 : (includeMedicine ? medicineFee : 0),
            dietPlanFee: isPackageMode ? 0 : (canChargeDiet && includeDiet ? dietFee : 0),
            totalAmountDue,
            totalPaid: effectivePaidToday,
            payLaterAmount: calculatedPayLater,
            payLaterNotes: isPayLater ? payLaterNotes : undefined,
            previousDuePaid: previousDueAmount,
            hasPackage: isPackageMode,
            isRegularBilling: !isPackageMode,
            skipPackagePayment: !isPackageMode,
            packageInstallmentPaid: isPackageMode ? effectivePaidToday : undefined,
            paymentMethod: method === "Card" ? "CARD" : (method === "UPI / QR Code" ? "ONLINE_UPI" : "COUNTER_UPI"),
            paymentMode: method,
            preConsultationPayment: isPreConsultOnline,
            status: isPreConsultOnline ? (appointment?.status || "CONFIRMED") : "COMPLETED",
            isFeeCollected: true,
            medicinesList: getMedsToSend(),
            medicines: getMedsToSend(),
            medicineDuration,
            discountApproved: (!isPackageMode && discountStatus === "APPROVED") ? discountApprovedAmount : 0,
            discountNotes,
            discountStatus,
          };
          const saveRes = await apiFetch<any>("/reception/payment", {
            method: "POST",
            body: JSON.stringify(payload),
          });
          const medsToSend = getMedsToSend();
          const updated = (saveRes?.appointment || res.appointment) ? {
            ...(saveRes?.appointment || res.appointment),
            medicines: (saveRes?.appointment || res.appointment).medicines || (saveRes?.appointment || res.appointment).medicinesList || medsToSend,
            medicinesList: (saveRes?.appointment || res.appointment).medicinesList || (saveRes?.appointment || res.appointment).medicines || medsToSend,
          } : {
            ...appointment,
            status: "COMPLETED",
            isFeeCollected: true,
            totalPaid: effectivePaidToday,
            totalAmountDue,
            payLaterAmount: calculatedPayLater,
            previousDuePaid: previousDueAmount,
            paymentMethod: method,
            paymentMode: method,
            paidAt: new Date().toISOString(),
            invoiceId: `INV-${Date.now().toString().slice(-6)}`,
            paymentType: isPackageMode ? "package" : paymentType,
            medicines: medsToSend,
            medicinesList: medsToSend,
          };
          setCompletedInvoice(updated);
          setCurrentView("transaction_success");
          onPaymentSuccess(updated);
        }
      } catch {
        // silent
      } finally {
        isPollingUpiRef.current = false;
      }
    };

    const interval = setInterval(pollOnce, 3000);

    return () => {
      isMounted = false;
      clearInterval(interval);
    };
  }, [
    visible,
    appointment?.id,
    currentView,
    selectedMethod,
    totalAmountDue,
    isUpiPaid,
    showSplitRazorpayQr,
    isSplitUpiPaid,
    splitUpi,
    isMultiPayEnabled,
    multiPayGrandTotal,
    isPayLater,
    effectivePaidToday,
    razorpayQrData?.qrId,
    cardPaymentLinkData?.orderId,
    cardPaymentLinkData?.paymentLinkId,
    razorpayQrData?.paymentLinkId,
  ]);

  // --- WHATSAPP SHARE RECEIPT ---
  const handleShareWhatsApp = () => {
    const rawPhone = completedInvoice?.phoneNumber || completedInvoice?.phone || appointment?.phoneNumber || appointment?.phone || "";
    const phone = rawPhone.replace(/\D/g, "").slice(-10);
    const invoiceNum = completedInvoice?.invoiceId || "INV-RECEIPT";
    const totalPaidNum = Number(
      completedInvoice?.totalPaid ?? completedInvoice?.totalAmountDue ?? totalAmountDue
    ).toFixed(2);
    const dateStr = completedInvoice?.appointmentDate || appointment?.appointmentDate || new Date().toISOString().slice(0, 10);
    const timeStr = completedInvoice?.timeSlot ? ` at ${completedInvoice.timeSlot}` : "";
    const formatPaymentMethod = (m: string = "") => {
      const upper = (m || "").toUpperCase();
      if (upper.includes("UPI")) return "UPI";
      if (upper.includes("CASH")) return "CASH";
      if (upper.includes("CARD")) return "CARD";
      return upper || "UPI";
    };

    const method = formatPaymentMethod(completedInvoice?.paymentMode || completedInvoice?.paymentMethod || selectedMethod || "Counter UPI");

    const targetBranch = completedInvoice?.branch || appointment?.branch || "KPHB Branch";
    const branchPhone = getBranchPhone(targetBranch);

    const rawMeds = completedInvoice?.medicines || completedInvoice?.medicinesList || appointment?.medicines || appointment?.medicinesList || medicines || [];
    const validReceiptMeds = Array.isArray(rawMeds)
      ? rawMeds.filter((m: any) => m && ((m.name && m.name.trim().length > 0) || Number(m.amount) > 0 || m.type || m.timing))
      : [];
    const medsBreakdown = validReceiptMeds.length > 0
      ? validReceiptMeds.map((m: any, i: number) => `• ${m.name || (m.type === "Reserve" ? "Reserve Medicine" : "Medicine")} (${m.type || "Pills"}${m.timing ? ` - ${m.timing}` : ""}): ₹${Number(m.amount || 0).toFixed(2)}\n`).join("")
      : (Number(completedInvoice?.medicineFee ?? medicineFee) > 0
        ? `• Medicine Fee (${completedInvoice?.medicineDuration || medicineDuration || "1 Month"}): ₹${Number(completedInvoice?.medicineFee ?? medicineFee).toFixed(2)}\n`
        : "");

    const message = encodeURIComponent(
      `*SPIRITUAL HOMEOPATHY - PAYMENT RECEIPT*\n` +
      `--------------------------------\n` +
      `Receipt No: ${invoiceNum}\n` +
      `Patient Name: ${completedInvoice?.patientName || appointment?.patientName}\n` +
      `Phone: +91 ${phone}\n` +
      `Doctor: ${completedInvoice?.doctorName || appointment?.doctorName || "Dr. Prashant K Vaidya"}\n` +
      `Branch: ${targetBranch}\n` +
      `Schedule: ${dateStr}${timeStr}\n` +
      `Specialty: Homeopathy\n` +
      `--------------------------------\n` +
      `*TOTAL AMOUNT PAID: ₹${totalPaidNum}*\n` +
      `Payment Mode: VIA ${method}\n` +
      `Payment Status: ${Number(completedInvoice?.payLaterAmount) > 0 ? "PARTIAL PAID" : "PAID ✓"}\n` +
      (Number(completedInvoice?.payLaterAmount) > 0
        ? `*Remaining Need to Pay (Pay Later): ₹${Number(completedInvoice.payLaterAmount).toFixed(2)}*\n`
        : "") +
      `--------------------------------\n` +
      `*Fee Breakdown:*\n` +
      (Number(completedInvoice?.consultationFee ?? consultationFee) > 0
        ? `• Consultation Fee: ₹${Number(completedInvoice?.consultationFee ?? consultationFee).toFixed(2)}\n`
        : "") +
      medsBreakdown +
      (Number(completedInvoice?.dietPlanFee ?? dietFee) > 0
        ? `• Diet Plan: ₹${Number(completedInvoice?.dietPlanFee ?? dietFee).toFixed(2)}\n`
        : "") +
      (Number(completedInvoice?.otherCharges ?? 0) > 0
        ? `• Other Charges: ₹${Number(completedInvoice?.otherCharges).toFixed(2)}\n`
        : "") +
      (Number(completedInvoice?.previousDuePaid) > 0
        ? `• Previous Pending Balance Cleared: ₹${Number(completedInvoice.previousDuePaid).toFixed(2)}\n`
        : "") +
      (Number(completedInvoice?.discount ?? 0) > 0
        ? `• Discount Applied: -₹${Number(completedInvoice?.discount).toFixed(2)}\n`
        : "") +
      `--------------------------------\n` +
      `Branch Helpline: ${branchPhone} | spiritualhomeo.com\n` +
      `This is a computer-generated bill. No signature is required.`
    );

    Linking.openURL(`https://wa.me/91${phone}?text=${message}`).catch(() => {
      Alert.alert("Unable to open WhatsApp", "Please make sure WhatsApp is installed on your device.");
    });
  };

  const formatPaymentMethod = (m: string = "") => {
    const upper = (m || "").toUpperCase();
    if (upper.includes("UPI")) return "UPI";
    if (upper.includes("CASH")) return "CASH";
    if (upper.includes("CARD")) return "CARD";
    return upper || "UPI";
  };

  // --- PRINT / SHARE RECEIPT ---
  const handlePrintOrShare = async () => {
    if (Platform.OS === "web" && typeof window !== "undefined" && (window as any).print) {
      (window as any).print();
      return;
    }
    const rawPhone = completedInvoice?.phoneNumber || completedInvoice?.phone || appointment?.phoneNumber || appointment?.phone || "";
    const phone = rawPhone.replace(/\D/g, "").slice(-10);
    const invoiceNum = completedInvoice?.invoiceId || "INV-RECEIPT";
    const totalPaidNum = Number(
      completedInvoice?.totalPaid ?? completedInvoice?.totalAmountDue ?? totalAmountDue
    ).toFixed(2);
    const dateStr = completedInvoice?.appointmentDate || appointment?.appointmentDate || new Date().toISOString().slice(0, 10);
    const method = formatPaymentMethod(completedInvoice?.paymentMode || completedInvoice?.paymentMethod || selectedMethod || "Counter UPI");

    const targetBranch = completedInvoice?.branch || appointment?.branch || "KPHB Branch";
    const branchPhone = getBranchPhone(targetBranch);

    const rawMeds = completedInvoice?.medicines || completedInvoice?.medicinesList || appointment?.medicines || appointment?.medicinesList || medicines || [];
    const validReceiptMeds = Array.isArray(rawMeds)
      ? rawMeds.filter((m: any) => m && ((m.name && m.name.trim().length > 0) || Number(m.amount) > 0 || m.type || m.timing))
      : [];
    const medsSummary = validReceiptMeds.length > 0
      ? `Medicines:\n` + validReceiptMeds.map((m: any, i: number) => `  ${i + 1}. ${m.name || (m.type === "Reserve" ? "Reserve Medicine" : "Medicine")} (${m.type || "Pills"}${m.timing ? ` - ${m.timing}` : ""}) - ₹${Number(m.amount || 0).toFixed(2)}`).join("\n") + `\n`
      : "";

    const effectiveType = completedInvoice?.paymentType || (isPackageMode ? "package" : paymentType);
    let feeBreakdownText = "";
    if (isPackageMode || completedInvoice?.hasPackage || effectiveType === "package") {
      feeBreakdownText = `Package Treatment Installment: ₹${totalPaidNum}\n`;
    } else if (effectiveType === "consult_and_med") {
      const combinedAmt = Number(completedInvoice?.consultationFee ?? completedInvoice?.totalPaid ?? consultationFee ?? displayTotal).toFixed(2);
      feeBreakdownText = `Consultation & Medicine: ₹${combinedAmt}\n`;
      if (medsSummary) feeBreakdownText += medsSummary;
    } else if (effectiveType === "split") {
      if (Number(completedInvoice?.consultationFee ?? consultationFee) > 0) {
        feeBreakdownText += `Consultation Fee: ₹${Number(completedInvoice?.consultationFee ?? consultationFee).toFixed(2)}\n`;
      }
      if (Number(completedInvoice?.medicineFee ?? medicineFee) > 0) {
        feeBreakdownText += `Prescribed Medicines (${completedInvoice?.medicineDuration || medicineDuration || "1 Month"}): ₹${Number(completedInvoice?.medicineFee ?? medicineFee).toFixed(2)}\n`;
      }
      if (medsSummary) {
        feeBreakdownText += medsSummary;
      }
    } else {
      if (Number(completedInvoice?.consultationFee ?? consultationFee) > 0) {
        feeBreakdownText += `Consultation Fee: ₹${Number(completedInvoice?.consultationFee ?? consultationFee).toFixed(2)}\n`;
      }
      if (effectiveType !== "consultation") {
        if (medsSummary) feeBreakdownText += medsSummary;
      }
    }

    const summary =
      `SPIRITUAL HOMEOPATHY - PAYMENT RECEIPT\n` +
      `Receipt No: ${invoiceNum}\n` +
      `Patient: ${completedInvoice?.patientName || appointment?.patientName} (+91 ${phone})\n` +
      `Doctor: ${completedInvoice?.doctorName || appointment?.doctorName || "Dr. Prashant K Vaidya"}\n` +
      `Branch: ${targetBranch}\n` +
      `Date: ${dateStr}\n` +
      feeBreakdownText +
      `TOTAL PAID: ₹${totalPaidNum} (VIA ${method})\n` +
      `Status: ${Number(completedInvoice?.payLaterAmount) > 0 ? "PARTIAL PAID" : "PAID ✓"}\n` +
      (Number(completedInvoice?.payLaterAmount) > 0 ? `Remaining Need to Pay (Pay Later): ₹${Number(completedInvoice.payLaterAmount).toFixed(2)}\n` : "") +
      `Branch Helpline: ${branchPhone} | spiritualhomeo.com`;

    try {
      await Share.share({
        title: `Payment Receipt - ${completedInvoice?.patientName || appointment?.patientName}`,
        message: summary,
      });
    } catch {
      // Ignored
    }
  };

  const renderRazorpayUpiQrCard = (qrAmount: number, subtitleLabel?: string) => (
    <View style={{ marginTop: 14, backgroundColor: "#f0f9ff", borderWidth: 2, borderColor: "#38bdf8", borderRadius: 20, padding: 14, alignItems: "center" }}>
      {/* Header */}
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", width: "100%", marginBottom: 10 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <View style={{ width: 34, height: 34, borderRadius: 10, backgroundColor: "#0284c7", alignItems: "center", justifyContent: "center" }}>
            <Ionicons name="qr-code" size={18} color="#ffffff" />
          </View>
          <View>
            <Text style={{ fontSize: 13, fontWeight: "900", color: "#0f172a" }}>Razorpay UPI QR Code</Text>
            <Text style={{ fontSize: 10, fontWeight: "600", color: "#64748b" }}>Spiritual Homeopathy • Auto-Detect</Text>
          </View>
        </View>
        <View style={{ backgroundColor: "#e0f2fe", paddingHorizontal: 8, paddingVertical: 3, borderRadius: 8 }}>
          <Text style={{ fontSize: 10, fontWeight: "800", color: "#0369a1" }}>LIVE QR</Text>
        </View>
      </View>

      {/* Amount Due Pill */}
      <View style={{ backgroundColor: "#dcfce7", borderWidth: 1, borderColor: "#86efac", borderRadius: 12, paddingVertical: 6, paddingHorizontal: 16, marginBottom: 12, alignItems: "center", width: "100%" }}>
        <Text style={{ fontSize: 10, fontWeight: "800", color: "#166534", textTransform: "uppercase", letterSpacing: 0.5 }}>
          {subtitleLabel || (isPayLater ? "Amount to Pay Today (Partial)" : "Amount Due to Pay")}
        </Text>
        <Text style={{ fontSize: 24, fontWeight: "900", color: "#14532d" }}>₹{qrAmount.toLocaleString()}</Text>
        <Text style={{ fontSize: 9.5, fontWeight: "600", color: "#15803d" }}>VPA: sseomni9k9v0j291124pos@mairtel</Text>
      </View>

      {/* Dynamic QR Code Image (tap to open full screen) */}
      <TouchableOpacity
        activeOpacity={0.85}
        disabled={isGeneratingQr}
        onPress={() => {
          setQrFullscreenAmount(qrAmount);
          setIsQrFullscreenOpen(true);
        }}
        style={{ backgroundColor: "#ffffff", padding: 12, borderRadius: 18, borderWidth: 1.5, borderColor: "#cbd5e1", shadowColor: "#000", shadowOpacity: 0.06, shadowRadius: 6, elevation: 2, marginBottom: 8, width: 244, height: 244, alignItems: "center", justifyContent: "center" }}
      >
        {isGeneratingQr ? (
          <View style={{ alignItems: "center", gap: 8 }}>
            <ActivityIndicator size="large" color="#0284c7" />
            <Text style={{ fontSize: 11, fontWeight: "700", color: "#64748b" }}>Generating Razorpay QR...</Text>
          </View>
        ) : (
          <Image
            source={{
              uri:
                razorpayQrData?.qrImageUrl ||
                `https://api.qrserver.com/v1/create-qr-code/?size=260x260&margin=8&data=${encodeURIComponent(
                  razorpayQrData?.upiIntentUri ||
                  `upi://pay?pa=sseomni9k9v0j291124pos@mairtel&pn=SPIRITUAL%20HOMEO%20PRIVATE%20LIMITED&am=${qrAmount.toFixed(2)}&cu=INR&tn=${encodeURIComponent('Payment for ' + (appointment?.patientName || 'Patient'))}`
                )}`,
            }}
            style={{ width: 220, height: 220, borderRadius: 8 }}
            resizeMode="contain"
          />
        )}
      </TouchableOpacity>

      <TouchableOpacity
        onPress={() => {
          setQrFullscreenAmount(qrAmount);
          setIsQrFullscreenOpen(true);
        }}
        disabled={isGeneratingQr}
        style={{
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "center",
          gap: 6,
          backgroundColor: "#0284c7",
          paddingVertical: 7,
          paddingHorizontal: 14,
          borderRadius: 10,
          marginBottom: 10,
          opacity: isGeneratingQr ? 0.6 : 1,
        }}
      >
        <Ionicons name="expand-outline" size={14} color="#ffffff" />
        <Text style={{ color: "#ffffff", fontWeight: "800", fontSize: 11.5 }}>
          Open Full Screen QR
        </Text>
      </TouchableOpacity>

      {/* Status indicator */}
      {isUpiPaid ? (
        <View style={{ flexDirection: "row", alignItems: "center", gap: 6, marginBottom: 12, backgroundColor: "#dcfce7", borderWidth: 1, borderColor: "#86efac", paddingVertical: 6, paddingHorizontal: 14, borderRadius: 20 }}>
          <Ionicons name="checkmark-circle" size={16} color="#16a34a" />
          <Text style={{ fontSize: 11.5, fontWeight: "800", color: "#15803d" }}>
            Payment Received! {upiPaymentId ? `(${upiPaymentId}) ` : ""}Completing...
          </Text>
        </View>
      ) : (
        <View style={{ flexDirection: "row", alignItems: "center", gap: 6, marginBottom: 12, backgroundColor: "#e0f2fe", paddingVertical: 6, paddingHorizontal: 12, borderRadius: 20 }}>
          <ActivityIndicator size="small" color="#0284c7" />
          <Text style={{ fontSize: 11, fontWeight: "700", color: "#0369a1" }}>
            Waiting for patient scan • Auto-detecting...
          </Text>
        </View>
      )}

      {/* Action Buttons */}
      {!isUpiPaid && (
        <View style={{ width: "100%", gap: 8 }}>
          <View style={{ flexDirection: "row", gap: 8, width: "100%" }}>
            <TouchableOpacity
              onPress={() => handleCheckUpiStatus(true)}
              disabled={isVerifyingUpi}
              style={{ flex: 1, backgroundColor: "#0f172a", borderRadius: 12, paddingVertical: 10, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, opacity: isVerifyingUpi ? 0.7 : 1 }}
            >
              {isVerifyingUpi ? (
                <ActivityIndicator size="small" color="#ffffff" />
              ) : (
                <Ionicons name="refresh" size={15} color="#ffffff" />
              )}
              <Text style={{ color: "#ffffff", fontWeight: "800", fontSize: 12 }}>
                {isVerifyingUpi ? "Checking..." : "Verify Status"}
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              onPress={() => {
                const cleanPh = (appointment?.phoneNumber || appointment?.phone || "").replace(/\D/g, "").slice(-10);
                const upiUri = razorpayQrData?.shortUrl || razorpayQrData?.upiIntentUri || `upi://pay?pa=sseomni9k9v0j291124pos@mairtel&pn=SPIRITUAL%20HOMEO%20PRIVATE%20LIMITED&am=${qrAmount.toFixed(2)}&cu=INR&tn=${encodeURIComponent('Payment for ' + (appointment?.patientName || 'Patient'))}`;
                const msg = encodeURIComponent(`Hello ${appointment?.patientName || 'Patient'},\nPlease pay ₹${qrAmount} for your consultation at Spiritual Homeopathy using this UPI link:\n${upiUri}`);
                Linking.openURL(`https://wa.me/91${cleanPh}?text=${msg}`).catch(() => {
                  Alert.alert("Unable to open WhatsApp", "Please make sure WhatsApp is installed.");
                });
              }}
              style={{ flex: 1, backgroundColor: "#16a34a", borderRadius: 12, paddingVertical: 10, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6 }}
            >
              <Ionicons name="logo-whatsapp" size={15} color="#ffffff" />
              <Text style={{ color: "#ffffff", fontWeight: "800", fontSize: 12 }}>WhatsApp Link</Text>
            </TouchableOpacity>
          </View>

          <TouchableOpacity
            onPress={async () => {
              if (!appointment?.id || isGeneratingQr || isVerifyingUpi) return;
              try {
                setIsGeneratingQr(true);
                const res = await apiFetch<any>("/reception/razorpay/create-qr", {
                  method: "POST",
                  body: JSON.stringify({
                    appointmentId: appointment.id,
                    amount: qrAmount,
                    patientName: appointment?.patientName || "Patient",
                    phone: appointment?.phoneNumber || appointment?.phone || "",
                    forceNew: true,
                  }),
                });
                if (res?.success) {
                  setRazorpayQrData({
                    qrId: res.qrId,
                    paymentLinkId: res.paymentLinkId,
                    qrImageUrl: res.qrImageUrl,
                    upiIntentUri: res.upiIntentUri,
                    shortUrl: res.shortUrl,
                    amount: res.amount,
                  });
                }
              } catch {
                Alert.alert("Error", "Could not generate a new QR code. Please try again.");
              } finally {
                setIsGeneratingQr(false);
              }
            }}
            disabled={isGeneratingQr || isVerifyingUpi}
            style={{
              width: "100%",
              backgroundColor: "#fff1f2",
              borderWidth: 1,
              borderColor: "#fecdd3",
              borderRadius: 12,
              paddingVertical: 9,
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "center",
              gap: 6,
              opacity: isGeneratingQr || isVerifyingUpi ? 0.6 : 1,
            }}
          >
            <Ionicons name="close-circle-outline" size={15} color="#be123c" />
            <Text style={{ color: "#be123c", fontWeight: "800", fontSize: 12 }}>
              Cancel Current QR & Generate New QR
            </Text>
          </TouchableOpacity>
        </View>
      )}
    </View>
  );

  if (!visible || !appointment) {
    return null;
  }

  const rawPhone = completedInvoice?.phoneNumber || completedInvoice?.phone || appointment?.phoneNumber || appointment?.phone || "";
  const displayTotal = Number(
    completedInvoice?.totalPaid ?? completedInvoice?.totalAmountDue ?? totalAmountDue
  ).toFixed(2);
  const displayPaymentMode = formatPaymentMethod(
    completedInvoice?.paymentMode ||
    completedInvoice?.paymentMethod ||
    selectedMethod ||
    "Counter UPI"
  );
  const issuedDateObj = completedInvoice?.paidAt ? new Date(completedInvoice.paidAt) : new Date();
  const formattedIssuedDate = `${issuedDateObj.toLocaleDateString("en-GB")}, ${issuedDateObj.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", second: "2-digit", hour12: true })}`;

  return (
    <Modal visible={visible} animationType="slide" transparent={false} onRequestClose={onClose}>
      <SafeAreaView style={{ flex: 1, backgroundColor: "#ffffff" }} edges={["top", "bottom", "left", "right"]}>
        <KeyboardAvoidingView
          behavior={Platform.OS === "ios" ? "padding" : undefined}
          style={{ flex: 1 }}
        >
          <View style={styles.container}>
            {currentView === "transaction_success" ? (
              <View style={{ flex: 1, justifyContent: "center", alignItems: "center", padding: 24, backgroundColor: "#ffffff" }}>
                <View style={{ width: 84, height: 84, borderRadius: 42, backgroundColor: "#dcfce7", borderWidth: 3, borderColor: "#86efac", alignItems: "center", justifyContent: "center", marginBottom: 16 }}>
                  <Ionicons name="checkmark-circle" size={56} color="#16a34a" />
                </View>
                <Text style={{ fontSize: 22, fontWeight: "900", color: "#064e3b", textAlign: "center" }}>
                  Transaction Complete!
                </Text>
                <Text style={{ fontSize: 13, fontWeight: "600", color: "#15803d", textAlign: "center", marginTop: 4, marginBottom: 20 }}>
                  Payment acknowledged by Razorpay &amp; Appointment Completed
                </Text>

                <View style={{ width: "100%", backgroundColor: "#f0fdf4", borderRadius: 16, borderWidth: 1, borderColor: "#bbf7d0", padding: 16, gap: 10, marginBottom: 24 }}>
                  <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
                    <Text style={{ fontSize: 12.5, fontWeight: "600", color: "#64748b" }}>Amount Paid</Text>
                    <Text style={{ fontSize: 18, fontWeight: "900", color: "#065f46" }}>
                      ₹{Number(completedInvoice?.totalPaid ?? effectivePaidToday).toLocaleString()}
                    </Text>
                  </View>
                  <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
                    <Text style={{ fontSize: 12.5, fontWeight: "600", color: "#64748b" }}>Patient</Text>
                    <Text style={{ fontSize: 13, fontWeight: "800", color: "#0f172a" }}>
                      {completedInvoice?.patientName || appointment.patientName}
                    </Text>
                  </View>
                  {!!(upiPaymentId || completedInvoice?.razorpayPaymentId) && (
                    <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
                      <Text style={{ fontSize: 12, fontWeight: "600", color: "#64748b" }}>Razorpay ID</Text>
                      <Text style={{ fontSize: 11.5, fontWeight: "700", color: "#334155" }}>
                        {upiPaymentId || completedInvoice?.razorpayPaymentId}
                      </Text>
                    </View>
                  )}
                  <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingTop: 8, borderTopWidth: 1, borderTopColor: "#dcfce7" }}>
                    <Text style={{ fontSize: 12.5, fontWeight: "600", color: "#64748b" }}>Appointment Status</Text>
                    <View style={{ backgroundColor: "#16a34a", paddingHorizontal: 10, paddingVertical: 3, borderRadius: 999 }}>
                      <Text style={{ fontSize: 10.5, fontWeight: "900", color: "#ffffff" }}>COMPLETED ✓</Text>
                    </View>
                  </View>
                </View>

                <TouchableOpacity
                  style={{ width: "100%", backgroundColor: "#16a34a", paddingVertical: 14, borderRadius: 12, alignItems: "center", marginBottom: 10 }}
                  onPress={() => setCurrentView("invoice_receipt")}
                  activeOpacity={0.85}
                >
                  <Text style={{ color: "#ffffff", fontSize: 14, fontWeight: "900" }}>View Invoice Receipt →</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={{ width: "100%", backgroundColor: "#f1f5f9", paddingVertical: 12, borderRadius: 12, alignItems: "center" }}
                  onPress={onClose}
                  activeOpacity={0.8}
                >
                  <Text style={{ color: "#334155", fontSize: 13, fontWeight: "800" }}>Done &amp; Close</Text>
                </TouchableOpacity>
              </View>
            ) : currentView === "invoice_receipt" ? (
              <View style={{ flex: 1 }}>
                {/* TOP ACTION TOOLBAR */}
                <View style={styles.receiptTopBar}>
                  <TouchableOpacity style={styles.headerBackBtn} onPress={onClose} activeOpacity={0.7}>
                    <Ionicons name="arrow-back" size={20} color="#0f172a" />
                  </TouchableOpacity>

                  <View style={{ flex: 1, marginLeft: 8 }}>
                    <Text style={styles.receiptTopBarTitle}>Receipt &amp; Tax Invoice</Text>
                    <Text style={styles.receiptTopBarSub}>{completedInvoice?.patientName || appointment.patientName} • {completedInvoice?.branch || appointment.branch || "KPHB"}</Text>
                  </View>

                  <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                    <TouchableOpacity
                      style={styles.whatsAppTopBtn}
                      onPress={handleShareWhatsApp}
                      activeOpacity={0.7}
                    >
                      <Ionicons name="logo-whatsapp" size={13} color="#15803d" />
                      <Text style={styles.whatsAppTopBtnText}>WhatsApp</Text>
                    </TouchableOpacity>

                    <TouchableOpacity
                      style={styles.shareTopBtn}
                      onPress={handlePrintOrShare}
                      activeOpacity={0.7}
                    >
                      <Ionicons name="share-social-outline" size={13} color="#ffffff" />
                      <Text style={styles.shareTopBtnText}>Share</Text>
                    </TouchableOpacity>
                  </View>
                </View>

                {/* SCROLLABLE RECEIPT PAPER */}
                <ScrollView style={styles.scrollArea} contentContainerStyle={styles.receiptScrollContent}>
                  <View style={styles.receiptCard}>
                    {/* 1. Header: Logo Left, Website/Email Right */}
                    <View style={styles.receiptHeaderRow}>
                      <Image
                        source={require("../../../assets/SH logo.png")}
                        style={styles.receiptLogo}
                        resizeMode="contain"
                      />

                      <View style={styles.receiptContactCol}>
                        <Text style={styles.receiptWebText}>spiritualhomeoclinic.com</Text>
                        <Text style={styles.receiptEmailText}>support@spiritualhomeo.com</Text>
                      </View>
                    </View>

                    {/* 2. Lime Green Accent Bar */}
                    <View style={styles.receiptGreenBar} />

                    {/* 3. Title & Receipt Badge */}
                    <View style={styles.receiptTitleRow}>
                      <Text style={styles.receiptTitleText}>PAYMENT RECEIPT</Text>
                      <View style={styles.receiptBadgePill}>
                        <Text style={styles.receiptBadgeText}>RECEIPT</Text>
                      </View>
                    </View>

                    {/* 4. Patient Details Grid */}
                    <View style={styles.receiptSectionBox}>
                      <Text style={styles.receiptSectionHeader}>
                        {completedInvoice?.isMultiPay ? "FAMILY GROUP DETAILS" : "PATIENT DETAILS"}
                      </Text>

                      {completedInvoice?.isMultiPay && completedInvoice?.familyMembers?.length > 0 ? (
                        <View style={{ backgroundColor: "#f8fafc", padding: 10, borderRadius: 10, borderWidth: 1, borderColor: "#e2e8f0", gap: 8 }}>
                          <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
                            <Text style={{ fontSize: 10, fontWeight: "900", color: "#0f172a" }}>
                              {completedInvoice.familyMembers.length} Patients Paid Together
                            </Text>
                            <Text style={{ fontSize: 10, fontWeight: "700", color: "#64748b" }}>
                              Contact: +91 {cleanPhone}
                            </Text>
                          </View>
                          <View style={{ gap: 6 }}>
                            {completedInvoice.familyMembers.map((fm: any, idx: number) => (
                              <View key={idx} style={{ backgroundColor: "#ffffff", padding: 8, borderRadius: 8, borderWidth: 1, borderColor: "#e2e8f0" }}>
                                <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
                                  <Text style={{ fontSize: 12, fontWeight: "900", color: "#0f172a" }}>{fm.patientName}</Text>
                                  <Text style={{ fontSize: 10, fontWeight: "800", color: "#059669" }}>₹{Number(fm.totalPaid || 0).toLocaleString()}</Text>
                                </View>
                                <Text style={{ fontSize: 10, color: "#64748b", marginTop: 2 }}>
                                  Reg: {fm.registrationId || "SPH-GEN"} • {/^dr\.?\s+/i.test((fm.doctorName || "").trim()) ? fm.doctorName.trim() : `Dr. ${(fm.doctorName || "Consultant").trim()}`}
                                </Text>
                              </View>
                            ))}
                          </View>
                        </View>
                      ) : (
                        <View style={styles.receiptGridRow}>
                          {/* Left Column */}
                          <View style={styles.receiptGridCol}>
                            <View style={styles.receiptFieldGroup}>
                              <Text style={styles.receiptFieldLabel}>PATIENT NAME</Text>
                              <Text style={styles.receiptFieldValueBold}>{completedInvoice?.patientName || appointment.patientName}</Text>
                              {!!(completedInvoice?.registrationId || appointment.registrationId) && (
                                <Text style={{ fontSize: 11, fontWeight: "700", color: "#0284c7", marginTop: 2 }}>
                                  Reg ID: {completedInvoice?.registrationId || appointment.registrationId}
                                </Text>
                              )}
                            </View>
                            <View style={styles.receiptDividerLine} />

                            <View style={styles.receiptFieldGroup}>
                              <Text style={styles.receiptFieldLabel}>CONSULTANT DOCTOR</Text>
                              <Text style={styles.receiptFieldValueBold}>{completedInvoice?.doctorName || appointment.doctorName || "Dr. Prashant K Vaidya"}</Text>
                            </View>
                            <View style={styles.receiptDividerLine} />

                            <View style={styles.receiptFieldGroup}>
                              <Text style={styles.receiptFieldLabel}>APPOINTMENT SCHEDULE</Text>
                              <Text style={styles.receiptFieldValueBold}>
                                {completedInvoice?.appointmentDate || appointment.appointmentDate || new Date().toISOString().slice(0, 10)}
                                {completedInvoice?.timeSlot ? ` at ${completedInvoice.timeSlot}` : " at 02:30 PM"}
                              </Text>
                            </View>
                          </View>

                          {/* Right Column */}
                          <View style={styles.receiptGridCol}>
                            <View style={styles.receiptFieldGroup}>
                              <Text style={styles.receiptFieldLabel}>PHONE NUMBER</Text>
                              <Text style={styles.receiptFieldValueBold}>+91 {cleanPhone || "9248868597"}</Text>
                            </View>
                            <View style={styles.receiptDividerLine} />

                            <View style={styles.receiptFieldGroup}>
                              <Text style={styles.receiptFieldLabel}>CLINIC BRANCH</Text>
                              <Text style={styles.receiptFieldValueBold}>{completedInvoice?.branch || appointment.branch || "KPHB Branch"}</Text>
                            </View>
                            <View style={styles.receiptDividerLine} />

                            <View style={styles.receiptFieldGroup}>
                              <Text style={styles.receiptFieldLabel}>SPECIALTY</Text>
                              <Text style={styles.receiptFieldValueBold}>Homeopathy</Text>
                            </View>
                          </View>
                        </View>
                      )}
                    </View>

                    {/* 5. Payment Information Dashed Box */}
                    <View style={styles.receiptSectionBox}>
                      <Text style={styles.receiptSectionHeader}>PAYMENT INFORMATION</Text>

                      {Number(completedInvoice?.payLaterAmount) > 0 ? (
                        <View style={styles.receiptPayLaterOrangeCard}>
                          <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
                            <View>
                              <Text style={styles.receiptPayLaterLabel}>AMOUNT PAID TODAY</Text>
                              <Text style={styles.receiptPayLaterPaidAmount}>₹{displayTotal}</Text>
                              <Text style={styles.receiptPayLaterVia}>Via {displayPaymentMode}</Text>
                            </View>
                            <View style={{ alignItems: "flex-end" }}>
                              <View style={styles.receiptPayLaterBadge}>
                                <Text style={styles.receiptPayLaterBadgeText}>PAY LATER ACTIVE</Text>
                              </View>
                              <Text style={styles.receiptPayLaterDueLabel}>REMAINING NEED TO PAY</Text>
                              <Text style={styles.receiptPayLaterDueAmount}>
                                ₹{Number(completedInvoice.payLaterAmount).toLocaleString()}
                              </Text>
                            </View>
                          </View>
                        </View>
                      ) : (
                        <View style={styles.receiptPaymentBox}>
                          <View>
                            <Text style={styles.receiptPaymentBoxLabel}>TOTAL AMOUNT PAID</Text>
                            <Text style={styles.receiptPaymentBoxAmount}>₹{displayTotal}</Text>
                          </View>

                          <View style={{ alignItems: "flex-end" }}>
                            <View style={styles.receiptPaidPill}>
                              <Text style={styles.receiptPaidPillText}>PAID ✓</Text>
                            </View>
                            <Text style={styles.receiptViaText}>VIA {displayPaymentMode}</Text>
                          </View>
                        </View>
                      )}
                    </View>

                    {/* 6. Fee Breakdown Table */}
                    <View style={styles.receiptSectionBox}>
                      <Text style={styles.receiptSectionHeader}>FEE BREAKDOWN</Text>

                      <View style={styles.breakdownTable}>
                        <View style={styles.breakdownHeadRow}>
                          <Text style={styles.breakdownHeadDesc}>DESCRIPTION</Text>
                          <Text style={styles.breakdownHeadAmount}>AMOUNT (₹)</Text>
                        </View>

                        {/* Family Multi-Pay Breakdown */}
                        {completedInvoice?.isMultiPay && completedInvoice?.familyMembers?.length > 0 ? (
                          <>
                            {completedInvoice.familyMembers.map((fm: any, idx: number) => {
                              const medList = fm.medicinesList || [];
                              return (
                                <View key={idx} style={{ borderTopWidth: idx > 0 ? 1 : 0, borderTopColor: "#e2e8f0", paddingTop: 6, marginTop: 6 }}>
                                  <View style={[styles.breakdownRow, { backgroundColor: "#f1f5f9", paddingHorizontal: 6, paddingVertical: 4, borderRadius: 4 }]}>
                                    <Text style={[styles.breakdownRowDesc, { fontWeight: "900", color: "#0f172a" }]}>
                                      👤 {fm.patientName} ({fm.registrationId || "SPH-GEN"})
                                    </Text>
                                    <Text style={[styles.breakdownRowAmount, { color: "#0f172a", fontWeight: "900" }]}>
                                      ₹{Number(fm.totalPaid || 0).toFixed(2)}
                                    </Text>
                                  </View>

                                  {Number(fm.consultationFee) > 0 && (
                                    <View style={[styles.breakdownRow, { paddingLeft: 8 }]}>
                                      <Text style={styles.breakdownRowDesc}>• Consultation Fee</Text>
                                      <Text style={styles.breakdownRowAmount}>₹{Number(fm.consultationFee).toFixed(2)}</Text>
                                    </View>
                                  )}

                                  {medList.length > 0 ? (
                                    medList.map((m: any, mIdx: number) => (
                                      <View key={mIdx} style={[styles.breakdownRow, { paddingLeft: 8 }]}>
                                        <View style={{ flex: 1 }}>
                                          <Text style={styles.breakdownRowDesc}>• {m.name || "Homeo Remedy"}</Text>
                                          {m.timing ? <Text style={{ fontSize: 9, color: "#64748b" }}>{m.timing}</Text> : null}
                                        </View>
                                        <Text style={styles.breakdownRowAmount}>₹{Number(m.amount || 0).toFixed(2)}</Text>
                                      </View>
                                    ))
                                  ) : Number(fm.medicineFee) > 0 ? (
                                    <View style={[styles.breakdownRow, { paddingLeft: 8 }]}>
                                      <Text style={styles.breakdownRowDesc}>• Prescribed Medicines ({fm.medicineDuration || "1 Month"})</Text>
                                      <Text style={styles.breakdownRowAmount}>₹{Number(fm.medicineFee).toFixed(2)}</Text>
                                    </View>
                                  ) : null}

                                  {Number(fm.otherCharges) > 0 && (
                                    <View style={[styles.breakdownRow, { paddingLeft: 8 }]}>
                                      <Text style={styles.breakdownRowDesc}>• Other Charges</Text>
                                      <Text style={styles.breakdownRowAmount}>₹{Number(fm.otherCharges).toFixed(2)}</Text>
                                    </View>
                                  )}

                                  {Number(fm.discount) > 0 && (
                                    <View style={[styles.breakdownRow, { paddingLeft: 8 }]}>
                                      <Text style={[styles.breakdownRowDesc, { color: "#dc2626" }]}>• Member Discount</Text>
                                      <Text style={[styles.breakdownRowAmount, { color: "#dc2626" }]}>-₹{Number(fm.discount).toFixed(2)}</Text>
                                    </View>
                                  )}
                                </View>
                              );
                            })}
                          </>
                        ) : (
                          <>
                            {/* Package Installment */}
                            {(isPackageMode || completedInvoice?.hasPackage || completedInvoice?.paymentType === "package") && (
                              <View style={styles.breakdownRow}>
                                <View style={{ flex: 1 }}>
                                  <Text style={styles.breakdownRowDesc}>Package Treatment Installment</Text>
                                  <Text style={{ fontSize: 9.5, color: "#64748b" }}>{pkgName || "Care Package"}</Text>
                                </View>
                                <Text style={[styles.breakdownRowAmount, { color: "#0284c7" }]}>
                                  ₹{Number(displayTotal).toFixed(2)}
                                </Text>
                              </View>
                            )}

                            {/* Regular Billing Breakdown */}
                            {!(isPackageMode || completedInvoice?.hasPackage || completedInvoice?.paymentType === "package") && (() => {
                              const effectiveType = completedInvoice?.paymentType || paymentType;

                              // 1. COMBINED: Consultation & Medicine (with medicine list below if entered)
                              if (effectiveType === "consult_and_med") {
                                const combinedAmount = Number(completedInvoice?.consultationFee ?? displayTotal);
                                const invoiceMeds = completedInvoice?.medicines || completedInvoice?.medicinesList || appointment?.medicines || appointment?.medicinesList || [];
                                const validMeds = Array.isArray(invoiceMeds)
                                  ? invoiceMeds.filter((m: any) => m && ((m.name && m.name.trim().length > 0) || m.type || m.timing))
                                  : [];
                                return (
                                  <>
                                    <View style={styles.breakdownRow}>
                                      <View style={{ flex: 1 }}>
                                        <Text style={styles.breakdownRowDesc}>Consultation &amp; Medicine</Text>
                                        <Text style={{ fontSize: 9.5, color: "#64748b" }}>
                                          Combined Consultation &amp; Prescribed Medicines ({completedInvoice?.medicineDuration || medicineDuration || "1 Month"})
                                        </Text>
                                      </View>
                                      <Text style={styles.breakdownRowAmount}>
                                        ₹{combinedAmount.toFixed(2)}
                                      </Text>
                                    </View>
                                    {validMeds.map((m: any, idx: number) => (
                                      <View key={`cm-med-${idx}`} style={[styles.breakdownRow, { paddingLeft: 10 }]}>
                                        <View style={{ flex: 1, paddingRight: 8 }}>
                                          <Text style={[styles.breakdownRowDesc, { fontSize: 11 }]}>
                                            • {m.name || (m.type?.toLowerCase() === "reserve" ? "Reserve Medicine" : "Prescribed Medicine")} {m.type ? `(${m.type})` : ""}
                                          </Text>
                                          {m.timing ? <Text style={{ fontSize: 9, color: "#64748b", marginTop: 1 }}>Timing: {m.timing}</Text> : null}
                                        </View>
                                        <Text style={[styles.breakdownRowAmount, { fontSize: 10.5, color: "#64748b" }]}>Included</Text>
                                      </View>
                                    ))}
                                  </>
                                );
                              }

                              // 2. PRESCRIBED MEDICINES: Show Medicine Fee and medicines list below
                              if (effectiveType === "split") {
                                const invoiceMeds = completedInvoice?.medicines || completedInvoice?.medicinesList || appointment?.medicines || appointment?.medicinesList || [];
                                const validMeds = Array.isArray(invoiceMeds)
                                  ? invoiceMeds.filter((m: any) => m && ((m.name && m.name.trim().length > 0) || Number(m.amount) > 0 || m.type || m.timing))
                                  : [];

                                return (
                                  <>
                                    {Number(completedInvoice?.consultationFee ?? consultationFee) > 0 && (
                                      <View style={styles.breakdownRow}>
                                        <Text style={styles.breakdownRowDesc}>Consultation Fee</Text>
                                        <Text style={styles.breakdownRowAmount}>
                                          ₹{Number(completedInvoice?.consultationFee ?? consultationFee).toFixed(2)}
                                        </Text>
                                      </View>
                                    )}
                                    {Number(completedInvoice?.medicineFee ?? medicineFee) > 0 && (
                                      <View style={styles.breakdownRow}>
                                        <Text style={styles.breakdownRowDesc}>
                                          Prescribed Medicines ({completedInvoice?.medicineDuration || medicineDuration || "1 Month"})
                                        </Text>
                                        <Text style={styles.breakdownRowAmount}>
                                          ₹{Number(completedInvoice?.medicineFee ?? medicineFee).toFixed(2)}
                                        </Text>
                                      </View>
                                    )}
                                    {validMeds.map((m: any, idx: number) => (
                                      <View key={idx} style={[styles.breakdownRow, { paddingLeft: 10 }]}>
                                        <View style={{ flex: 1, paddingRight: 8 }}>
                                          <Text style={[styles.breakdownRowDesc, { fontSize: 11 }]}>
                                            • {m.name || (m.type?.toLowerCase() === "reserve" ? "Reserve Medicine" : "Prescribed Medicine")} {m.type ? `(${m.type})` : ""}
                                          </Text>
                                          {m.timing ? <Text style={{ fontSize: 9, color: "#64748b", marginTop: 1 }}>Timing: {m.timing}</Text> : null}
                                        </View>
                                        <Text style={styles.breakdownRowAmount}>
                                          {Number(m.amount || 0) > 0 ? `₹${Number(m.amount).toFixed(2)}` : "Included"}
                                        </Text>
                                      </View>
                                    ))}
                                  </>
                                );
                              }

                              // 3. CONSULTATION ONLY (or default)
                              return (
                                <>
                                  {Number(completedInvoice?.consultationFee ?? consultationFee) > 0 && (
                                    <View style={styles.breakdownRow}>
                                      <Text style={styles.breakdownRowDesc}>Consultation Fee</Text>
                                      <Text style={styles.breakdownRowAmount}>
                                        ₹{Number(completedInvoice?.consultationFee ?? consultationFee).toFixed(2)}
                                      </Text>
                                    </View>
                                  )}
                                  {effectiveType !== "consultation" && Number(completedInvoice?.medicineFee ?? medicineFee) > 0 && (
                                    <View style={styles.breakdownRow}>
                                      <Text style={styles.breakdownRowDesc}>
                                        Medicine Fee ({completedInvoice?.medicineDuration || medicineDuration || "1 Month"})
                                      </Text>
                                      <Text style={styles.breakdownRowAmount}>
                                        ₹{Number(completedInvoice?.medicineFee ?? medicineFee).toFixed(2)}
                                      </Text>
                                    </View>
                                  )}
                                </>
                              );
                            })()}

                            {/* Diet Plan */}
                            {Number(completedInvoice?.dietPlanFee ?? dietFee) > 0 && (
                              <View style={styles.breakdownRow}>
                                <Text style={styles.breakdownRowDesc}>Diet &amp; Nutrition Plan</Text>
                                <Text style={styles.breakdownRowAmount}>
                                  ₹{Number(completedInvoice?.dietPlanFee ?? dietFee).toFixed(2)}
                                </Text>
                              </View>
                            )}

                            {/* Other Charges */}
                            {Number(completedInvoice?.otherCharges ?? 0) > 0 && (
                              <View style={styles.breakdownRow}>
                                <Text style={styles.breakdownRowDesc}>Other Clinic Charges</Text>
                                <Text style={styles.breakdownRowAmount}>
                                  ₹{Number(completedInvoice?.otherCharges).toFixed(2)}
                                </Text>
                              </View>
                            )}

                            {/* Previous Pending Balance (Cleared) - Separate Line */}
                            {Number(completedInvoice?.previousDuePaid) > 0 && (
                              <View style={[styles.breakdownRow, { backgroundColor: "#fff7ed" }]}>
                                <View style={{ flex: 1 }}>
                                  <Text style={[styles.breakdownRowDesc, { color: "#c2410c", fontWeight: "700" }]}>
                                    Previous Pending Balance (Cleared)
                                  </Text>
                                  <Text style={{ fontSize: 9.5, color: "#ea580c" }}>Billed &amp; settled in this visit</Text>
                                </View>
                                <Text style={[styles.breakdownRowAmount, { color: "#c2410c", fontWeight: "700" }]}>
                                  + ₹{Number(completedInvoice?.previousDuePaid).toFixed(2)}
                                </Text>
                              </View>
                            )}

                            {/* Discount */}
                            {Number(completedInvoice?.discount ?? 0) > 0 && (
                              <View style={styles.breakdownRow}>
                                <Text style={[styles.breakdownRowDesc, { color: "#dc2626" }]}>
                                  Discount ({completedInvoice?.discountReason || "Special Waiver"})
                                </Text>
                                <Text style={[styles.breakdownRowAmount, { color: "#dc2626" }]}>
                                  - ₹{Number(completedInvoice?.discount).toFixed(2)}
                                </Text>
                              </View>
                            )}
                          </>
                        )}

                        {/* TOTAL PAID / PAY LATER BREAKDOWN */}
                        {Number(completedInvoice?.payLaterAmount) > 0 ? (
                          <>
                            <View style={[styles.breakdownTotalRow, { backgroundColor: "#fff7ed", borderColor: "#fed7aa" }]}>
                              <Text style={[styles.breakdownTotalDesc, { color: "#9a3412" }]}>TOTAL BILL AMOUNT</Text>
                              <Text style={[styles.breakdownTotalAmount, { color: "#9a3412" }]}>
                                ₹{(Number(displayTotal) + Number(completedInvoice.payLaterAmount)).toFixed(2)}
                              </Text>
                            </View>
                            <View style={styles.breakdownTotalRow}>
                              <Text style={styles.breakdownTotalDesc}>AMOUNT PAID TODAY ({displayPaymentMode})</Text>
                              <Text style={[styles.breakdownTotalAmount, { color: "#16a34a" }]}>₹{displayTotal}</Text>
                            </View>
                            <View style={[styles.breakdownTotalRow, { backgroundColor: "#ea580c", marginTop: 4, borderRadius: 6 }]}>
                              <Text style={[styles.breakdownTotalDesc, { color: "#ffffff", fontWeight: "900" }]}>
                                REMAINING NEED TO PAY (PAY LATER)
                              </Text>
                              <Text style={[styles.breakdownTotalAmount, { color: "#ffffff", fontWeight: "900" }]}>
                                ₹{Number(completedInvoice.payLaterAmount).toFixed(2)}
                              </Text>
                            </View>
                          </>
                        ) : (
                          <View style={styles.breakdownTotalRow}>
                            <Text style={styles.breakdownTotalDesc}>TOTAL PAID ({displayPaymentMode})</Text>
                            <Text style={styles.breakdownTotalAmount}>₹{displayTotal}</Text>
                          </View>
                        )}
                      </View>
                    </View>

                    {/* 7. Metadata & Disclaimer */}
                    <View style={styles.receiptMetaCol}>
                      <Text style={styles.receiptMetaText}>
                        Payment ID: <Text style={{ fontFamily: Platform.OS === "ios" ? "Courier" : "monospace", color: "#334155" }}>{completedInvoice?.invoiceId || "WALKIN_COUNTER_UPI"}</Text>
                      </Text>
                      <Text style={styles.receiptMetaText}>Issued At: {formattedIssuedDate}</Text>
                      <Text style={styles.receiptDisclaimer}>This is a computer generated bill. No signature is required.</Text>
                    </View>

                    {/* 8. Bottom Green Footer Bar */}
                    <View style={styles.receiptFooterGreen}>
                      <View style={styles.receiptFooterItem}>
                        <Ionicons name="call" size={10} color="#ffffff" />
                        <Text style={styles.receiptFooterItemText}>
                          {getBranchPhone(completedInvoice?.branch || appointment?.branch || "KPHB Branch")}
                        </Text>
                      </View>
                      <View style={styles.receiptFooterItem}>
                        <Ionicons name="mail" size={10} color="#ffffff" />
                        <Text style={styles.receiptFooterItemText}>support@spiritualhomeo.com</Text>
                      </View>
                      <View style={styles.receiptFooterItem}>
                        <Ionicons name="globe-outline" size={10} color="#ffffff" />
                        <Text style={styles.receiptFooterItemText}>spiritualhomeoclinic.com</Text>
                      </View>
                      <View style={styles.receiptFooterItem}>
                        <Ionicons name="location" size={10} color="#ffffff" />
                        <Text style={styles.receiptFooterItemText}>{(completedInvoice?.branch || appointment?.branch || "KPHB Branch").toUpperCase()}</Text>
                      </View>
                    </View>
                  </View>

                  {/* Return Button */}
                  <TouchableOpacity style={styles.receiptDoneBtn} onPress={onClose} activeOpacity={0.8}>
                    <Text style={styles.receiptDoneBtnText}>Close &amp; Return</Text>
                  </TouchableOpacity>
                  <View style={{ height: 25 }} />
                </ScrollView>
              </View>
            ) : (
              <View style={{ flex: 1 }}>
                {/* TOP HEADER (Matching Screenshot) */}
                <View style={styles.topHeader}>
                  <TouchableOpacity style={styles.headerBackBtn} onPress={onClose} activeOpacity={0.7}>
                    <Ionicons name="arrow-back" size={20} color="#0f172a" />
                  </TouchableOpacity>

                  <View style={styles.headerTitleCol}>
                    <Text style={styles.headerTitle}>Appointment Payment</Text>
                    <Text style={styles.headerSubtitle}>Review and complete payment</Text>
                  </View>

                  <TouchableOpacity style={styles.headerCloseBtn} onPress={onClose} activeOpacity={0.7}>
                    <Ionicons name="close" size={20} color="#64748b" />
                  </TouchableOpacity>
                </View>

                <ScrollView
                  style={styles.scrollArea}
                  contentContainerStyle={styles.scrollContent}
                  keyboardShouldPersistTaps="handled"
                  keyboardDismissMode="on-drag"
                >
                  {/* FAMILY MULTI-PAY DETECTION BANNER */}
                  {isMultiPayApplicable && (
                    <View style={styles.multiPayBanner}>
                      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 8 }}>
                        <View style={{ flexDirection: "row", alignItems: "center", gap: 8, flex: 1 }}>
                          <View style={styles.multiPayIconBox}>
                            <Ionicons name="people" size={18} color="#ffffff" />
                          </View>
                          <View style={{ flex: 1 }}>
                            <View style={{ flexDirection: "row", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                              <Text style={styles.multiPayTitle}>Family Group Detected</Text>
                              <View style={styles.multiPayBadge}>
                                <Text style={styles.multiPayBadgeText}>
                                  {samePhoneFamilyAppts.length} Appointments Today
                                </Text>
                              </View>
                            </View>
                            <Text style={styles.multiPaySubtitle}>
                              Same phone (+91 {cleanPhone}). Pay once for family.
                            </Text>
                          </View>
                        </View>

                        <TouchableOpacity
                          style={[styles.multiPayToggleBtn, isMultiPayEnabled && styles.multiPayToggleBtnActive]}
                          onPress={() => setIsMultiPayEnabled(!isMultiPayEnabled)}
                          activeOpacity={0.8}
                        >
                          <Ionicons
                            name={isMultiPayEnabled ? "checkmark-circle" : "sparkles"}
                            size={14}
                            color={isMultiPayEnabled ? "#ffffff" : "#0284c7"}
                          />
                          <Text
                            style={[
                              styles.multiPayToggleBtnText,
                              isMultiPayEnabled && styles.multiPayToggleBtnTextActive,
                            ]}
                          >
                            {isMultiPayEnabled ? "Multi-Pay Enabled" : "Enable Multi-Pay"}
                          </Text>
                        </TouchableOpacity>
                      </View>
                    </View>
                  )}

                  {isMultiPayEnabled ? (
                    <View style={{ gap: 12 }}>
                      {/* Family members list */}
                      {multiPayMembers.map((member) => {
                        const isSelected = member.selected;
                        return (
                          <View
                            key={member.appointmentId}
                            style={[
                              styles.multiPayMemberCard,
                              !isSelected && styles.multiPayMemberCardDimmed,
                            ]}
                          >
                            {/* Member Card Header */}
                            <View style={styles.multiPayMemberHeader}>
                              <TouchableOpacity
                                style={{ flexDirection: "row", alignItems: "center", gap: 8, flex: 1 }}
                                onPress={() => handleToggleMemberSelect(member.appointmentId)}
                                activeOpacity={0.7}
                              >
                                <Ionicons
                                  name={isSelected ? "checkbox" : "square-outline"}
                                  size={20}
                                  color={isSelected ? "#0284c7" : "#94a3b8"}
                                />
                                <View style={{ flex: 1 }}>
                                  <View style={{ flexDirection: "row", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                                    <Text style={styles.multiPayMemberName}>{member.patientName}</Text>
                                    <Text style={styles.multiPayMemberReg}>{member.registrationId}</Text>
                                    {member.token ? (
                                      <Text style={styles.multiPayMemberToken}>{member.token}</Text>
                                    ) : null}
                                  </View>
                                  <Text style={styles.multiPayMemberDoctor}>
                                    {/^dr\.?\s+/i.test((member.doctorName || "").trim()) ? member.doctorName.trim() : `Dr. ${(member.doctorName || "Consultant").trim()}`}
                                  </Text>
                                </View>
                              </TouchableOpacity>

                              <View style={{ alignItems: "flex-end", gap: 4 }}>
                                <Text style={styles.multiPayMemberSubtotal}>₹{Number(member.subtotal || 0).toLocaleString()}</Text>
                                <TouchableOpacity
                                  onPress={() => handleToggleMemberExpand(member.appointmentId)}
                                  style={styles.multiPayExpandBtn}
                                  activeOpacity={0.7}
                                >
                                  <Ionicons
                                    name={member.isExpanded ? "chevron-up" : "chevron-down"}
                                    size={16}
                                    color="#64748b"
                                  />
                                </TouchableOpacity>
                              </View>
                            </View>

                            {/* Member Expanded Content */}
                            {member.isExpanded && isSelected && (
                              <View style={styles.multiPayMemberBody}>
                                {/* Target Amount & Payment Type Tabs (Consultation | Consultation & Med | Split) */}
                                <View style={styles.multiPayMemberTargetBox}>
                                  <View style={{ flex: 1 }}>
                                    <Text style={styles.multiPayMemberTargetTitle}>Target Amount ({member.patientName})</Text>
                                    <Text style={styles.multiPayMemberTargetSub}>Split consultation &amp; medicine within target</Text>
                                  </View>
                                  <View style={styles.multiPayMemberTargetInputWrap}>
                                    <Text style={{ fontSize: 13, fontWeight: "900", color: "#0284c7" }}>₹</Text>
                                    <TextInput
                                      style={styles.multiPayMemberTargetInput}
                                      keyboardType="numeric"
                                      value={member.targetAmount ? String(member.targetAmount) : ""}
                                      onChangeText={(txt) => handleMemberTargetAmountChange(member.appointmentId, Number(txt) || 0)}
                                      placeholder="0"
                                    />
                                  </View>
                                </View>

                                {/* 3 Tabs */}
                                <View style={styles.multiPayTypeTabRow}>
                                  {[
                                    { id: "consultation", label: "Consultation" },
                                    { id: "consult_and_med", label: "Consult & Med" },
                                    { id: "split", label: "Split" },
                                  ].map((t) => {
                                    const isSel = member.paymentType === t.id;
                                    return (
                                      <TouchableOpacity
                                        key={t.id}
                                        style={[styles.multiPayTypeTab, isSel && styles.multiPayTypeTabActive]}
                                        onPress={() => handleMemberPaymentTypeChange(member.appointmentId, t.id as any)}
                                        activeOpacity={0.7}
                                      >
                                        <Text style={[styles.multiPayTypeTabText, isSel && styles.multiPayTypeTabTextActive]}>
                                          {t.label}
                                        </Text>
                                      </TouchableOpacity>
                                    );
                                  })}
                                </View>

                                {/* Consultation Fee (or Combined Consultation & Medicine Fee) */}
                                <View style={styles.multiPaySectionBox}>
                                  <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                                    <TouchableOpacity
                                      style={{ flexDirection: "row", alignItems: "center", gap: 6, flex: 1 }}
                                      disabled={member.paymentType === "consultation" || member.paymentType === "consult_and_med"}
                                      onPress={() =>
                                        handleUpdateMemberField(member.appointmentId, "includeConsultFee", !member.includeConsultFee)
                                      }
                                      activeOpacity={0.7}
                                    >
                                      <Ionicons
                                        name={member.includeConsultFee ? "checkbox" : "square-outline"}
                                        size={18}
                                        color={member.includeConsultFee ? "#0284c7" : "#94a3b8"}
                                      />
                                      <View style={{ flex: 1 }}>
                                        <Text style={styles.multiPaySectionTitle}>
                                          {member.paymentType === "consult_and_med" ? "Consultation & Medicine Fee" : "Consultation Fee"}
                                        </Text>
                                        <Text style={{ fontSize: 9.5, color: "#64748b" }}>
                                          {member.paymentType === "consult_and_med"
                                            ? "Combined fee (Locked to Target)"
                                            : "Doctor Consultation Fee"}
                                        </Text>
                                      </View>
                                    </TouchableOpacity>

                                    {member.includeConsultFee && (
                                      <TextInput
                                        style={[
                                          styles.multiPayFeeInput,
                                          (member.paymentType === "consultation" || member.paymentType === "consult_and_med") && {
                                            backgroundColor: "#f1f5f9",
                                            color: "#64748b",
                                          },
                                        ]}
                                        editable={member.paymentType === "split"}
                                        keyboardType="numeric"
                                        value={String(
                                          member.consultationFee > 0
                                            ? member.consultationFee
                                            : member.paymentType === "consultation" || member.paymentType === "consult_and_med"
                                              ? member.targetAmount || 0
                                              : 0
                                        )}
                                        onChangeText={(txt) =>
                                          handleUpdateMemberField(member.appointmentId, "consultationFee", Math.max(0, Number(txt) || 0))
                                        }
                                        placeholder="₹0"
                                      />
                                    )}
                                  </View>

                                  {member.paymentType === "consult_and_med" && member.includeConsultFee && (
                                    <View style={{ marginTop: 8, paddingTop: 8, borderTopWidth: 1, borderTopColor: "#e2e8f0", gap: 8 }}>
                                      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexDirection: "row" }}>
                                        {["1 Month", "2 Months", "3 Months", "4 Months", "6 Months"].map((dur) => (
                                          <TouchableOpacity
                                            key={dur}
                                            style={[
                                              styles.multiPayDurationChip,
                                              member.medicineDuration === dur && styles.multiPayDurationChipActive,
                                            ]}
                                            onPress={() => handleUpdateMemberField(member.appointmentId, "medicineDuration", member.medicineDuration === dur ? "" : dur)}
                                            activeOpacity={0.7}
                                          >
                                            <Text
                                              style={[
                                                styles.multiPayDurationText,
                                                member.medicineDuration === dur && styles.multiPayDurationTextActive,
                                              ]}
                                            >
                                              {dur}
                                            </Text>
                                          </TouchableOpacity>
                                        ))}
                                        <TouchableOpacity
                                          style={[
                                            styles.multiPayDurationChip,
                                            /^\d{2}-\d{2}-\d{4}$/.test(member.medicineDuration || "") && styles.multiPayDurationChipActive,
                                          ]}
                                          onPress={() => setCustomMedDateTarget({ type: "member", appointmentId: member.appointmentId })}
                                          activeOpacity={0.7}
                                        >
                                          <Text
                                            style={[
                                              styles.multiPayDurationText,
                                              /^\d{2}-\d{2}-\d{4}$/.test(member.medicineDuration || "") && styles.multiPayDurationTextActive,
                                            ]}
                                          >
                                            {/^\d{2}-\d{2}-\d{4}$/.test(member.medicineDuration || "")
                                              ? `Custom: ${member.medicineDuration}`
                                              : "Custom Date"}
                                          </Text>
                                        </TouchableOpacity>
                                      </ScrollView>

                                      {!member.showDetailedMedicines ? (
                                        <TouchableOpacity
                                          style={styles.multiPayAddMedBtn}
                                          onPress={() => {
                                            handleUpdateMemberField(member.appointmentId, "showDetailedMedicines", true);
                                            if (member.medicineItems.length === 0) {
                                              handleAddMedicineToMember(member.appointmentId);
                                            }
                                          }}
                                          activeOpacity={0.7}
                                        >
                                          <Ionicons name="add-circle-outline" size={14} color="#0284c7" />
                                          <Text style={styles.multiPayAddMedBtnText}>+ Add Medicine Items</Text>
                                        </TouchableOpacity>
                                      ) : (
                                        <View style={{ gap: 6 }}>
                                          {member.medicineItems.map((med) => (
                                            <View key={med.id} style={styles.multiPayMedRow}>
                                              <TextInput
                                                style={styles.multiPayMedNameInput}
                                                placeholder="Remedy name"
                                                value={med.name}
                                                onChangeText={(txt) =>
                                                  handleUpdateMedicineInMember(member.appointmentId, med.id, "name", txt)
                                                }
                                              />
                                              <TextInput
                                                style={styles.multiPayMedAmtInput}
                                                keyboardType="numeric"
                                                placeholder="₹"
                                                value={String(med.amount || "")}
                                                onChangeText={(txt) =>
                                                  handleUpdateMedicineInMember(
                                                    member.appointmentId,
                                                    med.id,
                                                    "amount",
                                                    Math.max(0, Number(txt) || 0)
                                                  )
                                                }
                                              />
                                              {member.medicineItems.length > 1 && (
                                                <TouchableOpacity
                                                  onPress={() => handleRemoveMedicineFromMember(member.appointmentId, med.id)}
                                                  style={{ padding: 4 }}
                                                  activeOpacity={0.7}
                                                >
                                                  <Ionicons name="trash-outline" size={16} color="#ef4444" />
                                                </TouchableOpacity>
                                              )}
                                            </View>
                                          ))}
                                          <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
                                            <TouchableOpacity
                                              onPress={() => handleUpdateMemberField(member.appointmentId, "showDetailedMedicines", false)}
                                              activeOpacity={0.7}
                                            >
                                              <Text style={{ fontSize: 10.5, color: "#64748b", fontWeight: "700" }}>
                                                Hide Medicine Details
                                              </Text>
                                            </TouchableOpacity>
                                            <TouchableOpacity
                                              style={styles.multiPayAddMedBtn}
                                              onPress={() => handleAddMedicineToMember(member.appointmentId)}
                                              activeOpacity={0.7}
                                            >
                                              <Ionicons name="add-circle-outline" size={14} color="#0284c7" />
                                              <Text style={styles.multiPayAddMedBtnText}>+ Add Item</Text>
                                            </TouchableOpacity>
                                          </View>
                                        </View>
                                      )}
                                    </View>
                                  )}
                                </View>

                                {/* Separate Medical Request (ONLY IN SPLIT MODE - SAME AS NORMAL CHECKOUT) */}
                                {member.paymentType === "split" && (
                                  <View style={styles.multiPaySectionBox}>
                                    <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
                                      <TouchableOpacity
                                        style={{ flexDirection: "row", alignItems: "center", gap: 6 }}
                                        onPress={() =>
                                          handleUpdateMemberField(member.appointmentId, "includeMedicineFee", !member.includeMedicineFee)
                                        }
                                        activeOpacity={0.7}
                                      >
                                        <Ionicons
                                          name={member.includeMedicineFee ? "checkbox" : "square-outline"}
                                          size={18}
                                          color={member.includeMedicineFee ? "#0284c7" : "#94a3b8"}
                                        />
                                        <Text style={styles.multiPaySectionTitle}>Medical Request (Medicines)</Text>
                                      </TouchableOpacity>

                                      <Text style={{ fontSize: 11, fontWeight: "800", color: "#059669" }}>
                                        ₹{Number(member.medicineFee || 0).toLocaleString()}
                                      </Text>
                                    </View>

                                    {member.includeMedicineFee && (
                                      <View style={{ marginTop: 8, gap: 8 }}>
                                        {/* Duration Pills */}
                                        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexDirection: "row" }}>
                                          {["1 Month", "2 Months", "3 Months", "4 Months", "6 Months"].map((dur) => (
                                            <TouchableOpacity
                                              key={dur}
                                              style={[
                                                styles.multiPayDurationChip,
                                                member.medicineDuration === dur && styles.multiPayDurationChipActive,
                                              ]}
                                              onPress={() => handleUpdateMemberField(member.appointmentId, "medicineDuration", member.medicineDuration === dur ? "" : dur)}
                                              activeOpacity={0.7}
                                            >
                                              <Text
                                                style={[
                                                  styles.multiPayDurationText,
                                                  member.medicineDuration === dur && styles.multiPayDurationTextActive,
                                                ]}
                                              >
                                                {dur}
                                              </Text>
                                            </TouchableOpacity>
                                          ))}
                                          <TouchableOpacity
                                            style={[
                                              styles.multiPayDurationChip,
                                              /^\d{2}-\d{2}-\d{4}$/.test(member.medicineDuration || "") && styles.multiPayDurationChipActive,
                                            ]}
                                            onPress={() => setCustomMedDateTarget({ type: "member", appointmentId: member.appointmentId })}
                                            activeOpacity={0.7}
                                          >
                                            <Text
                                              style={[
                                                styles.multiPayDurationText,
                                                /^\d{2}-\d{2}-\d{4}$/.test(member.medicineDuration || "") && styles.multiPayDurationTextActive,
                                              ]}
                                            >
                                              {/^\d{2}-\d{2}-\d{4}$/.test(member.medicineDuration || "")
                                                ? `Custom: ${member.medicineDuration}`
                                                : "Custom Date"}
                                            </Text>
                                          </TouchableOpacity>
                                        </ScrollView>

                                        {/* Medicine Items List */}
                                        {member.medicineItems.map((med) => (
                                          <View key={med.id} style={styles.multiPayMedRow}>
                                            <TextInput
                                              style={styles.multiPayMedNameInput}
                                              placeholder="Remedy name"
                                              value={med.name}
                                              onChangeText={(txt) =>
                                                handleUpdateMedicineInMember(member.appointmentId, med.id, "name", txt)
                                              }
                                            />
                                            <TextInput
                                              style={styles.multiPayMedAmtInput}
                                              keyboardType="numeric"
                                              placeholder="₹"
                                              value={String(med.amount || "")}
                                              onChangeText={(txt) =>
                                                handleUpdateMedicineInMember(
                                                  member.appointmentId,
                                                  med.id,
                                                  "amount",
                                                  Math.max(0, Number(txt) || 0)
                                                )
                                              }
                                            />
                                            <TouchableOpacity
                                              onPress={() => handleRemoveMedicineFromMember(member.appointmentId, med.id)}
                                              style={{ padding: 4 }}
                                              activeOpacity={0.7}
                                            >
                                              <Ionicons name="trash-outline" size={16} color="#ef4444" />
                                            </TouchableOpacity>
                                          </View>
                                        ))}

                                        {/* Add Medicine Button */}
                                        <TouchableOpacity
                                          style={styles.multiPayAddMedBtn}
                                          onPress={() => handleAddMedicineToMember(member.appointmentId)}
                                          activeOpacity={0.7}
                                        >
                                          <Ionicons name="add-circle-outline" size={14} color="#0284c7" />
                                          <Text style={styles.multiPayAddMedBtnText}>+ Add Remedy to Medical Request</Text>
                                        </TouchableOpacity>
                                      </View>
                                    )}
                                  </View>
                                )}

                                {/* Individual Request Discount (Per Member) */}
                                <View style={styles.multiPaySectionBox}>
                                  <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 6 }}>
                                    <Text style={styles.multiPaySectionTitle}>Request Discount ({member.patientName})</Text>
                                    {member.discountRequestStatus === "SENT" && (
                                      <Text style={{ fontSize: 10, fontWeight: "800", color: "#059669" }}>✓ Sent to Admin/HR</Text>
                                    )}
                                  </View>
                                  <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                                    <TextInput
                                      style={[styles.multiPayMedAmtInput, { width: 65 }]}
                                      keyboardType="numeric"
                                      placeholder="₹ Amt"
                                      value={member.discountAmountRequest ? String(member.discountAmountRequest) : ""}
                                      onChangeText={(txt) =>
                                        handleUpdateMemberField(
                                          member.appointmentId,
                                          "discountAmountRequest",
                                          Math.max(0, Number(txt) || 0)
                                        )
                                      }
                                    />
                                    <TextInput
                                      style={styles.multiPayMedNameInput}
                                      placeholder="Reason / notes..."
                                      value={member.discountRequestNotes || ""}
                                      onChangeText={(txt) =>
                                        handleUpdateMemberField(member.appointmentId, "discountRequestNotes", txt)
                                      }
                                    />
                                    <TouchableOpacity
                                      style={{
                                        backgroundColor: "#0284c7",
                                        paddingHorizontal: 10,
                                        paddingVertical: 7,
                                        borderRadius: 7,
                                      }}
                                      disabled={member.discountRequestStatus === "SUBMITTING"}
                                      onPress={() => handleRequestMemberDiscount(member.appointmentId)}
                                      activeOpacity={0.8}
                                    >
                                      <Text style={{ color: "#ffffff", fontSize: 10.5, fontWeight: "800" }}>
                                        {member.discountRequestStatus === "SUBMITTING" ? "..." : "Request"}
                                      </Text>
                                    </TouchableOpacity>
                                  </View>
                                </View>

                                {/* Individual Pay Later (Per Member) */}
                                <View
                                  style={[
                                    styles.multiPaySectionBox,
                                    member.isPayLater && { backgroundColor: "#fffbeb", borderColor: "#fcd34d" },
                                  ]}
                                >
                                  <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
                                    <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                                      <Ionicons name="time-outline" size={15} color={member.isPayLater ? "#d97706" : "#64748b"} />
                                      <Text style={styles.multiPaySectionTitle}>Pay Later ({member.patientName})</Text>
                                    </View>
                                    <TouchableOpacity
                                      style={{
                                        backgroundColor: member.isPayLater ? "#d97706" : "#ffffff",
                                        borderWidth: 1,
                                        borderColor: "#fcd34d",
                                        paddingHorizontal: 10,
                                        paddingVertical: 4,
                                        borderRadius: 7,
                                      }}
                                      onPress={() => {
                                        const nextOn = !member.isPayLater;
                                        const billTotal = getMemberBillTotal(member);
                                        setMultiPayMembers((prev) =>
                                          prev.map((m) => {
                                            if (m.appointmentId !== member.appointmentId) return m;
                                            const defaultPaidNow = nextOn ? Math.round(billTotal * 0.75) : billTotal;
                                            const nextM = {
                                              ...m,
                                              isPayLater: nextOn,
                                              payLaterAmountPaid: defaultPaidNow,
                                            };
                                            return { ...nextM, subtotal: computeMemberSubtotal(nextM) };
                                          })
                                        );
                                      }}
                                      activeOpacity={0.8}
                                    >
                                      <Text style={{ fontSize: 10.5, fontWeight: "800", color: member.isPayLater ? "#ffffff" : "#92400e" }}>
                                        {member.isPayLater ? "✓ Pay Later On" : "+ Pay Later"}
                                      </Text>
                                    </TouchableOpacity>
                                  </View>

                                  {member.isPayLater && (
                                    <View style={{ marginTop: 8, gap: 6 }}>
                                      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                                        <Text style={{ fontSize: 10.5, fontWeight: "700", color: "#334155" }}>Paid Today (₹):</Text>
                                        <TextInput
                                          style={[styles.multiPayMedAmtInput, { width: 80 }]}
                                          keyboardType="numeric"
                                          value={String(member.payLaterAmountPaid ?? 0)}
                                          onChangeText={(txt) => {
                                            const billTotal = getMemberBillTotal(member);
                                            const val = Math.max(0, Math.min(billTotal, Number(txt) || 0));
                                            handleUpdateMemberField(member.appointmentId, "payLaterAmountPaid", val);
                                          }}
                                        />
                                        <Text style={{ fontSize: 10.5, fontWeight: "800", color: "#b45309" }}>
                                          Due: ₹{Math.max(0, getMemberBillTotal(member) - (Number(member.subtotal) || 0)).toLocaleString()}
                                        </Text>
                                      </View>
                                      <TextInput
                                        style={styles.multiPayMedNameInput}
                                        placeholder="Pay later notes (optional)..."
                                        value={member.payLaterNotes || ""}
                                        onChangeText={(txt) =>
                                          handleUpdateMemberField(member.appointmentId, "payLaterNotes", txt)
                                        }
                                      />
                                    </View>
                                  )}
                                </View>
                              </View>
                            )}
                          </View>
                        );
                      })}

                      {/* Payment Method Selector */}
                      <View style={styles.multiPayMethodSection}>
                        <Text style={styles.multiPayMethodSectionTitle}>SELECT PAYMENT METHOD</Text>
                        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
                          {(["Counter UPI", "Cash", "Card", "UPI / QR Code", "Split", "Free"] as PaymentMethod[]).map((m) => {
                            const isAct = selectedMethod === m;
                            const isFreeDisabled = m === "Free" && multiPayGrandTotal > 0;
                            return (
                              <TouchableOpacity
                                key={m}
                                disabled={isFreeDisabled}
                                style={[
                                  styles.multiPayMethodChip,
                                  isAct && styles.multiPayMethodChipActive,
                                  isFreeDisabled && { opacity: 0.45, backgroundColor: "#f1f5f9" },
                                ]}
                                onPress={() => {
                                  if (!isFreeDisabled) setSelectedMethod(m);
                                }}
                                activeOpacity={0.8}
                              >
                                <Text
                                  style={[
                                    styles.multiPayMethodChipText,
                                    isAct && styles.multiPayMethodChipTextActive,
                                    isFreeDisabled && { color: "#94a3b8" },
                                  ]}
                                >
                                  {m === "Free" ? "Free (₹0)" : m}
                                </Text>
                              </TouchableOpacity>
                            );
                          })}
                        </View>
                        {selectedMethod === "UPI / QR Code" && multiPayGrandTotal > 0 && renderRazorpayUpiQrCard(multiPayGrandTotal, "Family Group Total Due")}
                      </View>
                    </View>
                  ) : (
                    <>
                      {/* PREVIOUS PENDING BALANCE ALERT BOX */}
                      {previousPendingBalance > 0 && (
                        <View style={styles.prevDueAlertCard}>
                          <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 10 }}>
                            <Ionicons name="warning" size={22} color="#ea580c" style={{ marginTop: 2 }} />
                            <View style={{ flex: 1 }}>
                              <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 6 }}>
                                <Text style={styles.prevDueAlertTitle}>
                                  Previous Pending Balance: ₹{previousPendingBalance.toLocaleString()}
                                </Text>
                                <View style={styles.prevDueAlertBadge}>
                                  <Text style={styles.prevDueAlertBadgeText}>UNPAID DUE</Text>
                                </View>
                              </View>
                              <Text style={styles.prevDueAlertSub}>
                                This patient has an unpaid balance from a previous visit. Choose whether to add it to this bill or leave it for next visit.
                              </Text>

                              <View style={styles.prevDueOptionRow}>
                                <TouchableOpacity
                                  style={[styles.prevDueOptionBtn, includePreviousDue && styles.prevDueOptionBtnActive]}
                                  onPress={() => setIncludePreviousDue(true)}
                                  activeOpacity={0.7}
                                >
                                  <Ionicons
                                    name={includePreviousDue ? "checkbox" : "square-outline"}
                                    size={18}
                                    color={includePreviousDue ? "#ea580c" : "#64748b"}
                                  />
                                  <Text style={[styles.prevDueOptionText, includePreviousDue && styles.prevDueOptionTextActive]}>
                                    Add to Current Bill (+₹{previousPendingBalance})
                                  </Text>
                                </TouchableOpacity>

                                <TouchableOpacity
                                  style={[styles.prevDueOptionBtn, !includePreviousDue && styles.prevDueOptionBtnActive]}
                                  onPress={() => setIncludePreviousDue(false)}
                                  activeOpacity={0.7}
                                >
                                  <Ionicons
                                    name={!includePreviousDue ? "checkbox" : "square-outline"}
                                    size={18}
                                    color={!includePreviousDue ? "#ea580c" : "#64748b"}
                                  />
                                  <Text style={[styles.prevDueOptionText, !includePreviousDue && styles.prevDueOptionTextActive]}>
                                    Leave for Next Visit
                                  </Text>
                                </TouchableOpacity>
                              </View>
                            </View>
                          </View>
                        </View>
                      )}

                      {/* 1. TARGET AMOUNT BOX (Matching Screenshot 2) */}
                      <View style={[styles.targetCard, isPackageMode && { opacity: 0.7, backgroundColor: "#f8fafc" }]}>
                        <View style={{ flex: 1 }}>
                          <View style={{ flexDirection: "row", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                            <Text style={styles.targetCardTitle}>Target Amount (Consultation + Medicine):</Text>
                            {isPackageMode && (
                              <View style={{ backgroundColor: "#e0f2fe", paddingHorizontal: 6, paddingVertical: 1.5, borderRadius: 4 }}>
                                <Text style={{ fontSize: 9, fontWeight: "800", color: "#0284c7" }}>Covered Under Package</Text>
                              </View>
                            )}
                          </View>
                          <Text style={styles.targetCardSub}>
                            {isPackageMode
                              ? "Disabled: Covered by package installment. Tap 'Regular Visit' below to activate target amount."
                              : "Split & presets calculate strictly within this target"}
                          </Text>
                        </View>

                        <View style={[styles.targetInputWrapper, isPackageMode && { backgroundColor: "#f1f5f9", borderColor: "#cbd5e1" }]}>
                          <Text style={styles.rupeeSymbol}>₹</Text>
                          <TextInput
                            style={[styles.targetTextInput, isPackageMode && { color: "#94a3b8" }]}
                            editable={!isPackageMode}
                            keyboardType="numeric"
                            placeholder="0"
                            placeholderTextColor="#94a3b8"
                            value={isPackageMode ? "0" : targetAmount}
                            onChangeText={handleTargetAmountChange}
                          />
                        </View>
                      </View>

                      {/* 2. PAYMENT TYPE TABS (Package only available for active package members from Patient File) */}
                      <View style={styles.typeTabsRow}>
                        {(
                          (isPackageMember
                            ? [
                              { id: "consultation", label: "Consultation" },
                              { id: "consult_and_med", label: "Consultation & Medicine" },
                              { id: "split", label: "Prescribed Medicines" },
                              { id: "package", label: "Package" },
                            ]
                            : [
                              { id: "consultation", label: "Consultation" },
                              { id: "consult_and_med", label: "Consultation & Medicine" },
                              { id: "split", label: "Prescribed Medicines" },
                            ]
                          ) as Array<{ id: "consultation" | "consult_and_med" | "split" | "package"; label: string }>
                        ).map((t) => {
                          const isSelected = paymentType === t.id;
                          return (
                            <TouchableOpacity
                              key={t.id}
                              style={[styles.typeTab, isSelected && styles.typeTabActive]}
                              onPress={() => handlePaymentTypeChange(t.id)}
                              activeOpacity={0.7}
                            >
                              <Text style={[styles.typeTabText, isSelected && styles.typeTabTextActive]}>
                                {t.label}
                              </Text>
                            </TouchableOpacity>
                          );
                        })}
                      </View>

                      {/* PACKAGE MEMBER BANNER & MODE TOGGLE */}
                      {isPackageMember && (
                        <View style={styles.packageBannerCard}>
                          <View style={styles.packageHeaderRow}>
                            <View style={styles.packageBadgeRow}>
                              <View style={styles.packageBadgePill}>
                                <Text style={styles.packageBadgeText}>PKG MEMBER</Text>
                              </View>
                              <Text style={styles.packageNameTitle} numberOfLines={1}>
                                {pkgName}
                              </Text>
                            </View>
                            <Text style={styles.packageValidityText}>
                              Valid till: {pkgEndDate}
                            </Text>
                          </View>

                          {/* Billing Mode Switch Pills */}
                          <View style={styles.packageModeToggleRow}>
                            <TouchableOpacity
                              style={[styles.packageModeBtn, billingMode === "package" && styles.packageModeBtnActive]}
                              onPress={() => handleSelectBillingMode("package")}
                              activeOpacity={0.7}
                            >
                              <Text style={[styles.packageModeBtnText, billingMode === "package" && styles.packageModeBtnTextActive]}>
                                ✓ Pay Package Installment
                              </Text>
                            </TouchableOpacity>

                            <TouchableOpacity
                              style={[styles.packageModeBtn, billingMode === "regular" && styles.packageModeBtnActive]}
                              onPress={() => handleSelectBillingMode("regular")}
                              activeOpacity={0.7}
                            >
                              <Text style={[styles.packageModeBtnText, billingMode === "regular" && styles.packageModeBtnTextActive]}>
                                ⚡ Regular Visit / Extra Medicine
                              </Text>
                            </TouchableOpacity>
                          </View>

                          {/* Mode Description & Inputs */}
                          {billingMode === "package" ? (
                            <>
                              {/* 3 Stats Boxes */}
                              <View style={styles.packageStatsRow}>
                                <View style={styles.packageStatBox}>
                                  <Text style={styles.packageStatLabel}>TOTAL PACKAGE</Text>
                                  <Text style={styles.packageStatValue}>₹{pkgTotal.toLocaleString()}</Text>
                                </View>
                                <View style={[styles.packageStatBox, { borderColor: "#bbf7d0", backgroundColor: "#f0fdf4" }]}>
                                  <Text style={[styles.packageStatLabel, { color: "#16a34a" }]}>PAID SO FAR</Text>
                                  <Text style={[styles.packageStatValue, { color: "#15803d" }]}>₹{pkgPaid.toLocaleString()}</Text>
                                </View>
                                <View style={[styles.packageStatBox, { borderColor: "#bae6fd", backgroundColor: "#f0f9ff" }]}>
                                  <Text style={[styles.packageStatLabel, { color: "#0284c7" }]}>REMAINING</Text>
                                  <Text style={[styles.packageStatValue, { color: "#0369a1" }]}>₹{pkgPending.toLocaleString()}</Text>
                                </View>
                              </View>

                              {/* Installment Amount Input */}
                              <View style={styles.packageInstallmentBox}>
                                <Text style={styles.packageInstallmentLabel}>
                                  Pay Package Installment For This Visit (₹) <Text style={{ color: "#ef4444" }}>*</Text>
                                </Text>
                                <View style={styles.packageAmountInputRow}>
                                  <Text style={styles.packageRupeeIcon}>₹</Text>
                                  <TextInput
                                    style={styles.packageAmountInput}
                                    keyboardType="numeric"
                                    placeholder="Enter installment amount..."
                                    placeholderTextColor="#94a3b8"
                                    value={packageInstallmentAmount}
                                    onChangeText={setPackageInstallmentAmount}
                                  />
                                </View>
                                <Text style={styles.packageInstallmentHint}>
                                  Doctor consultation & medicines are covered under package. Balance after this visit: ₹{Math.max(0, pkgPending - (parseFloat(packageInstallmentAmount) || 0)).toLocaleString()}
                                </Text>
                              </View>
                            </>
                          ) : (
                            <View style={styles.packagePausedInfoBox}>
                              <View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
                                <Ionicons name="information-circle" size={16} color="#0369a1" />
                                <Text style={styles.packagePausedTitle}>Package Installment Paused for this Visit</Text>
                              </View>
                              <Text style={styles.packagePausedSub}>
                                Patient package ({pkgName}) remains active. Target amount is now enabled above and regular consultation & medicine charges apply below.
                              </Text>
                            </View>
                          )}
                        </View>
                      )}

                      {!isPackageMode && (
                        <>
                          {/* 3. CONSULTATION FEE CARD (Hidden when Prescribed Medicines Only is selected) */}
                          {paymentType !== "split" && (
                            <View style={[styles.feeCard, includeConsult && styles.feeCardActive]}>
                              <View style={styles.feeCardHeaderRow}>
                                <TouchableOpacity
                                  style={styles.feeCardCheckboxTouch}
                                  onPress={() => !isTelecallerPrePaid && handleToggleConsult()}
                                  activeOpacity={isTelecallerPrePaid ? 1 : 0.7}
                                >
                                  <Ionicons
                                    name={(isTelecallerPrePaid || includeConsult) ? "checkmark-circle" : "ellipse-outline"}
                                    size={22}
                                    color={isTelecallerPrePaid ? "#16a34a" : (includeConsult ? "#0284c7" : "#cbd5e1")}
                                  />
                                  <View style={styles.feeCardTextCol}>
                                    <Text style={styles.feeCardTitle}>
                                      {isTelecallerPrePaid
                                        ? `Consultation Fee • Already Paid (₹${telecallerConsultAmt})`
                                        : paymentType === "consult_and_med"
                                          ? "Consultation & Medicine Fee"
                                          : "Consultation Fee"}
                                    </Text>
                                    <Text style={styles.feeCardSub}>
                                      {isTelecallerPrePaid
                                        ? "Consultation fee is already collected, no need to enter"
                                        : paymentType === "consult_and_med"
                                          ? "Combined Doctor Consultation & Prescribed Remedies Fee"
                                          : "Doctor Requested Consultation Fee"}
                                    </Text>
                                  </View>
                                </TouchableOpacity>

                                <View style={styles.amountInputBox}>
                                  <Text style={styles.inputRupee}>₹</Text>
                                  <TextInput
                                    style={[
                                      styles.amountInputText,
                                      (isTelecallerPrePaid || paymentType === "consultation" || paymentType === "consult_and_med") && { color: "#64748b" },
                                    ]}
                                    keyboardType="numeric"
                                    editable={false}
                                    placeholder="0"
                                    placeholderTextColor="#94a3b8"
                                    value={
                                      isTelecallerPrePaid
                                        ? String(telecallerConsultAmt)
                                        : consultationFee > 0
                                          ? String(consultationFee)
                                          : (paymentType === "consultation" || paymentType === "consult_and_med" ? (targetAmount || "0") : "")
                                    }
                                    onChangeText={(txt) => !isTelecallerPrePaid && handleConsultFeeChange(txt)}
                                  />
                                </View>
                              </View>

                              {/* MEDICINES EXPANSION INSIDE CONSULTATION & MEDICINE CARD */}
                              {paymentType === "consult_and_med" && includeConsult && (
                                <View style={styles.medicinesExpansionSection}>
                                  <View style={[styles.itemizedHeaderRow, { marginBottom: 6 }]}>
                                    <Text style={styles.itemizedHeaderTitle}>Prescribed Medicines</Text>
                                    <TouchableOpacity
                                      style={styles.addMedicineBtn}
                                      onPress={() => {
                                        setShowDetailedMedicines(true);
                                        handleAddMedicine();
                                      }}
                                      activeOpacity={0.7}
                                    >
                                      <Text style={styles.addMedicineBtnText}>+ Add Medicine</Text>
                                    </TouchableOpacity>
                                  </View>

                                  {/* Duration selector chips */}
                                  <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6, paddingVertical: 4 }}>
                                    {["1 Month", "2 Months", "3 Months", "4 Months", "6 Months"].map((dur) => (
                                      <TouchableOpacity
                                        key={dur}
                                        style={[styles.durationChip, medicineDuration === dur && styles.durationChipActive]}
                                        onPress={() => setMedicineDuration((prev) => (prev === dur ? "" : dur))}
                                        activeOpacity={0.7}
                                      >
                                        <Text style={[styles.durationChipText, medicineDuration === dur && styles.durationChipTextActive]}>
                                          {dur}
                                        </Text>
                                      </TouchableOpacity>
                                    ))}
                                    <TouchableOpacity
                                      style={[
                                        styles.durationChip,
                                        /^\d{2}-\d{2}-\d{4}$/.test(medicineDuration || "") && styles.durationChipActive,
                                      ]}
                                      onPress={() => setCustomMedDateTarget({ type: "single" })}
                                      activeOpacity={0.7}
                                    >
                                      <Text
                                        style={[
                                          styles.durationChipText,
                                          /^\d{2}-\d{2}-\d{4}$/.test(medicineDuration || "") && styles.durationChipTextActive,
                                        ]}
                                      >
                                        {/^\d{2}-\d{2}-\d{4}$/.test(medicineDuration || "")
                                          ? `Custom: ${medicineDuration}`
                                          : "Custom Date"}
                                      </Text>
                                    </TouchableOpacity>
                                  </ScrollView>

                                  {showDetailedMedicines ? (
                                    <View style={{ gap: 8, marginTop: 4 }}>
                                      {medicines.map((med, idx) => (
                                        <View key={med.id} style={styles.medicineItemCard}>
                                          <View style={styles.medRowTop}>
                                            <View style={styles.medIndexBadge}>
                                              <Text style={styles.medIndexBadgeText}>#{idx + 1}</Text>
                                            </View>
                                            <TextInput
                                              style={styles.medNameInput}
                                              placeholder="Enter Medicine Name (e.g. Arnica 30C)"
                                              placeholderTextColor="#94a3b8"
                                              value={med.name}
                                              onChangeText={(txt) => handleUpdateMedicine(med.id, { name: txt })}
                                            />
                                            <TouchableOpacity
                                              onPress={() => handleRemoveMedicine(med.id)}
                                              style={{ padding: 4 }}
                                            >
                                              <Ionicons name="trash-outline" size={16} color="#ef4444" />
                                            </TouchableOpacity>
                                          </View>

                                          <View style={styles.medRowBottom}>
                                            <TouchableOpacity
                                              style={styles.dropdownMiniBtn}
                                              onPress={() => setActiveTypeMedId(med.id)}
                                              activeOpacity={0.7}
                                            >
                                              <Text style={styles.dropdownMiniText} numberOfLines={1}>{med.type || "Type"}</Text>
                                              <Ionicons name="chevron-down" size={12} color="#64748b" />
                                            </TouchableOpacity>

                                            <TouchableOpacity
                                              style={styles.dropdownMiniBtn}
                                              onPress={() => setActiveTimingMedId(med.id)}
                                              activeOpacity={0.7}
                                            >
                                              <Text style={styles.dropdownMiniText} numberOfLines={1}>{med.timing || "Timing"}</Text>
                                              <Ionicons name="chevron-down" size={12} color="#64748b" />
                                            </TouchableOpacity>

                                            <View style={styles.medAmountBox}>
                                              <Text style={styles.inputRupee}>₹</Text>
                                              <TextInput
                                                style={styles.medAmountText}
                                                keyboardType="numeric"
                                                placeholder="0"
                                                placeholderTextColor="#94a3b8"
                                                value={med.amount !== undefined && med.amount !== 0 ? String(med.amount) : ""}
                                                onChangeText={(txt) => {
                                                  const num = parseFloat(txt) || 0;
                                                  const target = parseFloat(targetAmount) || 0;
                                                  const otherSum = medicines.filter((m) => m.id !== med.id).reduce((acc, m) => acc + (m.amount || 0), 0);
                                                  const maxAllowed = target > 0 ? Math.max(0, target - otherSum) : num;
                                                  const effectiveVal = target > 0 ? Math.min(num, maxAllowed) : num;
                                                  handleUpdateMedicine(med.id, { amount: effectiveVal });
                                                }}
                                              />
                                            </View>
                                          </View>
                                        </View>
                                      ))}

                                      <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginTop: 4 }}>
                                        <TouchableOpacity
                                          onPress={() => setShowDetailedMedicines(false)}
                                          style={{ alignSelf: "flex-start" }}
                                        >
                                          <Text style={{ fontSize: 10, color: "#64748b", fontWeight: "600" }}>
                                            Hide Medicine Details
                                          </Text>
                                        </TouchableOpacity>

                                        <View style={{
                                          backgroundColor: medicines.reduce((acc, m) => acc + (m.amount || 0), 0) === (parseFloat(targetAmount) || 0) ? "#ecfdf5" : "#fffbeb",
                                          paddingHorizontal: 8,
                                          paddingVertical: 3,
                                          borderRadius: 6,
                                          borderWidth: 1,
                                          borderColor: medicines.reduce((acc, m) => acc + (m.amount || 0), 0) === (parseFloat(targetAmount) || 0) ? "#a7f3d0" : "#fde68a"
                                        }}>
                                          <Text style={{
                                            fontSize: 10,
                                            fontWeight: "800",
                                            color: medicines.reduce((acc, m) => acc + (m.amount || 0), 0) === (parseFloat(targetAmount) || 0) ? "#047857" : "#b45309"
                                          }}>
                                            Total Remedies: ₹{medicines.reduce((acc, m) => acc + (m.amount || 0), 0)} / ₹{parseFloat(targetAmount) || 0}
                                          </Text>
                                        </View>
                                      </View>
                                    </View>
                                  ) : (
                                    <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginTop: 4 }}>
                                      <Text style={{ fontSize: 11, color: "#64748b" }}>
                                        {medicines.some((m) => m.name) ? `${medicines.filter((m) => m.name).length} medicines loaded` : "Standard prescription remedies"}
                                      </Text>
                                      <TouchableOpacity
                                        onPress={() => setShowDetailedMedicines(true)}
                                        style={{ paddingVertical: 2, paddingHorizontal: 6 }}
                                      >
                                        <Text style={{ fontSize: 11, fontWeight: "700", color: "#0284c7" }}>
                                          View Details ▾
                                        </Text>
                                      </TouchableOpacity>
                                    </View>
                                  )}
                                </View>
                              )}
                            </View>
                          )}

                          {/* 4. PRESCRIBED MEDICINES CARD (Shown for Split & Consultation modes) */}
                          {paymentType !== "consult_and_med" && (
                            <View
                              style={[
                                styles.feeCard,
                                includeMedicine && styles.feeCardActive,
                              ]}
                            >
                              <View style={styles.feeCardHeaderRow}>
                                <TouchableOpacity
                                  style={styles.feeCardCheckboxTouch}
                                  onPress={() => {
                                    if (paymentType !== "consultation") handleToggleMedicine();
                                  }}
                                  disabled={paymentType === "consultation"}
                                  activeOpacity={0.7}
                                >
                                  <Ionicons
                                    name={includeMedicine && paymentType !== "consultation" ? "checkmark-circle" : "ellipse-outline"}
                                    size={22}
                                    color={includeMedicine && paymentType !== "consultation" ? "#0284c7" : "#cbd5e1"}
                                  />
                                  <View style={styles.feeCardTextCol}>
                                    <Text style={[styles.feeCardTitle, paymentType === "consultation" && { color: "#94a3b8" }]}>Prescribed Medicines</Text>
                                    <Text style={styles.feeCardSub}>
                                      {paymentType === "consultation" ? "Disabled in Consultation Only mode" : "Prescribed Remedies / Pharmacy Fee"}
                                    </Text>
                                  </View>
                                </TouchableOpacity>

                                <View style={styles.amountInputBox}>
                                  <Text style={styles.inputRupee}>₹</Text>
                                  <TextInput
                                    style={styles.amountInputText}
                                    keyboardType="numeric"
                                    editable={includeMedicine && paymentType === "split"}
                                    value={String(medicineFee)}
                                    onChangeText={(val) => {
                                      const num = parseFloat(val) || 0;
                                      const target = parseFloat(targetAmount) || 0;
                                      if (paymentType === "split") {
                                        const clampedMed = Math.max(0, Math.min(num, target));
                                        setMedicineFee(clampedMed);
                                        const remainingConsult = Math.max(0, target - clampedMed);
                                        setConsultationFee(remainingConsult);
                                        if (medicines.length <= 1) {
                                          setMedicines([{ ...(medicines[0] || { id: `med-${Date.now()}`, name: "", type: "Pills", timing: "M - N - N" }), amount: clampedMed }]);
                                        }
                                        return;
                                      }
                                      const effectiveVal = target > 0 ? Math.min(num, target) : num;
                                      setMedicineFee(effectiveVal);
                                      if (medicines.length === 1) {
                                        setMedicines([{ ...medicines[0], amount: effectiveVal }]);
                                      }
                                    }}
                                  />
                                </View>
                              </View>

                              {/* PRESCRIBED MEDICINES ITEMS */}
                              {includeMedicine && (
                                <View style={styles.medicinesExpansionSection}>
                                  <View style={{ marginBottom: 8 }}>
                                    <Text style={{ fontSize: 11, fontWeight: "700", color: "#475569", marginBottom: 4 }}>
                                      Prescription Duration
                                    </Text>
                                    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6, paddingVertical: 2 }}>
                                      {["1 Month", "2 Months", "3 Months", "4 Months", "6 Months"].map((dur) => (
                                        <TouchableOpacity
                                          key={dur}
                                          style={[styles.durationChip, medicineDuration === dur && styles.durationChipActive]}
                                          onPress={() => setMedicineDuration((prev) => (prev === dur ? "" : dur))}
                                          activeOpacity={0.7}
                                        >
                                          <Text style={[styles.durationChipText, medicineDuration === dur && styles.durationChipTextActive]}>
                                            {dur}
                                          </Text>
                                        </TouchableOpacity>
                                      ))}
                                      <TouchableOpacity
                                        style={[
                                          styles.durationChip,
                                          /^\d{2}-\d{2}-\d{4}$/.test(medicineDuration || "") && styles.durationChipActive,
                                        ]}
                                        onPress={() => setCustomMedDateTarget({ type: "single" })}
                                        activeOpacity={0.7}
                                      >
                                        <Text
                                          style={[
                                            styles.durationChipText,
                                            /^\d{2}-\d{2}-\d{4}$/.test(medicineDuration || "") && styles.durationChipTextActive,
                                          ]}
                                        >
                                          {/^\d{2}-\d{2}-\d{4}$/.test(medicineDuration || "")
                                            ? `Custom: ${medicineDuration}`
                                            : "Custom Date"}
                                        </Text>
                                      </TouchableOpacity>
                                    </ScrollView>
                                    <CustomDateCalendarModal
                                      visible={Boolean(customMedDateTarget)}
                                      initialDate={
                                        customMedDateTarget?.type === "member"
                                          ? multiPayMembers.find((m) => m.appointmentId === customMedDateTarget.appointmentId)?.medicineDuration
                                          : medicineDuration
                                      }
                                      onClose={() => setCustomMedDateTarget(null)}
                                      onSelectDate={(dmy) => {
                                        if (customMedDateTarget?.type === "member") {
                                          handleUpdateMemberField(customMedDateTarget.appointmentId, "medicineDuration", dmy);
                                        } else {
                                          setMedicineDuration(dmy);
                                        }
                                      }}
                                    />
                                  </View>
                                  {showDetailedMedicines ? (
                                    <>
                                      <View style={styles.itemizedHeaderRow}>
                                        <Text style={styles.itemizedHeaderTitle}>Prescribed Medicine Items ({medicines.length})</Text>
                                        <TouchableOpacity style={styles.addMedicineBtn} onPress={handleAddMedicine} activeOpacity={0.7}>
                                          <Text style={styles.addMedicineBtnText}>+ Add Medicine</Text>
                                        </TouchableOpacity>
                                      </View>

                                      <View style={{ gap: 8, marginTop: 8 }}>
                                        {medicines.map((med, idx) => (
                                          <View key={med.id} style={styles.medicineItemCard}>
                                            <View style={styles.medRowTop}>
                                              <View style={styles.medIndexBadge}>
                                                <Text style={styles.medIndexBadgeText}>#{idx + 1}</Text>
                                              </View>
                                              <TextInput
                                                style={styles.medNameInput}
                                                placeholder="Enter Medicine Name (e.g. Arnica 30C)"
                                                placeholderTextColor="#94a3b8"
                                                value={med.name}
                                                onChangeText={(txt) => handleUpdateMedicine(med.id, { name: txt })}
                                              />
                                              <TouchableOpacity
                                                onPress={() => handleRemoveMedicine(med.id)}
                                                style={{ padding: 4 }}
                                              >
                                                <Ionicons name="trash-outline" size={16} color="#ef4444" />
                                              </TouchableOpacity>
                                            </View>

                                            <View style={styles.medRowBottom}>
                                              {/* Type Selector Pop-up Pill */}
                                              <TouchableOpacity
                                                style={styles.dropdownMiniBtn}
                                                onPress={() => setActiveTypeMedId(med.id)}
                                                activeOpacity={0.7}
                                              >
                                                <Text style={styles.dropdownMiniText} numberOfLines={1}>{med.type || "Type"}</Text>
                                                <Ionicons name="chevron-down" size={12} color="#64748b" />
                                              </TouchableOpacity>

                                              {/* Timing Selector Pop-up Pill */}
                                              <TouchableOpacity
                                                style={styles.dropdownMiniBtn}
                                                onPress={() => setActiveTimingMedId(med.id)}
                                                activeOpacity={0.7}
                                              >
                                                <Text style={styles.dropdownMiniText} numberOfLines={1}>{med.timing || "Timing"}</Text>
                                                <Ionicons name="chevron-down" size={12} color="#64748b" />
                                              </TouchableOpacity>

                                              {/* Amount */}
                                              <View style={styles.medAmountBox}>
                                                <Text style={styles.inputRupee}>₹</Text>
                                                <TextInput
                                                  style={styles.medAmountText}
                                                  keyboardType="numeric"
                                                  placeholder="0"
                                                  placeholderTextColor="#94a3b8"
                                                  value={med.amount !== undefined && med.amount !== 0 ? String(med.amount) : ""}
                                                  onChangeText={(txt) => {
                                                    const num = parseFloat(txt) || 0;
                                                    const target = parseFloat(targetAmount) || 0;
                                                    const maxAllowed = target > 0
                                                      ? (paymentType === "split" && includeConsult ? Math.max(0, target - consultationFee) : target)
                                                      : num;
                                                    const otherSum = medicines.filter((m) => m.id !== med.id).reduce((acc, m) => acc + (m.amount || 0), 0);
                                                    const effectiveVal = target > 0 ? Math.min(num, Math.max(0, maxAllowed - otherSum)) : num;
                                                    handleUpdateMedicine(med.id, { amount: effectiveVal });
                                                    const nextMeds = medicines.map((m) => (m.id === med.id ? { ...m, amount: effectiveVal } : m));
                                                    const nextSum = nextMeds.reduce((acc, m) => acc + (m.amount || 0), 0);
                                                    if (nextSum > 0) setMedicineFee(nextSum);
                                                  }}
                                                />
                                              </View>
                                            </View>
                                          </View>
                                        ))}
                                      </View>
                                    </>
                                  ) : (
                                    <View style={{ alignItems: "flex-end", marginTop: 4 }}>
                                      <TouchableOpacity
                                        style={styles.addMedicineBtn}
                                        onPress={() => {
                                          setShowDetailedMedicines(true);
                                          if (medicines.length === 0 || (medicines.length === 1 && !medicines[0].name)) {
                                            setMedicines([
                                              {
                                                id: `med-${Date.now()}`,
                                                name: "",
                                                type: "Pills",
                                                timing: "M - N - N",
                                                amount: medicineFee,
                                              },
                                            ]);
                                          }
                                        }}
                                        activeOpacity={0.7}
                                      >
                                        <Text style={styles.addMedicineBtnText}>+ Add Medicine Details</Text>
                                      </TouchableOpacity>
                                    </View>
                                  )}
                                </View>
                              )}
                            </View>
                          )}

                          {/* 5. DIET PLAN FEE CARD */}
                          <View
                            style={[
                              styles.feeCard,
                              (!canChargeDiet || isPackageMode) && { opacity: 0.5, backgroundColor: "#f8fafc" },
                              includeDiet && canChargeDiet && !isPackageMode && styles.feeCardActive,
                            ]}
                          >
                            <View style={styles.feeCardHeaderRow}>
                              <TouchableOpacity
                                style={styles.feeCardCheckboxTouch}
                                disabled={!canChargeDiet || isPackageMode}
                                onPress={() => {
                                  if (!canChargeDiet || isPackageMode) return;
                                  const next = !includeDiet;
                                  setIncludeDiet(next);
                                  if (next) {
                                    setDietFee(rawDietFee);
                                  }
                                }}
                                activeOpacity={0.7}
                              >
                                <Ionicons
                                  name={includeDiet && canChargeDiet && !isPackageMode ? "checkmark-circle" : "ellipse-outline"}
                                  size={22}
                                  color={includeDiet && canChargeDiet && !isPackageMode ? "#0284c7" : "#cbd5e1"}
                                />
                                <View style={styles.feeCardTextCol}>
                                  <Text style={styles.feeCardTitle}>Diet Plan Fee</Text>
                                  <Text style={styles.feeCardSub}>
                                    {canChargeDiet
                                      ? "Prescribed in Patient File"
                                      : "Disabled (Must prescribe in Patient File)"}
                                  </Text>
                                </View>
                              </TouchableOpacity>

                              <View style={styles.amountInputBox}>
                                <Text style={styles.inputRupee}>₹</Text>
                                <TextInput
                                  style={[
                                    styles.amountInputText,
                                    (!canChargeDiet || !includeDiet || isPackageMode) && {
                                      backgroundColor: "#f1f5f9",
                                      color: "#94a3b8",
                                    },
                                  ]}
                                  keyboardType="numeric"
                                  editable={false}
                                  value={canChargeDiet && includeDiet && !isPackageMode ? String(dietFee) : "0"}
                                />
                              </View>
                            </View>
                          </View>

                          {/* 6. MEDICINE DISCOUNT STATUS (Matching Screenshot 1 & 2) */}
                          <View style={styles.discountCard}>
                            <View style={styles.discountHeaderRow}>
                              <View>
                                <Text style={styles.discountTitle}>Medicine Discount Status</Text>
                                <Text style={styles.discountSub}>
                                  {discountStatus === "NONE" && "HR Approval Required • Locked until approved"}
                                  {discountStatus === "PENDING" && "⏳ Pending HR/Admin Approval"}
                                  {discountStatus === "APPROVED" && `✓ Approved by HR: -₹${discountApprovedAmount}`}
                                  {discountStatus === "REJECTED" && "✕ Discount Request Rejected by HR"}
                                </Text>
                              </View>
                            </View>

                            {discountStatus === "NONE" ? (
                              <TouchableOpacity
                                style={styles.requestDiscountBtn}
                                onPress={() => setIsDiscountModalOpen(true)}
                                activeOpacity={0.7}
                              >
                                <Text style={styles.requestDiscountBtnText}>Request Discount</Text>
                              </TouchableOpacity>
                            ) : discountStatus === "APPROVED" ? (
                              <View style={styles.discountAppliedTag}>
                                <Ionicons name="checkmark-circle" size={14} color="#16a34a" />
                                <Text style={styles.discountAppliedTagText}>₹{discountApprovedAmount} Discount Applied to Bill</Text>
                              </View>
                            ) : discountStatus === "PENDING" ? (
                              <View style={styles.discountPendingTag}>
                                <Ionicons name="time" size={14} color="#b45309" />
                                <Text style={styles.discountPendingTagText}>Locked until HR/Admin responds</Text>
                              </View>
                            ) : (
                              <TouchableOpacity
                                style={styles.requestDiscountBtn}
                                onPress={() => setIsDiscountModalOpen(true)}
                                activeOpacity={0.7}
                              >
                                <Text style={styles.requestDiscountBtnText}>Request Again</Text>
                              </TouchableOpacity>
                            )}
                          </View>
                        </>
                      )}

                      {/* 7. MANDATORY PRESCRIPTION CHECK & UPLOAD BANNER */}
                      {!hasPrescription ? (
                        <View style={styles.rxWarningBanner}>
                          <TouchableOpacity
                            onPress={() => {
                              onClose();
                              if (onOpenPatientFile) onOpenPatientFile();
                            }}
                            activeOpacity={0.8}
                          >
                            <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                              <Ionicons name="warning" size={16} color="#ffffff" />
                              <Text style={styles.rxWarningTitle}>UPLOAD PRESCRIPTION REQUIRED</Text>
                            </View>
                            <Text style={styles.rxWarningSub}>Tap here to open Patient File & upload →</Text>
                          </TouchableOpacity>

                          <View style={{ flexDirection: "row", gap: 8, marginTop: 8, alignSelf: "flex-end" }}>
                            <TouchableOpacity
                              style={styles.rxQuickUploadBtn}
                              onPress={() => handlePickImage(true)}
                              disabled={isUploadingRx}
                              activeOpacity={0.7}
                            >
                              <Ionicons name="camera" size={13} color="#78350f" />
                              <Text style={styles.rxQuickUploadBtnText}>
                                {isUploadingRx ? "Uploading..." : "Camera"}
                              </Text>
                            </TouchableOpacity>

                            <TouchableOpacity
                              style={styles.rxQuickUploadBtn}
                              onPress={() => handlePickImage(false)}
                              disabled={isUploadingRx}
                              activeOpacity={0.7}
                            >
                              <Ionicons name="image" size={13} color="#78350f" />
                              <Text style={styles.rxQuickUploadBtnText}>Gallery</Text>
                            </TouchableOpacity>
                          </View>
                        </View>
                      ) : (
                        <View style={styles.rxAttachedCard}>
                          <View style={styles.rxAttachedHeader}>
                            <View style={{ flexDirection: "row", alignItems: "center", gap: 6, flex: 1 }}>
                              <Ionicons name="checkmark-circle" size={16} color="#059669" />
                              <Text style={styles.rxSuccessText}>
                                Prescription Attached ({rxImages.length} image{rxImages.length > 1 ? "s" : ""})
                              </Text>
                            </View>

                            <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                              <TouchableOpacity
                                style={styles.rxSmallActionBtn}
                                onPress={() => handlePickImage(true)}
                                disabled={isUploadingRx}
                                activeOpacity={0.7}
                              >
                                <Ionicons name="camera" size={12} color="#065f46" />
                                <Text style={styles.rxSmallActionBtnText}>
                                  {isUploadingRx ? "..." : "+ Camera"}
                                </Text>
                              </TouchableOpacity>

                              <TouchableOpacity
                                style={styles.rxSmallActionBtn}
                                onPress={() => handlePickImage(false)}
                                disabled={isUploadingRx}
                                activeOpacity={0.7}
                              >
                                <Ionicons name="image" size={12} color="#065f46" />
                                <Text style={styles.rxSmallActionBtnText}>
                                  {isUploadingRx ? "..." : "+ Gallery"}
                                </Text>
                              </TouchableOpacity>
                            </View>
                          </View>

                          {/* Attached Image Thumbnails with View & Delete Options */}
                          {rxImages.length > 0 && (
                            <ScrollView
                              horizontal
                              showsHorizontalScrollIndicator={false}
                              contentContainerStyle={styles.rxThumbList}
                            >
                              {rxImages.map((imgUri: string, idx: number) => (
                                <View key={`rx-thumb-${idx}`} style={styles.rxThumbCard}>
                                  <TouchableOpacity
                                    activeOpacity={0.85}
                                    onPress={() => {
                                      setViewerInitialIndex(idx);
                                      setIsViewerOpen(true);
                                    }}
                                    style={styles.rxThumbTouch}
                                  >
                                    <ExpoImage
                                      source={resolvePrescriptionImageUrl(imgUri)}
                                      style={styles.rxThumbImage}
                                      contentFit="cover"
                                    />
                                    <View style={styles.rxThumbOverlay}>
                                      <Ionicons name="eye" size={10} color="#ffffff" />
                                      <Text style={styles.rxThumbOverlayText}>View</Text>
                                    </View>
                                  </TouchableOpacity>

                                  {/* Delete button */}
                                  <TouchableOpacity
                                    style={styles.rxThumbDeleteBtn}
                                    onPress={() => handleDeleteRxImage(idx)}
                                    hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                                    activeOpacity={0.7}
                                  >
                                    <Ionicons name="trash" size={11} color="#ef4444" />
                                  </TouchableOpacity>
                                </View>
                              ))}
                            </ScrollView>
                          )}
                        </View>
                      )}

                      {/* PAY LATER COMPACT BUTTON & SUMMARY */}
                      <View style={[styles.payLaterCompactCard, isPayLater && styles.payLaterCompactCardActive]}>
                        <View style={{ flexDirection: "row", alignItems: "center", gap: 8, flex: 1 }}>
                          <View style={[styles.payLaterIconBadge, isPayLater && { backgroundColor: "#ea580c" }]}>
                            <Ionicons name="time" size={16} color="#ffffff" />
                          </View>
                          <View style={{ flex: 1 }}>
                            <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                              <Text style={styles.payLaterCompactTitle}>Pay Later / Partial Payment</Text>
                              {isPayLater && (
                                <View style={styles.payLaterActivePill}>
                                  <Text style={styles.payLaterActivePillText}>Due: ₹{calculatedPayLater.toLocaleString()}</Text>
                                </View>
                              )}
                            </View>
                            <Text style={styles.payLaterCompactSub}>
                              {isPayLater
                                ? `Paying ₹${effectivePaidToday.toLocaleString()} today • Balance ₹${calculatedPayLater.toLocaleString()}`
                                : "Allow patient to pay partially today and carry balance"}
                            </Text>
                          </View>
                        </View>

                        <TouchableOpacity
                          style={[styles.payLaterSmallBtn, isPayLater && styles.payLaterSmallBtnActive]}
                          onPress={() => {
                            if (!isPayLater && !amountPaidNow) {
                              setAmountPaidNow(String(Math.round(totalAmountDue / 2)));
                            }
                            setIsPayLaterModalOpen(true);
                          }}
                          activeOpacity={0.7}
                        >
                          <Ionicons name={isPayLater ? "create-outline" : "add-circle-outline"} size={14} color="#ffffff" />
                          <Text style={styles.payLaterSmallBtnText}>{isPayLater ? "Edit" : "+ Pay Later"}</Text>
                        </TouchableOpacity>
                      </View>

                      {/* 8. SELECT PAYMENT METHOD (Matching Screenshot 1) */}
                      <View style={styles.methodsSection}>
                        <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
                          <Text style={styles.methodsTitle}>Select Payment Method</Text>
                          <Text style={styles.mandatoryStar}>* (Mandatory)</Text>
                        </View>
                        <Text style={styles.methodsHelper}>⚠️ Please tap an option below to select how the patient is paying:</Text>

                        <View style={styles.methodsGrid}>
                          {(
                            [
                              "Counter UPI",
                              "UPI / QR Code",
                              "Cash",
                              "Card",
                              "Split",
                              "Free",
                              "Send Pay to app",
                              "Acute",
                            ] as PaymentMethod[]
                          ).map((method) => {
                            const isMethodSelected = selectedMethod === method;
                            const payableAmt = isPayLater ? effectivePaidToday : totalAmountDue;
                            const isFreeDisabled = method === "Free" && payableAmt > 0;
                            return (
                              <TouchableOpacity
                                key={method}
                                disabled={isFreeDisabled}
                                style={[
                                  styles.methodBtn,
                                  isMethodSelected && styles.methodBtnSelected,
                                  isFreeDisabled && { opacity: 0.45, backgroundColor: "#f1f5f9" },
                                ]}
                                onPress={() => {
                                  if (isFreeDisabled) return;
                                  setSelectedMethod(method);
                                  const targetToPay = isPayLater ? effectivePaidToday : totalAmountDue;
                                  if (method === "Split" && splitUpi === 0 && splitCash === 0 && splitCard === 0) {
                                    const half = Math.round(targetToPay / 2);
                                    setSplitUpi(half);
                                    setSplitCash(targetToPay - half);
                                    setSplitCard(0);
                                  }
                                }}
                                activeOpacity={0.7}
                              >
                                <Text style={[styles.methodBtnText, isMethodSelected && styles.methodBtnTextSelected, isFreeDisabled && { color: "#94a3b8" }]}>
                                  {method === "Free" ? "Free (₹0)" : method}
                                </Text>
                              </TouchableOpacity>
                            );
                          })}
                        </View>

                        {/* RAZORPAY UPI QR CODE CARD (MOBILE APP) - ONLY FOR UPI / QR CODE */}
                        {selectedMethod === "UPI / QR Code" && renderRazorpayUpiQrCard(isPayLater ? effectivePaidToday : totalAmountDue)}

                        {/* SEND PAY TO APP LIVE TRACKER, CANCEL & ACKNOWLEDGEMENT */}
                        {selectedMethod === "Send Pay to app" && (
                          <View style={{ marginTop: 14, backgroundColor: "#f8fafc", borderWidth: 1.5, borderColor: "#cbd5e1", borderRadius: 18, padding: 14, gap: 10 }}>
                            <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
                              <View style={{ width: 36, height: 36, borderRadius: 10, backgroundColor: appPayStatus === "paid" ? "#059669" : "#0284c7", alignItems: "center", justifyContent: "center" }}>
                                <Ionicons name="phone-portrait-outline" size={20} color="#ffffff" />
                              </View>
                              <View style={{ flex: 1 }}>
                                <Text style={{ fontSize: 13, fontWeight: "800", color: "#0f172a" }}>Send Pay to Patient App</Text>
                                <Text style={{ fontSize: 11, color: "#64748b" }}>
                                  Amount: ₹{(isPayLater ? effectivePaidToday : totalAmountDue).toLocaleString()} • Notifies only {appointment?.patientName || "this patient"}
                                </Text>
                              </View>
                            </View>

                            {appPayStatus === "idle" && (
                              <TouchableOpacity
                                style={{ backgroundColor: "#0284c7", paddingVertical: 11, borderRadius: 12, alignItems: "center", opacity: isSubmitting ? 0.6 : 1 }}
                                disabled={isSubmitting}
                                onPress={handleSendToPatientApp}
                              >
                                <Text style={{ color: "#ffffff", fontSize: 12.5, fontWeight: "800" }}>
                                  {isSubmitting ? "Sending..." : `Send Payment Request (₹${(isPayLater ? effectivePaidToday : totalAmountDue).toLocaleString()})`}
                                </Text>
                              </TouchableOpacity>
                            )}

                            {appPayStatus === "waiting" && (
                              <View style={{ backgroundColor: "#ffffff", borderRadius: 12, padding: 11, borderWidth: 1, borderColor: "#fde68a", gap: 9 }}>
                                <Text style={{ fontSize: 12, fontWeight: "700", color: "#92400e" }}>
                                  Waiting for {appointment?.patientName || "patient"} to pay ₹{(isPayLater ? effectivePaidToday : totalAmountDue).toLocaleString()} in Patient App...
                                </Text>
                                <View style={{ flexDirection: "row", gap: 8 }}>
                                  <TouchableOpacity
                                    style={{ flex: 1, backgroundColor: "#e0f2fe", paddingVertical: 9, borderRadius: 10, alignItems: "center" }}
                                    onPress={async () => {
                                      if (!appointment?.id) return;
                                      const res = await apiFetch<any>(`/reception/payment?appointmentId=${encodeURIComponent(appointment.id)}`);
                                      if (res?.paid) {
                                        setAppPayStatus("paid");
                                        setAppPaidAppointment(res.appointment);
                                      } else {
                                        Alert.alert("Still Pending", "Patient has not completed payment in the app yet.");
                                      }
                                    }}
                                  >
                                    <Text style={{ color: "#0369a1", fontSize: 11.5, fontWeight: "800" }}>Check Status</Text>
                                  </TouchableOpacity>
                                  <TouchableOpacity
                                    style={{ flex: 1, backgroundColor: "#fef2f2", borderWidth: 1, borderColor: "#fecaca", paddingVertical: 9, borderRadius: 10, alignItems: "center" }}
                                    disabled={isCancellingAppPay}
                                    onPress={async () => {
                                      if (!appointment?.id) return;
                                      setIsCancellingAppPay(true);
                                      try {
                                        await apiFetch(`/reception/payment?appointmentId=${encodeURIComponent(appointment.id)}`, { method: "DELETE" });
                                        setAppPayStatus("idle");
                                        setSelectedMethod(null);
                                      } finally {
                                        setIsCancellingAppPay(false);
                                      }
                                    }}
                                  >
                                    <Text style={{ color: "#dc2626", fontSize: 11.5, fontWeight: "800" }}>
                                      {isCancellingAppPay ? "Cancelling..." : "Cancel & Change"}
                                    </Text>
                                  </TouchableOpacity>
                                </View>
                              </View>
                            )}

                            {appPayStatus === "paid" && (
                              <View style={{ backgroundColor: "#ecfdf5", borderWidth: 1, borderColor: "#6ee7b7", borderRadius: 12, padding: 11, flexDirection: "row", alignItems: "center", gap: 8 }}>
                                <Ionicons name="checkmark-circle" size={20} color="#059669" />
                                <View style={{ flex: 1 }}>
                                  <Text style={{ fontSize: 12.5, fontWeight: "800", color: "#065f46" }}>
                                    Payment Received via Patient App ✓ (₹{(appPaidAppointment?.totalPaid ?? (isPayLater ? effectivePaidToday : totalAmountDue)).toLocaleString()})
                                  </Text>
                                  <Text style={{ fontSize: 11, fontWeight: "600", color: "#047857", marginTop: 2 }}>
                                    Tap &quot;Confirm Payment &amp; Generate Invoice ✓&quot; below to complete.
                                  </Text>
                                </View>
                              </View>
                            )}
                          </View>
                        )}

                        {/* COUNTER UPI (CLINIC DESK QR - SAME AS CASH) */}
                        {selectedMethod === "Counter UPI" && (
                          <View style={{ marginTop: 14, backgroundColor: "#f0f9ff", borderWidth: 1, borderColor: "#bae6fd", borderRadius: 18, padding: 14 }}>
                            <View style={{ flexDirection: "row", alignItems: "center", gap: 10, marginBottom: 8 }}>
                              <View style={{ width: 36, height: 36, borderRadius: 10, backgroundColor: "#0284c7", alignItems: "center", justifyContent: "center" }}>
                                <Ionicons name="storefront-outline" size={20} color="#ffffff" />
                              </View>
                              <View style={{ flex: 1 }}>
                                <Text style={{ fontSize: 13, fontWeight: "800", color: "#0f172a" }}>Counter UPI (Clinic Desk QR)</Text>
                                <Text style={{ fontSize: 11, color: "#64748b" }}>Handled same as Cash • Direct counter collection</Text>
                              </View>
                              <View style={{ backgroundColor: "#e0f2fe", paddingHorizontal: 8, paddingVertical: 3, borderRadius: 8 }}>
                                <Text style={{ fontSize: 10, fontWeight: "800", color: "#0284c7" }}>MANUAL DESK</Text>
                              </View>
                            </View>
                            <View style={{ backgroundColor: "#ffffff", borderRadius: 10, padding: 10, borderWidth: 1, borderColor: "#e0f2fe" }}>
                              <Text style={{ fontSize: 11.5, color: "#334155", fontWeight: "600", lineHeight: 18 }}>
                                • Patient scans the clinic counter printed QR code directly.
                                {"\n"}• Amount to Collect: <Text style={{ fontWeight: "900", color: "#0284c7" }}>₹{(isPayLater ? effectivePaidToday : totalAmountDue).toLocaleString()}</Text>
                                {"\n"}• Tap "Complete Consultation & Collect Payment" below to record this payment.
                              </Text>
                            </View>
                          </View>
                        )}

                        {/* CARD PAYMENT DETAILS (RAZORPAY CARD / POS) */}
                        {selectedMethod === "Card" && (
                          <View style={{ marginTop: 14, backgroundColor: "#fdf4ff", borderWidth: 1.5, borderColor: "#f0abfc", borderRadius: 18, padding: 14 }}>
                            <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 10 }}>
                              <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                                <View style={{ width: 34, height: 34, borderRadius: 10, backgroundColor: "#c026d3", alignItems: "center", justifyContent: "center" }}>
                                  <Ionicons name="card-outline" size={18} color="#ffffff" />
                                </View>
                                <View>
                                  <Text style={{ fontSize: 13, fontWeight: "900", color: "#0f172a" }}>Razorpay Card / POS Payment</Text>
                                  <Text style={{ fontSize: 10, fontWeight: "600", color: "#64748b" }}>Enter card details or swipe on POS terminal</Text>
                                </View>
                              </View>
                              <View style={{ backgroundColor: "#fae8ff", paddingHorizontal: 8, paddingVertical: 3, borderRadius: 8 }}>
                                <Text style={{ fontSize: 10, fontWeight: "800", color: "#a21caf" }}>CARD</Text>
                              </View>
                            </View>

                            {/* Card Inputs */}
                            <View style={{ gap: 8, marginBottom: 12 }}>
                              <View>
                                <Text style={{ fontSize: 10.5, fontWeight: "700", color: "#475569", marginBottom: 3 }}>Card Number</Text>
                                <TextInput
                                  value={cardNumber}
                                  onChangeText={(val) => {
                                    const clean = val.replace(/\D/g, "").slice(0, 16);
                                    const formatted = clean.match(/.{1,4}/g)?.join(" ") || clean;
                                    setCardNumber(formatted);
                                  }}
                                  placeholder="4532 •••• •••• ••••"
                                  placeholderTextColor="#94a3b8"
                                  keyboardType="numeric"
                                  style={{ backgroundColor: "#ffffff", borderWidth: 1, borderColor: "#e2e8f0", borderRadius: 10, paddingHorizontal: 12, paddingVertical: 8, fontSize: 13, fontWeight: "700", color: "#0f172a" }}
                                />
                              </View>
                              <View style={{ flexDirection: "row", gap: 8 }}>
                                <View style={{ flex: 1 }}>
                                  <Text style={{ fontSize: 10.5, fontWeight: "700", color: "#475569", marginBottom: 3 }}>Expiry (MM/YY)</Text>
                                  <TextInput
                                    value={cardExpiry}
                                    onChangeText={(val) => {
                                      const clean = val.replace(/\D/g, "").slice(0, 4);
                                      const formatted = clean.length > 2 ? `${clean.slice(0, 2)}/${clean.slice(2)}` : clean;
                                      setCardExpiry(formatted);
                                    }}
                                    placeholder="MM/YY"
                                    placeholderTextColor="#94a3b8"
                                    keyboardType="numeric"
                                    style={{ backgroundColor: "#ffffff", borderWidth: 1, borderColor: "#e2e8f0", borderRadius: 10, paddingHorizontal: 12, paddingVertical: 8, fontSize: 13, fontWeight: "700", color: "#0f172a" }}
                                  />
                                </View>
                                <View style={{ flex: 1 }}>
                                  <Text style={{ fontSize: 10.5, fontWeight: "700", color: "#475569", marginBottom: 3 }}>CVV</Text>
                                  <TextInput
                                    value={cardCvv}
                                    onChangeText={(val) => setCardCvv(val.replace(/\D/g, "").slice(0, 4))}
                                    placeholder="CVV"
                                    placeholderTextColor="#94a3b8"
                                    keyboardType="numeric"
                                    secureTextEntry
                                    style={{ backgroundColor: "#ffffff", borderWidth: 1, borderColor: "#e2e8f0", borderRadius: 10, paddingHorizontal: 12, paddingVertical: 8, fontSize: 13, fontWeight: "700", color: "#0f172a" }}
                                  />
                                </View>
                              </View>
                            </View>

                            {/* Card Action Buttons */}
                            <View style={{ width: "100%", gap: 8, marginTop: 4 }}>
                              {/* Open Razorpay Card Gateway / Payment Link Button */}
                              <TouchableOpacity
                                onPress={async () => {
                                  try {
                                    const amountToCharge = isPayLater ? effectivePaidToday : totalAmountDue;
                                    const res = await apiFetch<any>("/reception/razorpay/create-order", {
                                      method: "POST",
                                      body: JSON.stringify({
                                        appointmentId: appointment?.id,
                                        amount: amountToCharge,
                                        patientName: appointment?.patientName,
                                        phone: appointment?.phoneNumber || appointment?.phone,
                                        description: `Card Payment for ${appointment?.patientName || "Patient"}`
                                      })
                                    });
                                    setCardPaymentLinkData({
                                      orderId: res?.orderId,
                                      paymentLinkId: res?.paymentLinkId,
                                      paymentLinkUrl: res?.paymentLinkUrl,
                                      amount: amountToCharge,
                                    });
                                    if (res?.paymentLinkUrl) {
                                      Linking.openURL(res.paymentLinkUrl);
                                    } else {
                                      Alert.alert("Razorpay Card Gateway", `Card charge order created for ₹${amountToCharge}. Enter card details above or swipe on clinic POS machine.`);
                                    }
                                  } catch (e: any) {
                                    Alert.alert("Card Payment", "Swipe card on POS terminal or enter details above and tap Complete Consultation.");
                                  }
                                }}
                                style={{ backgroundColor: "#c026d3", borderRadius: 12, paddingVertical: 10, alignItems: "center", justifyContent: "center", flexDirection: "row", gap: 6 }}
                              >
                                <Ionicons name="card" size={15} color="#ffffff" />
                                <Text style={{ color: "#ffffff", fontWeight: "800", fontSize: 12 }}>
                                  {cardPaymentLinkData?.paymentLinkUrl ? "Reopen Card Payment Link" : "Open Razorpay Card Gateway / Link"}
                                </Text>
                              </TouchableOpacity>

                              {cardPaymentLinkData?.paymentLinkUrl && (
                                <View style={{ backgroundColor: "#ffffff", borderWidth: 1, borderColor: "#e9d5ff", borderRadius: 12, padding: 10, gap: 8 }}>
                                  <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
                                    <Text style={{ fontSize: 10.5, fontWeight: "800", color: "#7e22ce" }}>
                                      ⏳ Auto-detecting Razorpay Card Payment...
                                    </Text>
                                    <ActivityIndicator size="small" color="#9333ea" />
                                  </View>
                                  <Text selectable style={{ fontSize: 10.5, color: "#0284c7", fontWeight: "700" }}>
                                    {cardPaymentLinkData.paymentLinkUrl}
                                  </Text>
                                  <View style={{ flexDirection: "row", gap: 8 }}>
                                    <TouchableOpacity
                                      onPress={() => {
                                        const cleanPhone = String(appointment?.phoneNumber || appointment?.phone || "").replace(/\D/g, "").slice(-10);
                                        const msg = `Hello ${appointment?.patientName || "Patient"}, please complete your Card payment of ₹${cardPaymentLinkData.amount || totalAmountDue} for Spiritual Homeopathy Clinic using this Razorpay link:\n${cardPaymentLinkData.paymentLinkUrl}`;
                                        if (cleanPhone.length >= 10) {
                                          Linking.openURL(`https://wa.me/91${cleanPhone}?text=${encodeURIComponent(msg)}`);
                                        } else {
                                          Linking.openURL(`https://wa.me/?text=${encodeURIComponent(msg)}`);
                                        }
                                      }}
                                      style={{ flex: 1, backgroundColor: "#16a34a", borderRadius: 9, paddingVertical: 8, alignItems: "center", flexDirection: "row", justifyContent: "center", gap: 4 }}
                                    >
                                      <Ionicons name="logo-whatsapp" size={14} color="#ffffff" />
                                      <Text style={{ color: "#ffffff", fontWeight: "800", fontSize: 11 }}>Share WhatsApp</Text>
                                    </TouchableOpacity>
                                    <TouchableOpacity
                                      disabled={isCheckingCardStatus}
                                      onPress={async () => {
                                        if (!appointment?.id) return;
                                        setIsCheckingCardStatus(true);
                                        try {
                                          const p = new URLSearchParams({
                                            amount: String(cardPaymentLinkData.amount || totalAmountDue),
                                            appointmentId: appointment.id,
                                            method: "card",
                                          });
                                          if (cardPaymentLinkData.orderId) p.set("orderId", cardPaymentLinkData.orderId);
                                          if (cardPaymentLinkData.paymentLinkId) p.set("paymentLinkId", cardPaymentLinkData.paymentLinkId);
                                          if (isPreConsultOnline) p.set("preConsultationPayment", "true");
                                          const checkRes = await apiFetch<any>(`/reception/razorpay/check-status?${p.toString()}`);
                                          if (checkRes?.success && checkRes?.isPaid) {
                                            setIsUpiPaid(true);
                                            await handleManualConfirmCard();
                                          } else {
                                            Alert.alert("Payment Pending", "Card payment is not confirmed yet by Razorpay. Please complete payment on the link and check again.");
                                          }
                                        } catch {
                                          Alert.alert("Check Failed", "Could not verify Razorpay status right now.");
                                        } finally {
                                          setIsCheckingCardStatus(false);
                                        }
                                      }}
                                      style={{ flex: 1, backgroundColor: "#4f46e5", borderRadius: 9, paddingVertical: 8, alignItems: "center", opacity: isCheckingCardStatus ? 0.6 : 1 }}
                                    >
                                      <Text style={{ color: "#ffffff", fontWeight: "800", fontSize: 11 }}>
                                        {isCheckingCardStatus ? "Checking..." : "Check Status"}
                                      </Text>
                                    </TouchableOpacity>
                                  </View>
                                </View>
                              )}

                              {/* Instant Card Payment Confirmation Button */}
                              <TouchableOpacity
                                onPress={handleManualConfirmCard}
                                disabled={isSubmitting}
                                style={{ backgroundColor: "#dcfce7", borderWidth: 1.5, borderColor: "#86efac", borderRadius: 12, paddingVertical: 11, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6 }}
                              >
                                {isSubmitting ? (
                                  <ActivityIndicator size="small" color="#16a34a" />
                                ) : (
                                  <Ionicons name="checkmark-circle" size={17} color="#16a34a" />
                                )}
                                <Text style={{ color: "#166534", fontWeight: "900", fontSize: 13 }}>
                                  {isSubmitting ? "Completing Consultation..." : "Card Paid / Complete Appointment"}
                                </Text>
                              </TouchableOpacity>
                            </View>

                            <Text style={{ fontSize: 10, color: "#86198f", textAlign: "center", fontWeight: "600", marginTop: 6 }}>
                              Enter card details above or pay via Gateway/POS terminal, then tap Complete Appointment.
                            </Text>
                          </View>
                        )}

                        {/* SPLIT PAYMENT BREAKDOWN (MOBILE APP) */}
                        {selectedMethod === "Split" && (
                          <View style={{ marginTop: 12, backgroundColor: "#f0f9ff", borderWidth: 1.5, borderColor: "#38bdf8", borderRadius: 16, padding: 12 }}>
                            {/* Header & Presets */}
                            <View style={{ marginBottom: 10 }}>
                              <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
                                <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                                  <View style={{ width: 22, height: 22, borderRadius: 6, backgroundColor: "#0284c7", alignItems: "center", justifyContent: "center" }}>
                                    <Text style={{ color: "#ffffff", fontWeight: "900", fontSize: 11 }}>⚡</Text>
                                  </View>
                                  <View>
                                    <Text style={{ fontSize: 12, fontWeight: "800", color: "#0f172a" }}>Split Payment Allocation</Text>
                                    <Text style={{ fontSize: 10, color: "#64748b" }}>
                                      {isPayLater ? `Paid Today: ₹${effectivePaidToday.toLocaleString()}` : `Total Due: ₹${totalAmountDue.toLocaleString()}`}
                                    </Text>
                                  </View>
                                </View>
                              </View>

                              <View style={{ flexDirection: "row", gap: 6, flexWrap: "wrap" }}>
                                <TouchableOpacity
                                  onPress={() => {
                                    setOptedSplitModes(["cash", "upi"]);
                                    const targetToPay = isPayLater ? effectivePaidToday : totalAmountDue;
                                    const half = Math.round(targetToPay / 2);
                                    setSplitUpi(half);
                                    setSplitCash(targetToPay - half);
                                    setSplitCounterUpi(0);
                                    setSplitCard(0);
                                    setIsSplitUpiPaid(false);
                                    setIsSplitCardPaid(false);
                                  }}
                                  style={{ backgroundColor: "#ffffff", borderWidth: 1, borderColor: "#bae6fd", borderRadius: 6, paddingHorizontal: 7, paddingVertical: 4 }}
                                >
                                  <Text style={{ fontSize: 9.5, fontWeight: "800", color: "#0369a1" }}>Cash + UPI</Text>
                                </TouchableOpacity>
                                <TouchableOpacity
                                  onPress={() => {
                                    setOptedSplitModes(["cash", "card"]);
                                    const targetToPay = isPayLater ? effectivePaidToday : totalAmountDue;
                                    const half = Math.round(targetToPay / 2);
                                    setSplitCard(half);
                                    setSplitCash(targetToPay - half);
                                    setSplitUpi(0);
                                    setSplitCounterUpi(0);
                                    setIsSplitUpiPaid(false);
                                    setIsSplitCardPaid(false);
                                  }}
                                  style={{ backgroundColor: "#ffffff", borderWidth: 1, borderColor: "#bae6fd", borderRadius: 6, paddingHorizontal: 7, paddingVertical: 4 }}
                                >
                                  <Text style={{ fontSize: 9.5, fontWeight: "800", color: "#0369a1" }}>Cash + Card</Text>
                                </TouchableOpacity>
                                <TouchableOpacity
                                  onPress={() => {
                                    setOptedSplitModes(["cash", "counterUpi"]);
                                    const targetToPay = isPayLater ? effectivePaidToday : totalAmountDue;
                                    const half = Math.round(targetToPay / 2);
                                    setSplitCounterUpi(half);
                                    setSplitCash(targetToPay - half);
                                    setSplitUpi(0);
                                    setSplitCard(0);
                                    setIsSplitUpiPaid(false);
                                    setIsSplitCardPaid(false);
                                  }}
                                  style={{ backgroundColor: "#ffffff", borderWidth: 1, borderColor: "#bae6fd", borderRadius: 6, paddingHorizontal: 7, paddingVertical: 4 }}
                                >
                                  <Text style={{ fontSize: 9.5, fontWeight: "800", color: "#0369a1" }}>Cash + Counter UPI</Text>
                                </TouchableOpacity>
                                <TouchableOpacity
                                  onPress={() => {
                                    setOptedSplitModes(["cash", "counterUpi", "upi", "card"]);
                                    const targetToPay = isPayLater ? effectivePaidToday : totalAmountDue;
                                    const quarter = Math.round(targetToPay / 4);
                                    setSplitCash(quarter);
                                    setSplitCounterUpi(quarter);
                                    setSplitUpi(quarter);
                                    setSplitCard(targetToPay - (quarter * 3));
                                  }}
                                  style={{ backgroundColor: "#ffffff", borderWidth: 1, borderColor: "#bae6fd", borderRadius: 6, paddingHorizontal: 7, paddingVertical: 4 }}
                                >
                                  <Text style={{ fontSize: 9.5, fontWeight: "800", color: "#0369a1" }}>All 4 Options</Text>
                                </TouchableOpacity>
                              </View>
                            </View>

                            {/* Step 1: Opt-in Toggles */}
                            <View style={{ backgroundColor: "#ffffff", borderRadius: 12, padding: 8, borderWidth: 1, borderColor: "#bae6fd", marginBottom: 8 }}>
                              <Text style={{ fontSize: 10, fontWeight: "800", color: "#0369a1", marginBottom: 6 }}>
                                Step 1: Tap to Choose Split Modes
                              </Text>
                              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
                                {[
                                  { id: "cash", label: "Cash", icon: "cash-outline" },
                                  { id: "counterUpi", label: "Counter UPI", icon: "storefront-outline" },
                                  { id: "upi", label: "Online UPI (QR)", icon: "qr-code-outline" },
                                  { id: "card", label: "Card / POS", icon: "card-outline" },
                                ].map((opt) => {
                                  const isOpted = optedSplitModes.includes(opt.id);
                                  return (
                                    <TouchableOpacity
                                      key={opt.id}
                                      onPress={() => {
                                        const targetToPay = isPayLater ? effectivePaidToday : totalAmountDue;
                                        if (isOpted) {
                                          if (optedSplitModes.length === 1) {
                                            Alert.alert("Split Modes", "At least one payment mode must be selected in Split.");
                                            return;
                                          }
                                          setOptedSplitModes(optedSplitModes.filter((m) => m !== opt.id));
                                          if (opt.id === "cash") setSplitCash(0);
                                          if (opt.id === "counterUpi") setSplitCounterUpi(0);
                                          if (opt.id === "upi") { setSplitUpi(0); setIsSplitUpiPaid(false); setSplitUpiRef(""); }
                                          if (opt.id === "card") { setSplitCard(0); setIsSplitCardPaid(false); setSplitCardRef(""); }
                                        } else {
                                          const newOpted = [...optedSplitModes, opt.id];
                                          setOptedSplitModes(newOpted);
                                          const currentSum =
                                            (newOpted.includes("cash") ? splitCash : 0) +
                                            (newOpted.includes("counterUpi") ? splitCounterUpi : 0) +
                                            (newOpted.includes("upi") ? splitUpi : 0) +
                                            (newOpted.includes("card") ? splitCard : 0);
                                          const rem = Math.max(0, targetToPay - currentSum);
                                          if (rem > 0) {
                                            if (opt.id === "cash") setSplitCash(rem);
                                            else if (opt.id === "counterUpi") setSplitCounterUpi(rem);
                                            else if (opt.id === "upi") setSplitUpi(rem);
                                            else if (opt.id === "card") setSplitCard(rem);
                                          }
                                        }
                                      }}
                                      style={{
                                        flexDirection: "row",
                                        alignItems: "center",
                                        gap: 5,
                                        paddingHorizontal: 8,
                                        paddingVertical: 5,
                                        borderRadius: 8,
                                        backgroundColor: isOpted ? "#e0f2fe" : "#f8fafc",
                                        borderWidth: 1,
                                        borderColor: isOpted ? "#0284c7" : "#e2e8f0",
                                      }}
                                    >
                                      <Ionicons name={opt.icon as any} size={12} color={isOpted ? "#0284c7" : "#64748b"} />
                                      <Text style={{ fontSize: 10, fontWeight: "800", color: isOpted ? "#0369a1" : "#64748b" }}>
                                        {opt.label}
                                      </Text>
                                      {isOpted && <Text style={{ fontSize: 10, fontWeight: "900", color: "#0284c7" }}>✓</Text>}
                                    </TouchableOpacity>
                                  );
                                })}
                              </View>
                            </View>

                            {/* Step 2: Opted Inputs */}
                            <View style={{ gap: 8 }}>
                              {/* 1. Cash (if opted) */}
                              {optedSplitModes.includes("cash") && (
                                <View style={{ backgroundColor: "#ffffff", borderRadius: 10, borderWidth: 1, borderColor: "#e2e8f0", padding: 8 }}>
                                  <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 4 }}>
                                    <View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
                                      <Ionicons name="cash-outline" size={14} color="#16a34a" />
                                      <Text style={{ fontSize: 11, fontWeight: "800", color: "#334155" }}>Cash Amount (₹)</Text>
                                    </View>
                                    {(() => {
                                      const targetToPay = isPayLater ? effectivePaidToday : totalAmountDue;
                                      const currentTotal = (splitUpi || 0) + (splitCash || 0) + (splitCard || 0) + (splitCounterUpi || 0);
                                      return targetToPay - currentTotal !== 0 && (
                                        <TouchableOpacity
                                          onPress={() => {
                                            const rem = targetToPay - splitUpi - splitCard - splitCounterUpi;
                                            setSplitCash(Math.max(0, rem));
                                          }}
                                        >
                                          <Text style={{ fontSize: 9.5, fontWeight: "800", color: "#0284c7" }}>Fill Remaining</Text>
                                        </TouchableOpacity>
                                      );
                                    })()}
                                  </View>
                                  <View style={{ flexDirection: "row", alignItems: "center", backgroundColor: "#f8fafc", borderRadius: 8, paddingHorizontal: 8, borderWidth: 1, borderColor: "#cbd5e1" }}>
                                    <Text style={{ fontWeight: "700", color: "#64748b", marginRight: 4 }}>₹</Text>
                                    <TextInput
                                      style={{ flex: 1, height: 36, fontSize: 13, fontWeight: "800", color: "#0f172a" }}
                                      keyboardType="numeric"
                                      placeholder="0"
                                      value={splitCash > 0 ? String(splitCash) : ""}
                                      onChangeText={(txt) => {
                                        const raw = parseFloat(txt) || 0;
                                        const targetToPay = isPayLater ? effectivePaidToday : totalAmountDue;
                                        const other = (optedSplitModes.includes("counterUpi") ? (splitCounterUpi || 0) : 0) +
                                          (optedSplitModes.includes("upi") ? (splitUpi || 0) : 0) +
                                          (optedSplitModes.includes("card") ? (splitCard || 0) : 0);
                                        const maxAllowed = Math.max(0, targetToPay - other);
                                        setSplitCash(Math.max(0, Math.min(maxAllowed, raw)));
                                      }}
                                    />
                                  </View>
                                  <Text style={{ fontSize: 9.5, color: "#64748b", marginTop: 3 }}>Physical cash collected at counter desk</Text>
                                </View>
                              )}

                              {/* 2. Counter UPI (if opted) */}
                              {optedSplitModes.includes("counterUpi") && (
                                <View style={{ backgroundColor: "#ffffff", borderRadius: 10, borderWidth: 1, borderColor: "#e2e8f0", padding: 8 }}>
                                  <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 4 }}>
                                    <View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
                                      <Ionicons name="storefront-outline" size={14} color="#0284c7" />
                                      <Text style={{ fontSize: 11, fontWeight: "800", color: "#334155" }}>Counter UPI (Desk QR) (₹)</Text>
                                    </View>
                                    {(() => {
                                      const targetToPay = isPayLater ? effectivePaidToday : totalAmountDue;
                                      const currentTotal = (splitUpi || 0) + (splitCash || 0) + (splitCard || 0) + (splitCounterUpi || 0);
                                      return targetToPay - currentTotal !== 0 && (
                                        <TouchableOpacity
                                          onPress={() => {
                                            const rem = targetToPay - splitUpi - splitCard - splitCash;
                                            setSplitCounterUpi(Math.max(0, rem));
                                          }}
                                        >
                                          <Text style={{ fontSize: 9.5, fontWeight: "800", color: "#0284c7" }}>Fill Remaining</Text>
                                        </TouchableOpacity>
                                      );
                                    })()}
                                  </View>
                                  <View style={{ flexDirection: "row", alignItems: "center", backgroundColor: "#f8fafc", borderRadius: 8, paddingHorizontal: 8, borderWidth: 1, borderColor: "#cbd5e1" }}>
                                    <Text style={{ fontWeight: "700", color: "#64748b", marginRight: 4 }}>₹</Text>
                                    <TextInput
                                      style={{ flex: 1, height: 36, fontSize: 13, fontWeight: "800", color: "#0f172a" }}
                                      keyboardType="numeric"
                                      placeholder="0"
                                      value={splitCounterUpi > 0 ? String(splitCounterUpi) : ""}
                                      onChangeText={(txt) => {
                                        const raw = parseFloat(txt) || 0;
                                        const targetToPay = isPayLater ? effectivePaidToday : totalAmountDue;
                                        const other = (optedSplitModes.includes("cash") ? (splitCash || 0) : 0) +
                                          (optedSplitModes.includes("upi") ? (splitUpi || 0) : 0) +
                                          (optedSplitModes.includes("card") ? (splitCard || 0) : 0);
                                        const maxAllowed = Math.max(0, targetToPay - other);
                                        setSplitCounterUpi(Math.max(0, Math.min(maxAllowed, raw)));
                                      }}
                                    />
                                  </View>
                                  <Text style={{ fontSize: 9.5, color: "#64748b", marginTop: 3 }}>Patient scans printed counter QR directly (Same as Cash)</Text>
                                </View>
                              )}

                              {/* 3. Online UPI / QR Code (if opted) */}
                              {optedSplitModes.includes("upi") && (
                                <View style={{ backgroundColor: isSplitUpiPaid ? "#f0fdf4" : "#ffffff", borderRadius: 10, borderWidth: 1, borderColor: isSplitUpiPaid ? "#86efac" : "#bae6fd", padding: 8 }}>
                                  <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 4 }}>
                                    <View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
                                      <Ionicons name="qr-code" size={14} color="#0284c7" />
                                      <Text style={{ fontSize: 11, fontWeight: "800", color: "#0369a1" }}>Online UPI (Razorpay QR) (₹)</Text>
                                    </View>
                                    {!isSplitUpiPaid && (() => {
                                      const targetToPay = isPayLater ? effectivePaidToday : totalAmountDue;
                                      const currentTotal = (splitUpi || 0) + (splitCash || 0) + (splitCard || 0) + (splitCounterUpi || 0);
                                      return targetToPay - currentTotal !== 0 && (
                                        <TouchableOpacity
                                          onPress={() => {
                                            const rem = targetToPay - splitCash - splitCard - splitCounterUpi;
                                            setSplitUpi(Math.max(0, rem));
                                          }}
                                        >
                                          <Text style={{ fontSize: 9.5, fontWeight: "800", color: "#0284c7" }}>Fill Remaining</Text>
                                        </TouchableOpacity>
                                      );
                                    })()}
                                  </View>

                                  <View style={{ flexDirection: "row", alignItems: "center", backgroundColor: "#f0f9ff", borderRadius: 8, paddingHorizontal: 8, borderWidth: 1, borderColor: "#bae6fd" }}>
                                    <Text style={{ fontWeight: "700", color: "#0284c7", marginRight: 4 }}>₹</Text>
                                    <TextInput
                                      style={{ flex: 1, height: 36, fontSize: 13, fontWeight: "800", color: "#0369a1" }}
                                      keyboardType="numeric"
                                      placeholder="0"
                                      editable={!isSplitUpiPaid}
                                      value={splitUpi > 0 ? String(splitUpi) : ""}
                                      onChangeText={(txt) => {
                                        const raw = parseFloat(txt) || 0;
                                        const targetToPay = isPayLater ? effectivePaidToday : totalAmountDue;
                                        const other = (optedSplitModes.includes("cash") ? (splitCash || 0) : 0) +
                                          (optedSplitModes.includes("counterUpi") ? (splitCounterUpi || 0) : 0) +
                                          (optedSplitModes.includes("card") ? (splitCard || 0) : 0);
                                        const maxAllowed = Math.max(0, targetToPay - other);
                                        setSplitUpi(Math.max(0, Math.min(maxAllowed, raw)));
                                      }}
                                    />
                                  </View>

                                  {/* Status / Actions for Online UPI */}
                                  {isSplitUpiPaid ? (
                                    <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", backgroundColor: "#dcfce7", borderRadius: 8, padding: 8, marginTop: 6, borderWidth: 1, borderColor: "#86efac" }}>
                                      <View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
                                        <Ionicons name="checkmark-circle" size={15} color="#16a34a" />
                                        <Text style={{ fontSize: 11, fontWeight: "800", color: "#166534" }}>
                                          ✓ ₹{splitUpi} UPI Paid {splitUpiRef ? `(${splitUpiRef.slice(-6)})` : ""}
                                        </Text>
                                      </View>
                                      <TouchableOpacity
                                        onPress={() => { setIsSplitUpiPaid(false); setSplitUpiRef(""); }}
                                      >
                                        <Text style={{ fontSize: 10, fontWeight: "800", color: "#166534", textDecorationLine: "underline" }}>Reset</Text>
                                      </TouchableOpacity>
                                    </View>
                                  ) : splitUpi > 0 ? (
                                    <View style={{ gap: 6, marginTop: 6 }}>
                                      <TouchableOpacity
                                        onPress={() => setShowSplitRazorpayQr(!showSplitRazorpayQr)}
                                        style={{ backgroundColor: "#0284c7", borderRadius: 8, paddingVertical: 7, paddingHorizontal: 10, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6 }}
                                      >
                                        <Ionicons name="qr-code" size={14} color="#ffffff" />
                                        <Text style={{ color: "#ffffff", fontWeight: "800", fontSize: 11 }}>
                                          {showSplitRazorpayQr ? "Hide Razorpay QR" : `Show Razorpay QR for ₹${splitUpi.toLocaleString()}`}
                                        </Text>
                                      </TouchableOpacity>

                                      <View style={{ flexDirection: "row", gap: 6 }}>
                                        <TouchableOpacity
                                          onPress={() => {
                                            setIsSplitUpiPaid(true);
                                            setSplitUpiRef(`MANUAL-${Date.now().toString().slice(-4)}`);
                                            Alert.alert("Marked Paid", `Online UPI of ₹${splitUpi} marked as paid.`);
                                          }}
                                          style={{ flex: 1, backgroundColor: "#f1f5f9", borderRadius: 8, paddingVertical: 6, alignItems: "center", justifyContent: "center" }}
                                        >
                                          <Text style={{ fontSize: 10.5, fontWeight: "800", color: "#334155" }}>Mark Paid ✓</Text>
                                        </TouchableOpacity>

                                        <TouchableOpacity
                                          onPress={() => {
                                            const cleanPh = (appointment?.phoneNumber || appointment?.phone || "").replace(/\D/g, "").slice(-10);
                                            const upiUri = `upi://pay?pa=sseomni9k9v0j291124pos@mairtel&pn=SPIRITUAL%20HOMEO%20PRIVATE%20LIMITED&am=${splitUpi.toFixed(2)}&cu=INR&tn=${encodeURIComponent('Split Payment for ' + (appointment?.patientName || 'Patient'))}`;
                                            const msg = encodeURIComponent(`Hello ${appointment?.patientName || 'Patient'},
Please pay ₹${splitUpi} (Split UPI portion) using this link:
${upiUri}`);
                                            Linking.openURL(`https://wa.me/91${cleanPh}?text=${msg}`);
                                          }}
                                          style={{ backgroundColor: "#16a34a", borderRadius: 8, paddingVertical: 6, paddingHorizontal: 12, flexDirection: "row", alignItems: "center", gap: 5 }}
                                        >
                                          <Ionicons name="logo-whatsapp" size={13} color="#ffffff" />
                                          <Text style={{ color: "#ffffff", fontWeight: "800", fontSize: 11 }}>WA Link</Text>
                                        </TouchableOpacity>
                                      </View>

                                      {showSplitRazorpayQr && (
                                        <View style={{ backgroundColor: "#f8fafc", borderWidth: 1, borderColor: "#cbd5e1", borderRadius: 12, padding: 10, alignItems: "center", marginTop: 4 }}>
                                          {isGeneratingQr ? (
                                            <View style={{ width: 170, height: 170, alignItems: "center", justifyContent: "center", marginBottom: 8 }}>
                                              <ActivityIndicator size="small" color="#0284c7" />
                                            </View>
                                          ) : (
                                            <TouchableOpacity
                                              activeOpacity={0.85}
                                              onPress={() => {
                                                setQrFullscreenAmount(splitUpi);
                                                setIsQrFullscreenOpen(true);
                                              }}
                                            >
                                              <Image
                                                source={{
                                                  uri:
                                                    razorpayQrData?.qrImageUrl ||
                                                    `https://api.qrserver.com/v1/create-qr-code/?size=220x220&margin=6&data=${encodeURIComponent(
                                                      razorpayQrData?.upiIntentUri ||
                                                      `upi://pay?pa=sseomni9k9v0j291124pos@mairtel&pn=SPIRITUAL%20HOMEO%20PRIVATE%20LIMITED&am=${splitUpi.toFixed(2)}&cu=INR&tn=${encodeURIComponent('Split Payment for ' + (appointment?.patientName || 'Patient'))}`
                                                    )}`,
                                                }}
                                                style={{ width: 170, height: 170, borderRadius: 6, marginBottom: 8 }}
                                                resizeMode="contain"
                                              />
                                            </TouchableOpacity>
                                          )}
                                          <Text style={{ fontSize: 10, fontWeight: "700", color: isSplitUpiPaid ? "#15803d" : "#0369a1", marginBottom: 6 }}>
                                            {isSplitUpiPaid ? `Split UPI ₹${splitUpi.toLocaleString()} Paid ✓` : `Auto-Detecting ₹${splitUpi.toLocaleString()} via Razorpay...`}
                                          </Text>
                                          {!isSplitUpiPaid && (
                                            <TouchableOpacity
                                              onPress={() => handleCheckUpiStatus(true)}
                                              disabled={isVerifyingUpi}
                                              style={{ backgroundColor: "#0284c7", borderRadius: 8, paddingVertical: 6, paddingHorizontal: 12, flexDirection: "row", alignItems: "center", gap: 6, opacity: isVerifyingUpi ? 0.7 : 1 }}
                                            >
                                              {isVerifyingUpi && <ActivityIndicator size="small" color="#ffffff" />}
                                              <Text style={{ color: "#ffffff", fontWeight: "800", fontSize: 10.5 }}>
                                                {isVerifyingUpi ? "Checking..." : "Check Status Now ⚡"}
                                              </Text>
                                            </TouchableOpacity>
                                          )}
                                        </View>
                                      )}
                                    </View>
                                  ) : null}
                                </View>
                              )}

                              {/* 4. Card / POS (if opted) */}
                              {optedSplitModes.includes("card") && (
                                <View style={{ backgroundColor: isSplitCardPaid ? "#f0fdf4" : "#ffffff", borderRadius: 10, borderWidth: 1, borderColor: isSplitCardPaid ? "#86efac" : "#f0abfc", padding: 8 }}>
                                  <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 4 }}>
                                    <View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
                                      <Ionicons name="card-outline" size={14} color="#c026d3" />
                                      <Text style={{ fontSize: 11, fontWeight: "800", color: "#a21caf" }}>Card / POS (Razorpay) (₹)</Text>
                                    </View>
                                    {!isSplitCardPaid && (() => {
                                      const targetToPay = isPayLater ? effectivePaidToday : totalAmountDue;
                                      const currentTotal = (splitUpi || 0) + (splitCash || 0) + (splitCard || 0) + (splitCounterUpi || 0);
                                      return targetToPay - currentTotal !== 0 && (
                                        <TouchableOpacity
                                          onPress={() => {
                                            const rem = targetToPay - splitCash - splitUpi - splitCounterUpi;
                                            setSplitCard(Math.max(0, rem));
                                          }}
                                        >
                                          <Text style={{ fontSize: 9.5, fontWeight: "800", color: "#c026d3" }}>Fill Remaining</Text>
                                        </TouchableOpacity>
                                      );
                                    })()}
                                  </View>
                                  <View style={{ flexDirection: "row", alignItems: "center", backgroundColor: "#fdf4ff", borderRadius: 8, paddingHorizontal: 8, borderWidth: 1, borderColor: "#f0abfc" }}>
                                    <Text style={{ fontWeight: "700", color: "#a21caf", marginRight: 4 }}>₹</Text>
                                    <TextInput
                                      style={{ flex: 1, height: 36, fontSize: 13, fontWeight: "800", color: "#701a75" }}
                                      keyboardType="numeric"
                                      placeholder="0"
                                      editable={!isSplitCardPaid}
                                      value={splitCard > 0 ? String(splitCard) : ""}
                                      onChangeText={(txt) => {
                                        const raw = parseFloat(txt) || 0;
                                        const targetToPay = isPayLater ? effectivePaidToday : totalAmountDue;
                                        const other = (optedSplitModes.includes("cash") ? (splitCash || 0) : 0) +
                                          (optedSplitModes.includes("counterUpi") ? (splitCounterUpi || 0) : 0) +
                                          (optedSplitModes.includes("upi") ? (splitUpi || 0) : 0);
                                        const maxAllowed = Math.max(0, targetToPay - other);
                                        setSplitCard(Math.max(0, Math.min(maxAllowed, raw)));
                                      }}
                                    />
                                  </View>

                                  {/* Status / Actions for Card */}
                                  {isSplitCardPaid ? (
                                    <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", backgroundColor: "#dcfce7", borderRadius: 8, padding: 8, marginTop: 6, borderWidth: 1, borderColor: "#86efac" }}>
                                      <View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
                                        <Ionicons name="checkmark-circle" size={15} color="#16a34a" />
                                        <Text style={{ fontSize: 11, fontWeight: "800", color: "#166534" }}>
                                          ✓ ₹{splitCard} Card Paid / Swiped {splitCardRef ? `(${splitCardRef.slice(-6)})` : ""}
                                        </Text>
                                      </View>
                                      <TouchableOpacity
                                        onPress={() => { setIsSplitCardPaid(false); setSplitCardRef(""); }}
                                      >
                                        <Text style={{ fontSize: 10, fontWeight: "800", color: "#166534", textDecorationLine: "underline" }}>Reset</Text>
                                      </TouchableOpacity>
                                    </View>
                                  ) : splitCard > 0 ? (
                                    <View style={{ gap: 6, marginTop: 6 }}>
                                      <TouchableOpacity
                                        onPress={async () => {
                                          try {
                                            const res = await apiFetch<any>("/reception/razorpay/create-order", {
                                              method: "POST",
                                              body: JSON.stringify({
                                                appointmentId: appointment?.id,
                                                amount: splitCard,
                                                patientName: appointment?.patientName,
                                                phone: appointment?.phoneNumber || appointment?.phone,
                                                description: `Split Card Payment (₹${splitCard}) for ${appointment?.patientName || "Patient"}`
                                              })
                                            });
                                            if (res?.paymentLinkUrl) {
                                              Linking.openURL(res?.paymentLinkUrl);
                                            } else {
                                              Alert.alert("Razorpay Card Gateway", `Card charge order of ₹${splitCard} created. Enter card details or swipe on POS terminal.`);
                                            }
                                          } catch (e: any) {
                                            Alert.alert("Card Payment", "Swipe card on POS terminal or enter details above.");
                                          }
                                        }}
                                        style={{ backgroundColor: "#c026d3", borderRadius: 8, paddingVertical: 7, paddingHorizontal: 10, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6 }}
                                      >
                                        <Ionicons name="card" size={14} color="#ffffff" />
                                        <Text style={{ color: "#ffffff", fontWeight: "800", fontSize: 11 }}>
                                          Pay ₹{splitCard.toLocaleString()} via Razorpay Card Gateway
                                        </Text>
                                      </TouchableOpacity>

                                      <TouchableOpacity
                                        onPress={() => {
                                          setIsSplitCardPaid(true);
                                          setSplitCardRef(`POS-${Date.now().toString().slice(-4)}`);
                                          Alert.alert("Card Confirmed", `Split Card payment of ₹${splitCard} marked as paid.`);
                                        }}
                                        style={{ backgroundColor: "#fdf4ff", borderWidth: 1, borderColor: "#f0abfc", borderRadius: 8, paddingVertical: 6, alignItems: "center", justifyContent: "center" }}
                                      >
                                        <Text style={{ fontSize: 10.5, fontWeight: "800", color: "#a21caf" }}>Swipe on POS / Mark Card Paid ✓</Text>
                                      </TouchableOpacity>
                                    </View>
                                  ) : null}
                                </View>
                              )}
                            </View>

                            {/* Status Bar & Completion Button */}
                            {(() => {
                              const targetToPay = isPayLater ? effectivePaidToday : totalAmountDue;
                              const activeCash = optedSplitModes.includes("cash") ? (splitCash || 0) : 0;
                              const activeCounterUpi = optedSplitModes.includes("counterUpi") ? (splitCounterUpi || 0) : 0;
                              const activeUpi = optedSplitModes.includes("upi") ? (splitUpi || 0) : 0;
                              const activeCard = optedSplitModes.includes("card") ? (splitCard || 0) : 0;
                              const allocated = activeCash + activeCounterUpi + activeUpi + activeCard;
                              const isMatch = allocated === targetToPay;
                              const diff = targetToPay - allocated;

                              const isUpiSatisfied = !optedSplitModes.includes("upi") || activeUpi === 0 || isSplitUpiPaid;
                              const isCardSatisfied = !optedSplitModes.includes("card") || activeCard === 0 || isSplitCardPaid;
                              const canComplete = isMatch && isUpiSatisfied && isCardSatisfied;

                              const parts: string[] = [];
                              if (activeCash > 0) parts.push(`Cash ₹${activeCash}`);
                              if (activeCounterUpi > 0) parts.push(`Counter UPI ₹${activeCounterUpi}`);
                              if (activeUpi > 0) parts.push(`Online UPI ₹${activeUpi}${isSplitUpiPaid ? " (✓ Paid)" : " (⏳ Pending)"}`);
                              if (activeCard > 0) parts.push(`Card ₹${activeCard}${isSplitCardPaid ? " (✓ Paid)" : " (⏳ Pending)"}`);

                              return (
                                <View style={{ marginTop: 10 }}>
                                  <View
                                    style={{
                                      padding: 8,
                                      borderRadius: 8,
                                      backgroundColor: isMatch ? "#ecfdf5" : diff > 0 ? "#fffbeb" : "#fff1f2",
                                      borderWidth: 1,
                                      borderColor: isMatch ? "#a7f3d0" : diff > 0 ? "#fde68a" : "#fecdd3",
                                      flexDirection: "row",
                                      justifyContent: "space-between",
                                      alignItems: "center",
                                      marginBottom: isMatch ? 8 : 0,
                                    }}
                                  >
                                    <Text
                                      style={{
                                        fontSize: 10.5,
                                        fontWeight: "700",
                                        color: isMatch ? "#065f46" : diff > 0 ? "#92400e" : "#9f1239",
                                        flex: 1,
                                      }}
                                    >
                                      {isMatch
                                        ? `✓ Split Matched: ${parts.join(" + ")}`
                                        : diff > 0
                                          ? `⚠️ ₹${diff} remaining to allocate (Allocated: ₹${allocated} / ₹${targetToPay})`
                                          : `⚠️ Exceeds total by ₹${Math.abs(diff)}`}
                                    </Text>
                                    {!isMatch && (
                                      <TouchableOpacity
                                        onPress={() => {
                                          const firstMode = optedSplitModes[0] || "cash";
                                          if (firstMode === "cash") {
                                            const rem = targetToPay - activeCounterUpi - activeUpi - activeCard;
                                            setSplitCash(Math.max(0, rem));
                                          } else if (firstMode === "counterUpi") {
                                            const rem = targetToPay - activeCash - activeUpi - activeCard;
                                            setSplitCounterUpi(Math.max(0, rem));
                                          } else if (firstMode === "upi") {
                                            const rem = targetToPay - activeCash - activeCounterUpi - activeCard;
                                            setSplitUpi(Math.max(0, rem));
                                          } else if (firstMode === "card") {
                                            const rem = targetToPay - activeCash - activeCounterUpi - activeUpi;
                                            setSplitCard(Math.max(0, rem));
                                          }
                                        }}
                                        style={{ backgroundColor: "#fef3c7", paddingHorizontal: 6, paddingVertical: 4, borderRadius: 4 }}
                                      >
                                        <Text style={{ fontSize: 9, fontWeight: "800", color: "#78350f" }}>Auto-Balance</Text>
                                      </TouchableOpacity>
                                    )}
                                  </View>

                                  {/* Direct Complete Split Consultation Button */}
                                  {isMatch && (
                                    <TouchableOpacity
                                      onPress={handleConfirmPayment}
                                      disabled={isSubmitting || !canComplete}
                                      style={{
                                        backgroundColor: canComplete ? "#16a34a" : "#f59e0b",
                                        borderRadius: 10,
                                        paddingVertical: 10,
                                        alignItems: "center",
                                        justifyContent: "center",
                                        flexDirection: "row",
                                        gap: 6,
                                        opacity: canComplete ? 1 : 0.8,
                                      }}
                                    >
                                      {isSubmitting ? (
                                        <ActivityIndicator size="small" color="#ffffff" />
                                      ) : (
                                        <Ionicons name={canComplete ? "checkmark-circle" : "time-outline"} size={16} color="#ffffff" />
                                      )}
                                      <Text style={{ color: "#ffffff", fontWeight: "900", fontSize: 12 }}>
                                        {isSubmitting
                                          ? "Completing..."
                                          : !isUpiSatisfied
                                            ? `Awaiting Online UPI (Pay ₹${activeUpi} via QR)`
                                            : !isCardSatisfied
                                              ? `Awaiting Card (Pay ₹${activeCard} or Swipe POS)`
                                              : "Complete Consultation & Record Split ✓"}
                                      </Text>
                                    </TouchableOpacity>
                                  )}
                                </View>
                              );
                            })()}
                          </View>
                        )}
                      </View>

                      {/* 9. SUMMARY TOTAL CARD (Matching Screenshot 1) */}
                      <View style={styles.summaryCard}>
                        <View style={styles.summaryRow}>
                          <Text style={styles.summaryLabel}>Target Amount (Consult + Med):</Text>
                          <Text style={styles.summaryTarget}>₹ {parseFloat(targetAmount) || 0}</Text>
                        </View>

                        {discountStatus === "APPROVED" && discountApprovedAmount > 0 && (
                          <View style={styles.summaryRow}>
                            <Text style={[styles.summaryLabel, { color: "#16a34a" }]}>HR Approved Discount:</Text>
                            <Text style={{ fontSize: 13, fontWeight: "800", color: "#16a34a" }}>
                              - ₹ {discountApprovedAmount}
                            </Text>
                          </View>
                        )}

                        {includePreviousDue && previousPendingBalance > 0 && (
                          <View style={styles.summaryRow}>
                            <Text style={[styles.summaryLabel, { color: "#ea580c" }]}>Previous Due Added:</Text>
                            <Text style={{ fontSize: 13, fontWeight: "800", color: "#ea580c" }}>
                              + ₹ {previousPendingBalance}
                            </Text>
                          </View>
                        )}

                        <View style={[styles.summaryRow, { marginTop: 8, paddingTop: 8, borderTopWidth: 1, borderTopColor: "#e2e8f0" }]}>
                          <Text style={styles.totalDueLabel}>TOTAL BILL AMOUNT:</Text>
                          <Text style={styles.totalDueValue}>₹ {totalAmountDue}</Text>
                        </View>

                        {isPayLater && (
                          <>
                            <View style={styles.summaryRow}>
                              <Text style={[styles.summaryLabel, { color: "#16a34a" }]}>AMOUNT PAID TODAY:</Text>
                              <Text style={{ fontSize: 14, fontWeight: "900", color: "#16a34a" }}>
                                ₹ {effectivePaidToday}
                              </Text>
                            </View>
                            <View style={[styles.summaryRow, { backgroundColor: "#fff7ed", padding: 6, borderRadius: 6, marginTop: 4 }]}>
                              <Text style={[styles.totalDueLabel, { color: "#ea580c" }]}>REMAINING NEED TO PAY (PAY LATER):</Text>
                              <Text style={[styles.totalDueValue, { color: "#ea580c" }]}>
                                ₹ {calculatedPayLater}
                              </Text>
                            </View>
                          </>
                        )}
                      </View>

                    </>
                  )}

                  {/* Bottom Spacing */}
                  <View style={{ height: 20 }} />
                </ScrollView>

                {/* BOTTOM ACTION BUTTONS */}
                <View style={styles.footerBar}>
                  {isMultiPayEnabled ? (
                    <View style={{ flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
                      <View>
                        <Text style={{ fontSize: 9.5, fontWeight: "900", color: "#64748b", textTransform: "uppercase" }}>
                          FAMILY TOTAL ({multiPayMembers.filter((m) => m.selected).length} Members)
                        </Text>
                        <Text style={{ fontSize: 16, fontWeight: "900", color: "#059669" }}>
                          ₹{multiPayGrandTotal.toLocaleString()}
                        </Text>
                      </View>

                      <TouchableOpacity
                        style={[
                          styles.confirmFooterBtn,
                          { flex: 1, backgroundColor: "#059669" },
                          (isSubmitting || multiPayGrandTotal <= 0 || multiPayMembers.filter((m) => m.selected).length === 0) &&
                          styles.confirmFooterBtnDisabled,
                        ]}
                        onPress={handleConfirmMultiPayment}
                        disabled={isSubmitting || multiPayGrandTotal <= 0 || multiPayMembers.filter((m) => m.selected).length === 0}
                        activeOpacity={0.8}
                      >
                        {isSubmitting ? (
                          <ActivityIndicator size="small" color="#ffffff" />
                        ) : (
                          <Text style={styles.confirmFooterText}>
                            Pay Family Total (₹{multiPayGrandTotal.toLocaleString()}) ✓
                          </Text>
                        )}
                      </TouchableOpacity>
                    </View>
                  ) : (
                    <>
                      <TouchableOpacity style={styles.cancelFooterBtn} onPress={onClose} activeOpacity={0.7}>
                        <Text style={styles.cancelFooterText}>Cancel</Text>
                      </TouchableOpacity>

                      <TouchableOpacity
                        style={[
                          styles.confirmFooterBtn,
                          (!hasPrescription ||
                            isSubmitting ||
                            !isMedicineTotalMatching ||
                            !selectedMethod ||
                            (selectedMethod === "Send Pay to app" && appPayStatus !== "paid")) &&
                          styles.confirmFooterBtnDisabled,
                        ]}
                        onPress={handleConfirmPayment}
                        disabled={
                          !hasPrescription ||
                          isSubmitting ||
                          !isMedicineTotalMatching ||
                          !selectedMethod ||
                          (selectedMethod === "Send Pay to app" && appPayStatus !== "paid")
                        }
                        activeOpacity={0.8}
                      >
                        {isSubmitting ? (
                          <ActivityIndicator size="small" color="#ffffff" />
                        ) : (
                          <Text style={styles.confirmFooterText}>
                            {!hasPrescription
                              ? "Prescription Required"
                              : selectedMethod === "Send Pay to app" && appPayStatus !== "paid"
                                ? appPayStatus === "waiting"
                                  ? "Waiting for Patient App Payment..."
                                  : "Send Payment Request Above First"
                                : "Confirm Payment & Generate Invoice ✓"}
                          </Text>
                        )}
                      </TouchableOpacity>
                    </>
                  )}
                </View>

                {/* DISCOUNT REQUEST SUB-MODAL */}
                <Modal
                  visible={isDiscountModalOpen}
                  transparent
                  animationType="fade"
                  onRequestClose={() => setIsDiscountModalOpen(false)}
                >
                  <KeyboardAvoidingView
                    behavior={Platform.OS === "ios" ? "padding" : "height"}
                    style={{ flex: 1 }}
                  >
                    <View style={styles.subModalBackdrop}>
                      <View style={styles.subModalCard}>
                        <Text style={styles.subModalTitle}>Request Medicine Discount</Text>
                        <Text style={styles.subModalSubtitle}>
                          Requires approval from HR or Admin before fee collection.
                        </Text>

                        <Text style={styles.inputFieldLabel}>Discount Amount (₹):</Text>
                        <TextInput
                          style={styles.subModalInput}
                          placeholder="e.g. 200"
                          placeholderTextColor="#94a3b8"
                          keyboardType="numeric"
                          value={discountRequestedAmount}
                          onChangeText={(txt) => {
                            const val = parseFloat(txt) || 0;
                            if (val > baseTotal) {
                              setDiscountRequestedAmount(String(baseTotal));
                            } else {
                              setDiscountRequestedAmount(txt);
                            }
                          }}
                        />

                        <Text style={styles.inputFieldLabel}>Reason / Notes:</Text>
                        <TextInput
                          style={[styles.subModalInput, { height: 60, textAlignVertical: "top" }]}
                          placeholder="e.g. Economically weaker patient, recommended by Dr."
                          placeholderTextColor="#94a3b8"
                          multiline
                          value={discountNotes}
                          onChangeText={setDiscountNotes}
                        />

                        <View style={styles.subModalActions}>
                          <TouchableOpacity
                            style={styles.subModalCancelBtn}
                            onPress={() => setIsDiscountModalOpen(false)}
                          >
                            <Text style={styles.subModalCancelText}>Cancel</Text>
                          </TouchableOpacity>

                          <TouchableOpacity
                            style={styles.subModalSubmitBtn}
                            onPress={handleRequestDiscountSubmit}
                            disabled={isRequestingDiscount}
                          >
                            {isRequestingDiscount ? (
                              <ActivityIndicator size="small" color="#ffffff" />
                            ) : (
                              <Text style={styles.subModalSubmitText}>Send to HR & Admin</Text>
                            )}
                          </TouchableOpacity>
                        </View>
                      </View>
                    </View>
                  </KeyboardAvoidingView>
                </Modal>

                {/* TIMING PICKER POP-UP MODAL */}
                <Modal
                  visible={activeTimingMedId !== null}
                  transparent
                  animationType="fade"
                  onRequestClose={() => setActiveTimingMedId(null)}
                >
                  <TouchableOpacity
                    style={styles.subModalBackdrop}
                    activeOpacity={1}
                    onPress={() => setActiveTimingMedId(null)}
                  >
                    <View style={styles.timingPickerCard}>
                      <View style={styles.timingPickerHeader}>
                        <View>
                          <Text style={styles.subModalTitle}>Select Medicine Timing</Text>
                          <Text style={styles.subModalSubtitle}>Choose dosage timing (e.g. M - N - N)</Text>
                        </View>
                        <TouchableOpacity onPress={() => setActiveTimingMedId(null)} style={{ padding: 4 }}>
                          <Ionicons name="close" size={20} color="#64748b" />
                        </TouchableOpacity>
                      </View>

                      <ScrollView style={{ maxHeight: 320 }} showsVerticalScrollIndicator={false}>
                        {TIMING_OPTIONS.map((opt) => (
                          <TouchableOpacity
                            key={opt.label}
                            style={styles.timingOptionItem}
                            onPress={() => {
                              if (activeTimingMedId) {
                                handleUpdateMedicine(activeTimingMedId, { timing: opt.label });
                              }
                              setActiveTimingMedId(null);
                            }}
                            activeOpacity={0.7}
                          >
                            <View style={{ flex: 1 }}>
                              <Text style={styles.timingOptionLabel}>{opt.label}</Text>
                              <Text style={styles.timingOptionDesc}>{opt.desc}</Text>
                            </View>
                            <Ionicons name="chevron-forward" size={16} color="#94a3b8" />
                          </TouchableOpacity>
                        ))}
                      </ScrollView>
                    </View>
                  </TouchableOpacity>
                </Modal>

                {/* MEDICINE TYPE PICKER POP-UP MODAL */}
                <Modal
                  visible={activeTypeMedId !== null}
                  transparent
                  animationType="fade"
                  onRequestClose={() => setActiveTypeMedId(null)}
                >
                  <TouchableOpacity
                    style={styles.subModalBackdrop}
                    activeOpacity={1}
                    onPress={() => setActiveTypeMedId(null)}
                  >
                    <View style={styles.timingPickerCard}>
                      <View style={styles.timingPickerHeader}>
                        <View>
                          <Text style={styles.subModalTitle}>Select Medicine Type</Text>
                          <Text style={styles.subModalSubtitle}>Choose form / type of medicine</Text>
                        </View>
                        <TouchableOpacity onPress={() => setActiveTypeMedId(null)} style={{ padding: 4 }}>
                          <Ionicons name="close" size={20} color="#64748b" />
                        </TouchableOpacity>
                      </View>

                      <ScrollView style={{ maxHeight: 320 }} showsVerticalScrollIndicator={false}>
                        {MEDICINE_TYPE_OPTIONS.map((t) => (
                          <TouchableOpacity
                            key={t}
                            style={styles.timingOptionItem}
                            onPress={() => {
                              if (activeTypeMedId) {
                                handleUpdateMedicine(activeTypeMedId, { type: t });
                              }
                              setActiveTypeMedId(null);
                            }}
                            activeOpacity={0.7}
                          >
                            <Text style={styles.timingOptionLabel}>{t}</Text>
                            <Ionicons name="chevron-forward" size={16} color="#94a3b8" />
                          </TouchableOpacity>
                        ))}
                      </ScrollView>
                    </View>
                  </TouchableOpacity>
                </Modal>

                {/* PAY LATER POP-UP MODAL */}
                <Modal
                  visible={isPayLaterModalOpen}
                  transparent
                  animationType="fade"
                  onRequestClose={() => setIsPayLaterModalOpen(false)}
                >
                  <KeyboardAvoidingView
                    behavior={Platform.OS === "ios" ? "padding" : "height"}
                    style={styles.subModalBackdrop}
                  >
                    <View style={styles.payLaterPopupCard}>
                      <View style={styles.payLaterPopupHeader}>
                        <View style={{ flexDirection: "row", alignItems: "center", gap: 8, flex: 1 }}>
                          <View style={styles.payLaterIconBadge}>
                            <Ionicons name="time" size={18} color="#ffffff" />
                          </View>
                          <View style={{ flex: 1 }}>
                            <Text style={styles.payLaterPopupTitle}>Pay Later / Partial Payment</Text>
                            <Text style={styles.payLaterPopupSub}>Carry forward remaining balance to next visit</Text>
                          </View>
                        </View>
                        <TouchableOpacity onPress={() => setIsPayLaterModalOpen(false)} style={{ padding: 4 }}>
                          <Ionicons name="close" size={20} color="#64748b" />
                        </TouchableOpacity>
                      </View>

                      <ScrollView style={{ maxHeight: 420 }} showsVerticalScrollIndicator={false}>
                        {/* Total Bill Banner */}
                        <View style={styles.payLaterBillBanner}>
                          <Text style={styles.payLaterBillLabel}>TOTAL BILL DUE TODAY</Text>
                          <Text style={styles.payLaterBillAmount}>₹{totalAmountDue.toLocaleString()}</Text>
                        </View>

                        {/* Amount Paid Today */}
                        <View style={{ marginTop: 12 }}>
                          <Text style={styles.inputFieldLabel}>Amount Paying Today (₹) *</Text>
                          <View style={styles.payLaterInputWrapper}>
                            <Text style={styles.payLaterRupee}>₹</Text>
                            <TextInput
                              style={styles.payLaterTextInput}
                              keyboardType="numeric"
                              placeholder="0"
                              placeholderTextColor="#94a3b8"
                              value={amountPaidNow}
                              onChangeText={(txt) => {
                                const val = parseFloat(txt) || 0;
                                if (val > totalAmountDue) {
                                  setAmountPaidNow(String(totalAmountDue));
                                } else {
                                  setAmountPaidNow(txt);
                                }
                              }}
                            />
                          </View>
                        </View>

                        {/* Quick % chips */}
                        <View style={styles.payLaterPercentRow}>
                          {[
                            { label: "25%", mult: 0.25 },
                            { label: "50%", mult: 0.5 },
                            { label: "75%", mult: 0.75 },
                            { label: "Clear / 0", mult: 0 },
                          ].map((preset) => (
                            <TouchableOpacity
                              key={preset.label}
                              style={styles.payLaterPercentBtn}
                              onPress={() => {
                                const calculated = Math.round(totalAmountDue * preset.mult);
                                setAmountPaidNow(String(calculated));
                              }}
                            >
                              <Text style={styles.payLaterPercentBtnText}>{preset.label}</Text>
                            </TouchableOpacity>
                          ))}
                        </View>

                        {/* Remaining Due Card */}
                        <View style={styles.payLaterDueCard}>
                          <Text style={styles.payLaterDueCardLabel}>REMAINING NEED TO PAY</Text>
                          <Text style={styles.payLaterDueCardVal}>₹{calculatedPayLater.toLocaleString()}</Text>
                          <Text style={styles.payLaterDueCardSub}>
                            Patient pays ₹{effectivePaidToday.toLocaleString()} today. Remaining ₹{calculatedPayLater.toLocaleString()} will be recorded as pending and shown on their next visit.
                          </Text>
                        </View>

                        {/* Notes */}
                        <View style={{ marginTop: 12 }}>
                          <Text style={styles.inputFieldLabel}>Pay Later Notes (Optional):</Text>
                          <TextInput
                            style={[styles.subModalInput, { height: 50, textAlignVertical: "top" }]}
                            placeholder="e.g. Patient promised to clear ₹500 next Tuesday"
                            placeholderTextColor="#94a3b8"
                            multiline
                            value={payLaterNotes}
                            onChangeText={setPayLaterNotes}
                          />
                        </View>
                      </ScrollView>

                      {/* Modal Footer Buttons */}
                      <View style={styles.payLaterPopupFooter}>
                        <TouchableOpacity
                          style={styles.payLaterClearBtn}
                          onPress={() => {
                            setIsPayLater(false);
                            setAmountPaidNow("");
                            setPayLaterNotes("");
                            setIsPayLaterModalOpen(false);
                          }}
                        >
                          <Text style={styles.payLaterClearBtnText}>Remove Pay Later</Text>
                        </TouchableOpacity>

                        <TouchableOpacity
                          style={styles.payLaterApplyBtn}
                          onPress={() => {
                            const entered = parseFloat(amountPaidNow) || 0;
                            if (entered <= 0 && totalAmountDue > 0) {
                              Alert.alert("Invalid Amount", "Please enter an amount paying today, or remove Pay Later for full payment.");
                              return;
                            }
                            if (entered >= totalAmountDue) {
                              Alert.alert("Full Amount", "Amount paying today equals or exceeds total bill. Pay Later is not needed.");
                              setIsPayLater(false);
                              setIsPayLaterModalOpen(false);
                              return;
                            }
                            setIsPayLater(true);
                            setIsPayLaterModalOpen(false);
                          }}
                        >
                          <Text style={styles.payLaterApplyBtnText}>Apply Pay Later ✓</Text>
                        </TouchableOpacity>
                      </View>
                    </View>
                  </KeyboardAvoidingView>
                </Modal>
              </View>
            )}
          </View>
        </KeyboardAvoidingView>

        {/* FULL-SCREEN QR CODE POPUP */}
        <Modal
          visible={isQrFullscreenOpen}
          transparent={false}
          animationType="slide"
          onRequestClose={() => setIsQrFullscreenOpen(false)}
        >
          <SafeAreaView style={{ flex: 1, backgroundColor: "#0f172a", justifyContent: "space-between", padding: 20 }}>
            <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
              <View>
                <Text style={{ color: "#ffffff", fontSize: 18, fontWeight: "900" }}>
                  Scan &amp; Pay via UPI
                </Text>
                <Text style={{ color: "#94a3b8", fontSize: 12, fontWeight: "600", marginTop: 2 }}>
                  {appointment?.patientName || "Patient"} • Spiritual Homeopathy
                </Text>
              </View>
              <TouchableOpacity
                onPress={() => setIsQrFullscreenOpen(false)}
                style={{ width: 38, height: 38, borderRadius: 19, backgroundColor: "#1e293b", alignItems: "center", justifyContent: "center" }}
              >
                <Ionicons name="close" size={22} color="#ffffff" />
              </TouchableOpacity>
            </View>

            <View style={{ alignItems: "center", justifyContent: "center", gap: 16 }}>
              <View style={{ backgroundColor: "#ecfdf5", paddingVertical: 8, paddingHorizontal: 22, borderRadius: 16, alignItems: "center" }}>
                <Text style={{ fontSize: 11, fontWeight: "800", color: "#065f46", textTransform: "uppercase" }}>
                  Amount to Pay
                </Text>
                <Text style={{ fontSize: 32, fontWeight: "900", color: "#064e3b" }}>
                  ₹{(qrFullscreenAmount || totalAmountDue).toLocaleString()}
                </Text>
              </View>

              <View style={{ backgroundColor: "#ffffff", padding: 18, borderRadius: 24, alignItems: "center", justifyContent: "center" }}>
                <Image
                  source={{
                    uri:
                      razorpayQrData?.qrImageUrl ||
                      `https://api.qrserver.com/v1/create-qr-code/?size=320x320&margin=10&data=${encodeURIComponent(
                        razorpayQrData?.upiIntentUri ||
                        `upi://pay?pa=sseomni9k9v0j291124pos@mairtel&pn=SPIRITUAL%20HOMEO%20PRIVATE%20LIMITED&am=${(qrFullscreenAmount || totalAmountDue).toFixed(2)}&cu=INR&tn=${encodeURIComponent('Payment for ' + (appointment?.patientName || 'Patient'))}`
                      )}`,
                  }}
                  style={{ width: 290, height: 290, borderRadius: 10 }}
                  resizeMode="contain"
                />
              </View>

              <Text style={{ color: isUpiPaid ? "#4ade80" : "#38bdf8", fontSize: 13, fontWeight: "800" }}>
                {isUpiPaid ? "Payment Received ✓" : "Waiting for patient scan • Auto-detecting..."}
              </Text>
            </View>

            <View style={{ gap: 10 }}>
              {!isUpiPaid && (
                <TouchableOpacity
                  onPress={() => handleCheckUpiStatus(true)}
                  disabled={isVerifyingUpi}
                  style={{ backgroundColor: "#0284c7", borderRadius: 14, paddingVertical: 14, alignItems: "center", flexDirection: "row", justifyContent: "center", gap: 8 }}
                >
                  {isVerifyingUpi && <ActivityIndicator size="small" color="#ffffff" />}
                  <Text style={{ color: "#ffffff", fontWeight: "900", fontSize: 14 }}>
                    {isVerifyingUpi ? "Checking..." : "Verify Payment Status ⚡"}
                  </Text>
                </TouchableOpacity>
              )}
              <TouchableOpacity
                onPress={() => setIsQrFullscreenOpen(false)}
                style={{ backgroundColor: "#1e293b", borderRadius: 14, paddingVertical: 13, alignItems: "center" }}
              >
                <Text style={{ color: "#e2e8f0", fontWeight: "800", fontSize: 13.5 }}>
                  Close Full Screen
                </Text>
              </TouchableOpacity>
            </View>
          </SafeAreaView>
        </Modal>

        {/* FULL-SCREEN INTERACTIVE PRESCRIPTION VIEWER (ZOOM, ROTATE, SLIDER, DELETE) */}
        <PrescriptionViewerModal
          visible={isViewerOpen}
          images={rxImages.map(resolvePrescriptionImageUrl)}
          initialIndex={viewerInitialIndex}
          onClose={() => setIsViewerOpen(false)}
          onDeleteImage={handleDeleteRxImage}
        />
      </SafeAreaView>
    </Modal>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#ffffff",
  },
  topHeader: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: "#f1f5f9",
    backgroundColor: "#ffffff",
  },
  headerBackBtn: {
    padding: 4,
  },
  headerTitleCol: {
    flex: 1,
    marginLeft: 6,
  },
  headerTitle: {
    fontSize: 15,
    fontWeight: "800",
    color: "#0f172a",
  },
  headerSubtitle: {
    fontSize: 10.5,
    color: "#64748b",
  },
  headerCloseBtn: {
    padding: 5,
    backgroundColor: "#f8fafc",
    borderRadius: 14,
  },
  scrollArea: {
    flex: 1,
    backgroundColor: "#f8fafc",
  },
  scrollContent: {
    padding: 8,
    paddingBottom: 20,
  },
  targetCard: {
    backgroundColor: "#f0f9ff",
    borderWidth: 1.5,
    borderColor: "#bae6fd",
    borderRadius: 10,
    padding: 10,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 8,
  },
  targetCardTitle: {
    fontSize: 13,
    fontWeight: "800",
    color: "#0369a1",
  },
  targetCardSub: {
    fontSize: 10,
    color: "#0284c7",
    marginTop: 1,
  },
  targetInputWrapper: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "flex-end",
    backgroundColor: "#ffffff",
    borderWidth: 2,
    borderColor: "#0284c7",
    borderRadius: 8,
    paddingHorizontal: 10,
    height: 44,
    minWidth: 105,
  },
  rupeeSymbol: {
    fontSize: 17,
    fontWeight: "900",
    color: "#0284c7",
    marginRight: 4,
  },
  targetTextInput: {
    fontSize: 17,
    fontWeight: "900",
    color: "#0f172a",
    padding: 0,
    minWidth: 65,
    textAlign: "right",
  },
  typeTabsRow: {
    flexDirection: "row",
    gap: 6,
    marginBottom: 8,
  },
  typeTab: {
    flex: 1,
    minHeight: 40,
    paddingVertical: 6,
    paddingHorizontal: 4,
    borderRadius: 8,
    backgroundColor: "#ffffff",
    borderWidth: 1.5,
    borderColor: "#cbd5e1",
    alignItems: "center",
    justifyContent: "center",
  },
  typeTabActive: {
    backgroundColor: "#e0f2fe",
    borderColor: "#0284c7",
  },
  typeTabText: {
    fontSize: 11.5,
    fontWeight: "800",
    color: "#475569",
    textAlign: "center",
    lineHeight: 15,
  },
  typeTabTextActive: {
    color: "#0284c7",
    fontWeight: "900",
  },
  feeCard: {
    backgroundColor: "#ffffff",
    borderRadius: 8,
    padding: 8,
    borderWidth: 1,
    borderColor: "#e2e8f0",
    marginBottom: 6,
  },
  feeCardActive: {
    borderColor: "#bae6fd",
  },
  feeCardHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  feeCardCheckboxTouch: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    marginRight: 8,
  },
  feeCardTextCol: {
    flex: 1,
    marginLeft: 10,
  },
  checkboxTouch: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 4,
  },
  feeCardTitle: {
    fontSize: 12.5,
    fontWeight: "800",
    color: "#0f172a",
  },
  feeCardSub: {
    fontSize: 10,
    color: "#64748b",
  },
  amountInputBox: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "flex-end",
    backgroundColor: "#f8fafc",
    borderWidth: 1.5,
    borderColor: "#cbd5e1",
    borderRadius: 8,
    paddingHorizontal: 10,
    height: 38,
    minWidth: 96,
  },
  inputRupee: {
    fontSize: 13,
    fontWeight: "800",
    color: "#0284c7",
    marginRight: 4,
  },
  amountInputText: {
    fontSize: 14,
    fontWeight: "800",
    color: "#0f172a",
    padding: 0,
    minWidth: 60,
    textAlign: "right",
  },
  medicinesExpansionSection: {
    marginTop: 8,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: "#f1f5f9",
  },
  miniLabel: {
    fontSize: 10.5,
    fontWeight: "700",
    color: "#334155",
    marginBottom: 4,
  },
  durationRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 4,
    marginBottom: 8,
  },
  durationChip: {
    paddingHorizontal: 7,
    paddingVertical: 3.5,
    borderRadius: 5,
    backgroundColor: "#f1f5f9",
    borderWidth: 1,
    borderColor: "#e2e8f0",
  },
  durationChipActive: {
    backgroundColor: "#e0f2fe",
    borderColor: "#0284c7",
  },
  durationChipText: {
    fontSize: 9.5,
    fontWeight: "600",
    color: "#475569",
  },
  durationChipTextActive: {
    color: "#0284c7",
    fontWeight: "800",
  },
  itemizedHeaderRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 5,
  },
  itemizedHeaderTitle: {
    fontSize: 11,
    fontWeight: "800",
    color: "#0f172a",
  },
  addMedicineBtn: {
    borderWidth: 1,
    borderColor: "#bae6fd",
    backgroundColor: "#f0f9ff",
    paddingHorizontal: 7,
    paddingVertical: 2.5,
    borderRadius: 5,
  },
  addMedicineBtnText: {
    fontSize: 10,
    fontWeight: "700",
    color: "#0284c7",
  },
  matchBanner: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: 7,
    paddingVertical: 4,
    borderRadius: 5,
    marginBottom: 5,
  },
  matchBannerSuccess: {
    backgroundColor: "#f0fdf4",
    borderWidth: 1,
    borderColor: "#bbf7d0",
  },
  matchBannerWarning: {
    backgroundColor: "#fff7ed",
    borderWidth: 1,
    borderColor: "#fed7aa",
  },
  matchBannerText: {
    fontSize: 9.5,
    color: "#334155",
  },
  matchStatusTag: {
    fontSize: 9.5,
    fontWeight: "800",
  },
  medicineItemCard: {
    backgroundColor: "#f8fafc",
    borderRadius: 6,
    padding: 6,
    borderWidth: 1,
    borderColor: "#e2e8f0",
  },
  medRowTop: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
  },
  medIndexBadge: {
    backgroundColor: "#e2e8f0",
    paddingHorizontal: 4,
    paddingVertical: 1.5,
    borderRadius: 3,
  },
  medIndexBadgeText: {
    fontSize: 9,
    fontWeight: "800",
    color: "#475569",
  },
  medNameInput: {
    flex: 1,
    backgroundColor: "#ffffff",
    borderWidth: 1,
    borderColor: "#cbd5e1",
    borderRadius: 8,
    paddingHorizontal: 10,
    height: 38,
    fontSize: 12.5,
    color: "#0f172a",
  },
  medRowBottom: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    marginTop: 6,
  },
  dropdownMiniBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: "#ffffff",
    borderWidth: 1.5,
    borderColor: "#cbd5e1",
    borderRadius: 8,
    paddingHorizontal: 8,
    height: 38,
  },
  dropdownMiniText: {
    fontSize: 11.5,
    fontWeight: "700",
    color: "#334155",
    flexShrink: 1,
  },
  medAmountBox: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "flex-end",
    backgroundColor: "#ffffff",
    borderWidth: 1.5,
    borderColor: "#cbd5e1",
    borderRadius: 8,
    paddingHorizontal: 8,
    height: 38,
    minWidth: 92,
  },
  medAmountText: {
    flex: 1,
    fontSize: 13.5,
    fontWeight: "800",
    color: "#0f172a",
    padding: 0,
    minWidth: 55,
    textAlign: "right",
  },
  discountCard: {
    backgroundColor: "#ffffff",
    borderRadius: 8,
    padding: 8,
    borderWidth: 1,
    borderColor: "#e2e8f0",
    marginBottom: 6,
  },
  discountHeaderRow: {
    marginBottom: 6,
  },
  discountTitle: {
    fontSize: 11.5,
    fontWeight: "800",
    color: "#0f172a",
  },
  discountSub: {
    fontSize: 9.5,
    color: "#64748b",
  },
  requestDiscountBtn: {
    backgroundColor: "#f1f5f9",
    borderWidth: 1,
    borderColor: "#e2e8f0",
    paddingVertical: 5,
    borderRadius: 6,
    alignItems: "center",
  },
  requestDiscountBtnText: {
    fontSize: 10.5,
    fontWeight: "700",
    color: "#334155",
  },
  discountAppliedTag: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: "#f0fdf4",
    borderWidth: 1,
    borderColor: "#bbf7d0",
    padding: 5,
    borderRadius: 5,
  },
  discountAppliedTagText: {
    fontSize: 10,
    fontWeight: "800",
    color: "#16a34a",
  },
  discountPendingTag: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: "#fef3c7",
    borderWidth: 1,
    borderColor: "#fde68a",
    padding: 5,
    borderRadius: 5,
  },
  discountPendingTagText: {
    fontSize: 10,
    fontWeight: "700",
    color: "#b45309",
  },
  rxWarningBanner: {
    backgroundColor: "#d97706",
    borderRadius: 10,
    padding: 10,
    marginBottom: 8,
  },
  rxWarningTitle: {
    color: "#ffffff",
    fontSize: 11,
    fontWeight: "900",
    letterSpacing: 0.3,
  },
  rxWarningSub: {
    color: "#fef3c7",
    fontSize: 10.5,
    fontWeight: "700",
    marginTop: 2,
  },
  rxQuickUploadBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: "#ffffff",
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.1,
    shadowRadius: 1,
    elevation: 1,
  },
  rxQuickUploadBtnText: {
    color: "#78350f",
    fontSize: 11,
    fontWeight: "800",
  },
  rxSuccessBanner: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: "#ecfdf5",
    borderWidth: 1,
    borderColor: "#a7f3d0",
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
    marginBottom: 8,
  },
  rxSuccessText: {
    color: "#065f46",
    fontSize: 11.5,
    fontWeight: "800",
  },
  rxAddMoreText: {
    color: "#047857",
    fontSize: 11,
    fontWeight: "800",
    textDecorationLine: "underline",
  },
  rxAttachedCard: {
    backgroundColor: "#ecfdf5",
    borderWidth: 1,
    borderColor: "#a7f3d0",
    borderRadius: 10,
    padding: 10,
    marginBottom: 8,
  },
  rxAttachedHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 8,
  },
  rxSmallActionBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: "#d1fae5",
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
    borderWidth: 0.5,
    borderColor: "#a7f3d0",
  },
  rxSmallActionBtnText: {
    color: "#065f46",
    fontSize: 10.5,
    fontWeight: "700",
  },
  rxThumbList: {
    flexDirection: "row",
    gap: 10,
    paddingVertical: 2,
  },
  rxThumbCard: {
    position: "relative",
    width: 68,
    height: 68,
    borderRadius: 8,
    overflow: "hidden",
    borderWidth: 1,
    borderColor: "#6ee7b7",
    backgroundColor: "#ffffff",
  },
  rxThumbTouch: {
    width: "100%",
    height: "100%",
  },
  rxThumbImage: {
    width: "100%",
    height: "100%",
  },
  rxThumbOverlay: {
    position: "absolute",
    bottom: 0,
    left: 0,
    right: 0,
    backgroundColor: "rgba(15, 23, 42, 0.65)",
    paddingVertical: 2,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 3,
  },
  rxThumbOverlayText: {
    color: "#ffffff",
    fontSize: 9,
    fontWeight: "800",
  },
  rxThumbDeleteBtn: {
    position: "absolute",
    top: 3,
    right: 3,
    backgroundColor: "rgba(255, 255, 255, 0.95)",
    borderRadius: 10,
    padding: 3,
    elevation: 2,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.2,
    shadowRadius: 1,
  },
  methodsSection: {
    marginBottom: 6,
  },
  methodsTitle: {
    fontSize: 11,
    fontWeight: "800",
    color: "#0f172a",
  },
  mandatoryStar: {
    fontSize: 10,
    fontWeight: "800",
    color: "#dc2626",
  },
  methodsHelper: {
    fontSize: 9,
    color: "#b45309",
    marginTop: 1,
    marginBottom: 5,
  },
  methodsGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 6,
  },
  methodBtn: {
    width: (SCREEN_WIDTH - 16 - 12) / 3,
    paddingVertical: 7,
    borderRadius: 6,
    backgroundColor: "#ffffff",
    borderWidth: 1,
    borderColor: "#cbd5e1",
    alignItems: "center",
    justifyContent: "center",
  },
  methodBtnSelected: {
    backgroundColor: "#0284c7",
    borderColor: "#0284c7",
  },
  methodBtnText: {
    fontSize: 10,
    fontWeight: "700",
    color: "#334155",
    textAlign: "center",
  },
  methodBtnTextSelected: {
    color: "#ffffff",
  },
  summaryCard: {
    backgroundColor: "#ffffff",
    borderRadius: 8,
    padding: 8,
    borderWidth: 1,
    borderColor: "#e2e8f0",
  },
  summaryRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  summaryLabel: {
    fontSize: 10.5,
    color: "#64748b",
  },
  summaryTarget: {
    fontSize: 11.5,
    fontWeight: "700",
    color: "#0f172a",
  },
  totalDueLabel: {
    fontSize: 11,
    fontWeight: "900",
    color: "#0f172a",
  },
  totalDueValue: {
    fontSize: 14,
    fontWeight: "900",
    color: "#16a34a",
  },
  footerBar: {
    flexDirection: "row",
    gap: 8,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderTopWidth: 1,
    borderTopColor: "#e2e8f0",
    backgroundColor: "#ffffff",
  },
  cancelFooterBtn: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: "#cbd5e1",
    alignItems: "center",
    justifyContent: "center",
  },
  cancelFooterText: {
    fontSize: 11,
    fontWeight: "700",
    color: "#64748b",
  },
  confirmFooterBtn: {
    flex: 1,
    backgroundColor: "#16a34a",
    paddingVertical: 7,
    borderRadius: 6,
    alignItems: "center",
    justifyContent: "center",
  },
  confirmFooterBtnDisabled: {
    opacity: 0.45,
  },
  confirmFooterText: {
    fontSize: 11.5,
    fontWeight: "800",
    color: "#ffffff",
  },
  subModalBackdrop: {
    flex: 1,
    backgroundColor: "rgba(15, 23, 42, 0.6)",
    justifyContent: "center",
    alignItems: "center",
    padding: 20,
  },
  subModalCard: {
    backgroundColor: "#ffffff",
    borderRadius: 14,
    padding: 16,
    width: "100%",
    maxWidth: 360,
  },
  subModalTitle: {
    fontSize: 14,
    fontWeight: "800",
    color: "#0f172a",
  },
  subModalSubtitle: {
    fontSize: 10.5,
    color: "#64748b",
    marginTop: 2,
    marginBottom: 10,
  },
  inputFieldLabel: {
    fontSize: 11,
    fontWeight: "700",
    color: "#334155",
    marginTop: 6,
    marginBottom: 3,
  },
  subModalInput: {
    backgroundColor: "#f8fafc",
    borderWidth: 1,
    borderColor: "#cbd5e1",
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 6,
    fontSize: 12,
    color: "#0f172a",
  },
  subModalActions: {
    flexDirection: "row",
    justifyContent: "flex-end",
    gap: 8,
    marginTop: 14,
  },
  subModalCancelBtn: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: "#cbd5e1",
  },
  subModalCancelText: {
    fontSize: 11.5,
    fontWeight: "700",
    color: "#64748b",
  },
  subModalSubmitBtn: {
    backgroundColor: "#0284c7",
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 6,
  },
  subModalSubmitText: {
    fontSize: 11.5,
    fontWeight: "800",
    color: "#ffffff",
  },
  // RECEIPT VIEW STYLES
  receiptTopBar: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 12,
    paddingVertical: 10,
    backgroundColor: "#ffffff",
    borderBottomWidth: 1,
    borderBottomColor: "#f1f5f9",
  },
  receiptTopBarTitle: {
    fontSize: 14,
    fontWeight: "800",
    color: "#0f172a",
  },
  receiptTopBarSub: {
    fontSize: 10,
    fontWeight: "600",
    color: "#64748b",
  },
  whatsAppTopBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: "#f0fdf4",
    borderWidth: 1,
    borderColor: "#86efac",
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: 8,
  },
  whatsAppTopBtnText: {
    fontSize: 11,
    fontWeight: "800",
    color: "#15803d",
  },
  shareTopBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: "#0f172a",
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 8,
  },
  shareTopBtnText: {
    fontSize: 11,
    fontWeight: "800",
    color: "#ffffff",
  },
  receiptScrollContent: {
    padding: 12,
    backgroundColor: "#f8fafc",
  },
  receiptCard: {
    backgroundColor: "#ffffff",
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#e2e8f0",
    padding: 14,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 3,
    elevation: 2,
  },
  receiptHeaderRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
  },
  receiptLogo: {
    width: 145,
    height: 40,
  },
  receiptContactCol: {
    alignItems: "flex-end",
  },
  receiptWebText: {
    fontSize: 9.5,
    fontWeight: "700",
    color: "#475569",
  },
  receiptEmailText: {
    fontSize: 9,
    fontWeight: "500",
    color: "#64748b",
    marginTop: 1,
  },
  receiptGreenBar: {
    height: 3,
    backgroundColor: "#84cc16",
    width: "100%",
    borderRadius: 2,
    marginVertical: 10,
  },
  receiptTitleRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 10,
  },
  receiptTitleText: {
    fontSize: 15,
    fontWeight: "900",
    color: "#0f172a",
    letterSpacing: 0.2,
  },
  receiptBadgePill: {
    backgroundColor: "#f0f9ff",
    borderWidth: 1,
    borderColor: "#bae6fd",
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 10,
  },
  receiptBadgeText: {
    fontSize: 10,
    fontWeight: "900",
    color: "#0284c7",
    letterSpacing: 0.5,
  },
  receiptSectionBox: {
    marginBottom: 12,
  },
  receiptSectionHeader: {
    fontSize: 9.5,
    fontWeight: "900",
    color: "#94a3b8",
    letterSpacing: 0.5,
    marginBottom: 5,
  },
  receiptGridRow: {
    flexDirection: "row",
    gap: 12,
  },
  receiptGridCol: {
    flex: 1,
  },
  receiptFieldGroup: {
    paddingVertical: 3,
  },
  receiptFieldLabel: {
    fontSize: 8.5,
    fontWeight: "800",
    color: "#94a3b8",
  },
  receiptFieldValueBold: {
    fontSize: 11,
    fontWeight: "800",
    color: "#0f172a",
    marginTop: 1,
  },
  receiptDividerLine: {
    height: 1,
    backgroundColor: "#f1f5f9",
    marginVertical: 2,
  },
  receiptPaymentBox: {
    backgroundColor: "#f0fdf4",
    borderWidth: 1.5,
    borderColor: "#86efac",
    borderStyle: "dashed",
    borderRadius: 12,
    padding: 12,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  receiptPaymentBoxLabel: {
    fontSize: 9,
    fontWeight: "900",
    color: "#166534",
    letterSpacing: 0.5,
  },
  receiptPaymentBoxAmount: {
    fontSize: 24,
    fontWeight: "900",
    color: "#16a34a",
    marginTop: 2,
  },
  receiptPaidPill: {
    backgroundColor: "#22c55e",
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: 12,
  },
  receiptPaidPillText: {
    fontSize: 10.5,
    fontWeight: "900",
    color: "#ffffff",
  },
  receiptViaText: {
    fontSize: 9,
    fontWeight: "900",
    color: "#166534",
    marginTop: 3,
    letterSpacing: 0.3,
  },
  breakdownTable: {
    borderTopWidth: 1,
    borderBottomWidth: 1,
    borderColor: "#e2e8f0",
    paddingVertical: 4,
  },
  breakdownHeadRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    borderBottomWidth: 1,
    borderBottomColor: "#f1f5f9",
    paddingBottom: 4,
    marginBottom: 4,
  },
  breakdownHeadDesc: {
    fontSize: 9,
    fontWeight: "900",
    color: "#94a3b8",
  },
  breakdownHeadAmount: {
    fontSize: 9,
    fontWeight: "900",
    color: "#94a3b8",
  },
  breakdownRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    paddingVertical: 4,
  },
  breakdownRowDesc: {
    fontSize: 11,
    fontWeight: "700",
    color: "#1e293b",
    flex: 1,
  },
  breakdownRowAmount: {
    fontSize: 11,
    fontWeight: "800",
    color: "#0f172a",
    marginLeft: 8,
  },
  breakdownTotalRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    borderTopWidth: 1.5,
    borderTopColor: "#0f172a",
    paddingTop: 6,
    marginTop: 4,
  },
  breakdownTotalDesc: {
    fontSize: 11,
    fontWeight: "900",
    color: "#0f172a",
  },
  breakdownTotalAmount: {
    fontSize: 13,
    fontWeight: "900",
    color: "#0f172a",
  },
  receiptMetaCol: {
    marginVertical: 10,
    gap: 2,
  },
  receiptMetaText: {
    fontSize: 9,
    color: "#64748b",
  },
  receiptDisclaimer: {
    fontSize: 8.5,
    color: "#94a3b8",
    fontStyle: "italic",
    textAlign: "center",
    marginTop: 4,
  },
  receiptFooterGreen: {
    backgroundColor: "#84cc16",
    borderRadius: 8,
    padding: 8,
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 6,
  },
  receiptFooterItem: {
    flexDirection: "row",
    alignItems: "center",
    gap: 3,
  },
  receiptFooterItemText: {
    fontSize: 8.5,
    fontWeight: "800",
    color: "#ffffff",
  },
  receiptDoneBtn: {
    backgroundColor: "#f1f5f9",
    borderRadius: 10,
    paddingVertical: 10,
    alignItems: "center",
    marginTop: 12,
  },
  receiptDoneBtnText: {
    fontSize: 12,
    fontWeight: "800",
    color: "#334155",
  },
  packageBannerCard: {
    backgroundColor: "#f0f9ff",
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: "#bae6fd",
    padding: 12,
    marginBottom: 12,
  },
  packageHeaderRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 10,
    flexWrap: "wrap",
    gap: 4,
  },
  packageBadgeRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    flex: 1,
  },
  packageBadgePill: {
    backgroundColor: "#0284c7",
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 4,
  },
  packageBadgeText: {
    color: "#ffffff",
    fontSize: 9.5,
    fontWeight: "900",
    letterSpacing: 0.5,
  },
  packageNameTitle: {
    fontSize: 12.5,
    fontWeight: "800",
    color: "#0c4a6e",
    flex: 1,
  },
  packageValidityText: {
    fontSize: 10.5,
    fontWeight: "700",
    color: "#64748b",
  },
  packageStatsRow: {
    flexDirection: "row",
    gap: 6,
    marginBottom: 12,
  },
  packageStatBox: {
    flex: 1,
    backgroundColor: "rgba(255,255,255,0.85)",
    borderWidth: 1,
    borderColor: "#e0f2fe",
    borderRadius: 8,
    padding: 8,
    alignItems: "center",
  },
  packageStatLabel: {
    fontSize: 8.5,
    fontWeight: "800",
    color: "#64748b",
    textTransform: "uppercase",
    marginBottom: 2,
  },
  packageStatValue: {
    fontSize: 12.5,
    fontWeight: "900",
    color: "#0f172a",
  },
  packageInstallmentBox: {
    backgroundColor: "#ffffff",
    borderRadius: 10,
    borderWidth: 1,
    borderColor: "#bae6fd",
    padding: 10,
  },
  packageInstallmentLabel: {
    fontSize: 11.5,
    fontWeight: "800",
    color: "#0f172a",
    marginBottom: 6,
  },
  packageAmountInputRow: {
    flexDirection: "row",
    alignItems: "center",
    borderWidth: 1.5,
    borderColor: "#0284c7",
    borderRadius: 8,
    backgroundColor: "#ffffff",
    paddingHorizontal: 10,
    height: 42,
  },
  packageRupeeIcon: {
    fontSize: 14,
    fontWeight: "800",
    color: "#64748b",
    marginRight: 6,
  },
  packageAmountInput: {
    flex: 1,
    fontSize: 15,
    fontWeight: "900",
    color: "#0f172a",
  },
  packageInstallmentHint: {
    fontSize: 10,
    color: "#64748b",
    marginTop: 6,
  },
  packageModeToggleRow: {
    flexDirection: "row",
    gap: 6,
    marginBottom: 10,
  },
  packageModeBtn: {
    flex: 1,
    paddingVertical: 7,
    paddingHorizontal: 6,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: "#bae6fd",
    backgroundColor: "#ffffff",
    alignItems: "center",
    justifyContent: "center",
  },
  packageModeBtnActive: {
    backgroundColor: "#0284c7",
    borderColor: "#0284c7",
  },
  packageModeBtnText: {
    fontSize: 10,
    fontWeight: "700",
    color: "#0369a1",
  },
  packageModeBtnTextActive: {
    color: "#ffffff",
    fontWeight: "900",
  },
  packagePausedInfoBox: {
    backgroundColor: "#ffffff",
    borderRadius: 10,
    borderWidth: 1,
    borderColor: "#bae6fd",
    padding: 10,
  },
  packagePausedTitle: {
    fontSize: 11,
    fontWeight: "800",
    color: "#0369a1",
  },
  packagePausedSub: {
    fontSize: 10,
    color: "#475569",
    marginTop: 3,
  },
  // Pay Later Receipt Styles
  receiptPayLaterOrangeCard: {
    backgroundColor: "#fff7ed",
    borderWidth: 1.5,
    borderColor: "#ea580c",
    borderRadius: 10,
    padding: 12,
  },
  receiptPayLaterLabel: {
    fontSize: 10,
    fontWeight: "700",
    color: "#9a3412",
    textTransform: "uppercase",
  },
  receiptPayLaterPaidAmount: {
    fontSize: 22,
    fontWeight: "900",
    color: "#16a34a",
    marginTop: 2,
  },
  receiptPayLaterVia: {
    fontSize: 10,
    fontWeight: "600",
    color: "#7c2d12",
    marginTop: 2,
  },
  receiptPayLaterBadge: {
    backgroundColor: "#ea580c",
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    marginBottom: 4,
  },
  receiptPayLaterBadgeText: {
    fontSize: 9,
    fontWeight: "900",
    color: "#ffffff",
  },
  receiptPayLaterDueLabel: {
    fontSize: 9,
    fontWeight: "700",
    color: "#9a3412",
  },
  receiptPayLaterDueAmount: {
    fontSize: 16,
    fontWeight: "900",
    color: "#ea580c",
  },
  // Previous Pending Balance Alert Box Styles
  prevDueAlertCard: {
    backgroundColor: "#fff7ed",
    borderWidth: 1.5,
    borderColor: "#fdba74",
    borderRadius: 12,
    padding: 12,
    marginBottom: 12,
  },
  prevDueAlertTitle: {
    fontSize: 13,
    fontWeight: "900",
    color: "#c2410c",
  },
  prevDueAlertBadge: {
    backgroundColor: "#fed7aa",
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
  },
  prevDueAlertBadgeText: {
    fontSize: 8.5,
    fontWeight: "800",
    color: "#9a3412",
  },
  prevDueAlertSub: {
    fontSize: 11,
    color: "#9a3412",
    marginTop: 3,
    lineHeight: 15,
  },
  prevDueOptionRow: {
    flexDirection: "row",
    gap: 8,
    marginTop: 10,
    flexWrap: "wrap",
  },
  prevDueOptionBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingVertical: 6,
    paddingHorizontal: 10,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: "#fed7aa",
    backgroundColor: "#ffffff",
  },
  prevDueOptionBtnActive: {
    backgroundColor: "#ffedd5",
    borderColor: "#ea580c",
  },
  prevDueOptionText: {
    fontSize: 11,
    fontWeight: "700",
    color: "#64748b",
  },
  prevDueOptionTextActive: {
    color: "#c2410c",
    fontWeight: "800",
  },
  // Pay Later Orange Box Form Styles
  payLaterOrangeBox: {
    backgroundColor: "#fff7ed",
    borderWidth: 2,
    borderColor: "#ea580c",
    borderRadius: 14,
    padding: 12,
    marginBottom: 14,
  },
  payLaterHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  payLaterIconBadge: {
    width: 32,
    height: 32,
    borderRadius: 8,
    backgroundColor: "#ea580c",
    alignItems: "center",
    justifyContent: "center",
  },
  payLaterTitle: {
    fontSize: 13,
    fontWeight: "900",
    color: "#9a3412",
  },
  payLaterSub: {
    fontSize: 10,
    color: "#c2410c",
    marginTop: 1,
  },
  payLaterToggleBtn: {
    backgroundColor: "#fed7aa",
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: "#fdba74",
  },
  payLaterToggleBtnActive: {
    backgroundColor: "#ea580c",
    borderColor: "#ea580c",
  },
  payLaterToggleBtnText: {
    fontSize: 10,
    fontWeight: "800",
    color: "#9a3412",
  },
  payLaterToggleBtnTextActive: {
    color: "#ffffff",
    fontWeight: "900",
  },
  payLaterBody: {
    marginTop: 12,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: "#fed7aa",
  },
  payLaterInputRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  payLaterInputLabel: {
    fontSize: 11,
    fontWeight: "800",
    color: "#9a3412",
    marginBottom: 4,
  },
  payLaterInputWrapper: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#ffffff",
    borderRadius: 8,
    borderWidth: 1.5,
    borderColor: "#ea580c",
    paddingHorizontal: 8,
    height: 40,
  },
  payLaterRupee: {
    fontSize: 14,
    fontWeight: "800",
    color: "#9a3412",
    marginRight: 4,
  },
  payLaterTextInput: {
    flex: 1,
    fontSize: 15,
    fontWeight: "900",
    color: "#9a3412",
  },
  payLaterDuePillBox: {
    backgroundColor: "#ffedd5",
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 6,
    alignItems: "center",
    borderWidth: 1,
    borderColor: "#fdba74",
  },
  payLaterDuePillLabel: {
    fontSize: 8.5,
    fontWeight: "800",
    color: "#9a3412",
    textTransform: "uppercase",
  },
  payLaterDuePillAmount: {
    fontSize: 16,
    fontWeight: "900",
    color: "#ea580c",
    marginTop: 2,
  },
  payLaterSummaryBadges: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginTop: 10,
    backgroundColor: "#ffffff",
    padding: 8,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: "#fed7aa",
  },
  payLaterBadgeItem: {
    alignItems: "center",
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
  },
  payLaterBadgeItemLabel: {
    fontSize: 8.5,
    fontWeight: "700",
    color: "#64748b",
  },
  payLaterBadgeItemVal: {
    fontSize: 12,
    fontWeight: "900",
    color: "#0f172a",
    marginTop: 1,
  },
  // Compact Pay Later Button Card
  payLaterCompactCard: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: "#fff7ed",
    borderRadius: 12,
    padding: 10,
    borderWidth: 1.5,
    borderColor: "#fed7aa",
    marginBottom: 12,
    gap: 8,
  },
  payLaterCompactCardActive: {
    backgroundColor: "#ffedd5",
    borderColor: "#ea580c",
  },
  payLaterCompactTitle: {
    fontSize: 12.5,
    fontWeight: "800",
    color: "#9a3412",
  },
  payLaterCompactSub: {
    fontSize: 10,
    color: "#c2410c",
    marginTop: 1,
  },
  payLaterSmallBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: "#ea580c",
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
  },
  payLaterSmallBtnActive: {
    backgroundColor: "#c2410c",
  },
  payLaterSmallBtnText: {
    color: "#ffffff",
    fontSize: 11,
    fontWeight: "800",
  },
  payLaterActivePill: {
    backgroundColor: "#ea580c",
    paddingHorizontal: 6,
    paddingVertical: 1.5,
    borderRadius: 4,
  },
  payLaterActivePillText: {
    fontSize: 9.5,
    fontWeight: "900",
    color: "#ffffff",
  },
  // Timing Picker Modal
  timingPickerCard: {
    backgroundColor: "#ffffff",
    borderRadius: 16,
    padding: 16,
    width: "100%",
    maxWidth: 360,
    maxHeight: 400,
  },
  timingPickerHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    paddingBottom: 10,
    borderBottomWidth: 1,
    borderBottomColor: "#f1f5f9",
    marginBottom: 8,
  },
  timingOptionItem: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: 9,
    paddingHorizontal: 12,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: "#f1f5f9",
    marginBottom: 6,
    backgroundColor: "#f8fafc",
  },
  timingOptionLabel: {
    fontSize: 13,
    fontWeight: "800",
    color: "#0f172a",
  },
  timingOptionDesc: {
    fontSize: 10.5,
    color: "#64748b",
    marginTop: 1,
  },
  // Pay Later Pop-up Modal Card
  payLaterPopupCard: {
    backgroundColor: "#ffffff",
    borderRadius: 16,
    padding: 16,
    width: "100%",
    maxWidth: 380,
    borderWidth: 1,
    borderColor: "#fed7aa",
  },
  payLaterPopupHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    paddingBottom: 10,
    borderBottomWidth: 1,
    borderBottomColor: "#fed7aa",
  },
  payLaterPopupTitle: {
    fontSize: 14,
    fontWeight: "900",
    color: "#9a3412",
  },
  payLaterPopupSub: {
    fontSize: 10.5,
    color: "#c2410c",
    marginTop: 2,
  },
  payLaterBillBanner: {
    backgroundColor: "#fff7ed",
    borderRadius: 10,
    padding: 12,
    alignItems: "center",
    borderWidth: 1,
    borderColor: "#fed7aa",
    marginTop: 12,
  },
  payLaterBillLabel: {
    fontSize: 10,
    fontWeight: "800",
    color: "#9a3412",
    letterSpacing: 0.5,
  },
  payLaterBillAmount: {
    fontSize: 22,
    fontWeight: "900",
    color: "#ea580c",
    marginTop: 2,
  },
  payLaterPercentRow: {
    flexDirection: "row",
    gap: 6,
    marginTop: 8,
  },
  payLaterPercentBtn: {
    flex: 1,
    backgroundColor: "#f8fafc",
    borderWidth: 1,
    borderColor: "#cbd5e1",
    borderRadius: 6,
    paddingVertical: 5,
    alignItems: "center",
  },
  payLaterPercentBtnText: {
    fontSize: 10.5,
    fontWeight: "800",
    color: "#334155",
  },
  payLaterDueCard: {
    backgroundColor: "#fff1f2",
    borderRadius: 10,
    padding: 10,
    marginTop: 12,
    borderWidth: 1,
    borderColor: "#fecdd3",
    alignItems: "center",
  },
  payLaterDueCardLabel: {
    fontSize: 9.5,
    fontWeight: "900",
    color: "#be123c",
    letterSpacing: 0.5,
  },
  payLaterDueCardVal: {
    fontSize: 18,
    fontWeight: "900",
    color: "#e11d48",
    marginTop: 2,
  },
  payLaterDueCardSub: {
    fontSize: 10,
    color: "#9f1239",
    textAlign: "center",
    marginTop: 4,
    lineHeight: 14,
  },
  payLaterPopupFooter: {
    flexDirection: "row",
    gap: 8,
    marginTop: 16,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: "#f1f5f9",
  },
  payLaterClearBtn: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: "#cbd5e1",
    alignItems: "center",
    justifyContent: "center",
  },
  payLaterClearBtnText: {
    fontSize: 11,
    fontWeight: "700",
    color: "#64748b",
  },
  payLaterApplyBtn: {
    flex: 1,
    backgroundColor: "#ea580c",
    paddingVertical: 8,
    borderRadius: 8,
    alignItems: "center",
    justifyContent: "center",
  },
  payLaterApplyBtnText: {
    fontSize: 12,
    fontWeight: "900",
    color: "#ffffff",
  },
  multiPayBanner: {
    backgroundColor: "#f0f9ff",
    borderWidth: 1,
    borderColor: "#bae6fd",
    borderRadius: 14,
    padding: 12,
    marginBottom: 12,
  },
  multiPayIconBox: {
    width: 32,
    height: 32,
    borderRadius: 8,
    backgroundColor: "#0284c7",
    alignItems: "center",
    justifyContent: "center",
  },
  multiPayTitle: {
    fontSize: 12,
    fontWeight: "900",
    color: "#0369a1",
  },
  multiPayBadge: {
    backgroundColor: "#e0f2fe",
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: "#bae6fd",
  },
  multiPayBadgeText: {
    fontSize: 9.5,
    fontWeight: "800",
    color: "#0284c7",
  },
  multiPaySubtitle: {
    fontSize: 10,
    color: "#64748b",
    marginTop: 2,
  },
  multiPayToggleBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: "#ffffff",
    borderWidth: 1,
    borderColor: "#bae6fd",
  },
  multiPayToggleBtnActive: {
    backgroundColor: "#0284c7",
    borderColor: "#0284c7",
  },
  multiPayToggleBtnText: {
    fontSize: 11,
    fontWeight: "800",
    color: "#0284c7",
  },
  multiPayToggleBtnTextActive: {
    color: "#ffffff",
  },
  multiPayMemberCard: {
    backgroundColor: "#ffffff",
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#e2e8f0",
    overflow: "hidden",
    marginBottom: 10,
  },
  multiPayMemberCardDimmed: {
    opacity: 0.6,
    borderColor: "#e2e8f0",
  },
  multiPayMemberHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    padding: 12,
    backgroundColor: "#f8fafc",
    borderBottomWidth: 1,
    borderBottomColor: "#f1f5f9",
  },
  multiPayMemberName: {
    fontSize: 13,
    fontWeight: "900",
    color: "#0f172a",
  },
  multiPayMemberReg: {
    fontSize: 10,
    fontWeight: "700",
    color: "#64748b",
    backgroundColor: "#e2e8f0",
    paddingHorizontal: 5,
    paddingVertical: 1,
    borderRadius: 4,
  },
  multiPayMemberToken: {
    fontSize: 10,
    fontWeight: "700",
    color: "#0284c7",
    backgroundColor: "#e0f2fe",
    paddingHorizontal: 5,
    paddingVertical: 1,
    borderRadius: 4,
  },
  multiPayMemberDoctor: {
    fontSize: 10.5,
    color: "#64748b",
    marginTop: 2,
  },
  multiPayMemberSubtotal: {
    fontSize: 13,
    fontWeight: "900",
    color: "#059669",
  },
  multiPayExpandBtn: {
    padding: 2,
  },
  multiPayMemberBody: {
    padding: 12,
    gap: 10,
    backgroundColor: "#ffffff",
  },
  multiPayMemberTargetBox: {
    backgroundColor: "#f0f9ff",
    borderRadius: 10,
    borderWidth: 1,
    borderColor: "#bae6fd",
    padding: 10,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  multiPayMemberTargetTitle: {
    fontSize: 11,
    fontWeight: "800",
    color: "#0369a1",
  },
  multiPayMemberTargetSub: {
    fontSize: 9.5,
    color: "#64748b",
  },
  multiPayMemberTargetInputWrap: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#ffffff",
    borderWidth: 1,
    borderColor: "#38bdf8",
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  multiPayMemberTargetInput: {
    width: 60,
    fontSize: 13,
    fontWeight: "900",
    color: "#0f172a",
    textAlign: "right",
    padding: 0,
  },
  multiPayTypeTabRow: {
    flexDirection: "row",
    gap: 6,
  },
  multiPayTypeTab: {
    flex: 1,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: "#ffffff",
    borderWidth: 1,
    borderColor: "#e2e8f0",
    alignItems: "center",
    justifyContent: "center",
  },
  multiPayTypeTabActive: {
    backgroundColor: "#0284c7",
    borderColor: "#0284c7",
  },
  multiPayTypeTabText: {
    fontSize: 10,
    fontWeight: "700",
    color: "#475569",
  },
  multiPayTypeTabTextActive: {
    color: "#ffffff",
    fontWeight: "900",
  },
  multiPaySectionRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: "#f8fafc",
    padding: 8,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: "#f1f5f9",
  },
  multiPaySectionBox: {
    backgroundColor: "#f8fafc",
    padding: 10,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: "#f1f5f9",
  },
  multiPaySectionTitle: {
    fontSize: 11.5,
    fontWeight: "800",
    color: "#1e293b",
  },
  multiPayFeeInput: {
    backgroundColor: "#ffffff",
    borderWidth: 1,
    borderColor: "#cbd5e1",
    borderRadius: 6,
    paddingHorizontal: 8,
    paddingVertical: 4,
    fontSize: 11.5,
    fontWeight: "800",
    color: "#0f172a",
    width: 70,
    textAlign: "right",
  },
  multiPayDurationChip: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
    backgroundColor: "#ffffff",
    borderWidth: 1,
    borderColor: "#e2e8f0",
    marginRight: 6,
  },
  multiPayDurationChipActive: {
    backgroundColor: "#059669",
    borderColor: "#059669",
  },
  multiPayDurationText: {
    fontSize: 10,
    fontWeight: "700",
    color: "#64748b",
  },
  multiPayDurationTextActive: {
    color: "#ffffff",
  },
  multiPayMedRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: "#ffffff",
    padding: 6,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: "#e2e8f0",
  },
  multiPayMedNameInput: {
    flex: 1,
    fontSize: 11,
    color: "#0f172a",
    paddingVertical: 2,
  },
  multiPayMedAmtInput: {
    width: 60,
    fontSize: 11,
    fontWeight: "700",
    color: "#0f172a",
    textAlign: "right",
    paddingVertical: 2,
    borderBottomWidth: 1,
    borderBottomColor: "#cbd5e1",
  },
  multiPayAddMedBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
    paddingVertical: 6,
    backgroundColor: "#f0f9ff",
    borderRadius: 6,
    borderWidth: 1,
    borderStyle: "dashed",
    borderColor: "#bae6fd",
  },
  multiPayAddMedBtnText: {
    fontSize: 11,
    fontWeight: "800",
    color: "#0284c7",
  },
  multiPaySmallBox: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: "#f8fafc",
    padding: 8,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: "#f1f5f9",
  },
  multiPaySmallLabel: {
    fontSize: 10,
    fontWeight: "700",
    color: "#64748b",
  },
  multiPaySmallInput: {
    width: 45,
    fontSize: 11,
    fontWeight: "800",
    color: "#0f172a",
    textAlign: "right",
    paddingVertical: 1,
  },
  multiPayMethodSection: {
    backgroundColor: "#f8fafc",
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#e2e8f0",
    gap: 8,
  },
  multiPayMethodSectionTitle: {
    fontSize: 10,
    fontWeight: "900",
    color: "#64748b",
    letterSpacing: 0.5,
  },
  multiPayMethodChip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 8,
    backgroundColor: "#ffffff",
    borderWidth: 1,
    borderColor: "#e2e8f0",
  },
  multiPayMethodChipActive: {
    backgroundColor: "#0284c7",
    borderColor: "#0284c7",
  },
  multiPayMethodChipText: {
    fontSize: 11,
    fontWeight: "700",
    color: "#475569",
  },
  multiPayMethodChipTextActive: {
    color: "#ffffff",
    fontWeight: "900",
  },
});

