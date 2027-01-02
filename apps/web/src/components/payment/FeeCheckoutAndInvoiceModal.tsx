"use client";

import React, { useState, useMemo, useEffect } from "react";
import {
  X,
  Printer,
  Share2,
  CheckCircle2,
  CreditCard,
  Banknote,
  QrCode,
  Smartphone,
  Layers,
  ArrowRight,
  Calendar,
  User,
  Phone,
  FileText,
  Plus,
  Trash2,
  Clock,
  MapPin,
  Stethoscope,
  Mail,
  Globe,
  RefreshCw,
  AlertTriangle,
  Upload,
  ExternalLink,
  Camera,
  Download,
  Eye,
  Users,
  ChevronDown,
  ChevronUp,
  Sparkles,
  ZoomIn,
  ZoomOut,
  RotateCw,
} from "lucide-react";
import { RazorpayQRModal } from "./RazorpayQRModal";
import { POPULAR_HOMEOPATHY_REMEDIES } from "../patient-file/PatientFileWebView";
import { generate30DayDietSchedule, DayDietPlan } from "../patient-file/dietPlanData";
import { getBranchPhone } from "../../app/reception/medical-requests/pdf/generateMedicineRequestPDF";
import { shareInvoicePDF, downloadInvoicePDF } from "@/utils/generateInvoicePDF";
import { ZoomableImageViewer } from "@/components/ui/ZoomableImageViewer";

// Cache unsaved payment draft values per appointment so closing/reopening keeps entered amounts
const webPaymentDraftCache = new Map<string, any>();

// --- TYPES ---
export interface MedicineItem {
  id: string;
  name: string;
  type?: string;   // Drops, Pills, Dilution, Mother Tincture
  timing?: string; // Morning-Night, 3 times a day
  amount: number;
}

export interface PatientAppointment {
  id: string;
  patientName: string;
  phoneNumber?: string;
  phone?: string;
  registrationId?: string;
  patientId?: string;
  doctorName?: string;
  branch?: string;
  appointmentDate?: string;
  timeSlot?: string;
  consultationFee?: number;
  medicineFee?: number;
  dietFee?: number;
  dietPlanFee?: number;
  otherCharges?: number;
  discount?: number;
  discountReason?: string;
  medicines?: MedicineItem[];
  medicinesList?: MedicineItem[];
  medicineDuration?: string;
  // Status and payments
  isFeeCollected?: boolean;
  telecallerConsultationPaid?: boolean;
  telecallerConsultationFee?: number;
  totalPaid?: number;
  totalAmountDue?: number;
  paymentMode?: string;
  paymentMethod?: string;
  paymentType?: "consultation" | "consult_and_med" | "split" | "package" | string;
  invoiceId?: string;
  paidAt?: string;
  prescriptionImages?: string[];
  status?: string;
  hasPackage?: boolean;
  packageId?: string;
  packageName?: string;
  packageTotalAmount?: number;
  packagePaidAmount?: number;
  packagePendingAmount?: number;
  packageDurationMonths?: number;
  packageEndDate?: string;
  packageInstallmentPaid?: number;
  payLaterAmount?: number;
  pendingBalance?: number;
  previousDuePaid?: number;
  prescriptionText?: string;
  prescriptionPdfUrl?: string;
  consultationDetails?: any;
  diagnosis?: string;
  dietPlan?: string;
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

export interface FeeCheckoutModalProps {
  isOpen: boolean;
  appointment: PatientAppointment | null;
  allAppointments?: PatientAppointment[];
  onClose: () => void;
  onSubmitPayment?: (invoiceData: any) => Promise<{ success: boolean; invoiceId?: string; appointment?: any }>;
  onOpenPatientFile?: () => void;
}

const EMPTY_ALL_APPOINTMENTS: PatientAppointment[] = [];

export const FeeCheckoutAndInvoiceModal: React.FC<FeeCheckoutModalProps> = ({
  isOpen,
  appointment,
  allAppointments = EMPTY_ALL_APPOINTMENTS,
  onClose,
  onSubmitPayment,
  onOpenPatientFile,
}) => {
  // View state: 'collect_fee' vs 'invoice_receipt'
  const [currentStep, setCurrentStep] = useState<"collect_fee" | "invoice_receipt">("collect_fee");

  const isTelecallerPrePaid = Boolean(appointment?.telecallerConsultationPaid);
  const telecallerConsultAmt = Number(appointment?.telecallerConsultationFee || appointment?.consultationFee || 0);

  // --- FORM INPUT STATES ---
  const [consultationFee, setConsultationFee] = useState<number>(0);
  const [includeConsultFee, setIncludeConsultFee] = useState<boolean>(true);

  const [medicineDuration, setMedicineDuration] = useState<string>("");
  const [includeMedicineFee, setIncludeMedicineFee] = useState<boolean>(false);

  const [medicineItems, setMedicineItems] = useState<MedicineItem[]>([
    {
      id: "1",
      name: "",
      type: "Pills",
      timing: "M - N - N",
      amount: 0,
    },
  ]);

  const [includeDietFee, setIncludeDietFee] = useState<boolean>(false);
  const [dietFee, setDietFee] = useState<number>(0);
  const [otherCharges, setOtherCharges] = useState<number>(0);
  const [discount, setDiscount] = useState<number>(0);
  const [discountReason, setDiscountReason] = useState<string>("");

  // Payment Mode
  const [paymentMode, setPaymentMode] = useState<string>("Counter UPI");
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);

  // Split payment breakdown state
  const [splitUpi, setSplitUpi] = useState<number>(0);
  const [splitCash, setSplitCash] = useState<number>(0);
  const [splitCard, setSplitCard] = useState<number>(0);
  const [splitCounterUpi, setSplitCounterUpi] = useState<number>(0);
  // Opted split payment modes: "cash" | "counterUpi" | "upi" | "card"
  const [optedSplitModes, setOptedSplitModes] = useState<string[]>(["cash", "upi"]);
  const [isSplitUpiPaid, setIsSplitUpiPaid] = useState<boolean>(false);
  const [splitUpiRef, setSplitUpiRef] = useState<string>("");
  const [isSplitCardPaid, setIsSplitCardPaid] = useState<boolean>(false);
  const [splitCardRef, setSplitCardRef] = useState<string>("");

  // Card details state
  const [cardNumber, setCardNumber] = useState<string>("");
  const [cardExpiry, setCardExpiry] = useState<string>("");
  const [cardCvv, setCardCvv] = useState<string>("");
  const [isCardProcessing, setIsCardProcessing] = useState<boolean>(false);
  const [cardPaymentLinkData, setCardPaymentLinkData] = useState<{
    orderId?: string;
    paymentLinkId?: string;
    paymentLinkUrl?: string;
    amount?: number;
  } | null>(null);
  const [isCheckingCardStatus, setIsCheckingCardStatus] = useState<boolean>(false);

  // Razorpay Dynamic QR Modal state
  const [isRazorpayQROpen, setIsRazorpayQROpen] = useState(false);
  const [razorpayQRAmount, setRazorpayQRAmount] = useState(0);

  // Send Pay to App live status & acknowledgement
  const [appPayStatus, setAppPayStatus] = useState<"idle" | "waiting" | "paid">("idle");
  const [appPaidAppointment, setAppPaidAppointment] = useState<any>(null);
  const [isCancellingAppPay, setIsCancellingAppPay] = useState(false);

  useEffect(() => {
    if (!isOpen) {
      setAppPayStatus("idle");
      setAppPaidAppointment(null);
      return;
    }
    if ((appointment as any)?.pendingAppPayment) {
      setPaymentMode("Send Pay to app");
      setAppPayStatus("waiting");
    } else {
      setAppPayStatus("idle");
      setAppPaidAppointment(null);
    }
  }, [isOpen, appointment?.id, (appointment as any)?.pendingAppPayment]);

  useEffect(() => {
    if (!isOpen || !appointment?.id || paymentMode !== "Send Pay to app" || appPayStatus !== "waiting") {
      return;
    }
    let cancelled = false;
    const poll = async () => {
      try {
        const res = await fetch(`/api/reception/payment?appointmentId=${encodeURIComponent(appointment.id)}`, {
          cache: "no-store",
        });
        const data = await res.json().catch(() => null);
        if (!cancelled && data?.paid) {
          setAppPayStatus("paid");
          setAppPaidAppointment(data.appointment);
        }
      } catch { }
    };
    const interval = setInterval(poll, 3000);
    return () => {
      cancelled = true;
      clearInterval(interval);
    };
  }, [isOpen, appointment?.id, paymentMode, appPayStatus]);

  // Package member installment state - strictly based on Patient File registration
  const isPackageMember = Boolean(
    appointment?.hasPackage ||
    ((appointment as any)?.activePackage && (appointment as any)?.activePackage?.status === "ACTIVE")
  );
  const pkgTotal = appointment?.packageTotalAmount ?? (appointment as any)?.activePackage?.totalAmount ?? 0;
  const pkgPaid = appointment?.packagePaidAmount ?? (appointment as any)?.activePackage?.paidAmount ?? 0;
  const pkgPending = typeof appointment?.packagePendingAmount === "number"
    ? appointment.packagePendingAmount
    : (typeof (appointment as any)?.activePackage?.pendingAmount === "number"
      ? (appointment as any).activePackage.pendingAmount
      : Math.max(0, pkgTotal - pkgPaid));
  const pkgName = appointment?.packageName || (appointment as any)?.activePackage?.packageName || `${appointment?.packageDurationMonths || 3} Months Treatment Package`;
  const pkgEndDate = appointment?.packageEndDate || (appointment as any)?.activePackage?.endDate || "N/A";

  const [billingMode, setBillingMode] = useState<"package" | "regular">("regular");
  const isPackageMode = isPackageMember && billingMode === "package";
  const [packageInstallmentAmount, setPackageInstallmentAmount] = useState<number>(0);

  // Diet plan state from patient file - Diet Fee is ONLY enabled if prescribed in Patient File
  const hasPrescribedDiet = Boolean(
    (appointment?.dietPlan &&
      typeof appointment.dietPlan === "string" &&
      appointment.dietPlan.trim().length > 0) ||
    Number(appointment?.dietPlanFee || (appointment as any)?.dietFee || 0) > 0
  );
  const rawDietFee = Number(appointment?.dietPlanFee ?? (appointment as any)?.dietFee ?? 0);
  const canChargeDiet = rawDietFee > 0;

  // Target Total Amount & Payment Type Mode (Matching Mobile App - Default: Consultation & Medicine)
  const [targetAmount, setTargetAmount] = useState<number>(0);
  const [paymentType, setPaymentType] = useState<"consultation" | "consult_and_med" | "split" | "package">("consult_and_med");
  const [showDetailedMedicines, setShowDetailedMedicines] = useState<boolean>(false);

  // Mandatory Prescription Image State & Check
  const [currentRxImages, setCurrentRxImages] = useState<string[]>(appointment?.prescriptionImages || []);
  const [isUploadingRx, setIsUploadingRx] = useState<boolean>(false);
  const [previewRxUrl, setPreviewRxUrl] = useState<string | null>(null);
  const [rxZoomScale, setRxZoomScale] = useState<number>(1);
  const [rxRotation, setRxRotation] = useState<number>(0);
  const rxImages = currentRxImages.length > 0 ? currentRxImages : (appointment?.prescriptionImages || []);
  const isPreConsultOnline =
    String((appointment as any)?.consultationMode || "").toLowerCase().includes("online") &&
    appointment?.status !== "COMPLETED" &&
    appointment?.status !== "COLLECT_FEE" &&
    !Boolean((appointment as any)?.isSentToReception);
  const hasPrescription =
    rxImages.length > 0 ||
    Boolean(appointment?.prescriptionText && String(appointment.prescriptionText).trim()) ||
    Boolean(appointment?.hasPackage) ||
    isPreConsultOnline;

  // --- PAY LATER STATES ---
  const [isPayLater, setIsPayLater] = useState<boolean>(false);
  const [isPayLaterModalOpen, setIsPayLaterModalOpen] = useState<boolean>(false);
  const [amountPaidNow, setAmountPaidNow] = useState<number>(0);
  const [payLaterNotes, setPayLaterNotes] = useState<string>("");
  const [previousPendingBalance, setPreviousPendingBalance] = useState<number>(0);
  const [includePreviousDue, setIncludePreviousDue] = useState<boolean>(false);

  // Completed Invoice State for Receipt View
  const [completedInvoice, setCompletedInvoice] = useState<PatientAppointment | null>(appointment);
  const [sharingPdf, setSharingPdf] = useState<boolean>(false);

  // --- FAMILY MULTI-PAY STATE & DETECTION ---
  const cleanPhone = useMemo(() => {
    return (appointment?.phoneNumber || appointment?.phone || "").replace(/\D/g, "").slice(-10);
  }, [appointment?.phoneNumber, appointment?.phone]);

  const samePhoneFamilyAppts = useMemo(() => {
    if (!cleanPhone || cleanPhone.length < 10 || !allAppointments || allAppointments.length === 0) return EMPTY_ALL_APPOINTMENTS;
    const matched = allAppointments.filter((a) => {
      const p = (a.phoneNumber || a.phone || "").replace(/\D/g, "").slice(-10);
      if (p !== cleanPhone) return false;
      if ((a as any).isDeleted || a.status === "CANCELLED") return false;
      const isPaidOrDone =
        Boolean(a.isFeeCollected) ||
        (a as any).paymentStatus === "PAID" ||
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

  const familyApptIdsKey = useMemo(() => {
    return samePhoneFamilyAppts.map((a) => a.id).sort().join(",");
  }, [samePhoneFamilyAppts]);

  useEffect(() => {
    if (samePhoneFamilyAppts.length > 1) {
      setMultiPayMembers((prev) => {
        const currentIds = prev.map((m) => m.appointmentId).sort().join(",");
        if (currentIds === familyApptIdsKey && prev.length === samePhoneFamilyAppts.length) {
          return prev;
        }
        return samePhoneFamilyAppts.map((a, idx) => {
          const isCurrent = a.id === appointment?.id;
          // Target Amount from doctor:
          const cFee = typeof a.consultationFee === "number" && a.consultationFee > 0 ? a.consultationFee : 0;

          // Existing prescribed medicines if already entered for this appointment
          const existingMeds: MedicineItem[] = Array.isArray(a.medicines || a.medicinesList) && (a.medicines || a.medicinesList)!.length > 0
            ? (a.medicines || a.medicinesList)!.map((m, mIdx) => ({
              id: m.id || `med-${idx}-${mIdx}`,
              name: m.name || "",
              type: m.type || "Pills",
              timing: m.timing || "Morning & Night",
              amount: Number(m.amount) || 0,
            }))
            : [];
          const hasPrescribedMeds = existingMeds.length > 0;
          const mFee = typeof a.medicineFee === "number" && a.medicineFee > 0
            ? a.medicineFee
            : hasPrescribedMeds
              ? existingMeds.reduce((sum, mi) => sum + (Number(mi.amount) || 0), 0)
              : 0;

          const target = cFee + (hasPrescribedMeds ? mFee : 0);
          const defaultMedOnly = (hasPrescribedMeds && mFee > 0) || Boolean((a as any).firstConsultOnlyCompleted);

          return {
            appointmentId: a.id,
            patientName: a.patientName || (a as any).name || `Family Member ${idx + 1}`,
            phone: cleanPhone,
            registrationId: a.registrationId || a.patientId || "SPH-GEN",
            token: (a as any).token || (a as any).tokenNumber || `#A-${idx + 1}`,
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

  const multiPayGrandTotal = useMemo(() => {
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
      alert(`Please enter a valid discount amount for ${member.patientName}.`);
      return;
    }

    setMultiPayMembers((prev) =>
      prev.map((m) => (m.appointmentId === appointmentId ? { ...m, discountRequestStatus: "SUBMITTING" } : m))
    );

    try {
      const res = await fetch("/api/reception/discount-request", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          appointmentId: member.appointmentId,
          discountAmount: amt,
          notes: member.discountRequestNotes || `Discount requested for ${member.patientName}`,
        }),
      });
      const data = await res.json();
      if (data.success) {
        setMultiPayMembers((prev) =>
          prev.map((m) =>
            m.appointmentId === appointmentId
              ? { ...m, discountRequestStatus: "SENT" }
              : m
          )
        );
      } else {
        alert(data.error || "Failed to send discount request.");
        setMultiPayMembers((prev) =>
          prev.map((m) => (m.appointmentId === appointmentId ? { ...m, discountRequestStatus: "IDLE" } : m))
        );
      }
    } catch {
      alert("Network error while sending discount request.");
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
                timing: (items[0] && items[0].timing) || "M - N - N",
                amount: target - half,
              },
            ];
          } else {
            const diff = (target - half) - items.reduce((s, i) => s + (Number(i.amount) || 0), 0);
            items[0] = { ...items[0], amount: Math.max(0, (Number(items[0].amount) || 0) + diff) };
          }
        }

        const mVal = incMed ? (items.length > 0 ? items.reduce((s, i) => s + (Number(i.amount) || 0), 0) : medFee) : 0;
        const nextMember = {
          ...m,
          targetAmount: target,
          consultationFee: consult,
          includeConsultFee: incConsult,
          medicineFee: mVal,
          includeMedicineFee: incMed,
          medicineItems: items,
        };
        return {
          ...nextMember,
          subtotal: computeMemberSubtotal(nextMember),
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
              timing: (items[0] && items[0].timing) || "M - N - N",
              amount: target - half,
            },
          ];
        }

        const nextMember = {
          ...m,
          paymentType: type,
          consultationFee: consult,
          includeConsultFee: incConsult,
          medicineFee: medFee,
          includeMedicineFee: incMed,
          medicineItems: items,
        };
        return {
          ...nextMember,
          subtotal: computeMemberSubtotal(nextMember),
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
              timing: "Morning & Night",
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
          timing: "Morning & Night",
          amount: 0,
        };
        const updatedItems = [...m.medicineItems, newItem];
        const medSum = updatedItems.reduce((acc, mi) => acc + (Number(mi.amount) || 0), 0);
        const nextMember = {
          ...m,
          includeMedicineFee: m.paymentType === "split" ? true : m.includeMedicineFee,
          showDetailedMedicines: true,
          medicineItems: updatedItems,
          medicineFee: medSum,
        };
        return {
          ...nextMember,
          subtotal: computeMemberSubtotal(nextMember),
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
        const nextMember = {
          ...m,
          medicineItems: updatedItems,
          medicineFee: medSum,
        };
        return {
          ...nextMember,
          subtotal: computeMemberSubtotal(nextMember),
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
        const nextMember = {
          ...m,
          medicineItems: updatedItems,
          medicineFee: medSum,
        };
        return {
          ...nextMember,
          subtotal: computeMemberSubtotal(nextMember),
        };
      })
    );
  };

  const handleConfirmMultiPayment = async (overrideMode?: string) => {
    const selected = multiPayMembers.filter((m) => m.selected);
    if (selected.length === 0) {
      alert("Please select at least one family member to pay.");
      return;
    }
    if (multiPayGrandTotal <= 0) {
      alert("Total payment amount cannot be zero.");
      return;
    }

    const effectiveMode = overrideMode || paymentMode;
    const activeCash = optedSplitModes.includes("cash") ? (splitCash || 0) : 0;
    const activeCounterUpi = optedSplitModes.includes("counterUpi") ? (splitCounterUpi || 0) : 0;
    const activeUpi = optedSplitModes.includes("upi") ? (splitUpi || 0) : 0;
    const activeCard = optedSplitModes.includes("card") ? (splitCard || 0) : 0;

    if (effectiveMode === "Split" || effectiveMode === "Split Payment") {
      const allocated = activeCash + activeCounterUpi + activeUpi + activeCard;
      if (allocated !== multiPayGrandTotal) {
        alert(`Split breakdown (₹${allocated.toLocaleString()}) must equal Family Total (₹${multiPayGrandTotal.toLocaleString()}).`);
        return;
      }
      if (activeUpi > 0 && !isSplitUpiPaid) {
        alert(`Online UPI payment of ₹${activeUpi} has not been completed. Please scan Razorpay QR or verify payment.`);
        return;
      }
      if (activeCard > 0 && !isSplitCardPaid) {
        alert(`Card payment of ₹${activeCard} has not been authorized. Please process via Razorpay Card or mark paid on POS.`);
        return;
      }
    }

    setIsSubmitting(true);
    try {
      const generatedMasterInvoiceId = `INV-FAM-${Date.now().toString().slice(-6)}`;
      const payload = {
        masterInvoiceId: generatedMasterInvoiceId,
        paymentMethod: effectiveMode,
        paymentMode: effectiveMode,
        totalGrandPaid: multiPayGrandTotal,
        splitDetails: (effectiveMode === "Split" || effectiveMode === "Split Payment") ? {
          cash: activeCash,
          upi: activeUpi,
          card: activeCard,
          counterUpi: activeCounterUpi,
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

      const res = await fetch("/api/reception/multi-payment", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const data = await res.json();
      if (!data.success) {
        throw new Error(data.error || "Failed to process Multi-Payment");
      }

      if (onSubmitPayment) {
        try {
          await onSubmitPayment({ isMultiPay: true, masterInvoiceId: generatedMasterInvoiceId });
        } catch { }
      }

      setCompletedInvoice({
        ...appointment!,
        isMultiPay: true,
        masterInvoiceId: data.masterInvoiceId || generatedMasterInvoiceId,
        totalPaid: multiPayGrandTotal,
        totalAmountDue: multiPayGrandTotal,
        paymentMode: effectiveMode,
        paymentMethod: effectiveMode,
        paidAt: new Date().toISOString(),
        familyMembers: payload.members,
      } as any);

      setCurrentStep("invoice_receipt");
    } catch (err: any) {
      console.error("Multi-Payment checkout error:", err);
      alert(err.message || "Failed to record Multi-Payment. Please try again.");
    } finally {
      setIsSubmitting(false);
    }
  };

  useEffect(() => {
    if (isOpen && appointment) {
      setCompletedInvoice(appointment);
      setCurrentRxImages(appointment.prescriptionImages || []);
      const isPaid = Boolean(
        appointment.isFeeCollected ||
        appointment.status === "COMPLETED" ||
        (appointment.totalPaid !== undefined && appointment.totalPaid > 0)
      );
      setCurrentStep(isPaid ? "invoice_receipt" : "collect_fee");

      const consult = Number(appointment.consultationFee) > 0 ? Number(appointment.consultationFee) : 0;
      const medFee = Number(appointment.medicineFee) > 0 ? Number(appointment.medicineFee) : 0;
      const initialTarget = appointment.telecallerConsultationPaid ? medFee : (consult + medFee);
      setTargetAmount(initialTarget);
      setConsultationFee(appointment.telecallerConsultationPaid ? 0 : consult);
      setIncludeConsultFee(appointment.telecallerConsultationPaid ? false : consult > 0);
      if (appointment.telecallerConsultationPaid) {
        setPaymentType("split");
        setIncludeMedicineFee(true);
      }
      setMedicineDuration(String(appointment.medicineDuration || "").trim());

      const rawMeds = appointment.medicines || appointment.medicinesList || [];
      const meds = Array.isArray(rawMeds)
        ? rawMeds
          .filter((m: any) => m !== null && m !== undefined)
          .map((m: any, idx: number) =>
            typeof m === "string"
              ? { id: String(idx + 1), name: m, type: "Pills", timing: "M - N - N", amount: 0 }
              : {
                id: m.id || String(idx + 1),
                name: m.name || "",
                type: m.type || "Pills",
                timing: m.timing || "M - N - N",
                amount: typeof m.amount === "number" ? m.amount : Number(m.amount) || 0,
              }
          )
        : [];
      if (meds.length > 0) {
        setMedicineItems(meds);
        setIncludeMedicineFee(true);
        setShowDetailedMedicines(true);
      } else if (appointment.prescriptionText && typeof appointment.prescriptionText === "string") {
        const remedyLines = appointment.prescriptionText
          .split("\n")
          .map((l: string) => l.trim())
          .filter((l: string) => l.includes("|") || l.includes("Timing:"));
        if (remedyLines.length > 0) {
          const parsed = remedyLines.map((line: string, idx: number) => {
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
              id: String(idx + 1),
              name: cleanName,
              type,
              timing,
              amount: idx === 0 && medFee > 0 ? medFee : 0,
            };
          });
          setMedicineItems(parsed);
          setIncludeMedicineFee(true);
          setShowDetailedMedicines(true);
        } else {
          setMedicineItems([
            {
              id: "1",
              name: "",
              type: "Pills",
              timing: "M - N - N",
              amount: medFee > 0 ? medFee : 0,
            },
          ]);
          setIncludeMedicineFee(medFee > 0);
          setShowDetailedMedicines(false);
        }
      } else {
        setMedicineItems([
          {
            id: "1",
            name: "",
            type: "Pills",
            timing: "M - N - N",
            amount: medFee > 0 ? medFee : 0,
          },
        ]);
        setIncludeMedicineFee(medFee > 0);
        setShowDetailedMedicines(false);
      }

      // Diet plan fee: ONLY enable and prefill if entered and saved in Patient File
      if (canChargeDiet) {
        setDietFee(rawDietFee);
        setIncludeDietFee(true);
      } else {
        setDietFee(0);
        setIncludeDietFee(false);
      }
      setOtherCharges(appointment.otherCharges ?? 0);
      setDiscount(appointment.discount ?? 0);
      setDiscountReason(appointment.discountReason || "");
      setPaymentMode(appointment.paymentMode || appointment.paymentMethod || "Counter UPI");
      setIsPayLater(false);
      setPayLaterNotes("");
      setIncludePreviousDue(false);

      // Check previous pending balance from database
      const cleanP = (appointment.phoneNumber || appointment.phone || "").replace(/\D/g, "").slice(-10);
      if (cleanP) {
        fetch(`/api/pay-later?phone=${cleanP}`)
          .then((res) => res.json())
          .then((data) => {
            if (data.success && typeof data.pendingTotal === "number" && data.pendingTotal > 0) {
              setPreviousPendingBalance(data.pendingTotal);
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
        setIncludeConsultFee(false);
        setConsultationFee(0);
        setIncludeMedicineFee(false);
        setIncludeDietFee(false);
        setPackageInstallmentAmount(pkgPending > 0 ? pkgPending : 0);
      } else {
        setBillingMode("regular");
        if ((appointment as any).firstConsultOnlyCompleted) {
          setPaymentType("split");
          setConsultationFee(0);
          setIncludeConsultFee(false);
          setIncludeMedicineFee(true);
        } else {
          setPaymentType("consult_and_med");
          setConsultationFee(initialTarget);
          setIncludeConsultFee(true);
          setIncludeMedicineFee(false);
        }
        if (meds.length <= 1) {
          setMedicineItems([
            {
              id: "1",
              name: (meds[0] && meds[0].name) || "",
              type: (meds[0] && meds[0].type) || "Pills",
              timing: (meds[0] && meds[0].timing) || "M - N - N",
              amount: initialTarget,
            },
          ]);
        }
      }

      if (!isPaid && appointment.id && webPaymentDraftCache.has(appointment.id)) {
        const d = webPaymentDraftCache.get(appointment.id);
        const apptUpdatedAt = (appointment as any).updatedAt || "";
        if (d.sourceDocFee !== consult || d.updatedAt !== apptUpdatedAt) {
          webPaymentDraftCache.delete(appointment.id);
        } else {
          const draftTarget = Number(d.targetAmount) || 0;
          if (d.targetAmount !== undefined && (draftTarget > 0 || initialTarget <= 0)) {
            setTargetAmount(d.targetAmount);
          }
          if (d.consultationFee !== undefined && (Number(d.consultationFee) > 0 || consult <= 0)) {
            setConsultationFee(d.consultationFee);
          }
          if (d.includeConsultFee !== undefined && (draftTarget > 0 || initialTarget <= 0)) {
            setIncludeConsultFee(d.includeConsultFee);
          }
          if (d.includeMedicineFee !== undefined) setIncludeMedicineFee(d.includeMedicineFee);
          if (Array.isArray(d.medicineItems)) setMedicineItems(d.medicineItems);
          if (d.medicineDuration !== undefined) setMedicineDuration(d.medicineDuration);
          if (d.includeDietFee !== undefined) setIncludeDietFee(d.includeDietFee);
          if (d.dietFee !== undefined) setDietFee(d.dietFee);
          if (d.otherCharges !== undefined) setOtherCharges(d.otherCharges);
          if (d.discount !== undefined) setDiscount(d.discount);
          if (d.discountReason !== undefined) setDiscountReason(d.discountReason);
          if (d.paymentMode !== undefined) setPaymentMode(d.paymentMode);
          if (d.isPayLater !== undefined) setIsPayLater(d.isPayLater);
          if (d.amountPaidNow !== undefined) setAmountPaidNow(d.amountPaidNow);
          if (d.payLaterNotes !== undefined) setPayLaterNotes(d.payLaterNotes);
          if (d.packageInstallmentAmount !== undefined) setPackageInstallmentAmount(d.packageInstallmentAmount);
          if (d.billingMode !== undefined) setBillingMode(d.billingMode);
          if (d.paymentType !== undefined) setPaymentType(d.paymentType);
        }
      }
    }
  }, [isOpen, appointment]);

  useEffect(() => {
    if (!isOpen || !appointment?.id) return;
    if (currentStep === "invoice_receipt") {
      webPaymentDraftCache.delete(appointment.id);
      return;
    }
    if (currentStep === "collect_fee") {
      const sourceDocFee = typeof appointment.consultationFee === "number" && appointment.consultationFee > 0 ? appointment.consultationFee : 0;
      webPaymentDraftCache.set(appointment.id, {
        sourceDocFee,
        updatedAt: (appointment as any).updatedAt || "",
        targetAmount,
        consultationFee,
        includeConsultFee,
        includeMedicineFee,
        medicineItems,
        medicineDuration,
        includeDietFee,
        dietFee,
        otherCharges,
        discount,
        discountReason,
        paymentMode,
        isPayLater,
        amountPaidNow,
        payLaterNotes,
        packageInstallmentAmount,
        billingMode,
        paymentType,
      });
    }
  }, [
    isOpen,
    appointment?.id,
    currentStep,
    targetAmount,
    consultationFee,
    includeConsultFee,
    includeMedicineFee,
    medicineItems,
    medicineDuration,
    includeDietFee,
    dietFee,
    otherCharges,
    discount,
    discountReason,
    paymentMode,
    isPayLater,
    amountPaidNow,
    payLaterNotes,
    packageInstallmentAmount,
    billingMode,
    paymentType,
  ]);

  const handleDirectRxUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !appointment) return;
    setIsUploadingRx(true);
    try {
      const reader = new FileReader();
      reader.onload = async (ev) => {
        const base64Data = ev.target?.result as string;
        if (!base64Data) {
          setIsUploadingRx(false);
          return;
        }

        // Upload to S3 / API
        const upRes = await fetch("/api/patient-file/upload", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            base64: base64Data,
            fileData: base64Data,
            image: base64Data,
            contentType: file.type || "image/jpeg",
            patientId: appointment.registrationId || appointment.patientId || "general",
          }),
        });
        const upData = await upRes.json();
        const uploadedUrl = upData.url || base64Data;

        // Persist to patient-file
        const updatedList = [...(currentRxImages || []), uploadedUrl];
        await fetch("/api/patient-file", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            id: appointment.id,
            prescriptionImages: updatedList,
          }),
        });

        setCurrentRxImages(updatedList);
        setIsUploadingRx(false);
      };
      reader.readAsDataURL(file);
    } catch (err: any) {
      alert("Failed to upload prescription image: " + err.message);
      setIsUploadingRx(false);
    }
  };

  const handleRefreshRx = async () => {
    if (!appointment?.id) return;
    try {
      const res = await fetch(`/api/patient-file?id=${encodeURIComponent(appointment.id)}`);
      const data = await res.json();
      if (data.success && data.patient && Array.isArray(data.patient.prescriptionImages)) {
        setCurrentRxImages(data.patient.prescriptionImages);
      }
    } catch (_) { }
  };

  const handleDeleteRxImage = async (indexToDelete: number) => {
    if (!window.confirm("Are you sure you want to remove this prescription image?")) return;
    try {
      const updatedList = (currentRxImages || []).filter((_, idx) => idx !== indexToDelete);
      setCurrentRxImages(updatedList);
      if (appointment?.id) {
        await fetch("/api/patient-file", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            id: appointment.id,
            prescriptionImages: updatedList,
          }),
        });
      }
      if (previewRxUrl && currentRxImages[indexToDelete] === previewRxUrl) {
        setPreviewRxUrl(null);
      }
    } catch (err: any) {
      alert("Failed to remove prescription image: " + err.message);
    }
  };

  // Adjust Fees Based on Target Amount change
  const handleTargetAmountChange = (val: number) => {
    setTargetAmount(val);
    if (paymentType === "consultation" || paymentType === "consult_and_med") {
      setConsultationFee(val);
      setIncludeConsultFee(true);
      setIncludeMedicineFee(false);
      if (paymentType === "consult_and_med" && medicineItems.length <= 1) {
        setMedicineItems([{ ...(medicineItems[0] || { id: "1", name: "", type: "Pills", timing: "M - N - N" }), amount: val }]);
      }
    } else if (paymentType === "split") {
      setConsultationFee(0);
      setIncludeConsultFee(false);
      setIncludeMedicineFee(true);
      if (medicineItems.length <= 1) {
        setMedicineItems([{ ...(medicineItems[0] || { id: "1", name: "", type: "Pills", timing: "M - N - N" }), amount: val }]);
      }
    }
  };

  // Adjust Fees Based on Payment Type
  const handlePaymentTypeChange = (type: "consultation" | "consult_and_med" | "split" | "package") => {
    if (type === "package" && !isPackageMember) return;
    setPaymentType(type);
    if (type === "package") {
      setBillingMode("package");
      setIncludeConsultFee(false);
      setConsultationFee(0);
      setIncludeMedicineFee(false);
      setIncludeDietFee(false);
      if (!packageInstallmentAmount) {
        setPackageInstallmentAmount(pkgPending > 0 ? pkgPending : 0);
      }
      return;
    }

    setBillingMode("regular");
    const target = targetAmount || 0;
    if (type === "consultation") {
      setIncludeConsultFee(true);
      setConsultationFee(target);
      setIncludeMedicineFee(false);
    } else if (type === "consult_and_med") {
      setIncludeConsultFee(true);
      setConsultationFee(target);
      setIncludeMedicineFee(false);
      if (medicineItems.length <= 1) {
        setMedicineItems([{ ...(medicineItems[0] || { id: "1", name: "", type: "Pills", timing: "M - N - N" }), amount: target }]);
      }
    } else if (type === "split") {
      setIncludeConsultFee(false);
      setConsultationFee(0);
      setIncludeMedicineFee(true);
      if (medicineItems.length <= 1) {
        setMedicineItems([{ ...(medicineItems[0] || { id: "1", name: "", type: "Pills", timing: "M - N - N" }), amount: target }]);
      }
    }
  };

  const handleConsultFeeChange = (val: number) => {
    const target = targetAmount || 0;
    if (paymentType === "split") {
      const clampedConsult = Math.max(0, Math.min(val, target));
      setConsultationFee(clampedConsult);
      const remainingMed = Math.max(0, target - clampedConsult);
      if (medicineItems.length <= 1) {
        setMedicineItems([{ ...(medicineItems[0] || { id: "1", name: "", type: "Pills", timing: "M - N - N" }), amount: remainingMed }]);
      } else {
        const diff = remainingMed - totalMedicineAmount;
        setMedicineItems((prev) =>
          prev.map((m, idx) => (idx === 0 ? { ...m, amount: Math.max(0, (Number(m.amount) || 0) + diff) } : m))
        );
      }
      return;
    }
    const clampedVal = target > 0 ? Math.min(val, target) : val;
    setConsultationFee(clampedVal);
  };

  const handleMedicineFeeInputChange = (val: number) => {
    const target = targetAmount || 0;
    if (paymentType === "split") {
      const clampedMed = Math.max(0, Math.min(val, target));
      const remainingConsult = Math.max(0, target - clampedMed);
      setConsultationFee(remainingConsult);
      if (medicineItems.length <= 1) {
        setMedicineItems([{ ...(medicineItems[0] || { id: "1", name: "", type: "Pills", timing: "M - N - N" }), amount: clampedMed }]);
      } else {
        const diff = clampedMed - totalMedicineAmount;
        setMedicineItems((prev) =>
          prev.map((m, idx) => (idx === 0 ? { ...m, amount: Math.max(0, (Number(m.amount) || 0) + diff) } : m))
        );
      }
      return;
    }
    const effectiveVal = target > 0 ? Math.min(val, target) : val;
    if (medicineItems.length <= 1) {
      setMedicineItems([{ ...(medicineItems[0] || { id: "1", name: "", type: "Pills", timing: "M - N - N" }), amount: effectiveVal }]);
    }
  };

  // Toggling Consultation checkbox
  const handleToggleConsult = (checked: boolean) => {
    setIncludeConsultFee(checked);
    const target = targetAmount || 0;
    if (!checked) {
      setConsultationFee(0);
      if (includeMedicineFee) {
        if (medicineItems.length <= 1) {
          setMedicineItems([{ ...medicineItems[0], amount: target }]);
        }
      }
    } else {
      if (includeMedicineFee) {
        const half = Math.round(target / 2);
        setConsultationFee(half);
        if (medicineItems.length <= 1) {
          setMedicineItems([{ ...medicineItems[0], amount: target - half }]);
        }
      } else {
        setConsultationFee(target);
      }
    }
  };

  // Toggling Medicine checkbox
  const handleToggleMedicine = (checked: boolean) => {
    setIncludeMedicineFee(checked);
    const target = targetAmount || 0;
    if (!checked) {
      if (includeConsultFee) {
        setConsultationFee(target);
      }
    } else {
      if (includeConsultFee) {
        const half = Math.round(target / 2);
        setConsultationFee(half);
        if (medicineItems.length <= 1) {
          setMedicineItems([{ ...medicineItems[0], amount: target - half }]);
        }
      } else {
        if (medicineItems.length <= 1) {
          setMedicineItems([{ ...medicineItems[0], amount: target }]);
        }
      }
    }
  };

  // --- DURATION OPTIONS ---
  const DURATION_OPTIONS = ["1 Month", "2 Months", "3 Months", "4 Months", "6 Months"];

  // --- CALCULATIONS ---
  const totalMedicineAmount = useMemo(() => {
    if (!includeMedicineFee) return 0;
    return medicineItems.reduce((acc, item) => acc + (Number(item.amount) || 0), 0);
  }, [includeMedicineFee, medicineItems]);

  const subTotalAmount = useMemo(() => {
    const cFee = isTelecallerPrePaid ? 0 : (includeConsultFee ? Number(consultationFee) || 0 : 0);
    const mFee = totalMedicineAmount;
    const dFee = (!isPackageMode && canChargeDiet && includeDietFee) ? Number(dietFee) || 0 : 0;
    const oFee = Number(otherCharges) || 0;
    const prevFee = includePreviousDue ? Number(previousPendingBalance) || 0 : 0;
    return cFee + mFee + dFee + oFee + prevFee;
  }, [includeConsultFee, consultationFee, totalMedicineAmount, canChargeDiet, includeDietFee, dietFee, isPackageMode, otherCharges, includePreviousDue, previousPendingBalance]);

  const grandTotalDue = useMemo(() => {
    if (isPackageMode) {
      return Number(packageInstallmentAmount) || 0;
    }
    return Math.max(0, subTotalAmount - (Number(discount) || 0));
  }, [isPackageMode, packageInstallmentAmount, subTotalAmount, discount]);

  // Auto-sync amountPaidNow when grandTotalDue changes if pay later is not customized
  useEffect(() => {
    if (!isPayLater) {
      setAmountPaidNow(grandTotalDue);
    }
  }, [grandTotalDue, isPayLater]);

  const effectivePaidToday = isPayLater ? Math.min(grandTotalDue, Number(amountPaidNow) || 0) : grandTotalDue;
  const calculatedPayLater = isPayLater ? Math.max(0, grandTotalDue - effectivePaidToday) : 0;

  // --- MEDICINE ITEMS HANDLERS ---
  const handleAddMedicineRow = () => {
    setMedicineItems((prev) => [
      ...prev,
      {
        id: Date.now().toString(),
        name: "",
        type: "Pills",
        timing: "Twice daily",
        amount: 0,
      },
    ]);
  };

  const handleRemoveMedicineRow = (id: string) => {
    setMedicineItems((prev) => prev.filter((m) => m.id !== id));
  };

  const handleUpdateMedicine = (id: string, field: keyof MedicineItem, value: any) => {
    let finalValue = value;
    if (field === "amount") {
      const num = Math.max(0, Number(value) || 0);
      const target = targetAmount || 0;
      if (target > 0) {
        const maxAllowed = paymentType === "split" && includeConsultFee
          ? Math.max(0, target - consultationFee)
          : target;
        const otherItemsSum = medicineItems
          .filter((m) => m.id !== id)
          .reduce((acc, m) => acc + (Number(m.amount) || 0), 0);
        finalValue = Math.min(num, Math.max(0, maxAllowed - otherItemsSum));
      } else {
        finalValue = num;
      }
    }
    setMedicineItems((prev) =>
      prev.map((m) => (m.id === id ? { ...m, [field]: finalValue } : m))
    );
  };

  // --- RAZORPAY CARD GATEWAY HANDLER ---
  const handleOpenRazorpayCard = async (customAmount?: number) => {
    if (!appointment) return;
    const defaultTarget = isMultiPayApplicable && isMultiPayEnabled ? multiPayGrandTotal : effectivePaidToday;
    const chargeAmount = typeof customAmount === "number" && customAmount > 0 ? customAmount : defaultTarget;
    setIsCardProcessing(true);
    try {
      const res = await fetch("/api/reception/razorpay/create-order", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          appointmentId: appointment.id,
          amount: chargeAmount,
          patientName: appointment.patientName,
          phone: appointment.phoneNumber || appointment.phone,
          description: `Card payment for ${appointment.patientName || "Patient"}`,
        }),
      });
      const orderData = await res.json();
      if (!orderData.success) {
        alert(orderData.error || "Failed to initialize Razorpay Card payment.");
        setIsCardProcessing(false);
        return;
      }

      setCardPaymentLinkData({
        orderId: orderData.orderId,
        paymentLinkId: orderData.paymentLinkId,
        paymentLinkUrl: orderData.paymentLinkUrl,
        amount: chargeAmount,
      });

      if (!(window as any).Razorpay) {
        const script = document.createElement("script");
        script.src = "https://checkout.razorpay.com/v1/checkout.js";
        script.async = true;
        await new Promise((resolve, reject) => {
          script.onload = resolve;
          script.onerror = reject;
          document.body.appendChild(script);
        });
      }

      const options = {
        key: orderData.keyId,
        amount: orderData.amountInPaise,
        currency: "INR",
        name: "Spiritual Homeopathy",
        description: `Fee Collection Card - ${appointment.patientName || "Patient"}`,
        order_id: orderData.orderId,
        prefill: {
          name: appointment.patientName || "",
          contact: (appointment.phoneNumber || appointment.phone || "").replace(/\D/g, "").slice(-10),
        },
        theme: { color: "#0284c7" },
        handler: async function (response: any) {
          alert(`Razorpay Card Payment of ₹${chargeAmount} authorized! Ref ID: ${response.razorpay_payment_id}`);
          if (paymentMode === "Split") {
            setIsSplitCardPaid(true);
            setSplitCardRef(response.razorpay_payment_id || "PAID");
          } else if (isMultiPayApplicable && isMultiPayEnabled) {
            await handleConfirmMultiPayment("Card");
          } else {
            await handleConfirmPayment("Card");
          }
        },
        modal: {
          ondismiss: function () {
            setIsCardProcessing(false);
          },
        },
      };

      const rzp = new (window as any).Razorpay(options);
      rzp.open();
    } catch (err: any) {
      console.error("Razorpay card checkout error:", err);
      alert(err.message || "Failed to open Razorpay Card gateway.");
    } finally {
      setIsCardProcessing(false);
    }
  };

  // Auto-poll Razorpay Card / Payment Link status on Web
  useEffect(() => {
    if (!isOpen || currentStep !== "collect_fee" || paymentMode !== "Card" || !cardPaymentLinkData?.paymentLinkId || !appointment?.id) {
      return;
    }
    let active = true;
    const poll = async () => {
      try {
        const p = new URLSearchParams({
          amount: String(cardPaymentLinkData.amount || grandTotalDue),
          appointmentId: appointment.id,
          method: "card",
        });
        if (cardPaymentLinkData.orderId) p.set("orderId", cardPaymentLinkData.orderId);
        if (cardPaymentLinkData.paymentLinkId) p.set("paymentLinkId", cardPaymentLinkData.paymentLinkId);
        if (isPreConsultOnline) p.set("preConsultationPayment", "true");
        const res = await fetch(`/api/reception/razorpay/check-status?${p.toString()}`, { cache: "no-store" });
        const data = await res.json();
        if (active && data?.success && data?.isPaid) {
          setCardPaymentLinkData(null);
          if (isMultiPayApplicable && isMultiPayEnabled) {
            await handleConfirmMultiPayment("Card");
          } else {
            await handleConfirmPayment("Card");
          }
        }
      } catch {
        // silent
      }
    };
    const id = setInterval(poll, 3000);
    return () => {
      active = false;
      clearInterval(id);
    };
  }, [isOpen, currentStep, paymentMode, cardPaymentLinkData?.paymentLinkId, cardPaymentLinkData?.orderId, appointment?.id]);

  // --- CONFIRM PAYMENT HANDLER ---
  const handleConfirmPayment = async (overrideMode?: string) => {
    if (!appointment) return;

    if (!hasPrescription) {
      alert("Prescription is mandatory to collect fee. Please upload or save the prescription in the patient file first.");
      return;
    }

    const calculatedPreviousDue = includePreviousDue ? Number(previousPendingBalance) || 0 : 0;
    const effectiveMode = overrideMode || paymentMode;

    if (effectiveMode === "Free" && effectivePaidToday > 0) {
      alert("Free payment option can only be used when the payable amount is ₹0.");
      return;
    }

    if (effectiveMode === "Split") {
      const activeCash = optedSplitModes.includes("cash") ? (splitCash || 0) : 0;
      const activeCounterUpi = optedSplitModes.includes("counterUpi") ? (splitCounterUpi || 0) : 0;
      const activeUpi = optedSplitModes.includes("upi") ? (splitUpi || 0) : 0;
      const activeCard = optedSplitModes.includes("card") ? (splitCard || 0) : 0;
      const splitAllocated = activeCash + activeCounterUpi + activeUpi + activeCard;

      if (splitAllocated !== effectivePaidToday) {
        alert(
          `Split payment amounts (₹${splitAllocated}) must equal the amount paid today (₹${effectivePaidToday}). Difference: ₹${Math.abs(effectivePaidToday - splitAllocated)}.`
        );
        return;
      }

      if (optedSplitModes.includes("upi") && splitUpi > 0 && !isSplitUpiPaid) {
        alert(`Online UPI payment of ₹${splitUpi} has not been completed. Please scan Razorpay QR or verify payment.`);
        return;
      }

      if (optedSplitModes.includes("card") && splitCard > 0 && !isSplitCardPaid) {
        alert(`Card payment of ₹${splitCard} has not been authorized. Please process via Razorpay Card or swipe on POS terminal.`);
        return;
      }
    }

    setIsSubmitting(true);
    try {
      const generatedInvoiceId =
        appointment.invoiceId || `INV-${Date.now().toString().slice(-6)}`;
      const nowIso = new Date().toISOString();
      const phoneNum = (appointment.phoneNumber || appointment.phone || "").replace(/\D/g, "").slice(-10);

      const validWebMeds = (Array.isArray(medicineItems) ? medicineItems : []).filter(
        (m) =>
          (m.name && m.name.trim().length > 0) ||
          Number(m.amount) > 0 ||
          (m.type && m.type.toLowerCase() === "reserve") ||
          (m.timing && m.timing.toLowerCase() === "reserve")
      );
      const webMedsToSend = validWebMeds.length > 0
        ? validWebMeds
        : (!isPackageMode && (includeMedicineFee || paymentType === "consult_and_med") ? medicineItems : []);

      const invoicePayload = {
        appointmentId: appointment.id,
        patientName: appointment.patientName,
        phoneNumber: phoneNum,
        phone: phoneNum,
        registrationId: appointment.registrationId || appointment.patientId || "SPH-REC-001",
        doctorName: appointment.doctorName || "Dr. Prashant K Vaidya",
        branch: appointment.branch || "KPHB Branch",
        appointmentDate: appointment.appointmentDate || nowIso.split("T")[0],
        timeSlot: appointment.timeSlot || "02:30 PM",
        paymentType: isPackageMode ? "package" : paymentType,
        consultationFee: isPackageMode ? 0 : isTelecallerPrePaid ? telecallerConsultAmt : (includeConsultFee ? Number(consultationFee) || 0 : 0),
        medicineFee: isPackageMode ? 0 : totalMedicineAmount,
        medicineDuration: (!isPackageMode && (includeMedicineFee || paymentType === "consult_and_med")) ? medicineDuration : undefined,
        medicines: webMedsToSend,
        medicinesList: webMedsToSend,
        dietFee: isPackageMode ? 0 : (canChargeDiet && includeDietFee ? (Number(dietFee) || 0) : 0),
        dietPlanFee: isPackageMode ? 0 : (canChargeDiet && includeDietFee ? (Number(dietFee) || 0) : 0),
        otherCharges: Number(otherCharges) || 0,
        discount: (!isPackageMode) ? (Number(discount) || 0) : 0,
        discountReason: (!isPackageMode) ? (discountReason || undefined) : undefined,
        totalPaid: effectivePaidToday,
        totalAmountDue: grandTotalDue,
        payLaterAmount: calculatedPayLater,
        previousDuePaid: calculatedPreviousDue,
        dueDate: isPayLater ? new Date(Date.now() + 7 * 86400000).toISOString().split("T")[0] : undefined,
        payLaterNotes: isPayLater ? payLaterNotes : undefined,
        hasPackage: isPackageMode,
        prescriptionImages: rxImages,
        isRegularBilling: !isPackageMode,
        skipPackagePayment: !isPackageMode,
        packageInstallmentPaid: isPackageMode ? effectivePaidToday : undefined,
        paymentMode: effectiveMode,
        paymentMethod: effectiveMode,
        splitDetails: effectiveMode === "Split" ? {
          upi: optedSplitModes.includes("upi") ? splitUpi : 0,
          cash: optedSplitModes.includes("cash") ? splitCash : 0,
          card: optedSplitModes.includes("card") ? splitCard : 0,
          counterUpi: optedSplitModes.includes("counterUpi") ? splitCounterUpi : 0,
          upiTxId: splitUpiRef || undefined,
          cardTxId: splitCardRef || undefined,
        } : undefined,
        paidAt: nowIso,
        invoiceId: generatedInvoiceId,
        isFeeCollected: true,
        preConsultationPayment: isPreConsultOnline,
        status: isPreConsultOnline ? (appointment?.status || "SCHEDULED") : "COMPLETED",
      };

      if (onSubmitPayment) {
        const submitRes = await onSubmitPayment(invoicePayload);
        if (submitRes && submitRes.success === false) {
          throw new Error((submitRes as any).error || "Payment recording failed");
        }
      } else {
        // Direct fallback to API
        const res = await fetch("/api/reception/payment", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(invoicePayload),
        });
        const data = await res.json();
        if (!data.success) {
          throw new Error(data.error || "Payment recording failed");
        }
      }

      setCompletedInvoice({ ...appointment, ...invoicePayload });
      setCurrentStep("invoice_receipt");
    } catch (err: any) {
      console.error("Payment checkout error:", err);
      alert(err.message || "Failed to record payment. Please try again.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSendToPatientApp = async (targetAmount: number) => {
    if (!appointment?.id) return;
    if (!hasPrescription) {
      alert("Prescription is mandatory before sending payment request.");
      return;
    }
    if (targetAmount <= 0) {
      alert("Amount due must be greater than ₹0 to send to Patient App.");
      return;
    }
    setIsSubmitting(true);
    try {
      const validMeds = (Array.isArray(medicineItems) ? medicineItems : []).filter(
        (m) =>
          (m.name && m.name.trim().length > 0) ||
          Number(m.amount) > 0 ||
          (m.type && m.type.toLowerCase() === "reserve") ||
          (m.timing && m.timing.toLowerCase() === "reserve")
      );
      const webMedsToSend =
        validMeds.length > 0
          ? validMeds
          : !isPackageMode && (includeMedicineFee || paymentType === "consult_and_med")
            ? medicineItems
            : [];
      const res = await fetch("/api/reception/payment", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          appointmentId: appointment.id,
          paymentType: isPackageMode ? "package" : paymentType,
          consultationFee: isPackageMode ? 0 : isTelecallerPrePaid ? telecallerConsultAmt : (includeConsultFee ? Number(consultationFee) || 0 : 0),
          medicineFee: isPackageMode ? 0 : totalMedicineAmount,
          dietPlanFee: isPackageMode ? 0 : (canChargeDiet && includeDietFee ? Number(dietFee) || 0 : 0),
          otherCharges: Number(otherCharges) || 0,
          discount: !isPackageMode ? Number(discount) || 0 : 0,
          discountReason: !isPackageMode ? discountReason || undefined : undefined,
          totalAmountDue: targetAmount,
          paymentMethod: "SEND_TO_APP",
          paymentMode: "Send Pay to app",
          medicines: webMedsToSend,
          medicinesList: webMedsToSend,
          medicineDuration: !isPackageMode && (includeMedicineFee || paymentType === "consult_and_med") ? medicineDuration : undefined,
        }),
      });
      const data = await res.json();
      if (res.ok && data?.success) {
        setAppPayStatus("waiting");
      } else {
        alert(data?.error || "Failed to send payment request to Patient App.");
      }
    } catch (err: any) {
      alert(err?.message || "Failed to send payment request.");
    } finally {
      setIsSubmitting(false);
    }
  };

  // --- BROWSER PRINT RECEIPT ---
  const handlePrintReceipt = () => {
    window.print();
  };

  // Guard: ONLY return after all hooks are evaluated
  if (!isOpen || !appointment) {
    return null;
  }

  const activeInvoice = completedInvoice || appointment;

  // --- SHARE OFFICIAL INVOICE RECEIPT PDF ATTACHMENT (NO PLAIN TEXT) ---
  const handleShareWhatsApp = async () => {
    setSharingPdf(true);
    try {
      await shareInvoicePDF({
        invoiceId: activeInvoice.invoiceId || "INV-RECEIPT",
        patientName: activeInvoice.patientName || appointment.patientName || "Patient",
        phone: cleanPhone,
        doctorName: activeInvoice.doctorName || appointment.doctorName || "Dr. Prashant K Vaidya",
        branch: activeInvoice.branch || appointment.branch || "KPHB Branch",
        appointmentDate: activeInvoice.appointmentDate || appointment.appointmentDate,
        timeSlot: activeInvoice.timeSlot || appointment.timeSlot,
        totalPaid: activeInvoice.totalPaid ?? activeInvoice.totalAmountDue ?? grandTotalDue,
        totalAmountDue: activeInvoice.totalAmountDue ?? grandTotalDue,
        payLaterAmount: activeInvoice.payLaterAmount,
        paymentMode: activeInvoice.paymentMode || paymentMode,
        paymentMethod: activeInvoice.paymentMethod,
        consultationFee: activeInvoice.consultationFee,
        medicineFee: activeInvoice.medicineFee,
        medicineDuration: activeInvoice.medicineDuration || medicineDuration,
        medicines: activeInvoice.medicines || activeInvoice.medicinesList || medicineItems,
        medicinesList: activeInvoice.medicines || activeInvoice.medicinesList || medicineItems,
        dietFee: activeInvoice.dietFee || activeInvoice.dietPlanFee || dietFee,
        dietPlanFee: activeInvoice.dietFee || activeInvoice.dietPlanFee || dietFee,
        otherCharges: activeInvoice.otherCharges || otherCharges,
        previousDuePaid: activeInvoice.previousDuePaid || (includePreviousDue ? previousPendingBalance : 0),
        discount: activeInvoice.discount || discount,
        discountReason: activeInvoice.discountReason || discountReason,
        packageName: activeInvoice.packageName,
        hasPackage: activeInvoice.hasPackage || isPackageMode,
        packageInstallmentPaid: activeInvoice.packageInstallmentPaid,
        paidAt: activeInvoice.paidAt,
      });
    } catch (err) {
      console.error("Failed to share invoice PDF:", err);
      handleDownloadInvoicePDF();
    } finally {
      setSharingPdf(false);
    }
  };

  const handleDownloadInvoicePDF = () => {
    downloadInvoicePDF({
      invoiceId: activeInvoice.invoiceId || "INV-RECEIPT",
      patientName: activeInvoice.patientName || appointment.patientName || "Patient",
      phone: cleanPhone,
      doctorName: activeInvoice.doctorName || appointment.doctorName || "Dr. Prashant K Vaidya",
      branch: activeInvoice.branch || appointment.branch || "KPHB Branch",
      appointmentDate: activeInvoice.appointmentDate || appointment.appointmentDate,
      timeSlot: activeInvoice.timeSlot || appointment.timeSlot,
      totalPaid: activeInvoice.totalPaid ?? activeInvoice.totalAmountDue ?? grandTotalDue,
      totalAmountDue: activeInvoice.totalAmountDue ?? grandTotalDue,
      payLaterAmount: activeInvoice.payLaterAmount,
      paymentMode: activeInvoice.paymentMode || paymentMode,
      paymentMethod: activeInvoice.paymentMethod,
      consultationFee: activeInvoice.consultationFee,
      medicineFee: activeInvoice.medicineFee,
      medicineDuration: activeInvoice.medicineDuration || medicineDuration,
      medicines: activeInvoice.medicines || activeInvoice.medicinesList || medicineItems,
      medicinesList: activeInvoice.medicines || activeInvoice.medicinesList || medicineItems,
      dietFee: activeInvoice.dietFee || activeInvoice.dietPlanFee || dietFee,
      dietPlanFee: activeInvoice.dietFee || activeInvoice.dietPlanFee || dietFee,
      otherCharges: activeInvoice.otherCharges || otherCharges,
      previousDuePaid: activeInvoice.previousDuePaid || (includePreviousDue ? previousPendingBalance : 0),
      discount: activeInvoice.discount || discount,
      discountReason: activeInvoice.discountReason || discountReason,
      packageName: activeInvoice.packageName,
      hasPackage: activeInvoice.hasPackage || isPackageMode,
      packageInstallmentPaid: activeInvoice.packageInstallmentPaid,
      paidAt: activeInvoice.paidAt,
    });
  };

  const formatPaymentModeForInvoice = (mode: string = "") => {
    const upper = (mode || "").toUpperCase();
    if (upper.includes("UPI")) return "UPI";
    if (upper.includes("CASH")) return "CASH";
    if (upper.includes("CARD")) return "CARD";
    return upper || "UPI";
  };

  // Format issued date
  const issuedDateObj = activeInvoice.paidAt ? new Date(activeInvoice.paidAt) : new Date();
  const formattedIssuedDate = `${issuedDateObj.toLocaleDateString("en-GB")}, ${issuedDateObj.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", second: "2-digit", hour12: true })}`;

  const displayTotal = Number(
    activeInvoice.totalPaid ?? activeInvoice.totalAmountDue ?? grandTotalDue
  ).toFixed(2);

  const displayPaymentMode = formatPaymentModeForInvoice(activeInvoice.paymentMode || activeInvoice.paymentMethod || paymentMode);

  const renderPaymentMethodDetails = (
    targetAmount: number,
    onConfirmMode: (mode: string) => void,
    requireRxCheck: boolean
  ) => (
    <>
      {/* SEND PAY TO APP LIVE TRACKER, CANCEL & ACKNOWLEDGEMENT */}
      {paymentMode === "Send Pay to app" && (
        <div className="mt-3 bg-slate-50 border-2 border-slate-300 rounded-2xl p-4 space-y-3 animate-in fade-in duration-200">
          <div className="flex items-center justify-between flex-wrap gap-2">
            <div className="flex items-center gap-2.5">
              <div className={`w-9 h-9 rounded-xl text-white flex items-center justify-center shadow-xs ${appPayStatus === "paid" ? "bg-emerald-600" : "bg-sky-600"}`}>
                <Smartphone className="w-5 h-5" />
              </div>
              <div>
                <span className="font-black text-slate-900 text-xs block">
                  Send Pay to Patient App
                </span>
                <span className="text-[10.5px] text-slate-500 font-medium">
                  Amount: <strong className="text-slate-900">₹{targetAmount.toLocaleString()}</strong> • Only {appointment?.patientName || "this patient"} gets notified
                </span>
              </div>
            </div>
          </div>

          {appPayStatus === "idle" && (
            <button
              type="button"
              disabled={isSubmitting || targetAmount <= 0}
              onClick={() => handleSendToPatientApp(targetAmount)}
              className="w-full py-2.5 px-4 rounded-xl bg-sky-600 hover:bg-sky-700 text-white font-extrabold text-xs shadow-xs transition cursor-pointer disabled:opacity-50"
            >
              {isSubmitting ? "Sending to Patient App..." : `Send Payment Request (₹${targetAmount.toLocaleString()})`}
            </button>
          )}

          {appPayStatus === "waiting" && (
            <div className="bg-white rounded-xl border border-amber-200 p-3 space-y-2.5">
              <div className="flex items-center gap-2 text-xs font-extrabold text-amber-800">
                <span className="w-2.5 h-2.5 rounded-full bg-amber-500 animate-ping" />
                <span>Pending Payment — Waiting for {appointment?.patientName || "patient"} to pay ₹{targetAmount.toLocaleString()} in Patient App...</span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={async () => {
                    if (!appointment?.id) return;
                    const r = await fetch(`/api/reception/payment?appointmentId=${encodeURIComponent(appointment.id)}`, { cache: "no-store" });
                    const d = await r.json().catch(() => null);
                    if (d?.paid) {
                      setAppPayStatus("paid");
                      setAppPaidAppointment(d.appointment);
                    } else {
                      alert("Payment is still pending in Patient App.");
                    }
                  }}
                  className="flex-1 py-2 px-3 rounded-lg bg-sky-100 hover:bg-sky-200 text-sky-900 font-bold text-[11px] transition cursor-pointer flex items-center justify-center gap-1"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Check Status</span>
                </button>
                <button
                  type="button"
                  disabled={isCancellingAppPay}
                  onClick={async () => {
                    if (!appointment?.id) return;
                    setIsCancellingAppPay(true);
                    try {
                      await fetch(`/api/reception/payment?appointmentId=${encodeURIComponent(appointment.id)}`, { method: "DELETE" });
                      setAppPayStatus("idle");
                      setPaymentMode("Counter UPI");
                    } finally {
                      setIsCancellingAppPay(false);
                    }
                  }}
                  className="flex-1 py-2 px-3 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 font-bold text-[11px] transition cursor-pointer"
                >
                  {isCancellingAppPay ? "Cancelling..." : "Cancel & Change Method"}
                </button>
              </div>
            </div>
          )}

          {appPayStatus === "paid" && (
            <div className="bg-emerald-50 border border-emerald-300 rounded-xl p-3 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
              <div>
                <p className="text-xs font-black text-emerald-900">
                  Payment Received via Patient App ✓ (₹{(appPaidAppointment?.totalPaid ?? targetAmount).toLocaleString()})
                </p>
                <p className="text-[10.5px] font-semibold text-emerald-700">
                  Click &quot;Confirm &amp; Generate Bill&quot; below to complete.
                </p>
              </div>
            </div>
          )}
        </div>
      )}

      {/* RAZORPAY DYNAMIC QR CODE DISPLAY - ONLY FOR ONLINE UPI / QR CODE */}
      {paymentMode === "UPI / QR Code" && (
        <div className="mt-3 bg-sky-50/90 border-2 border-sky-400 rounded-2xl p-4 shadow-sm space-y-3 animate-in fade-in duration-200">
          <div className="flex items-center justify-between flex-wrap gap-2">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-sky-600 text-white flex items-center justify-center shadow-xs">
                <QrCode className="w-5 h-5" />
              </div>
              <div>
                <span className="font-black text-slate-900 text-xs block">
                  Razorpay Dynamic UPI QR Code
                </span>
                <span className="text-[10.5px] text-slate-500 font-medium">
                  Amount: <strong className="text-slate-900">₹{targetAmount.toLocaleString()}</strong> • Auto-detects payment when scanned
                </span>
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                setRazorpayQRAmount(targetAmount);
                setIsRazorpayQROpen(true);
              }}
              className="py-1.5 px-3 rounded-lg bg-sky-600 hover:bg-sky-700 text-white font-extrabold text-[11px] shadow-xs transition cursor-pointer flex items-center gap-1.5 whitespace-nowrap"
            >
              <QrCode className="w-3.5 h-3.5" />
              <span>Open Full Screen QR</span>
            </button>
          </div>

          {/* Dynamic Razorpay QR launcher (avoids untracked static VPA QR) */}
          <div className="flex flex-col sm:flex-row items-center justify-between gap-3 bg-white p-3.5 rounded-xl border border-sky-200">
            <div className="space-y-1 text-left">
              <div className="flex items-center gap-2 text-xs font-bold text-sky-800">
                <span className="w-2.5 h-2.5 rounded-full bg-sky-500 animate-pulse" />
                <span>Click &quot;Open Full Screen QR&quot; to generate live Razorpay QR</span>
              </div>
              <p className="text-[11px] text-slate-600">
                Generates a tracked <strong>₹{targetAmount.toLocaleString()}</strong> Razorpay UPI QR that auto-accepts as soon as the patient pays via <strong>GPay, PhonePe, Paytm, or CRED</strong>.
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setRazorpayQRAmount(targetAmount);
                setIsRazorpayQROpen(true);
              }}
              className="py-2 px-3.5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white font-extrabold text-xs transition cursor-pointer flex items-center gap-1.5 shrink-0 shadow-xs"
            >
              <QrCode className="w-3.5 h-3.5" />
              <span>Generate QR</span>
            </button>
          </div>
        </div>
      )}

      {/* COUNTER UPI (SAME AS CASH) */}
      {paymentMode === "Counter UPI" && (
        <div className="mt-3 bg-sky-50/60 border border-sky-200 rounded-2xl p-4 shadow-xs space-y-2.5 animate-in fade-in duration-200">
          <div className="flex items-center justify-between flex-wrap gap-2">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-sky-600 text-white flex items-center justify-center shadow-xs">
                <Smartphone className="w-5 h-5" />
              </div>
              <div>
                <span className="font-black text-slate-900 text-xs block">
                  Counter UPI (Clinic Desk QR)
                </span>
                <span className="text-[10.5px] text-slate-500 font-medium">
                  Patient scans printed static QR on reception desk • Handled same as Cash
                </span>
              </div>
            </div>
            <span className="px-2.5 py-1 rounded-md text-[10px] font-extrabold bg-sky-100 text-sky-800 border border-sky-200">
              DIRECT DESK
            </span>
          </div>
          <div className="bg-white rounded-xl p-3 border border-sky-200/80 text-xs text-slate-700 font-medium leading-relaxed">
            • Patient scans clinic counter static QR code directly. Collect <strong className="text-slate-900">₹{targetAmount.toLocaleString()}</strong> at reception.
            <br />
            • Click <strong>&quot;Complete &amp; Print Bill&quot;</strong> below to confirm (No online gateway popup).
          </div>
        </div>
      )}

      {/* CARD PAYMENT DETAILS (RAZORPAY CARD / POS) */}
      {paymentMode === "Card" && (
        <div className="mt-3 bg-fuchsia-50/80 border-2 border-fuchsia-300 rounded-2xl p-4 shadow-sm space-y-3 animate-in fade-in duration-200">
          <div className="flex items-center justify-between flex-wrap gap-2">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-fuchsia-600 text-white flex items-center justify-center shadow-xs">
                <CreditCard className="w-5 h-5" />
              </div>
              <div>
                <span className="font-black text-slate-900 text-xs block">
                  Razorpay Card / POS Payment
                </span>
                <span className="text-[10.5px] text-slate-500 font-medium">
                  Enter card details or pay via Razorpay Card Gateway
                </span>
              </div>
            </div>
            <span className="px-2.5 py-1 rounded-md text-[10px] font-extrabold bg-fuchsia-100 text-fuchsia-800 border border-fuchsia-200">
              CARD
            </span>
          </div>

          {/* Card input fields */}
          <div className="bg-white p-3 rounded-xl border border-fuchsia-200 space-y-2.5">
            <div>
              <label className="block text-[11px] font-bold text-slate-700 mb-1">
                Card Number
              </label>
              <input
                type="text"
                value={cardNumber}
                onChange={(e) => {
                  const clean = e.target.value.replace(/\D/g, "").slice(0, 16);
                  const formatted = clean.match(/.{1,4}/g)?.join(" ") || clean;
                  setCardNumber(formatted);
                }}
                placeholder="4532 •••• •••• ••••"
                maxLength={19}
                className="w-full px-3 py-2 text-xs font-bold text-slate-800 border border-slate-300 rounded-lg focus:outline-hidden focus:border-fuchsia-500 focus:ring-1 focus:ring-fuchsia-500 tracking-wider"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[11px] font-bold text-slate-700 mb-1">
                  Expiry (MM/YY)
                </label>
                <input
                  type="text"
                  value={cardExpiry}
                  onChange={(e) => {
                    const clean = e.target.value.replace(/\D/g, "").slice(0, 4);
                    const formatted = clean.length > 2 ? `${clean.slice(0, 2)}/${clean.slice(2)}` : clean;
                    setCardExpiry(formatted);
                  }}
                  placeholder="MM/YY"
                  maxLength={5}
                  className="w-full px-3 py-2 text-xs font-bold text-slate-800 border border-slate-300 rounded-lg focus:outline-hidden focus:border-fuchsia-500 focus:ring-1 focus:ring-fuchsia-500"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-700 mb-1">
                  CVV
                </label>
                <input
                  type="password"
                  value={cardCvv}
                  onChange={(e) => setCardCvv(e.target.value.replace(/\D/g, "").slice(0, 4))}
                  placeholder="•••"
                  maxLength={4}
                  className="w-full px-3 py-2 text-xs font-bold text-slate-800 border border-slate-300 rounded-lg focus:outline-hidden focus:border-fuchsia-500 focus:ring-1 focus:ring-fuchsia-500"
                />
              </div>
            </div>

            <div className="pt-1 space-y-2">
              <button
                type="button"
                disabled={isCardProcessing}
                onClick={() => handleOpenRazorpayCard(targetAmount)}
                className="w-full py-2 px-3 rounded-lg bg-fuchsia-600 hover:bg-fuchsia-700 text-white font-extrabold text-xs shadow-xs transition cursor-pointer flex items-center justify-center gap-2"
              >
                <CreditCard className="w-4 h-4" />
                <span>{isCardProcessing ? "Opening Razorpay Gateway..." : "Pay via Razorpay Card Gateway (Card Details & OTP)"}</span>
              </button>

              {cardPaymentLinkData?.paymentLinkUrl && (
                <div className="p-3 rounded-xl bg-fuchsia-50/70 border border-fuchsia-200 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-extrabold text-fuchsia-800">
                      ⏳ Auto-detecting Razorpay Card Payment...
                    </span>
                    <span className="text-[10px] font-bold text-fuchsia-600">Live Polling</span>
                  </div>
                  <div className="text-[11px] font-mono text-sky-700 break-all bg-white px-2.5 py-1.5 rounded-lg border border-fuchsia-100">
                    {cardPaymentLinkData.paymentLinkUrl}
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        const cleanPhone = String(appointment?.phoneNumber || appointment?.phone || "").replace(/\D/g, "").slice(-10);
                        const msg = `Hello ${appointment?.patientName || "Patient"}, please complete your Card payment of ₹${cardPaymentLinkData.amount || grandTotalDue} for Spiritual Homeopathy Clinic using this Razorpay link:\n${cardPaymentLinkData.paymentLinkUrl}`;
                        window.open(
                          cleanPhone.length >= 10
                            ? `https://wa.me/91${cleanPhone}?text=${encodeURIComponent(msg)}`
                            : `https://wa.me/?text=${encodeURIComponent(msg)}`,
                          "_blank",
                          "noopener,noreferrer"
                        );
                      }}
                      className="py-1.5 px-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold text-[11px] cursor-pointer"
                    >
                      Share WhatsApp Link
                    </button>
                    <button
                      type="button"
                      disabled={isCheckingCardStatus}
                      onClick={async () => {
                        if (!appointment?.id) return;
                        setIsCheckingCardStatus(true);
                        try {
                          const p = new URLSearchParams({
                            amount: String(cardPaymentLinkData.amount || grandTotalDue),
                            appointmentId: appointment.id,
                            method: "card",
                          });
                          if (cardPaymentLinkData.orderId) p.set("orderId", cardPaymentLinkData.orderId);
                          if (cardPaymentLinkData.paymentLinkId) p.set("paymentLinkId", cardPaymentLinkData.paymentLinkId);
                          if (isPreConsultOnline) p.set("preConsultationPayment", "true");
                          const res = await fetch(`/api/reception/razorpay/check-status?${p.toString()}`, { cache: "no-store" });
                          const data = await res.json();
                          if (data?.success && data?.isPaid) {
                            setCardPaymentLinkData(null);
                            if (isMultiPayApplicable && isMultiPayEnabled) {
                              await handleConfirmMultiPayment("Card");
                            } else {
                              await handleConfirmPayment("Card");
                            }
                          } else {
                            alert("Card payment is not confirmed yet by Razorpay. Please complete payment and check again.");
                          }
                        } finally {
                          setIsCheckingCardStatus(false);
                        }
                      }}
                      className="py-1.5 px-2.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-extrabold text-[11px] cursor-pointer disabled:opacity-60"
                    >
                      {isCheckingCardStatus ? "Checking..." : "Check Status"}
                    </button>
                  </div>
                </div>
              )}

              <button
                type="button"
                disabled={isSubmitting}
                onClick={() => onConfirmMode("Card")}
                className="w-full py-2.5 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold text-xs shadow-xs transition cursor-pointer flex items-center justify-center gap-2"
              >
                <CheckCircle2 size={16} />
                <span>{isSubmitting ? "Completing Appointment..." : "Confirm Card Payment & Complete Appointment"}</span>
              </button>
            </div>
          </div>

          <p className="text-[10px] text-fuchsia-800 font-semibold text-center">
            Enter card details above or swipe on clinic POS machine, then click Complete below.
          </p>
        </div>
      )}

      {/* SPLIT BREAKDOWN INPUTS & PRESETS */}
      {paymentMode === "Split" && (
        <div className="mt-3 bg-sky-50/80 border-2 border-sky-400 rounded-2xl p-4 space-y-4 shadow-sm animate-in fade-in duration-200">
          <div className="flex items-center justify-between flex-wrap gap-2">
            <div className="flex items-center gap-2">
              <span className="w-6 h-6 rounded-lg bg-sky-600 text-white flex items-center justify-center font-black text-xs">
                ⚡
              </span>
              <div>
                <span className="font-black text-slate-900 text-xs block">
                  Split Payment Allocation
                </span>
                <span className="text-[10px] text-slate-500">
                  Amount to Pay Today: <strong className="text-slate-900">₹{targetAmount.toLocaleString()}</strong> — Opt-in modes, allocate amounts, and verify online payments
                </span>
              </div>
            </div>
            <div className="flex items-center gap-1.5 flex-wrap">
              <button
                type="button"
                onClick={() => {
                  setOptedSplitModes(["cash", "upi"]);
                  const half = Math.round(targetAmount / 2);
                  setSplitUpi(half);
                  setSplitCash(targetAmount - half);
                  setSplitCounterUpi(0);
                  setSplitCard(0);
                  setIsSplitUpiPaid(false);
                  setIsSplitCardPaid(false);
                }}
                className="text-[10px] font-extrabold px-2.5 py-1 rounded-md bg-white border border-sky-300 text-sky-800 hover:bg-sky-100 transition shadow-2xs cursor-pointer"
              >
                Cash + UPI
              </button>
              <button
                type="button"
                onClick={() => {
                  setOptedSplitModes(["cash", "card"]);
                  const half = Math.round(targetAmount / 2);
                  setSplitCard(half);
                  setSplitCash(targetAmount - half);
                  setSplitUpi(0);
                  setSplitCounterUpi(0);
                  setIsSplitUpiPaid(false);
                  setIsSplitCardPaid(false);
                }}
                className="text-[10px] font-extrabold px-2.5 py-1 rounded-md bg-white border border-sky-300 text-sky-800 hover:bg-sky-100 transition shadow-2xs cursor-pointer"
              >
                Cash + Card
              </button>
              <button
                type="button"
                onClick={() => {
                  setOptedSplitModes(["cash", "counterUpi"]);
                  const half = Math.round(targetAmount / 2);
                  setSplitCounterUpi(half);
                  setSplitCash(targetAmount - half);
                  setSplitUpi(0);
                  setSplitCard(0);
                  setIsSplitUpiPaid(false);
                  setIsSplitCardPaid(false);
                }}
                className="text-[10px] font-extrabold px-2.5 py-1 rounded-md bg-white border border-sky-300 text-sky-800 hover:bg-sky-100 transition shadow-2xs cursor-pointer"
              >
                Cash + Counter UPI
              </button>
              <button
                type="button"
                onClick={() => {
                  setOptedSplitModes(["cash", "counterUpi", "upi", "card"]);
                  const quarter = Math.round(targetAmount / 4);
                  setSplitCash(quarter);
                  setSplitCounterUpi(quarter);
                  setSplitUpi(quarter);
                  setSplitCard(targetAmount - (quarter * 3));
                }}
                className="text-[10px] font-extrabold px-2.5 py-1 rounded-md bg-white border border-sky-300 text-sky-800 hover:bg-sky-100 transition shadow-2xs cursor-pointer"
              >
                All 4 Options
              </button>
            </div>
          </div>

          {/* OPT-IN SELECTOR BUTTONS */}
          <div className="bg-white/90 p-3 rounded-xl border border-sky-200 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[10.5px] font-black uppercase tracking-wider text-slate-700">
                Step 1: Choose Modes to Split Between (Tap to Opt-in / Opt-out)
              </span>
              <span className="text-[10px] font-bold text-sky-700">
                {optedSplitModes.length} mode{optedSplitModes.length > 1 ? "s" : ""} opted
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {[
                { id: "cash", label: "Cash", icon: Banknote },
                { id: "counterUpi", label: "Counter UPI", icon: Smartphone },
                { id: "upi", label: "Online UPI (QR)", icon: QrCode },
                { id: "card", label: "Card / POS", icon: CreditCard },
              ].map((opt) => {
                const isOpted = optedSplitModes.includes(opt.id);
                const Icon = opt.icon;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => {
                      if (isOpted) {
                        if (optedSplitModes.length === 1) {
                          alert("At least one payment mode must be selected in Split.");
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
                        const rem = Math.max(0, targetAmount - currentSum);
                        if (rem > 0) {
                          if (opt.id === "cash") setSplitCash(rem);
                          else if (opt.id === "counterUpi") setSplitCounterUpi(rem);
                          else if (opt.id === "upi") setSplitUpi(rem);
                          else if (opt.id === "card") setSplitCard(rem);
                        }
                      }
                    }}
                    className={`py-2 px-2.5 rounded-xl border flex items-center justify-between text-xs font-black transition-all cursor-pointer ${isOpted
                      ? "bg-sky-50 border-sky-500 text-sky-950 shadow-xs ring-1 ring-sky-500"
                      : "bg-white border-slate-200 text-slate-400 hover:border-slate-300"
                      }`}
                  >
                    <div className="flex items-center gap-1.5">
                      <Icon className={`w-3.5 h-3.5 ${isOpted ? "text-sky-600" : "text-slate-400"}`} />
                      <span>{opt.label}</span>
                    </div>
                    <span
                      className={`w-4 h-4 rounded-full flex items-center justify-center text-[9.5px] font-black ${isOpted ? "bg-sky-600 text-white" : "border border-slate-300 text-transparent"
                        }`}
                    >
                      ✓
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* OPTED INPUT CARDS */}
          <div className="space-y-1">
            <span className="text-[10.5px] font-black uppercase tracking-wider text-slate-700 block">
              Step 2: Enter Amounts for Opted Modes
            </span>

            <div className={`grid grid-cols-1 ${optedSplitModes.length === 1 ? "sm:grid-cols-1" : optedSplitModes.length === 2 ? "sm:grid-cols-2" : optedSplitModes.length === 3 ? "sm:grid-cols-3" : "sm:grid-cols-2 lg:grid-cols-4"} gap-2.5`}>
              {/* 1. Cash (if opted) */}
              {optedSplitModes.includes("cash") && (
                <div className="bg-white p-3 rounded-xl border border-sky-200 shadow-2xs space-y-1.5">
                  <div className="flex items-center justify-between">
                    <label className="text-[11px] font-black text-slate-800 flex items-center gap-1">
                      <Banknote className="w-3.5 h-3.5 text-emerald-600" /> Cash
                    </label>
                    {(() => {
                      const alloc = (splitUpi || 0) + (splitCash || 0) + (splitCard || 0) + (splitCounterUpi || 0);
                      return targetAmount - alloc !== 0 && (
                        <button
                          type="button"
                          onClick={() => {
                            const rem = targetAmount - splitUpi - splitCard - splitCounterUpi;
                            setSplitCash(Math.max(0, rem));
                          }}
                          className="text-[9.5px] font-bold text-sky-700 underline cursor-pointer"
                        >
                          Fill Remaining
                        </button>
                      );
                    })()}
                  </div>
                  <div className="flex items-center gap-1 border border-slate-300 rounded-lg px-2.5 py-1.5 bg-slate-50 focus-within:ring-2 focus-within:ring-sky-500 bg-white">
                    <span className="text-slate-500 font-bold text-xs">₹</span>
                    <input
                      type="number"
                      min="0"
                      max={targetAmount}
                      value={splitCash || ""}
                      onChange={(e) => {
                        const raw = parseFloat(e.target.value) || 0;
                        const other = (optedSplitModes.includes("counterUpi") ? (splitCounterUpi || 0) : 0) +
                          (optedSplitModes.includes("upi") ? (splitUpi || 0) : 0) +
                          (optedSplitModes.includes("card") ? (splitCard || 0) : 0);
                        const maxAllowed = Math.max(0, targetAmount - other);
                        setSplitCash(Math.max(0, Math.min(maxAllowed, raw)));
                      }}
                      placeholder="0"
                      className="w-full font-black text-slate-900 text-sm focus:outline-none bg-transparent"
                    />
                  </div>
                  <span className="text-[9.5px] text-slate-400 block">
                    Counter Cash
                  </span>
                </div>
              )}

              {/* 2. Counter UPI (if opted) */}
              {optedSplitModes.includes("counterUpi") && (
                <div className="bg-white p-3 rounded-xl border border-sky-200 shadow-2xs space-y-1.5">
                  <div className="flex items-center justify-between">
                    <label className="text-[11px] font-black text-slate-800 flex items-center gap-1">
                      <Smartphone className="w-3.5 h-3.5 text-slate-800" /> Counter UPI
                    </label>
                    {(() => {
                      const alloc = (splitUpi || 0) + (splitCash || 0) + (splitCard || 0) + (splitCounterUpi || 0);
                      return targetAmount - alloc !== 0 && (
                        <button
                          type="button"
                          onClick={() => {
                            const rem = targetAmount - splitUpi - splitCard - splitCash;
                            setSplitCounterUpi(Math.max(0, rem));
                          }}
                          className="text-[9.5px] font-bold text-sky-700 underline cursor-pointer"
                        >
                          Fill Remaining
                        </button>
                      );
                    })()}
                  </div>
                  <div className="flex items-center gap-1 border border-slate-300 rounded-lg px-2.5 py-1.5 bg-slate-50 focus-within:ring-2 focus-within:ring-sky-500 bg-white">
                    <span className="text-slate-500 font-bold text-xs">₹</span>
                    <input
                      type="number"
                      min="0"
                      max={targetAmount}
                      value={splitCounterUpi || ""}
                      onChange={(e) => {
                        const raw = parseFloat(e.target.value) || 0;
                        const other = (optedSplitModes.includes("cash") ? (splitCash || 0) : 0) +
                          (optedSplitModes.includes("upi") ? (splitUpi || 0) : 0) +
                          (optedSplitModes.includes("card") ? (splitCard || 0) : 0);
                        const maxAllowed = Math.max(0, targetAmount - other);
                        setSplitCounterUpi(Math.max(0, Math.min(maxAllowed, raw)));
                      }}
                      placeholder="0"
                      className="w-full font-black text-slate-900 text-sm focus:outline-none bg-transparent"
                    />
                  </div>
                  <span className="text-[9.5px] text-slate-400 block">
                    Desk static QR (Same as Cash)
                  </span>
                </div>
              )}

              {/* 3. Online UPI (if opted) */}
              {optedSplitModes.includes("upi") && (
                <div className={`p-3 rounded-xl border shadow-2xs space-y-2 ${isSplitUpiPaid ? "bg-emerald-50/70 border-emerald-300" : "bg-white border-sky-300"
                  }`}>
                  <div className="flex items-center justify-between">
                    <label className="text-[11px] font-black text-slate-800 flex items-center gap-1">
                      <QrCode className="w-3.5 h-3.5 text-sky-600" /> Online UPI
                    </label>
                    {!isSplitUpiPaid && (() => {
                      const alloc = (splitUpi || 0) + (splitCash || 0) + (splitCard || 0) + (splitCounterUpi || 0);
                      return targetAmount - alloc !== 0 && (
                        <button
                          type="button"
                          onClick={() => {
                            const rem = targetAmount - splitCash - splitCard - splitCounterUpi;
                            setSplitUpi(Math.max(0, rem));
                          }}
                          className="text-[9.5px] font-bold text-sky-700 underline cursor-pointer"
                        >
                          Fill Remaining
                        </button>
                      );
                    })()}
                  </div>

                  <div className="flex items-center gap-1 border border-sky-300 rounded-lg px-2.5 py-1.5 bg-sky-50 focus-within:ring-2 focus-within:ring-sky-500">
                    <span className="text-sky-700 font-bold text-xs">₹</span>
                    <input
                      type="number"
                      min="0"
                      max={targetAmount}
                      disabled={isSplitUpiPaid}
                      value={splitUpi || ""}
                      onChange={(e) => {
                        const raw = parseFloat(e.target.value) || 0;
                        const other = (optedSplitModes.includes("cash") ? (splitCash || 0) : 0) +
                          (optedSplitModes.includes("counterUpi") ? (splitCounterUpi || 0) : 0) +
                          (optedSplitModes.includes("card") ? (splitCard || 0) : 0);
                        const maxAllowed = Math.max(0, targetAmount - other);
                        setSplitUpi(Math.max(0, Math.min(maxAllowed, raw)));
                      }}
                      placeholder="0"
                      className="w-full font-black text-slate-900 text-sm focus:outline-none bg-transparent disabled:opacity-60"
                    />
                  </div>

                  {/* Status / Action for Split UPI */}
                  {isSplitUpiPaid ? (
                    <div className="p-2 rounded-lg bg-emerald-100 border border-emerald-300 flex items-center justify-between">
                      <div className="flex items-center gap-1.5 text-emerald-900 font-extrabold text-[11px]">
                        <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                        <span>✓ ₹{splitUpi} UPI Paid</span>
                        {splitUpiRef && <span className="text-[9.5px] font-bold text-emerald-700">({splitUpiRef.slice(-6)})</span>}
                      </div>
                      <button
                        type="button"
                        onClick={() => { setIsSplitUpiPaid(false); setSplitUpiRef(""); }}
                        className="text-[9.5px] font-bold text-emerald-800 underline cursor-pointer hover:text-emerald-950"
                      >
                        Reset
                      </button>
                    </div>
                  ) : splitUpi > 0 ? (
                    <div className="space-y-1.5 pt-0.5">
                      <button
                        type="button"
                        onClick={() => {
                          setRazorpayQRAmount(splitUpi);
                          setIsRazorpayQROpen(true);
                        }}
                        className="w-full py-1.5 px-2 rounded-lg bg-sky-600 hover:bg-sky-700 text-white font-extrabold text-[10.5px] shadow-2xs transition flex items-center justify-center gap-1 cursor-pointer"
                      >
                        <QrCode className="w-3 h-3" />
                        <span>Pay ₹{splitUpi} via Razorpay QR</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setIsSplitUpiPaid(true);
                          setSplitUpiRef(`MANUAL-${Date.now().toString().slice(-4)}`);
                        }}
                        className="w-full py-1 rounded bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-[9.5px] transition cursor-pointer"
                      >
                        Mark Paid ✓
                      </button>
                    </div>
                  ) : null}
                </div>
              )}

              {/* 4. Card / POS (if opted) */}
              {optedSplitModes.includes("card") && (
                <div className={`p-3 rounded-xl border shadow-2xs space-y-2 ${isSplitCardPaid ? "bg-emerald-50/70 border-emerald-300" : "bg-white border-fuchsia-300"
                  }`}>
                  <div className="flex items-center justify-between">
                    <label className="text-[11px] font-black text-slate-800 flex items-center gap-1">
                      <CreditCard className="w-3.5 h-3.5 text-fuchsia-600" /> Card / POS
                    </label>
                    {!isSplitCardPaid && (() => {
                      const alloc = (splitUpi || 0) + (splitCash || 0) + (splitCard || 0) + (splitCounterUpi || 0);
                      return targetAmount - alloc !== 0 && (
                        <button
                          type="button"
                          onClick={() => {
                            const rem = targetAmount - splitCash - splitUpi - splitCounterUpi;
                            setSplitCard(Math.max(0, rem));
                          }}
                          className="text-[9.5px] font-bold text-fuchsia-700 underline cursor-pointer"
                        >
                          Fill Remaining
                        </button>
                      );
                    })()}
                  </div>

                  <div className="flex items-center gap-1 border border-fuchsia-300 rounded-lg px-2.5 py-1.5 bg-fuchsia-50 focus-within:ring-2 focus-within:ring-fuchsia-500">
                    <span className="text-fuchsia-700 font-bold text-xs">₹</span>
                    <input
                      type="number"
                      min="0"
                      max={targetAmount}
                      disabled={isSplitCardPaid}
                      value={splitCard || ""}
                      onChange={(e) => {
                        const raw = parseFloat(e.target.value) || 0;
                        const other = (optedSplitModes.includes("cash") ? (splitCash || 0) : 0) +
                          (optedSplitModes.includes("counterUpi") ? (splitCounterUpi || 0) : 0) +
                          (optedSplitModes.includes("upi") ? (splitUpi || 0) : 0);
                        const maxAllowed = Math.max(0, targetAmount - other);
                        setSplitCard(Math.max(0, Math.min(maxAllowed, raw)));
                      }}
                      placeholder="0"
                      className="w-full font-black text-slate-900 text-sm focus:outline-none bg-transparent disabled:opacity-60"
                    />
                  </div>

                  {/* Status / Action for Split Card */}
                  {isSplitCardPaid ? (
                    <div className="p-2 rounded-lg bg-emerald-100 border border-emerald-300 flex items-center justify-between">
                      <div className="flex items-center gap-1.5 text-emerald-900 font-extrabold text-[11px]">
                        <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                        <span>✓ ₹{splitCard} Card Authorized</span>
                        {splitCardRef && <span className="text-[9.5px] font-bold text-emerald-700">({splitCardRef.slice(-6)})</span>}
                      </div>
                      <button
                        type="button"
                        onClick={() => { setIsSplitCardPaid(false); setSplitCardRef(""); }}
                        className="text-[9.5px] font-bold text-emerald-800 underline cursor-pointer hover:text-emerald-950"
                      >
                        Reset
                      </button>
                    </div>
                  ) : splitCard > 0 ? (
                    <div className="space-y-1.5 pt-0.5">
                      <button
                        type="button"
                        disabled={isCardProcessing}
                        onClick={() => handleOpenRazorpayCard(splitCard)}
                        className="w-full py-1.5 px-2 rounded-lg bg-fuchsia-600 hover:bg-fuchsia-700 text-white font-extrabold text-[10.5px] shadow-2xs transition flex items-center justify-center gap-1 cursor-pointer"
                      >
                        <CreditCard className="w-3 h-3" />
                        <span>{isCardProcessing ? "Opening Gateway..." : `Pay ₹${splitCard} via Razorpay`}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setIsSplitCardPaid(true);
                          setSplitCardRef(`POS-${Date.now().toString().slice(-4)}`);
                        }}
                        className="w-full py-1 rounded bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-[9.5px] transition cursor-pointer"
                      >
                        Swipe on POS / Mark Paid ✓
                      </button>
                    </div>
                  ) : null}
                </div>
              )}
            </div>
          </div>

          {/* Status badge & Complete button */}
          {(() => {
            const activeCash = optedSplitModes.includes("cash") ? (splitCash || 0) : 0;
            const activeCounterUpi = optedSplitModes.includes("counterUpi") ? (splitCounterUpi || 0) : 0;
            const activeUpi = optedSplitModes.includes("upi") ? (splitUpi || 0) : 0;
            const activeCard = optedSplitModes.includes("card") ? (splitCard || 0) : 0;
            const allocated = activeCash + activeCounterUpi + activeUpi + activeCard;
            const isMatch = allocated === targetAmount;
            const diff = targetAmount - allocated;

            const isUpiSatisfied = !optedSplitModes.includes("upi") || activeUpi === 0 || isSplitUpiPaid;
            const isCardSatisfied = !optedSplitModes.includes("card") || activeCard === 0 || isSplitCardPaid;
            const canComplete = isMatch && isUpiSatisfied && isCardSatisfied;

            const parts: string[] = [];
            if (activeCash > 0) parts.push(`Cash ₹${activeCash}`);
            if (activeCounterUpi > 0) parts.push(`Counter UPI ₹${activeCounterUpi}`);
            if (activeUpi > 0) parts.push(`Online UPI ₹${activeUpi}${isSplitUpiPaid ? " (✓ Paid)" : " (⏳ Pending)"}`);
            if (activeCard > 0) parts.push(`Card ₹${activeCard}${isSplitCardPaid ? " (✓ Paid)" : " (⏳ Pending)"}`);

            return (
              <div className="space-y-2.5 pt-1">
                <div
                  className={`p-2.5 rounded-xl border flex items-center justify-between text-xs font-bold transition-all ${isMatch
                    ? "bg-emerald-50 border-emerald-300 text-emerald-800"
                    : diff > 0
                      ? "bg-amber-50 border-amber-300 text-amber-900"
                      : "bg-rose-50 border-rose-300 text-rose-900"
                    }`}
                >
                  <div className="flex items-center gap-2">
                    <span>{isMatch ? "✓" : "⚠️"}</span>
                    <span>
                      {isMatch
                        ? `Split Total Matched: ${parts.join(" + ")} = ₹${targetAmount.toLocaleString()}`
                        : diff > 0
                          ? `₹${diff.toLocaleString()} remaining to allocate (Amount to pay today: ₹${targetAmount.toLocaleString()})`
                          : `Split exceeds amount to pay today by ₹${Math.abs(diff).toLocaleString()}`}
                    </span>
                  </div>
                  {!isMatch && (
                    <button
                      type="button"
                      onClick={() => {
                        const firstMode = optedSplitModes[0] || "cash";
                        if (firstMode === "cash") {
                          const rem = targetAmount - activeCounterUpi - activeUpi - activeCard;
                          setSplitCash(Math.max(0, rem));
                        } else if (firstMode === "counterUpi") {
                          const rem = targetAmount - activeCash - activeUpi - activeCard;
                          setSplitCounterUpi(Math.max(0, rem));
                        } else if (firstMode === "upi") {
                          const rem = targetAmount - activeCash - activeCounterUpi - activeCard;
                          setSplitUpi(Math.max(0, rem));
                        } else if (firstMode === "card") {
                          const rem = targetAmount - activeCash - activeCounterUpi - activeUpi;
                          setSplitCard(Math.max(0, rem));
                        }
                      }}
                      className="px-2 py-0.5 rounded bg-amber-200 hover:bg-amber-300 text-amber-900 text-[10px] font-black cursor-pointer shadow-2xs"
                    >
                      Auto-Balance Remaining
                    </button>
                  )}
                </div>

                {/* Direct Complete Split Button */}
                {isMatch && (
                  <button
                    type="button"
                    disabled={isSubmitting || (requireRxCheck && !hasPrescription) || !canComplete}
                    onClick={() => onConfirmMode("Split")}
                    className={`w-full py-2.5 px-3 rounded-xl font-extrabold text-xs shadow-md transition flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${canComplete
                      ? "bg-emerald-600 hover:bg-emerald-700 text-white"
                      : "bg-amber-500 hover:bg-amber-600 text-white"
                      }`}
                  >
                    <CheckCircle2 size={16} />
                    <span>
                      {isSubmitting
                        ? "Completing Appointment..."
                        : !isUpiSatisfied
                          ? `Awaiting Online UPI Payment (Pay ₹${activeUpi} via QR or Mark Paid)`
                          : !isCardSatisfied
                            ? `Awaiting Card Payment (Pay ₹${activeCard} or Swipe POS)`
                            : "Complete Consultation & Record Split Payment"}
                    </span>
                  </button>
                )}
              </div>
            );
          })()}
        </div>
      )}
    </>
  );

  return (
    <>
      {/* Global CSS for clean printing */}
      <style>{`
        @media print {
          body * {
            visibility: hidden;
          }
          #official-invoice-print-area,
          #official-invoice-print-area * {
            visibility: visible;
          }
          #official-invoice-print-area {
            position: absolute;
            left: 0;
            top: 0;
            width: 100%;
            margin: 0;
            padding: 20px !important;
            box-shadow: none !important;
            border: none !important;
          }
          .no-print {
            display: none !important;
          }
          .diet-sheet-page {
            page-break-before: always !important;
            break-before: page !important;
            margin-top: 24px;
            padding-top: 16px;
          }
        }
      `}</style>

      <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs overflow-y-auto print:p-0 print:bg-white">
        <div className="relative w-full max-w-2xl rounded-2xl bg-white shadow-2xl border border-slate-200 overflow-hidden my-6 print:border-none print:shadow-none print:m-0">

          {/* ========================================================
              MODAL TOP ACTION BAR (Hidden in Print)
             ======================================================== */}
          <div className="flex items-center justify-between border-b border-slate-100 bg-slate-50/90 px-6 py-3.5 no-print">
            <div className="flex items-center gap-3">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-sky-100 text-sky-700">
                <FileText size={18} />
              </div>
              <div>
                <h2 className="text-sm font-black text-slate-900">
                  {currentStep === "collect_fee" ? "Appointment Payment" : "Payment Receipt & Tax Invoice"}
                </h2>
                <p className="text-[11px] text-slate-500 font-medium">
                  {currentStep === "collect_fee" ? "Review and complete payment • " : ""}{appointment.patientName} • {appointment.doctorName || "Dr. Prashant K Vaidya"} • {appointment.appointmentDate || ""}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              {currentStep === "invoice_receipt" && (
                <>
                  {/* Share PDF Attachment (strictly no plain text wall) */}
                  <button
                    type="button"
                    onClick={handleShareWhatsApp}
                    disabled={sharingPdf}
                    className="flex items-center gap-1.5 rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-1.5 text-xs font-bold text-emerald-700 hover:bg-emerald-100 transition cursor-pointer disabled:opacity-50"
                    title="Share official payment receipt PDF attachment (no plain text)"
                  >
                    <Share2 size={13} />
                    <span>{sharingPdf ? "Sharing..." : "Share PDF"}</span>
                  </button>

                  {/* Direct Download PDF */}
                  <button
                    type="button"
                    onClick={handleDownloadInvoicePDF}
                    className="flex items-center gap-1.5 rounded-lg border border-sky-300 bg-sky-50 px-3 py-1.5 text-xs font-bold text-sky-700 hover:bg-sky-100 transition cursor-pointer"
                    title="Download Payment Receipt PDF"
                  >
                    <Download size={13} />
                    <span>Download PDF</span>
                  </button>

                  {/* Print / Save PDF */}
                  <button
                    type="button"
                    onClick={handlePrintReceipt}
                    className="flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-bold text-white shadow hover:bg-slate-800 transition cursor-pointer"
                    title="Print Receipt / Save PDF"
                  >
                    <Printer size={13} />
                    <span>Print</span>
                  </button>
                </>
              )}
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-200 hover:text-slate-700 transition cursor-pointer ml-1"
              >
                <X size={18} />
              </button>
            </div>
          </div>

          {/* ========================================================
              STEP 1: FEE COLLECTION FORM (Input Amounts)
             ======================================================== */}
          {currentStep === "collect_fee" && (
            <div className="p-6 space-y-5 max-h-[82vh] overflow-y-auto">

              {/* FAMILY MULTI-PAY DETECTION BANNER */}
              {isMultiPayApplicable && (
                <div className="rounded-2xl border border-sky-200 bg-sky-50/60 p-4 shadow-xs animate-in fade-in duration-200">
                  <div className="flex items-center justify-between flex-wrap gap-3">
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 rounded-xl bg-sky-600 text-white flex items-center justify-center font-bold shadow-xs">
                        <Users className="w-5 h-5" />
                      </div>
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-black text-slate-900 uppercase tracking-wide">
                            Family Group Detected
                          </span>
                          <span className="px-2 py-0.5 rounded-full bg-sky-100 text-[10px] font-black text-sky-800 border border-sky-200">
                            {samePhoneFamilyAppts.length} Appointments Today
                          </span>
                        </div>
                        <p className="text-xs text-slate-600 mt-0.5">
                          Same contact number (<strong>+91 {cleanPhone}</strong>). Combine &amp; pay once for all family members.
                        </p>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => setIsMultiPayEnabled(!isMultiPayEnabled)}
                      className={`px-4 py-2 rounded-xl text-xs font-bold transition cursor-pointer flex items-center gap-2 shadow-xs ${isMultiPayEnabled
                        ? "bg-sky-600 text-white hover:bg-sky-700"
                        : "bg-white text-sky-700 border border-sky-300 hover:bg-sky-50"
                        }`}
                    >
                      <Sparkles size={14} />
                      <span>{isMultiPayEnabled ? "✓ Multi-Pay Enabled" : "Enable Multi-Pay"}</span>
                    </button>
                  </div>
                </div>
              )}

              {isMultiPayEnabled ? (
                /* MULTI-PAY FAMILY INTERFACE */
                <div className="space-y-5">
                  {/* HEADER / QUICK SUMMARY */}
                  <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 flex items-center justify-between flex-wrap gap-2">
                    <div className="text-xs text-slate-900">
                      <span className="font-extrabold">Family Group Billing: </span>
                      <span className="font-medium text-slate-600">
                        Customize consultation, medicines &amp; duration for each person. Single payment will complete all selected visits.
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-bold text-slate-600">Selected:</span>
                      <span className="px-2.5 py-0.5 rounded bg-sky-100 text-sky-800 text-xs font-black border border-sky-200">
                        {multiPayMembers.filter((m) => m.selected).length} of {multiPayMembers.length} Members
                      </span>
                    </div>
                  </div>

                  {/* FAMILY MEMBERS LIST */}
                  <div className="space-y-4">
                    {multiPayMembers.map((member) => {
                      const isSelected = member.selected;
                      return (
                        <div
                          key={member.appointmentId}
                          className={`rounded-2xl border transition-all overflow-hidden ${isSelected ? "border-sky-300 bg-white shadow-xs" : "border-slate-200 bg-slate-50/60 opacity-60"
                            }`}
                        >
                          {/* CARD TOP BAR */}
                          <div className="p-3.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between flex-wrap gap-2">
                            <div className="flex items-center gap-3">
                              <input
                                type="checkbox"
                                checked={isSelected}
                                onChange={() => handleToggleMemberSelect(member.appointmentId)}
                                className="w-4 h-4 rounded text-sky-600 accent-sky-600 focus:ring-sky-500 cursor-pointer"
                                title="Include this member in bill"
                              />
                              <div>
                                <div className="flex items-center gap-2">
                                  <span className="font-black text-slate-900 text-sm">{member.patientName}</span>
                                  <span className="text-[10.5px] px-2 py-0.5 rounded bg-slate-200 text-slate-700 font-bold">
                                    {member.registrationId}
                                  </span>
                                  {member.token && (
                                    <span className="text-[10.5px] px-2 py-0.5 rounded bg-sky-100 text-sky-800 font-bold border border-sky-200">
                                      {member.token}
                                    </span>
                                  )}
                                </div>
                                <div className="text-[11px] text-slate-500 mt-0.5">
                                  Doctor: <span className="font-bold text-slate-700">{member.doctorName}</span>
                                </div>
                              </div>
                            </div>

                            <div className="flex items-center gap-3">
                              <div className="text-right">
                                <div className="text-[10px] uppercase font-black tracking-wide text-slate-400">
                                  MEMBER SHARE
                                </div>
                                <div className="text-base font-black text-slate-900">
                                  ₹{Number(member.subtotal || 0).toLocaleString()}
                                </div>
                              </div>

                              <button
                                type="button"
                                onClick={() => handleToggleMemberExpand(member.appointmentId)}
                                className="p-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-slate-600 transition cursor-pointer"
                                title={member.isExpanded ? "Collapse" : "Expand"}
                              >
                                {member.isExpanded ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
                              </button>
                            </div>
                          </div>

                          {/* EXPANDED CONTENT: CUSTOMIZE CONSULTATION, DURATION & MEDICINE ITEMS */}
                          {member.isExpanded && isSelected && (
                            <div className="p-4 space-y-4 bg-white">
                              {/* TARGET AMOUNT & PAYMENT TYPE TABS FOR THIS PROFILE */}
                              <div className="rounded-xl border border-sky-200 bg-sky-50/60 p-3 space-y-2.5">
                                <div className="flex items-center justify-between gap-3 flex-wrap">
                                  <div>
                                    <span className="text-xs font-black text-sky-950 block">Target Amount ({member.patientName}):</span>
                                    <span className="text-[10.5px] text-sky-700 font-medium">Split or presets calculate strictly within this target</span>
                                  </div>
                                  <div className="flex items-center gap-1.5 px-3 py-1 rounded-xl border border-sky-400 bg-white shadow-2xs">
                                    <span className="text-sm font-black text-sky-600">₹</span>
                                    <input
                                      type="number"
                                      value={member.targetAmount || ""}
                                      onChange={(e) => handleMemberTargetAmountChange(member.appointmentId, Number(e.target.value) || 0)}
                                      placeholder="0"
                                      className="w-20 text-right text-sm font-black text-slate-800 bg-transparent focus:outline-none"
                                    />
                                  </div>
                                </div>

                                {/* 3 PAYMENT TYPE TABS: Consultation | Consultation & Med | Split */}
                                <div className="grid grid-cols-3 gap-2">
                                  {[
                                    { id: "consultation", label: "Consultation" },
                                    { id: "consult_and_med", label: "Consultation & Med" },
                                    { id: "split", label: "Split" },
                                  ].map((t) => {
                                    const isSelectedTab = member.paymentType === t.id;
                                    return (
                                      <button
                                        key={t.id}
                                        type="button"
                                        onClick={() => handleMemberPaymentTypeChange(member.appointmentId, t.id as any)}
                                        className={`min-h-[34px] px-2 py-1.5 rounded-lg text-xs font-black transition-all cursor-pointer border flex items-center justify-center text-center ${isSelectedTab
                                          ? "bg-sky-600 text-white border-sky-600 shadow-2xs"
                                          : "bg-white text-slate-700 border-slate-200 hover:bg-slate-50"
                                          }`}
                                      >
                                        {t.label}
                                      </button>
                                    );
                                  })}
                                </div>
                              </div>

                              {/* 1. CONSULTATION FEE (OR COMBINED CONSULTATION & MEDICINE FEE) */}
                              <div className={`rounded-xl border p-3.5 transition-all ${member.includeConsultFee ? "border-sky-300 bg-sky-50/30" : "border-slate-200 bg-slate-50/50"}`}>
                                <div className="flex items-center justify-between gap-2">
                                  <div className="flex items-center gap-2.5">
                                    <input
                                      type="checkbox"
                                      disabled={member.paymentType === "consultation" || member.paymentType === "consult_and_med"}
                                      checked={member.includeConsultFee}
                                      onChange={(e) =>
                                        handleUpdateMemberField(member.appointmentId, "includeConsultFee", e.target.checked)
                                      }
                                      className="w-4 h-4 rounded text-sky-600 accent-sky-600 cursor-pointer disabled:opacity-50"
                                    />
                                    <div>
                                      <span className="text-xs font-black text-slate-900 block">
                                        {member.paymentType === "consult_and_med" ? "Consultation & Medicine Fee" : "Consultation Fee"}
                                      </span>
                                      <span className="text-[10.5px] text-slate-500 font-medium">
                                        {member.paymentType === "consult_and_med"
                                          ? "Combined Doctor Consultation & Prescribed Remedies Fee (Locked to Target)"
                                          : "Doctor Requested Consultation Fee"}
                                      </span>
                                    </div>
                                  </div>
                                  {member.includeConsultFee && (
                                    <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-xl border border-slate-300 bg-white shadow-2xs">
                                      <span className="text-xs font-bold text-slate-400">₹</span>
                                      <input
                                        type="number"
                                        disabled={member.paymentType === "consultation" || member.paymentType === "consult_and_med"}
                                        value={
                                          member.consultationFee > 0
                                            ? member.consultationFee
                                            : member.paymentType === "consultation" || member.paymentType === "consult_and_med"
                                              ? member.targetAmount || 0
                                              : ""
                                        }
                                        onChange={(e) =>
                                          handleUpdateMemberField(
                                            member.appointmentId,
                                            "consultationFee",
                                            Math.max(0, Number(e.target.value) || 0)
                                          )
                                        }
                                        className="w-20 text-right text-xs font-black text-slate-900 disabled:bg-slate-100 disabled:text-slate-500 bg-transparent focus:outline-none"
                                        placeholder="0"
                                      />
                                    </div>
                                  )}
                                </div>

                                {/* DURATION & OPTIONAL MEDICINE ITEMS FOR COMBINED CONSULTATION & MEDICINE */}
                                {member.paymentType === "consult_and_med" && member.includeConsultFee && (
                                  <div className="mt-3 pt-3 border-t border-sky-200/80 space-y-2.5">
                                    <div className="flex items-center justify-between flex-wrap gap-2">
                                      <div className="flex items-center gap-2 flex-wrap">
                                        <span className="text-xs font-bold text-slate-700">Prescription Duration:</span>
                                        <select
                                          value={
                                            /^\d{2}-\d{2}-\d{4}$/.test(member.medicineDuration || "")
                                              ? "Custom Date"
                                              : member.medicineDuration || ""
                                          }
                                          onChange={(e) =>
                                            handleUpdateMemberField(member.appointmentId, "medicineDuration", e.target.value)
                                          }
                                          className="rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs font-bold text-slate-700"
                                        >
                                          <option value="">Select Duration</option>
                                          {DURATION_OPTIONS.map((d) => (
                                            <option key={d} value={d}>
                                              {d}
                                            </option>
                                          ))}
                                          <option value="Custom Date">Custom Date</option>
                                        </select>
                                        {(member.medicineDuration === "Custom Date" ||
                                          /^\d{2}-\d{2}-\d{4}$/.test(member.medicineDuration || "")) && (
                                          <input
                                            type="date"
                                            value={
                                              /^\d{2}-\d{2}-\d{4}$/.test(member.medicineDuration || "")
                                                ? `${member.medicineDuration!.slice(6, 10)}-${member.medicineDuration!.slice(3, 5)}-${member.medicineDuration!.slice(0, 2)}`
                                                : ""
                                            }
                                            onChange={(e) => {
                                              const v = e.target.value;
                                              if (v && /^\d{4}-\d{2}-\d{2}$/.test(v)) {
                                                handleUpdateMemberField(
                                                  member.appointmentId,
                                                  "medicineDuration",
                                                  `${v.slice(8, 10)}-${v.slice(5, 7)}-${v.slice(0, 4)}`
                                                );
                                              }
                                            }}
                                            className="rounded-lg border border-sky-300 bg-white px-2 py-1 text-xs font-bold text-slate-800"
                                          />
                                        )}
                                      </div>

                                      {!member.showDetailedMedicines ? (
                                        <button
                                          type="button"
                                          onClick={() => {
                                            handleUpdateMemberField(member.appointmentId, "showDetailedMedicines", true);
                                            if (member.medicineItems.length === 0) {
                                              handleAddMedicineToMember(member.appointmentId);
                                            }
                                          }}
                                          className="inline-flex items-center gap-1 text-xs font-bold text-sky-600 hover:text-sky-800 cursor-pointer"
                                        >
                                          <Plus size={13} /> Add Medicine Items
                                        </button>
                                      ) : (
                                        <button
                                          type="button"
                                          onClick={() => handleAddMedicineToMember(member.appointmentId)}
                                          className="inline-flex items-center gap-1 text-xs font-bold text-sky-600 hover:text-sky-800 cursor-pointer"
                                        >
                                          <Plus size={13} /> Add Medicine Item
                                        </button>
                                      )}
                                    </div>

                                    {member.showDetailedMedicines && (
                                      <div className="space-y-2">
                                        {member.medicineItems.map((med, mIdx) => (
                                          <div
                                            key={med.id || mIdx}
                                            className="flex items-center gap-2 bg-white p-2 rounded-lg border border-slate-200 shadow-2xs flex-wrap sm:flex-nowrap"
                                          >
                                            <input
                                              type="text"
                                              value={med.name}
                                              onChange={(e) =>
                                                handleUpdateMedicineInMember(member.appointmentId, med.id, "name", e.target.value)
                                              }
                                              placeholder="Medicine Name (e.g. Arnica)"
                                              className="flex-1 min-w-[120px] px-2 py-1 rounded border border-slate-300 text-xs font-semibold text-slate-900 focus:ring-1 focus:ring-sky-500"
                                            />
                                            <select
                                              value={med.type || "Pills"}
                                              onChange={(e) =>
                                                handleUpdateMedicineInMember(member.appointmentId, med.id, "type", e.target.value)
                                              }
                                              className="px-2 py-1 rounded border border-slate-300 text-xs font-medium text-slate-800 bg-white"
                                            >
                                              <option value="Pills">Pills</option>
                                              <option value="Drops">Drops</option>
                                              <option value="Dilution">Dilution</option>
                                              <option value="Tincture">Tincture</option>
                                              <option value="Syrup">Syrup</option>
                                              <option value="Kit">Kit</option>
                                            </select>
                                            <select
                                              value={med.timing || "Morning & Night"}
                                              onChange={(e) =>
                                                handleUpdateMedicineInMember(member.appointmentId, med.id, "timing", e.target.value)
                                              }
                                              className="px-2 py-1 rounded border border-slate-300 text-xs font-medium text-slate-800 bg-white"
                                            >
                                              <option value="Morning & Night">Morning &amp; Night</option>
                                              <option value="BD (Twice daily)">BD (Twice)</option>
                                              <option value="TDS (Thrice daily)">TDS (Thrice)</option>
                                              <option value="OD (Once daily)">OD (Once)</option>
                                              <option value="SOS (As needed)">SOS (As needed)</option>
                                            </select>
                                            <div className="flex items-center gap-1">
                                              <span className="text-xs font-bold text-slate-400">₹</span>
                                              <input
                                                type="number"
                                                value={med.amount}
                                                onChange={(e) =>
                                                  handleUpdateMedicineInMember(
                                                    member.appointmentId,
                                                    med.id,
                                                    "amount",
                                                    Math.max(0, Number(e.target.value) || 0)
                                                  )
                                                }
                                                className="w-20 px-2 py-1 rounded border border-slate-300 text-xs font-bold text-slate-900 focus:ring-1 focus:ring-sky-500 text-right"
                                                placeholder="₹"
                                              />
                                            </div>
                                            {member.medicineItems.length > 1 && (
                                              <button
                                                type="button"
                                                onClick={() => handleRemoveMedicineFromMember(member.appointmentId, med.id)}
                                                className="p-1 rounded text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition cursor-pointer"
                                                title="Remove medicine"
                                              >
                                                <Trash2 size={14} />
                                              </button>
                                            )}
                                          </div>
                                        ))}
                                        <button
                                          type="button"
                                          onClick={() => handleUpdateMemberField(member.appointmentId, "showDetailedMedicines", false)}
                                          className="text-xs text-slate-500 hover:text-slate-700 font-semibold cursor-pointer"
                                        >
                                          Hide Medicine Details
                                        </button>
                                      </div>
                                    )}
                                  </div>
                                )}
                              </div>

                              {/* 2. SEPARATE PRESCRIBED MEDICINES CARD (ONLY FOR SPLIT MODE - SAME AS NORMAL CHECKOUT) */}
                              {member.paymentType === "split" && (
                                <div className={`rounded-xl border p-3.5 transition-all space-y-3 ${member.includeMedicineFee ? "border-sky-300 bg-sky-50/30" : "border-slate-200 bg-slate-50/50"}`}>
                                  <div className="flex items-center justify-between flex-wrap gap-2">
                                    <label className="flex items-center gap-2 cursor-pointer">
                                      <input
                                        type="checkbox"
                                        checked={member.includeMedicineFee}
                                        onChange={(e) =>
                                          handleUpdateMemberField(member.appointmentId, "includeMedicineFee", e.target.checked)
                                        }
                                        className="w-4 h-4 rounded text-sky-600 accent-sky-600 cursor-pointer"
                                      />
                                      <span className="text-xs font-black text-slate-900">Prescribed Homeopathy Medicines</span>
                                    </label>

                                    {member.includeMedicineFee && (
                                      <div className="flex items-center gap-1 flex-wrap">
                                        <span className="text-[10.5px] font-bold text-slate-500 mr-1">Duration:</span>
                                        {DURATION_OPTIONS.map((dur) => (
                                          <button
                                            key={dur}
                                            type="button"
                                            onClick={() => handleUpdateMemberField(member.appointmentId, "medicineDuration", member.medicineDuration === dur ? "" : dur)}
                                            className={`px-2 py-0.5 rounded text-[10.5px] font-bold border transition cursor-pointer ${member.medicineDuration === dur
                                              ? "bg-sky-600 text-white border-sky-600 shadow-2xs"
                                              : "bg-white text-slate-700 border-slate-200 hover:bg-slate-50"
                                              }`}
                                          >
                                            {dur}
                                          </button>
                                        ))}
                                        <button
                                          type="button"
                                          onClick={() =>
                                            handleUpdateMemberField(
                                              member.appointmentId,
                                              "medicineDuration",
                                              member.medicineDuration === "Custom Date" ||
                                                /^\d{2}-\d{2}-\d{4}$/.test(member.medicineDuration || "")
                                                ? ""
                                                : "Custom Date"
                                            )
                                          }
                                          className={`px-2 py-0.5 rounded text-[10.5px] font-bold border transition cursor-pointer ${
                                            member.medicineDuration === "Custom Date" ||
                                            /^\d{2}-\d{2}-\d{4}$/.test(member.medicineDuration || "")
                                              ? "bg-sky-600 text-white border-sky-600 shadow-2xs"
                                              : "bg-white text-slate-700 border-slate-200 hover:bg-slate-50"
                                          }`}
                                        >
                                          {/^\d{2}-\d{2}-\d{4}$/.test(member.medicineDuration || "")
                                            ? `Custom: ${member.medicineDuration}`
                                            : "Custom Date"}
                                        </button>
                                        {(member.medicineDuration === "Custom Date" ||
                                          /^\d{2}-\d{2}-\d{4}$/.test(member.medicineDuration || "")) && (
                                          <input
                                            type="date"
                                            value={
                                              /^\d{2}-\d{2}-\d{4}$/.test(member.medicineDuration || "")
                                                ? `${member.medicineDuration!.slice(6, 10)}-${member.medicineDuration!.slice(3, 5)}-${member.medicineDuration!.slice(0, 2)}`
                                                : ""
                                            }
                                            onChange={(e) => {
                                              const v = e.target.value;
                                              if (v && /^\d{4}-\d{2}-\d{2}$/.test(v)) {
                                                handleUpdateMemberField(
                                                  member.appointmentId,
                                                  "medicineDuration",
                                                  `${v.slice(8, 10)}-${v.slice(5, 7)}-${v.slice(0, 4)}`
                                                );
                                              }
                                            }}
                                            className="rounded border border-sky-300 bg-white px-2 py-0.5 text-[10.5px] font-bold text-slate-800"
                                          />
                                        )}
                                      </div>
                                    )}
                                  </div>

                                  {member.includeMedicineFee && (
                                    <div className="space-y-2 pt-1">
                                      <div className="text-[10px] font-black uppercase text-slate-400 flex items-center justify-between">
                                        <span>Medicine Items ({member.medicineItems.length})</span>
                                        <span className="text-slate-900 font-extrabold">
                                          Total Medicine: ₹{member.medicineFee}
                                        </span>
                                      </div>

                                      {member.medicineItems.map((med, mIdx) => (
                                        <div
                                          key={med.id || mIdx}
                                          className="flex items-center gap-2 bg-white p-2 rounded-lg border border-slate-200 shadow-2xs flex-wrap sm:flex-nowrap"
                                        >
                                          <input
                                            type="text"
                                            value={med.name}
                                            onChange={(e) =>
                                              handleUpdateMedicineInMember(member.appointmentId, med.id, "name", e.target.value)
                                            }
                                            placeholder="Remedy / Medicine Name"
                                            className="flex-1 min-w-[130px] px-2 py-1 rounded border border-slate-300 text-xs font-semibold text-slate-900 focus:ring-1 focus:ring-sky-500"
                                          />
                                          <select
                                            value={med.type || "Pills"}
                                            onChange={(e) =>
                                              handleUpdateMedicineInMember(member.appointmentId, med.id, "type", e.target.value)
                                            }
                                            className="px-2 py-1 rounded border border-slate-300 text-xs font-medium text-slate-800 bg-white"
                                          >
                                            <option value="Pills">Pills</option>
                                            <option value="Drops">Drops</option>
                                            <option value="Dilution">Dilution</option>
                                            <option value="Tincture">Tincture</option>
                                            <option value="Syrup">Syrup</option>
                                            <option value="Kit">Kit</option>
                                          </select>
                                          <select
                                            value={med.timing || "Morning & Night"}
                                            onChange={(e) =>
                                              handleUpdateMedicineInMember(member.appointmentId, med.id, "timing", e.target.value)
                                            }
                                            className="px-2 py-1 rounded border border-slate-300 text-xs font-medium text-slate-800 bg-white"
                                          >
                                            <option value="Morning & Night">Morning &amp; Night</option>
                                            <option value="BD (Twice daily)">BD (Twice)</option>
                                            <option value="TDS (Thrice daily)">TDS (Thrice)</option>
                                            <option value="OD (Once daily)">OD (Once)</option>
                                            <option value="SOS (As needed)">SOS (As needed)</option>
                                          </select>
                                          <div className="flex items-center gap-1">
                                            <span className="text-xs font-bold text-slate-400">₹</span>
                                            <input
                                              type="number"
                                              value={med.amount}
                                              onChange={(e) =>
                                                handleUpdateMedicineInMember(
                                                  member.appointmentId,
                                                  med.id,
                                                  "amount",
                                                  Math.max(0, Number(e.target.value) || 0)
                                                )
                                              }
                                              className="w-20 px-2 py-1 rounded border border-slate-300 text-xs font-bold text-slate-900 focus:ring-1 focus:ring-sky-500 text-right"
                                              placeholder="₹"
                                            />
                                          </div>
                                          {member.medicineItems.length > 1 && (
                                            <button
                                              type="button"
                                              onClick={() => handleRemoveMedicineFromMember(member.appointmentId, med.id)}
                                              className="p-1 rounded text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition cursor-pointer"
                                              title="Remove medicine"
                                            >
                                              <Trash2 size={14} />
                                            </button>
                                          )}
                                        </div>
                                      ))}

                                      <button
                                        type="button"
                                        onClick={() => handleAddMedicineToMember(member.appointmentId)}
                                        className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-dashed border-sky-300 bg-sky-50/50 hover:bg-sky-100/70 text-sky-700 text-xs font-bold transition cursor-pointer"
                                      >
                                        <Plus size={13} />
                                        <span>+ Add Remedy to Medical Request</span>
                                      </button>
                                    </div>
                                  )}
                                </div>
                              )}

                              {/* 3. INDIVIDUAL REQUEST DISCOUNT & INDIVIDUAL PAY LATER (NOT COMBINED) */}
                              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
                                {/* Individual Request Discount */}
                                <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 space-y-2">
                                  <div className="flex items-center justify-between">
                                    <span className="text-xs font-extrabold text-slate-800">
                                      Request Discount ({member.patientName})
                                    </span>
                                    {member.discountRequestStatus === "SENT" && (
                                      <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[10px] font-black">
                                        ✓ Sent to Admin/HR
                                      </span>
                                    )}
                                  </div>
                                  <div className="flex items-center gap-2">
                                    <div className="flex items-center gap-1 px-2 py-1 rounded-lg border border-slate-300 bg-white w-24">
                                      <span className="text-xs font-bold text-slate-400">₹</span>
                                      <input
                                        type="number"
                                        value={member.discountAmountRequest || ""}
                                        onChange={(e) =>
                                          handleUpdateMemberField(
                                            member.appointmentId,
                                            "discountAmountRequest",
                                            Math.max(0, Number(e.target.value) || 0)
                                          )
                                        }
                                        placeholder="Amt"
                                        className="w-full text-right text-xs font-bold text-slate-900 bg-transparent focus:outline-none"
                                      />
                                    </div>
                                    <input
                                      type="text"
                                      value={member.discountRequestNotes || ""}
                                      onChange={(e) =>
                                        handleUpdateMemberField(
                                          member.appointmentId,
                                          "discountRequestNotes",
                                          e.target.value
                                        )
                                      }
                                      placeholder="Reason / notes..."
                                      className="flex-1 min-w-0 px-2.5 py-1 rounded-lg border border-slate-300 bg-white text-xs text-slate-800 focus:outline-none focus:ring-1 focus:ring-sky-500"
                                    />
                                    <button
                                      type="button"
                                      disabled={member.discountRequestStatus === "SUBMITTING"}
                                      onClick={() => handleRequestMemberDiscount(member.appointmentId)}
                                      className="px-2.5 py-1 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-[11px] font-bold transition cursor-pointer shrink-0 disabled:opacity-50"
                                    >
                                      {member.discountRequestStatus === "SUBMITTING" ? "..." : "Request"}
                                    </button>
                                  </div>
                                </div>

                                {/* Individual Pay Later Option */}
                                <div className={`rounded-xl border p-3 space-y-2 ${member.isPayLater ? "border-amber-300 bg-amber-50/70" : "border-slate-200 bg-slate-50/70"}`}>
                                  <div className="flex items-center justify-between gap-2">
                                    <div className="flex items-center gap-2">
                                      <Clock size={14} className={member.isPayLater ? "text-amber-600" : "text-slate-400"} />
                                      <span className="text-xs font-extrabold text-slate-800">
                                        Pay Later ({member.patientName})
                                      </span>
                                    </div>
                                    <button
                                      type="button"
                                      onClick={() => {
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
                                      className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition cursor-pointer ${member.isPayLater
                                        ? "bg-amber-500 text-white hover:bg-amber-600"
                                        : "bg-white border border-amber-300 text-amber-800 hover:bg-amber-50"
                                        }`}
                                    >
                                      {member.isPayLater ? "✓ Pay Later On" : "+ Pay Later"}
                                    </button>
                                  </div>

                                  {member.isPayLater && (
                                    <div className="space-y-1.5 pt-1">
                                      <div className="flex items-center justify-between gap-2">
                                        <span className="text-[11px] font-bold text-slate-700">Paid Today:</span>
                                        <div className="flex items-center gap-1 px-2 py-1 rounded-lg border border-amber-300 bg-white w-28">
                                          <span className="text-xs font-bold text-amber-600">₹</span>
                                          <input
                                            type="number"
                                            value={member.payLaterAmountPaid ?? 0}
                                            onChange={(e) => {
                                              const billTotal = getMemberBillTotal(member);
                                              const val = Math.max(0, Math.min(billTotal, Number(e.target.value) || 0));
                                              handleUpdateMemberField(member.appointmentId, "payLaterAmountPaid", val);
                                            }}
                                            className="w-full text-right text-xs font-black text-slate-900 bg-transparent focus:outline-none"
                                          />
                                        </div>
                                        <span className="text-[11px] font-extrabold text-amber-800">
                                          Due: ₹{Math.max(0, getMemberBillTotal(member) - (Number(member.subtotal) || 0)).toLocaleString()}
                                        </span>
                                      </div>
                                      <input
                                        type="text"
                                        value={member.payLaterNotes || ""}
                                        onChange={(e) =>
                                          handleUpdateMemberField(member.appointmentId, "payLaterNotes", e.target.value)
                                        }
                                        placeholder="Pay later notes (optional)..."
                                        className="w-full px-2.5 py-1 rounded-lg border border-amber-200 bg-white text-[11px] text-slate-800 focus:outline-none"
                                      />
                                    </div>
                                  )}
                                </div>
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>

                  {/* PAYMENT METHOD SECTION */}
                  <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 space-y-3">
                    <div className="text-xs font-black uppercase text-slate-700 tracking-wider">
                      SELECT PAYMENT METHOD
                    </div>

                    <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
                      {[
                        { id: "Counter UPI", label: "Counter UPI", icon: Smartphone },
                        { id: "UPI / QR Code", label: "UPI QR", icon: QrCode },
                        { id: "Cash", label: "Cash", icon: Banknote },
                        { id: "Card", label: "Card / POS", icon: CreditCard },
                        { id: "Split", label: "Split", icon: Layers },
                        { id: "Free", label: "Free (₹0)", icon: CheckCircle2 },
                      ].map((m) => {
                        const Icon = m.icon;
                        const active = paymentMode === m.id;
                        const isFreeDisabled = m.id === "Free" && multiPayGrandTotal > 0;
                        return (
                          <button
                            key={m.id}
                            type="button"
                            disabled={isFreeDisabled}
                            onClick={() => {
                              if (isFreeDisabled) return;
                              setPaymentMode(m.id);
                              if (m.id === "UPI / QR Code") {
                                setRazorpayQRAmount(multiPayGrandTotal);
                                setIsRazorpayQROpen(true);
                              }
                            }}
                            className={`flex flex-col items-center justify-center gap-1.5 p-2.5 rounded-xl border text-xs font-bold transition ${isFreeDisabled
                              ? "border-slate-200 bg-slate-100 text-slate-400 cursor-not-allowed opacity-50"
                              : active
                                ? "border-sky-600 bg-sky-50 text-sky-800 shadow-xs ring-2 ring-sky-500 cursor-pointer"
                                : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50 cursor-pointer"
                              }`}
                          >
                            <Icon size={17} className={isFreeDisabled ? "text-slate-300" : active ? "text-sky-600" : "text-slate-400"} />
                            <span>{m.label}</span>
                          </button>
                        );
                      })}
                    </div>

                    {renderPaymentMethodDetails(multiPayGrandTotal, (mode) => handleConfirmMultiPayment(mode), false)}
                  </div>

                  {/* MULTI-PAY FINAL ACTION BAR */}
                  <div className="sticky bottom-0 bg-white border border-slate-200 rounded-2xl p-4 flex items-center justify-between flex-wrap gap-3 shadow-lg">
                    <div>
                      <div className="text-[10px] font-black uppercase tracking-wider text-slate-500">
                        COMBINED GRAND TOTAL ({multiPayMembers.filter((m) => m.selected).length} Family Members)
                      </div>
                      <div className="text-2xl font-black text-emerald-600">
                        ₹{multiPayGrandTotal.toLocaleString()}
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => handleConfirmMultiPayment()}
                      disabled={isSubmitting || multiPayGrandTotal <= 0 || multiPayMembers.filter((m) => m.selected).length === 0}
                      className="flex items-center gap-2 px-6 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-black text-sm transition shadow-sm disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
                    >
                      <CheckCircle2 size={18} />
                      <span>{isSubmitting ? "Processing Family Checkout..." : `Pay Family Total (₹${multiPayGrandTotal.toLocaleString()})`}</span>
                    </button>
                  </div>
                </div>
              ) : (
                <>
                  {/* PREVIOUS PENDING BALANCE ALERT (Orange Box) */}
                  {previousPendingBalance > 0 && (
                    <div className="rounded-2xl border-2 border-amber-400 bg-amber-50/90 p-4 shadow-xs space-y-3 animate-in fade-in duration-200">
                      <div className="flex items-center justify-between flex-wrap gap-2">
                        <div className="flex items-center gap-2.5">
                          <div className="w-8 h-8 rounded-xl bg-amber-500 text-white flex items-center justify-center font-bold shadow-xs">
                            <Clock className="w-4 h-4" />
                          </div>
                          <div>
                            <div className="text-[11px] font-black text-amber-950 uppercase tracking-wide flex items-center gap-1.5">
                              <span>Previous Visit Pending Balance</span>
                              <span className="px-1.5 py-0.5 rounded bg-amber-200/80 text-[10px] font-black text-amber-900">
                                UNPAID DUE
                              </span>
                            </div>
                            <div className="text-sm font-extrabold text-amber-900 mt-0.5">
                              Outstanding Due: <span className="text-rose-600 font-black">₹{previousPendingBalance.toLocaleString()}</span>
                            </div>
                          </div>
                        </div>
                      </div>

                      <p className="text-xs text-amber-900/90">
                        This patient has an unpaid balance from a previous visit. Choose whether to add it to this bill or leave it for next visit:
                      </p>

                      <div className="flex items-center gap-2 flex-wrap">
                        <button
                          type="button"
                          onClick={() => setIncludePreviousDue(true)}
                          className={`px-3 py-1.5 rounded-xl text-xs font-black transition cursor-pointer border flex items-center gap-1.5 ${includePreviousDue
                            ? "bg-amber-600 text-white border-amber-600 shadow-xs"
                            : "bg-white text-slate-700 border-slate-200 hover:bg-slate-50"
                            }`}
                        >
                          <span>{includePreviousDue ? "✓" : "○"}</span>
                          <span>Add to Current Bill (+₹{previousPendingBalance.toLocaleString()})</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setIncludePreviousDue(false)}
                          className={`px-3 py-1.5 rounded-xl text-xs font-black transition cursor-pointer border flex items-center gap-1.5 ${!includePreviousDue
                            ? "bg-amber-600 text-white border-amber-600 shadow-xs"
                            : "bg-white text-slate-700 border-slate-200 hover:bg-slate-50"
                            }`}
                        >
                          <span>{!includePreviousDue ? "✓" : "○"}</span>
                          <span>Leave for Next Visit</span>
                        </button>
                      </div>
                    </div>
                  )}

                  {/* 1. TARGET AMOUNT BOX */}
                  <div className={`rounded-xl border-2 p-3.5 flex items-center justify-between gap-4 transition-all ${isPackageMode ? "bg-slate-50 border-slate-200 opacity-70" : "bg-sky-50/70 border-sky-300"
                    }`}>
                    <div className="flex-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-sm font-extrabold text-sky-950">Target Amount (Consultation + Medicine):</span>
                        {isPackageMode && (
                          <span className="bg-sky-100 text-sky-700 text-[10px] font-extrabold px-2 py-0.5 rounded">
                            Covered Under Package
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-sky-700 mt-0.5 font-medium">
                        {isPackageMode
                          ? "Disabled: Covered by package installment. Tap 'Regular Visit' below to activate target amount."
                          : "Split & presets calculate strictly within this target"}
                      </p>
                    </div>
                    <div className={`flex items-center gap-1.5 px-3 rounded-xl border-2 bg-white ${isPackageMode ? "border-slate-300 bg-slate-100" : "border-sky-500 shadow-2xs"
                      }`} style={{ height: "46px", minWidth: "125px" }}>
                      <span className="text-lg font-black text-sky-600">₹</span>
                      <input
                        type="number"
                        disabled={isPackageMode}
                        value={isPackageMode ? 0 : (targetAmount || "")}
                        onChange={(e) => handleTargetAmountChange(Math.max(0, Number(e.target.value)))}
                        placeholder="0"
                        className="w-24 text-right text-lg font-black text-slate-800 bg-transparent focus:outline-none disabled:text-slate-400"
                      />
                    </div>
                  </div>

                  {/* 2. PAYMENT TYPE TABS */}
                  <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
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
                        <button
                          key={t.id}
                          type="button"
                          onClick={() => handlePaymentTypeChange(t.id)}
                          className={`min-h-[40px] px-3 py-2 rounded-xl text-xs font-black transition-all cursor-pointer border flex items-center justify-center text-center ${isSelected
                            ? "bg-sky-600 text-white border-sky-600 shadow-xs"
                            : "bg-white text-slate-700 border-slate-200 hover:bg-slate-50 hover:border-slate-300"
                            }`}
                        >
                          {t.label}
                        </button>
                      );
                    })}
                  </div>

                  {/* PACKAGE MEMBER BANNER & INSTALLMENT INPUT */}
                  {isPackageMember && (
                    <div className="rounded-xl border border-sky-300 p-4 bg-linear-to-r from-sky-50 to-blue-50/60 shadow-xs space-y-3">
                      <div className="flex items-center justify-between flex-wrap gap-2">
                        <div className="flex items-center gap-2">
                          <span className="px-2 py-0.5 rounded-md bg-sky-600 text-white text-[10px] font-black uppercase tracking-wider">
                            PKG MEMBER
                          </span>
                          <span className="font-extrabold text-xs text-sky-950">
                            {pkgName}
                          </span>
                        </div>
                        <span className="text-[11px] font-bold text-slate-500">
                          Valid till: {pkgEndDate}
                        </span>
                      </div>

                      {/* Mode Toggle */}
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setBillingMode("package");
                            setIncludeConsultFee(false);
                            setConsultationFee(0);
                            setIncludeMedicineFee(false);
                            setIncludeDietFee(false);
                            if (!packageInstallmentAmount) {
                              setPackageInstallmentAmount(pkgPending > 0 ? pkgPending : 0);
                            }
                          }}
                          className={`flex-1 py-1.5 px-3 rounded-lg text-xs font-bold transition-all cursor-pointer border flex items-center justify-center gap-1.5 ${billingMode === "package"
                            ? "bg-sky-600 text-white border-sky-600 shadow-2xs"
                            : "bg-white text-sky-800 border-sky-200 hover:bg-sky-50"
                            }`}
                        >
                          <span>✓</span>
                          <span>Pay Package Installment</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setBillingMode("regular");
                            setIncludeConsultFee(typeof appointment.consultationFee === "number" && appointment.consultationFee > 0);
                            setConsultationFee(typeof appointment.consultationFee === "number" && appointment.consultationFee > 0 ? appointment.consultationFee : 0);
                            setIncludeMedicineFee(true);
                          }}
                          className={`flex-1 py-1.5 px-3 rounded-lg text-xs font-bold transition-all cursor-pointer border flex items-center justify-center gap-1.5 ${billingMode === "regular"
                            ? "bg-sky-600 text-white border-sky-600 shadow-2xs"
                            : "bg-white text-sky-800 border-sky-200 hover:bg-sky-50"
                            }`}
                        >
                          <span>⚡</span>
                          <span>Regular Visit / Extra Medicine</span>
                        </button>
                      </div>

                      {billingMode === "package" ? (
                        <>
                          <div className="grid grid-cols-3 gap-2 text-center">
                            <div className="bg-white/80 p-2 rounded-lg border border-sky-100">
                              <div className="text-[9.5px] font-bold text-slate-500 uppercase">Total Package</div>
                              <div className="text-xs font-black text-slate-800">₹{pkgTotal.toLocaleString()}</div>
                            </div>
                            <div className="bg-white/80 p-2 rounded-lg border border-emerald-100">
                              <div className="text-[9.5px] font-bold text-emerald-600 uppercase">Paid So Far</div>
                              <div className="text-xs font-black text-emerald-700">₹{pkgPaid.toLocaleString()}</div>
                            </div>
                            <div className="bg-white/80 p-2 rounded-lg border border-sky-100">
                              <div className="text-[9.5px] font-bold text-sky-600 uppercase">Balance Pending</div>
                              <div className="text-xs font-black text-sky-700">₹{pkgPending.toLocaleString()}</div>
                            </div>
                          </div>

                          <div className="bg-white p-3 rounded-xl border border-sky-200">
                            <label className="block text-xs font-black text-slate-800 mb-1">
                              Pay Package Installment For This Visit (₹) <span className="text-rose-500">*</span>
                            </label>
                            <p className="text-[11px] text-slate-500 mb-2">
                              Normal consultation fee is waived. Enter the installment amount collected for this visit:
                            </p>
                            <div className="relative">
                              <span className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 font-bold text-xs">₹</span>
                              <input
                                type="number"
                                min="0"
                                step="100"
                                value={packageInstallmentAmount}
                                onChange={(e) => setPackageInstallmentAmount(Math.max(0, Number(e.target.value)))}
                                placeholder="e.g. 2000"
                                className="w-full pl-7 pr-3 py-2 rounded-lg border border-sky-300 text-sm font-black text-slate-800 focus:outline-none focus:ring-2 focus:ring-sky-500/20 bg-sky-50/20"
                              />
                            </div>
                            <div className="flex items-center justify-between text-[11px] mt-2 text-slate-600 font-medium">
                              <span>Remaining Balance After Payment:</span>
                              <span className="font-bold text-sky-800">
                                ₹{Math.max(0, pkgPending - (Number(packageInstallmentAmount) || 0)).toLocaleString()}
                              </span>
                            </div>
                          </div>
                        </>
                      ) : (
                        <div className="p-3 bg-white rounded-xl border border-sky-200 text-xs text-sky-900">
                          <div className="flex items-center gap-1.5 font-bold mb-1">
                            <span>ℹ️</span>
                            <span>Package Installment Paused for this Visit</span>
                          </div>
                          <p className="text-[11px] text-slate-600">
                            Patient package (<strong>{pkgName}</strong>) remains active on their profile. You can charge regular consultation and prescribed medicines below.
                          </p>
                        </div>
                      )}
                    </div>
                  )}

                  {!isPackageMode && (
                    <>
                      {/* 3. CONSULTATION FEE CARD (Hidden when Prescribed Medicines Only is selected) */}
                      {paymentType !== "split" && (
                        <div className={`rounded-xl border p-4 transition-all ${isTelecallerPrePaid ? "border-emerald-300 bg-emerald-50/60" : includeConsultFee ? "border-sky-300 bg-sky-50/30" : "border-slate-200 bg-slate-50/50"}`}>
                          <div className="flex items-center justify-between">
                            <div className="flex items-center gap-2.5">
                              <input
                                type="checkbox"
                                id="incConsult"
                                disabled={isTelecallerPrePaid || paymentType === "consultation" || paymentType === "consult_and_med"}
                                checked={isTelecallerPrePaid || includeConsultFee}
                                onChange={(e) => !isTelecallerPrePaid && handleToggleConsult(e.target.checked)}
                                className="h-4 w-4 rounded border-slate-300 text-sky-600 focus:ring-sky-500 cursor-pointer disabled:opacity-50"
                              />
                              <div>
                                <div className="flex items-center gap-2 flex-wrap">
                                  <label htmlFor="incConsult" className="text-xs font-black text-slate-800 cursor-pointer block">
                                    {paymentType === "consult_and_med" ? "Consultation & Medicine Fee" : "Consultation Fee"}
                                  </label>
                                  {isTelecallerPrePaid && (
                                    <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-300 text-[10px] font-black">
                                      Already Paid (₹{telecallerConsultAmt})
                                    </span>
                                  )}
                                </div>
                                <p className="text-[11px] text-slate-500 font-medium">
                                  {isTelecallerPrePaid
                                    ? "Consultation fee is already collected, no need to enter"
                                    : paymentType === "consult_and_med"
                                      ? "Combined Doctor Consultation & Prescribed Remedies Fee (Locked to Target)"
                                      : "Doctor Requested Consultation Fee"}
                                </p>
                              </div>
                            </div>
                            <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-300 bg-white shadow-2xs">
                              <span className="text-xs font-bold text-slate-400">₹</span>
                              <input
                                type="number"
                                disabled={isTelecallerPrePaid || !includeConsultFee || paymentType === "consultation" || paymentType === "consult_and_med"}
                                value={isTelecallerPrePaid ? telecallerConsultAmt : (consultationFee > 0 ? consultationFee : (paymentType === "consultation" || paymentType === "consult_and_med" ? (targetAmount || 0) : ""))}
                                onChange={(e) => !isTelecallerPrePaid && handleConsultFeeChange(Math.max(0, Number(e.target.value)))}
                                placeholder="0"
                                className="w-24 text-right text-xs md:text-sm font-black text-slate-800 disabled:bg-slate-100 disabled:text-slate-500 bg-transparent focus:outline-none"
                              />
                            </div>
                          </div>

                          {/* MEDICINE DURATION & DETAILS FOR COMBINED CONSULTATION & MEDICINE */}
                          {paymentType === "consult_and_med" && includeConsultFee && (
                            <div className="mt-4 pt-3 border-t border-sky-200/80">
                              <div className="flex items-center justify-between mb-3">
                                <div className="flex items-center gap-2 flex-wrap">
                                  <span className="text-xs font-bold text-slate-700">Prescription Duration:</span>
                                  <select
                                    value={
                                      /^\d{2}-\d{2}-\d{4}$/.test(medicineDuration || "")
                                        ? "Custom Date"
                                        : medicineDuration
                                    }
                                    onChange={(e) => setMedicineDuration(e.target.value)}
                                    className="rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs font-bold text-slate-700"
                                  >
                                    <option value="">Select Duration</option>
                                    {DURATION_OPTIONS.map((d) => (
                                      <option key={d} value={d}>
                                        {d}
                                      </option>
                                    ))}
                                    <option value="Custom Date">Custom Date</option>
                                  </select>
                                  {(medicineDuration === "Custom Date" ||
                                    /^\d{2}-\d{2}-\d{4}$/.test(medicineDuration || "")) && (
                                    <input
                                      type="date"
                                      value={
                                        /^\d{2}-\d{2}-\d{4}$/.test(medicineDuration || "")
                                          ? `${medicineDuration.slice(6, 10)}-${medicineDuration.slice(3, 5)}-${medicineDuration.slice(0, 2)}`
                                          : ""
                                      }
                                      onChange={(e) => {
                                        const v = e.target.value;
                                        if (v && /^\d{4}-\d{2}-\d{2}$/.test(v)) {
                                          setMedicineDuration(`${v.slice(8, 10)}-${v.slice(5, 7)}-${v.slice(0, 4)}`);
                                        }
                                      }}
                                      className="rounded-lg border border-sky-300 bg-white px-2 py-1 text-xs font-bold text-slate-800"
                                    />
                                  )}
                                </div>

                                {!showDetailedMedicines ? (
                                  <button
                                    type="button"
                                    onClick={() => setShowDetailedMedicines(true)}
                                    className="inline-flex items-center gap-1 text-xs font-bold text-sky-600 hover:text-sky-800 cursor-pointer"
                                  >
                                    <Plus size={13} /> Add Medicine Items
                                  </button>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={handleAddMedicineRow}
                                    className="inline-flex items-center gap-1 text-xs font-bold text-sky-600 hover:text-sky-800 cursor-pointer"
                                  >
                                    <Plus size={13} /> Add Medicine Item
                                  </button>
                                )}
                              </div>

                              {showDetailedMedicines && (
                                <div className="space-y-2">
                                  {medicineItems.map((item, idx) => (
                                    <div key={item.id || idx} className="flex items-center gap-2">
                                      <input
                                        list="web-remedy-datalist"
                                        type="text"
                                        placeholder="Medicine Name (e.g. Arnica)"
                                        value={item.name}
                                        onChange={(e) => handleUpdateMedicine(item.id, "name", e.target.value)}
                                        className="flex-1 rounded-xl border border-slate-300 px-3 py-2 text-xs md:text-sm text-slate-800 bg-white font-medium focus:outline-none focus:ring-1 focus:ring-sky-500"
                                      />
                                      <select
                                        value={item.type || "Pills"}
                                        onChange={(e) => handleUpdateMedicine(item.id, "type", e.target.value)}
                                        className="w-24 rounded-xl border border-slate-300 bg-white px-2 py-2 text-xs md:text-sm text-slate-700 font-medium"
                                      >
                                        <option value="Pills">Pills</option>
                                        <option value="Drops">Drops</option>
                                        <option value="Dilution">Dilution</option>
                                        <option value="Reserve">Reserve</option>
                                        <option value="Tincture">Tincture</option>
                                        <option value="Syrup">Syrup</option>
                                        <option value="Kit">Kit</option>
                                        <option value="Tablet">Tablet</option>
                                        <option value="Other">Other</option>
                                      </select>
                                      <select
                                        value={item.timing || "M - N - N"}
                                        onChange={(e) => handleUpdateMedicine(item.id, "timing", e.target.value)}
                                        className="w-28 rounded-xl border border-slate-300 bg-white px-2 py-2 text-xs md:text-sm font-bold text-slate-700"
                                      >
                                        <option value="M - N - N">M - N - N</option>
                                        <option value="M - A - N">M - A - N</option>
                                        <option value="M - N">M - N</option>
                                        <option value="1 - 0 - 1">1 - 0 - 1</option>
                                        <option value="1 - 1 - 1">1 - 1 - 1</option>
                                        <option value="Reserve">Reserve</option>
                                        <option value="M only">M only</option>
                                        <option value="N only">N only</option>
                                        <option value="SOS">SOS</option>
                                      </select>
                                      <div className="flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-slate-300 bg-white w-24">
                                        <span className="text-xs font-bold text-slate-400">₹</span>
                                        <input
                                          type="number"
                                          placeholder="0"
                                          value={item.amount !== undefined && item.amount !== 0 ? item.amount : ""}
                                          onChange={(e) => handleUpdateMedicine(item.id, "amount", Math.max(0, Number(e.target.value)))}
                                          className="w-full text-right text-xs md:text-sm font-black text-slate-800 bg-transparent focus:outline-none"
                                        />
                                      </div>
                                      <button
                                        type="button"
                                        onClick={() => handleRemoveMedicineRow(item.id)}
                                        className="p-1 text-red-500 hover:text-red-700"
                                        title="Delete medicine item"
                                      >
                                        <Trash2 size={14} />
                                      </button>
                                    </div>
                                  ))}

                                  <div className="flex justify-between items-center pt-1">
                                    <button
                                      type="button"
                                      onClick={() => setShowDetailedMedicines(false)}
                                      className="text-xs text-slate-500 hover:text-slate-700 font-semibold"
                                    >
                                      Hide Medicine Details
                                    </button>
                                    <div className="flex items-center gap-2">
                                      <span className={`text-xs font-extrabold ${medicineItems.reduce((acc, m) => acc + (Number(m.amount) || 0), 0) === (targetAmount || 0) ? "text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200" : "text-amber-700 bg-amber-50 px-2 py-0.5 rounded border border-amber-200"}`}>
                                        Total Remedies: ₹{medicineItems.reduce((acc, m) => acc + (Number(m.amount) || 0), 0)} / ₹{targetAmount || 0}
                                      </span>
                                    </div>
                                  </div>
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      )}

                      {/* 4. PRESCRIBED MEDICINES CARD */}
                      {paymentType !== "consult_and_med" && (
                        <div className={`rounded-xl border p-4 transition-all ${includeMedicineFee ? "border-sky-300 bg-sky-50/30" : "border-slate-200 bg-slate-50/50"}`}>
                          <div className="flex items-center justify-between">
                            <div className="flex items-center gap-2.5">
                              <input
                                type="checkbox"
                                id="incMed"
                                disabled={paymentType === "consultation"}
                                checked={paymentType === "consultation" ? false : includeMedicineFee}
                                onChange={(e) => handleToggleMedicine(e.target.checked)}
                                className="h-4 w-4 rounded border-slate-300 text-sky-600 focus:ring-sky-500 cursor-pointer disabled:opacity-50"
                              />
                              <div>
                                <label htmlFor="incMed" className="text-xs font-black text-slate-800 cursor-pointer block">
                                  Prescribed Homeopathy Medicines
                                </label>
                                <p className="text-[11px] text-slate-500 font-medium">
                                  Prescribed Remedies / Pharmacy Fee
                                </p>
                              </div>
                            </div>

                            {includeMedicineFee && (
                              <div className="flex items-center gap-3">
                                <div className="flex items-center gap-1.5 flex-wrap">
                                  <span className="text-[11px] font-bold text-slate-500">Duration:</span>
                                  <select
                                    value={
                                      /^\d{2}-\d{2}-\d{4}$/.test(medicineDuration || "")
                                        ? "Custom Date"
                                        : medicineDuration
                                    }
                                    onChange={(e) => setMedicineDuration(e.target.value)}
                                    className="rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs font-bold text-slate-700"
                                  >
                                    <option value="">Select Duration</option>
                                    {DURATION_OPTIONS.map((d) => (
                                      <option key={d} value={d}>
                                        {d}
                                      </option>
                                    ))}
                                    <option value="Custom Date">Custom Date</option>
                                  </select>
                                  {(medicineDuration === "Custom Date" ||
                                    /^\d{2}-\d{2}-\d{4}$/.test(medicineDuration || "")) && (
                                    <input
                                      type="date"
                                      value={
                                        /^\d{2}-\d{2}-\d{4}$/.test(medicineDuration || "")
                                          ? `${medicineDuration.slice(6, 10)}-${medicineDuration.slice(3, 5)}-${medicineDuration.slice(0, 2)}`
                                          : ""
                                      }
                                      onChange={(e) => {
                                        const v = e.target.value;
                                        if (v && /^\d{4}-\d{2}-\d{2}$/.test(v)) {
                                          setMedicineDuration(`${v.slice(8, 10)}-${v.slice(5, 7)}-${v.slice(0, 4)}`);
                                        }
                                      }}
                                      className="rounded-lg border border-sky-300 bg-white px-2 py-1 text-xs font-bold text-slate-800"
                                    />
                                  )}
                                </div>

                                <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-300 bg-white shadow-2xs">
                                  <span className="text-xs font-bold text-slate-400">₹</span>
                                  <input
                                    type="number"
                                    value={totalMedicineAmount > 0 ? totalMedicineAmount : ""}
                                    onChange={(e) => handleMedicineFeeInputChange(Math.max(0, Number(e.target.value)))}
                                    placeholder="0"
                                    className="w-24 text-right text-xs md:text-sm font-black text-slate-800 bg-transparent focus:outline-none"
                                  />
                                </div>
                              </div>
                            )}
                          </div>

                          {/* PRESCRIBED MEDICINE DETAILS / EXPANSION */}
                          {includeMedicineFee && (
                            <div className="mt-3 pt-3 border-t border-slate-200">
                              {showDetailedMedicines ? (
                                <div className="space-y-2">
                                  <div className="flex justify-between items-center mb-1">
                                    <span className="text-xs font-bold text-slate-700">
                                      Detailed Medicine Items ({medicineItems.length})
                                    </span>
                                    <button
                                      type="button"
                                      onClick={handleAddMedicineRow}
                                      className="inline-flex items-center gap-1 text-xs font-bold text-sky-600 hover:text-sky-800 cursor-pointer"
                                    >
                                      <Plus size={13} /> Add Medicine Item
                                    </button>
                                  </div>

                                  {medicineItems.map((item, idx) => (
                                    <div key={item.id || idx} className="flex items-center gap-2">
                                      <input
                                        list="web-remedy-datalist"
                                        type="text"
                                        placeholder="Medicine Name (e.g. Arnica)"
                                        value={item.name}
                                        onChange={(e) => handleUpdateMedicine(item.id, "name", e.target.value)}
                                        className="flex-1 rounded-xl border border-slate-300 px-3 py-2 text-xs md:text-sm text-slate-800 bg-white font-medium focus:outline-none focus:ring-1 focus:ring-sky-500"
                                      />
                                      <select
                                        value={item.type || "Pills"}
                                        onChange={(e) => handleUpdateMedicine(item.id, "type", e.target.value)}
                                        className="w-24 rounded-xl border border-slate-300 bg-white px-2 py-2 text-xs md:text-sm text-slate-700 font-medium"
                                      >
                                        <option value="Pills">Pills</option>
                                        <option value="Drops">Drops</option>
                                        <option value="Dilution">Dilution</option>
                                        <option value="Reserve">Reserve</option>
                                        <option value="Tincture">Tincture</option>
                                        <option value="Syrup">Syrup</option>
                                        <option value="Kit">Kit</option>
                                        <option value="Tablet">Tablet</option>
                                        <option value="Other">Other</option>
                                      </select>
                                      <select
                                        value={item.timing || "M - N - N"}
                                        onChange={(e) => handleUpdateMedicine(item.id, "timing", e.target.value)}
                                        className="w-28 rounded-xl border border-slate-300 bg-white px-2 py-2 text-xs md:text-sm font-bold text-slate-700"
                                      >
                                        <option value="M - N - N">M - N - N</option>
                                        <option value="M - A - N">M - A - N</option>
                                        <option value="M - N">M - N</option>
                                        <option value="1 - 0 - 1">1 - 0 - 1</option>
                                        <option value="1 - 1 - 1">1 - 1 - 1</option>
                                        <option value="Reserve">Reserve</option>
                                        <option value="M only">M only</option>
                                        <option value="N only">N only</option>
                                        <option value="SOS">SOS</option>
                                      </select>
                                      <div className="flex items-center gap-1.5 shrink-0">
                                        <span className="text-xs text-slate-500 font-bold">₹</span>
                                        <input
                                          type="number"
                                          value={item.amount}
                                          onChange={(e) =>
                                            handleUpdateMedicine(item.id, "amount", Math.max(0, Number(e.target.value)))
                                          }
                                          className="w-24 min-w-[80px] rounded-xl border border-slate-300 px-2.5 py-2 text-right text-xs md:text-sm font-bold text-slate-800 bg-white focus:outline-none focus:ring-1 focus:ring-sky-500"
                                        />
                                      </div>
                                      <button
                                        type="button"
                                        onClick={() => handleRemoveMedicineRow(item.id)}
                                        className="p-1 text-red-500 hover:text-red-700"
                                        title="Delete medicine item"
                                      >
                                        <Trash2 size={14} />
                                      </button>
                                    </div>
                                  ))}
                                  <datalist id="web-remedy-datalist">
                                    {POPULAR_HOMEOPATHY_REMEDIES.map((r) => (
                                      <option key={r} value={r} />
                                    ))}
                                  </datalist>

                                  <div className="flex justify-between items-center pt-2">
                                    <button
                                      type="button"
                                      onClick={() => setShowDetailedMedicines(false)}
                                      className="text-xs text-slate-500 hover:text-slate-700 font-semibold"
                                    >
                                      Hide Medicine Item Details
                                    </button>
                                    <span className="text-xs font-extrabold text-slate-700">
                                      Total Medicines: ₹{totalMedicineAmount}
                                    </span>
                                  </div>
                                </div>
                              ) : (
                                <div className="flex items-center justify-between">
                                  <span className="text-xs text-slate-500">
                                    {medicineItems.some((m) => m.name)
                                      ? `${medicineItems.filter((m) => m.name).length} remedies loaded`
                                      : "Standard prescription remedies"}
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() => setShowDetailedMedicines(true)}
                                    className="inline-flex items-center gap-1 text-xs font-bold text-sky-600 hover:text-sky-800 cursor-pointer"
                                  >
                                    <Plus size={13} /> Add Detailed Medicine Items
                                  </button>
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      )}
                    </>
                  )}

                  {/* 3. DIET, OTHER CHARGES, AND DISCOUNT */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div
                      className={`rounded-xl border p-3 flex items-center justify-between transition-colors ${!canChargeDiet || isPackageMode
                        ? "border-slate-200 bg-slate-50/80 opacity-60"
                        : !isPackageMode && includeDietFee
                          ? "border-[#0284c7] bg-sky-50/40"
                          : "border-slate-200 bg-white"
                        }`}
                    >
                      <div className="flex items-center gap-2">
                        <input
                          type="checkbox"
                          checked={!isPackageMode && canChargeDiet && includeDietFee}
                          onChange={(e) => {
                            if (!canChargeDiet || isPackageMode) return;
                            const checked = e.target.checked;
                            setIncludeDietFee(checked);
                            if (checked) {
                              setDietFee(rawDietFee);
                            }
                          }}
                          disabled={isPackageMode || !canChargeDiet}
                          className={`rounded text-[#0284c7] focus:ring-[#0284c7] w-4 h-4 ${canChargeDiet && !isPackageMode ? "cursor-pointer" : "cursor-not-allowed"
                            }`}
                        />
                        <div>
                          <span className="text-xs font-bold text-slate-700 block">Diet & Nutrition Fee</span>
                          <span className="text-[10px] text-slate-400">
                            {canChargeDiet
                              ? "Prescribed in Patient File"
                              : "Disabled (Must be prescribed in Patient File)"}
                          </span>
                        </div>
                      </div>
                      <div className="flex items-center gap-1">
                        <span className="text-xs text-slate-400">₹</span>
                        <input
                          type="number"
                          disabled={isPackageMode || !canChargeDiet || !includeDietFee}
                          value={canChargeDiet && includeDietFee ? dietFee : 0}
                          readOnly
                          className="w-24 rounded-lg border border-slate-300 px-2.5 py-1 text-right text-xs font-bold text-slate-800 disabled:bg-slate-100 disabled:text-slate-400"
                        />
                      </div>
                    </div>

                    <div className="rounded-xl border border-slate-200 p-3 bg-white flex items-center justify-between">
                      <span className="text-xs font-bold text-slate-700">Other Clinic Charges</span>
                      <div className="flex items-center gap-1">
                        <span className="text-xs text-slate-400">₹</span>
                        <input
                          type="number"
                          value={otherCharges}
                          onChange={(e) => setOtherCharges(Math.max(0, Number(e.target.value)))}
                          className="w-24 rounded-lg border border-slate-300 px-2.5 py-1 text-right text-xs font-bold text-slate-800"
                        />
                      </div>
                    </div>
                  </div>

                  {/* 3B. PAY LATER (PARTIAL PAYMENT) - SMALL BUTTON & TRIGGER */}
                  <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-2.5 flex items-center justify-between flex-wrap gap-2">
                    <div className="flex items-center gap-2.5">
                      <div className={`w-7 h-7 rounded-lg flex items-center justify-center font-bold ${isPayLater ? "bg-amber-500 text-white" : "bg-slate-200 text-slate-500"
                        }`}>
                        <Clock size={14} />
                      </div>
                      <div>
                        <span className="text-xs font-extrabold text-slate-800 block">
                          {isPayLater ? "Pay Later Active (Partial Payment)" : "Pay Later Option"}
                        </span>
                        <span className="text-[10.5px] text-slate-500 font-medium">
                          {isPayLater
                            ? `₹${amountPaidNow.toLocaleString()} paid today • ₹${calculatedPayLater.toLocaleString()} remaining to pay later`
                            : "Allow patient to pay a partial amount today"}
                        </span>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        if (!isPayLater && (amountPaidNow === 0 || amountPaidNow >= grandTotalDue)) {
                          setAmountPaidNow(Math.round(grandTotalDue * 0.75));
                        }
                        setIsPayLaterModalOpen(true);
                      }}
                      className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${isPayLater
                        ? "bg-amber-500 hover:bg-amber-600 text-white shadow-2xs"
                        : "border border-amber-300 bg-amber-50/80 hover:bg-amber-100 text-amber-900"
                        }`}
                    >
                      <Clock size={12} />
                      <span>{isPayLater ? "Edit Pay Later" : "+ Pay Later"}</span>
                    </button>
                  </div>

                  {/* MANDATORY PRESCRIPTION CHECK & UPLOAD BANNER */}
                  {!hasPrescription ? (
                    <div className="rounded-2xl bg-amber-500 text-white p-4 shadow-md flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
                      <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-xl bg-white/20 flex items-center justify-center shrink-0">
                          <AlertTriangle className="w-6 h-6 text-white" />
                        </div>
                        <div>
                          <span className="text-xs font-black uppercase tracking-wider block">UPLOAD PRESCRIPTION REQUIRED</span>
                          <span className="text-[11.5px] opacity-95">Prescription image must be uploaded to collect fee (Mandatory)</span>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 self-stretch sm:self-center shrink-0">
                        {/* 1. Quick File / Camera Upload directly inside modal */}
                        <label className="flex-1 sm:flex-none flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-white text-amber-900 hover:bg-amber-50 text-xs font-black cursor-pointer shadow-sm transition">
                          <Upload size={14} />
                          <span>{isUploadingRx ? "Uploading..." : "Upload Photo"}</span>
                          <input
                            type="file"
                            accept="image/*"
                            capture="environment"
                            onChange={handleDirectRxUpload}
                            disabled={isUploadingRx}
                            className="hidden"
                          />
                        </label>

                        {/* 2. Open Patient File in new tab */}
                        <a
                          href={`/reception/patient-file?id=${appointment.id}&name=${encodeURIComponent(appointment.patientName || "")}&phone=${encodeURIComponent(appointment.phone || appointment.phoneNumber || "")}&branch=${encodeURIComponent(appointment.branch || "")}&registrationId=${encodeURIComponent(appointment.registrationId || "")}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="flex-1 sm:flex-none flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold transition shadow-xs"
                        >
                          <span>Patient File</span>
                          <ExternalLink size={13} />
                        </a>

                        {/* 3. Re-check / Refresh */}
                        <button
                          type="button"
                          onClick={handleRefreshRx}
                          title="Refresh prescription check"
                          className="p-2 rounded-xl bg-white/20 hover:bg-white/30 text-white transition cursor-pointer"
                        >
                          <RefreshCw size={14} />
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-900 p-3 shadow-xs">
                      <div className="flex items-center justify-between mb-2">
                        <div className="flex items-center gap-2 text-xs font-black">
                          <CheckCircle2 size={16} className="text-emerald-600" />
                          <span>Prescription Attached ({rxImages.length} image{rxImages.length > 1 ? "s" : ""})</span>
                        </div>
                        <label className="text-[11px] font-extrabold text-emerald-700 hover:text-emerald-900 cursor-pointer bg-white border border-emerald-200 px-2.5 py-1 rounded-lg shadow-2xs flex items-center gap-1.5 transition">
                          <Upload size={12} />
                          <span>{isUploadingRx ? "Uploading..." : "+ Add More"}</span>
                          <input
                            type="file"
                            accept="image/*"
                            onChange={handleDirectRxUpload}
                            disabled={isUploadingRx}
                            className="hidden"
                          />
                        </label>
                      </div>

                      {/* Thumbnail Previews with View & Delete */}
                      {rxImages.length > 0 && (
                        <div className="flex items-center gap-2.5 overflow-x-auto py-1">
                          {rxImages.map((imgUrl, idx) => (
                            <div
                              key={`web-rx-${idx}`}
                              className="relative group w-16 h-16 rounded-xl overflow-hidden border border-emerald-300 bg-white shrink-0 shadow-2xs"
                            >
                              <img
                                src={imgUrl}
                                alt={`Prescription ${idx + 1}`}
                                className="w-full h-full object-cover"
                              />
                              <div className="absolute inset-0 bg-slate-900/60 opacity-0 group-hover:opacity-100 transition flex items-center justify-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setRxZoomScale(1);
                                    setRxRotation(0);
                                    setPreviewRxUrl(imgUrl);
                                  }}
                                  title="View image"
                                  className="w-6 h-6 rounded-full bg-white text-slate-800 flex items-center justify-center hover:bg-slate-100 shadow-xs cursor-pointer"
                                >
                                  <Eye size={12} />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleDeleteRxImage(idx)}
                                  title="Delete prescription"
                                  className="w-6 h-6 rounded-full bg-rose-500 text-white flex items-center justify-center hover:bg-rose-600 shadow-xs cursor-pointer"
                                >
                                  <Trash2 size={12} />
                                </button>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                  {/* 4. PAYMENT MODE SELECTION */}
                  <div>
                    <div className="flex items-center gap-2 mb-2">
                      <label className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500">
                        Select Payment Method
                      </label>
                      <span className="text-[11px] font-bold text-rose-500">* (Mandatory)</span>
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-8 gap-2">
                      {[
                        { id: "Counter UPI", label: "Counter UPI", icon: Smartphone },
                        { id: "UPI / QR Code", label: "UPI / QR Code", icon: QrCode },
                        { id: "Cash", label: "Cash", icon: Banknote },
                        { id: "Card", label: "Card / POS", icon: CreditCard },
                        { id: "Split", label: "Split", icon: Layers },
                        { id: "Free", label: "Free (₹0)", icon: CheckCircle2 },
                        { id: "Send Pay to app", label: "Send Pay to app", icon: ArrowRight },
                        { id: "Acute", label: "Acute", icon: FileText },
                      ].map((mode) => {
                        const Icon = mode.icon;
                        const active = paymentMode === mode.id;
                        const isFreeDisabled = mode.id === "Free" && effectivePaidToday > 0;
                        return (
                          <button
                            key={mode.id}
                            type="button"
                            disabled={isFreeDisabled}
                            onClick={() => {
                              if (isFreeDisabled) return;
                              setPaymentMode(mode.id);
                              if (mode.id === "UPI / QR Code") {
                                setRazorpayQRAmount(effectivePaidToday);
                                setIsRazorpayQROpen(true);
                              } else if (mode.id === "Split") {
                                if (splitUpi === 0 && splitCash === 0 && splitCard === 0 && splitCounterUpi === 0) {
                                  const half = Math.round(effectivePaidToday / 2);
                                  setSplitUpi(half);
                                  setSplitCash(effectivePaidToday - half);
                                  setSplitCounterUpi(0);
                                  setSplitCard(0);
                                }
                              }
                            }}
                            className={`flex flex-col items-center justify-center gap-1.5 p-2.5 rounded-xl border text-xs font-bold transition ${isFreeDisabled
                              ? "border-slate-200 bg-slate-100 text-slate-400 cursor-not-allowed opacity-50"
                              : active
                                ? "border-sky-600 bg-sky-50 text-sky-800 shadow-xs ring-2 ring-sky-500 cursor-pointer"
                                : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50 cursor-pointer"
                              }`}
                          >
                            <Icon size={17} className={isFreeDisabled ? "text-slate-300" : active ? "text-sky-600" : "text-slate-400"} />
                            <span>{mode.label}</span>
                          </button>
                        );
                      })}
                    </div>

                    {renderPaymentMethodDetails(effectivePaidToday, (mode) => handleConfirmPayment(mode), true)}
                  </div>

                  {/* 5. SUMMARY FOOTER & SUBMIT */}
                  <div className="rounded-2xl bg-slate-900 text-white p-4 flex items-center justify-between">
                    <div>
                      <span className="text-[10px] uppercase tracking-wider text-slate-400 font-bold block">
                        {isPayLater ? "Amount to Pay Today (Partial)" : "Total Amount Due"}
                      </span>
                      <span className="text-2xl font-black text-emerald-400">
                        ₹{effectivePaidToday.toFixed(2)}
                      </span>
                      {isPayLater && (
                        <span className="text-[11px] text-amber-300 font-bold block">
                          Pay Later Active • ₹{calculatedPayLater.toLocaleString()} remaining
                        </span>
                      )}
                      {!isPayLater && discount > 0 && (
                        <span className="text-[11px] text-red-300 block">
                          (₹{discount} discount applied)
                        </span>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        if (paymentMode === "Send Pay to app" && appPayStatus === "paid" && appPaidAppointment) {
                          setCompletedInvoice(appPaidAppointment);
                          setCurrentStep("invoice_receipt");
                          return;
                        }
                        handleConfirmPayment();
                      }}
                      disabled={
                        isSubmitting ||
                        !hasPrescription ||
                        (paymentMode === "Send Pay to app" && appPayStatus !== "paid") ||
                        (paymentMode === "Split" && (
                          (optedSplitModes.includes("cash") ? splitCash : 0) +
                          (optedSplitModes.includes("counterUpi") ? splitCounterUpi : 0) +
                          (optedSplitModes.includes("upi") ? splitUpi : 0) +
                          (optedSplitModes.includes("card") ? splitCard : 0) !== effectivePaidToday ||
                          (optedSplitModes.includes("upi") && splitUpi > 0 && !isSplitUpiPaid) ||
                          (optedSplitModes.includes("card") && splitCard > 0 && !isSplitCardPaid)
                        ))
                      }
                      className="flex items-center gap-2 rounded-xl bg-emerald-500 px-5 py-2.5 text-xs font-black text-white shadow-lg shadow-emerald-500/25 hover:bg-emerald-600 transition disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
                    >
                      <CheckCircle2 size={16} />
                      <span>
                        {isSubmitting
                          ? "Recording..."
                          : !hasPrescription
                            ? "Prescription Required"
                            : paymentMode === "Send Pay to app" && appPayStatus !== "paid"
                              ? appPayStatus === "waiting"
                                ? "Waiting for Patient App Payment..."
                                : "Send Payment Request Above First"
                              : "Confirm & Generate Bill"}
                      </span>
                    </button>
                  </div>
                </>
              )}

            </div>
          )}

          {/* ========================================================
              STEP 2: OFFICIAL CLINIC INVOICE & RECEIPT VIEW
              (Matches attached media_1794005339043_6552cf8e.jpg exactly)
             ======================================================== */}
          {currentStep === "invoice_receipt" && (
            <div className="p-6 bg-white max-h-[85vh] overflow-y-auto">
              <div className="mb-4 px-4 py-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 flex items-center justify-between gap-2 print:hidden">
                <div className="flex items-center gap-2 text-xs font-extrabold">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span>
                    Payment Received &amp; Acknowledged! ({completedInvoice?.patientName || appointment?.patientName || "Patient"} • ₹
                    {Number(completedInvoice?.totalPaid ?? amountPaidNow ?? grandTotalDue ?? 0).toLocaleString()})
                  </span>
                </div>
                <span className="text-[10.5px] font-bold uppercase px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800">
                  {completedInvoice?.status || "COMPLETED"}
                </span>
              </div>

              {/* RECEIPT PAPER CONTAINER */}
              <div
                id="official-invoice-print-area"
                className="bg-white rounded-xl border border-slate-200 p-6 shadow-xs font-sans print:p-0 print:border-none print:shadow-none"
              >

                {/* 1. TOP HEADER: LOGO LEFT, CONTACT INFO RIGHT */}
                <div className="flex items-start justify-between">
                  <div className="flex items-center gap-2">
                    {/* Official Spiritual Homeopathy Logo */}
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src="/assets/SH logo.png"
                      alt="Spiritual Homeopathy Logo"
                      className="h-12 w-auto object-contain"
                    />
                  </div>

                  <div className="text-right text-[11px] font-semibold text-slate-600 leading-tight">
                    <div>spiritualhomeoclinic.com</div>
                    <div className="text-slate-500">support@spiritualhomeo.com</div>
                  </div>
                </div>

                {/* 2. BRIGHT GREEN HORIZONTAL ACCENT BAR */}
                <div className="h-1 bg-[#84cc16] w-full my-4 rounded-full" />

                {/* 3. TITLE & RECEIPT BADGE */}
                <div className="flex items-center justify-between mb-4">
                  <h1 className="text-lg font-black tracking-tight text-slate-900">
                    PAYMENT RECEIPT
                  </h1>
                  <span className="rounded-full bg-sky-50 px-3 py-0.5 text-[11px] font-black tracking-wider text-sky-600 border border-sky-100 uppercase">
                    RECEIPT
                  </span>
                </div>

                {/* 4. PATIENT DETAILS SECTION */}
                <div className="mb-5">
                  <div className="text-[10px] font-black uppercase tracking-wider text-slate-400 mb-2">
                    {(activeInvoice as any)?.isMultiPay ? "FAMILY GROUP DETAILS" : "PATIENT DETAILS"}
                  </div>

                  {(activeInvoice as any)?.isMultiPay && (activeInvoice as any)?.familyMembers?.length > 0 ? (
                    <div className="space-y-3 mb-2 bg-slate-50 p-3.5 rounded-xl border border-slate-200">
                      <div className="text-[10.5px] font-black uppercase tracking-wider text-slate-900 flex items-center justify-between flex-wrap gap-2">
                        <span>Family Members ({(activeInvoice as any).familyMembers.length} Patients Paid Together)</span>
                        <span className="text-slate-600 font-bold">Contact: +91 {cleanPhone}</span>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2.5">
                        {(activeInvoice as any).familyMembers.map((fm: any, idx: number) => (
                          <div key={idx} className="bg-white p-2.5 rounded-xl border border-slate-200 shadow-2xs text-xs space-y-1">
                            <div className="flex items-center justify-between">
                              <span className="font-extrabold text-slate-900">{fm.patientName}</span>
                              <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-slate-100 text-slate-700">
                                {fm.registrationId || "SPH-GEN"}
                              </span>
                            </div>
                            <div className="text-[11px] text-slate-500">
                              {/^dr\.?\s+/i.test((fm.doctorName || "").trim()) ? fm.doctorName.trim() : `Dr. ${(fm.doctorName || "Consultant").trim()}`} {fm.token ? `• Token: ${fm.token}` : ""}
                            </div>
                            <div className="text-xs font-black text-emerald-600 pt-0.5 flex items-center justify-between border-t border-slate-100">
                              <span>Patient Share:</span>
                              <span>₹{Number(fm.totalPaid || 0).toLocaleString()}</span>
                            </div>
                          </div>
                        ))}
                      </div>
                      <div className="text-[11px] text-slate-500 pt-1 flex items-center justify-between border-t border-slate-200">
                        <span>Clinic Branch: <strong className="text-slate-800">{activeInvoice.branch || "KPHB Branch"}</strong></span>
                        <span>Date: <strong className="text-slate-800">{activeInvoice.appointmentDate || new Date().toISOString().slice(0, 10)}</strong></span>
                      </div>
                    </div>
                  ) : (
                    <div className="grid grid-cols-2 gap-x-8 text-xs">
                      {/* Left Column */}
                      <div className="space-y-2">
                        <div className="pb-1.5 border-b border-slate-100">
                          <div className="text-[10px] font-extrabold uppercase text-slate-400">PATIENT NAME</div>
                          <div className="font-extrabold text-slate-900 text-sm capitalize">
                            {activeInvoice.patientName}
                          </div>
                          {(activeInvoice.registrationId || appointment?.registrationId) && (
                            <div className="text-[11px] font-bold text-[#0284c7] mt-0.5">
                              Reg ID: {activeInvoice.registrationId || appointment?.registrationId}
                            </div>
                          )}
                        </div>

                        <div className="pb-1.5 border-b border-slate-100">
                          <div className="text-[10px] font-extrabold uppercase text-slate-400">CONSULTANT DOCTOR</div>
                          <div className="font-extrabold text-slate-900">
                            {activeInvoice.doctorName || "Dr. Prashant K Vaidya"}
                          </div>
                        </div>

                        <div className="pb-1">
                          <div className="text-[10px] font-extrabold uppercase text-slate-400">APPOINTMENT SCHEDULE</div>
                          <div className="font-extrabold text-slate-900">
                            {activeInvoice.appointmentDate || new Date().toISOString().slice(0, 10)}
                            {activeInvoice.timeSlot ? ` at ${activeInvoice.timeSlot}` : " at 02:30 PM"}
                          </div>
                        </div>
                      </div>

                      {/* Right Column */}
                      <div className="space-y-2">
                        <div className="pb-1.5 border-b border-slate-100">
                          <div className="text-[10px] font-extrabold uppercase text-slate-400">PHONE NUMBER</div>
                          <div className="font-extrabold text-slate-900">
                            +91 {cleanPhone || "9248868597"}
                          </div>
                        </div>

                        <div className="pb-1.5 border-b border-slate-100">
                          <div className="text-[10px] font-extrabold uppercase text-slate-400">CLINIC BRANCH</div>
                          <div className="font-extrabold text-slate-900">
                            {activeInvoice.branch || "KPHB Branch"}
                          </div>
                        </div>

                        <div className="pb-1">
                          <div className="text-[10px] font-extrabold uppercase text-slate-400">SPECIALTY</div>
                          <div className="font-extrabold text-slate-900">
                            Homeopathy
                          </div>
                        </div>
                      </div>
                    </div>
                  )}
                </div>

                {/* 5. PAYMENT INFORMATION BOX (Dashed border, light green or orange background) */}
                <div className="mb-5">
                  <div className="text-[10px] font-black uppercase tracking-wider text-slate-400 mb-2">
                    PAYMENT INFORMATION
                  </div>

                  {Number(activeInvoice.payLaterAmount) > 0 ? (
                    <div className="rounded-xl border-2 border-dashed border-amber-300 bg-amber-50/80 p-4 flex items-center justify-between">
                      <div>
                        <div className="text-[10px] font-black uppercase tracking-wider text-amber-900">
                          AMOUNT PAID TODAY
                        </div>
                        <div className="text-3xl font-black text-emerald-600 tracking-tight mt-0.5">
                          ₹{Number(activeInvoice.totalPaid || 0).toFixed(2)}
                        </div>
                        <div className="text-[11px] font-extrabold text-amber-800 mt-1 flex items-center gap-1.5">
                          <span>Remaining Due (Pay Later):</span>
                          <span className="bg-amber-200/90 text-amber-900 px-2 py-0.5 rounded font-black text-xs">
                            ₹{Number(activeInvoice.payLaterAmount).toFixed(2)}
                          </span>
                        </div>
                      </div>

                      <div className="flex flex-col items-end">
                        <div className="inline-flex items-center gap-1 rounded-full bg-amber-500 px-3.5 py-1 text-xs font-black text-white shadow-xs">
                          <span>PARTIAL PAID</span>
                        </div>
                        <div className="text-[10px] font-black uppercase text-amber-900 tracking-wide mt-1.5">
                          VIA {displayPaymentMode}
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div className="rounded-xl border-2 border-dashed border-[#86efac] bg-[#f0fdf4] p-4 flex items-center justify-between">
                      <div>
                        <div className="text-[10px] font-black uppercase tracking-wider text-emerald-800">
                          TOTAL AMOUNT PAID
                        </div>
                        <div className="text-3xl font-black text-emerald-600 tracking-tight mt-0.5">
                          ₹{displayTotal}
                        </div>
                      </div>

                      <div className="flex flex-col items-end">
                        <div className="inline-flex items-center gap-1 rounded-full bg-[#22c55e] px-3.5 py-1 text-xs font-black text-white shadow-xs">
                          <span>PAID ✓</span>
                        </div>
                        <div className="text-[10px] font-black uppercase text-emerald-800 tracking-wide mt-1.5">
                          VIA {displayPaymentMode}
                        </div>
                      </div>
                    </div>
                  )}
                </div>

                {/* 6. FEE BREAKDOWN TABLE */}
                <div className="mb-5">
                  <div className="text-[10px] font-black uppercase tracking-wider text-slate-400 mb-2">
                    FEE BREAKDOWN
                  </div>

                  <div className="border-t border-b border-slate-200">
                    <table className="w-full text-xs text-left">
                      <thead>
                        <tr className="border-b border-slate-200 text-slate-400 text-[10px] font-black uppercase">
                          <th className="py-2 font-black">DESCRIPTION</th>
                          <th className="py-2 text-right font-black">AMOUNT (₹)</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 font-bold text-slate-800">
                        {/* Family Multi-Pay Breakdown */}
                        {(activeInvoice as any)?.isMultiPay && (activeInvoice as any)?.familyMembers?.length > 0 ? (
                          <>
                            {(activeInvoice as any).familyMembers.map((fm: any, idx: number) => {
                              const medList = fm.medicinesList || [];
                              return (
                                <React.Fragment key={idx}>
                                  <tr className="bg-slate-100 border-t-2 border-slate-300">
                                    <td className="py-2 px-2 font-black text-xs text-slate-900 uppercase tracking-wide">
                                      <span>👤 {fm.patientName}</span>
                                      <span className="text-[10px] text-slate-600 font-bold ml-2">({fm.registrationId || "SPH-GEN"})</span>
                                      {fm.token && <span className="text-[10px] text-slate-700 font-bold ml-1">• {fm.token}</span>}
                                    </td>
                                    <td className="py-2 px-2 text-right font-black text-xs text-slate-900">
                                      Subtotal: ₹{Number(fm.totalPaid || 0).toFixed(2)}
                                    </td>
                                  </tr>
                                  {Number(fm.consultationFee) > 0 && (
                                    <tr>
                                      <td className="py-1.5 pl-4 text-slate-700 font-semibold text-xs">
                                        • Consultation Fee ({fm.doctorName || "Doctor"})
                                      </td>
                                      <td className="py-1.5 text-right font-bold text-slate-900 text-xs">
                                        ₹{Number(fm.consultationFee).toFixed(2)}
                                      </td>
                                    </tr>
                                  )}
                                  {medList.length > 0 ? (
                                    medList.map((m: any, mIdx: number) => (
                                      <tr key={mIdx}>
                                        <td className="py-1.5 pl-4 text-slate-700 text-xs">
                                          <span className="font-semibold">• {m.name || "Homeo Remedy"}</span>
                                          {m.type && <span className="text-[11px] text-slate-500 font-normal ml-1">({m.type})</span>}
                                          {m.timing && <span className="text-[11px] text-slate-400 font-normal ml-1">• {m.timing}</span>}
                                        </td>
                                        <td className="py-1.5 text-right font-bold text-slate-900 text-xs">
                                          ₹{Number(m.amount || 0).toFixed(2)}
                                        </td>
                                      </tr>
                                    ))
                                  ) : Number(fm.medicineFee) > 0 ? (
                                    <tr>
                                      <td className="py-1.5 pl-4 text-slate-700 text-xs">
                                        • Prescribed Medicines {fm.medicineDuration ? `(${fm.medicineDuration})` : ""}
                                      </td>
                                      <td className="py-1.5 text-right font-bold text-slate-900 text-xs">
                                        ₹{Number(fm.medicineFee).toFixed(2)}
                                      </td>
                                    </tr>
                                  ) : null}
                                  {Number(fm.otherCharges) > 0 && (
                                    <tr>
                                      <td className="py-1 pl-4 text-slate-600 text-xs">• Other Charges</td>
                                      <td className="py-1 text-right font-bold text-slate-900 text-xs">
                                        ₹{Number(fm.otherCharges).toFixed(2)}
                                      </td>
                                    </tr>
                                  )}
                                  {Number(fm.discount) > 0 && (
                                    <tr className="text-rose-600">
                                      <td className="py-1 pl-4 text-xs">• Member Discount</td>
                                      <td className="py-1 text-right font-bold text-xs">
                                        -₹{Number(fm.discount).toFixed(2)}
                                      </td>
                                    </tr>
                                  )}
                                </React.Fragment>
                              );
                            })}
                          </>
                        ) : (
                          <>
                            {/* Package installment if package member */}
                            {(activeInvoice.hasPackage || isPackageMode || activeInvoice.paymentType === "package") && (
                              <tr>
                                <td className="py-2.5">
                                  <div>Package Treatment Installment</div>
                                  <div className="text-[10px] text-slate-500 font-medium">
                                    {activeInvoice.packageName || "Treatment Care Package"}
                                  </div>
                                </td>
                                <td className="py-2.5 text-right font-black text-slate-900">
                                  ₹{Number(activeInvoice.packageInstallmentPaid ?? activeInvoice.totalPaid ?? grandTotalDue).toFixed(2)}
                                </td>
                              </tr>
                            )}

                            {/* Regular Billing Breakdown */}
                            {!(activeInvoice.hasPackage || isPackageMode || activeInvoice.paymentType === "package") && (() => {
                              const effectiveType = activeInvoice.paymentType || paymentType;

                              // 1. COMBINED: Consultation & Medicine (plus medicine list below if entered)
                              if (effectiveType === "consult_and_med") {
                                const combinedAmount = Number(activeInvoice.consultationFee || activeInvoice.totalAmountDue || activeInvoice.totalPaid || grandTotalDue);
                                const invoiceMeds = activeInvoice.medicines || activeInvoice.medicinesList || [];
                                const validMeds = Array.isArray(invoiceMeds)
                                  ? invoiceMeds.filter((m: any) => m && ((m.name && m.name.trim().length > 0) || m.type || m.timing))
                                  : [];
                                return (
                                  <>
                                    <tr>
                                      <td className="py-2.5">
                                        <div className="font-semibold text-slate-900">Consultation &amp; Medicine</div>
                                        <div className="text-[10px] text-slate-500 font-medium">
                                          Combined Consultation &amp; Prescribed Medicines ({activeInvoice.medicineDuration || "1 Month"})
                                        </div>
                                      </td>
                                      <td className="py-2.5 text-right font-black text-slate-900">
                                        ₹{combinedAmount.toFixed(2)}
                                      </td>
                                    </tr>
                                    {validMeds.map((m: any, idx: number) => (
                                      <tr key={`cm-med-${idx}`}>
                                        <td className="py-1.5 pl-3 text-xs text-slate-700">
                                          • <span className="font-semibold">{m.name || (m.type?.toLowerCase() === "reserve" ? "Reserve Medicine" : "Prescribed Medicine")}</span>
                                          {m.type ? <span className="ml-1 text-slate-500">({m.type})</span> : null}
                                          {m.timing ? <span className="ml-1.5 text-slate-400">• {m.timing}</span> : null}
                                        </td>
                                        <td className="py-1.5 text-right text-xs font-semibold text-slate-500">
                                          Included
                                        </td>
                                      </tr>
                                    ))}
                                  </>
                                );
                              }

                              // 2. PRESCRIBED MEDICINES ONLY (or Consultation + Medicine separate): Show Medicine Fee & items below
                              if (effectiveType === "split") {
                                const invoiceMeds = activeInvoice.medicines || activeInvoice.medicinesList || [];
                                const validMeds = Array.isArray(invoiceMeds)
                                  ? invoiceMeds.filter((m: any) => m && ((m.name && m.name.trim().length > 0) || Number(m.amount) > 0 || m.type || m.timing))
                                  : [];

                                return (
                                  <>
                                    {Number(activeInvoice.consultationFee) > 0 && (
                                      <tr>
                                        <td className="py-2.5">Consultation Fee</td>
                                        <td className="py-2.5 text-right font-black text-slate-900">
                                          ₹{Number(activeInvoice.consultationFee).toFixed(2)}
                                        </td>
                                      </tr>
                                    )}
                                    {Number(activeInvoice.medicineFee) > 0 && (
                                      <tr>
                                        <td className="py-2.5 font-semibold text-slate-900">
                                          Prescribed Medicines ({activeInvoice.medicineDuration || "1 Month"})
                                        </td>
                                        <td className="py-2.5 text-right font-black text-slate-900">
                                          ₹{Number(activeInvoice.medicineFee).toFixed(2)}
                                        </td>
                                      </tr>
                                    )}
                                    {validMeds.map((m: any, idx: number) => (
                                      <tr key={idx}>
                                        <td className="py-1.5 pl-3 text-xs">
                                          <span className="font-semibold text-slate-800">
                                            • {m.name || (m.type?.toLowerCase() === "reserve" ? "Reserve Medicine" : "Prescribed Medicine")}
                                          </span>
                                          {m.type ? <span className="ml-1 text-xs text-slate-500 font-medium">({m.type})</span> : null}
                                          {m.timing ? <span className="ml-1.5 text-xs text-slate-400 font-normal">• {m.timing}</span> : null}
                                        </td>
                                        <td className="py-1.5 text-right text-xs font-bold text-slate-700">
                                          {Number(m.amount || 0) > 0 ? `₹${Number(m.amount).toFixed(2)}` : "Included"}
                                        </td>
                                      </tr>
                                    ))}
                                  </>
                                );
                              }

                              // 3. CONSULTATION ONLY (or default)
                              return (
                                <>
                                  {Number(activeInvoice.consultationFee) > 0 && (
                                    <tr>
                                      <td className="py-2.5">Consultation Fee</td>
                                      <td className="py-2.5 text-right font-black text-slate-900">
                                        ₹{Number(activeInvoice.consultationFee).toFixed(2)}
                                      </td>
                                    </tr>
                                  )}
                                  {effectiveType !== "consultation" && Number(activeInvoice.medicineFee) > 0 && (
                                    <tr>
                                      <td className="py-2.5">
                                        Medicine Fee ({activeInvoice.medicineDuration || "1 Month"})
                                      </td>
                                      <td className="py-2.5 text-right font-black text-slate-900">
                                        ₹{Number(activeInvoice.medicineFee).toFixed(2)}
                                      </td>
                                    </tr>
                                  )}
                                </>
                              );
                            })()}

                            {/* Diet plan fee */}
                            {Number(activeInvoice.dietFee || activeInvoice.dietPlanFee) > 0 && (
                              <tr>
                                <td className="py-2.5">Diet & Nutrition Plan</td>
                                <td className="py-2.5 text-right font-black text-slate-900">
                                  ₹{Number(activeInvoice.dietFee || activeInvoice.dietPlanFee).toFixed(2)}
                                </td>
                              </tr>
                            )}

                            {/* Other charges */}
                            {Number(activeInvoice.otherCharges) > 0 && (
                              <tr>
                                <td className="py-2.5">Other Clinic Charges</td>
                                <td className="py-2.5 text-right font-black text-slate-900">
                                  ₹{Number(activeInvoice.otherCharges).toFixed(2)}
                                </td>
                              </tr>
                            )}

                            {/* Previous pending balance cleared in this visit */}
                            {Number(activeInvoice.previousDuePaid) > 0 && (
                              <tr className="bg-amber-50/50">
                                <td className="py-2.5">
                                  <div className="font-extrabold text-slate-900">Previous Pending Balance (Cleared)</div>
                                  <div className="text-[10px] text-amber-700 font-semibold">Previous visit balance cleared today</div>
                                </td>
                                <td className="py-2.5 text-right font-black text-amber-800">
                                  ₹{Number(activeInvoice.previousDuePaid).toFixed(2)}
                                </td>
                              </tr>
                            )}

                            {/* Discount */}
                            {Number(activeInvoice.discount) > 0 && (
                              <tr className="text-red-600">
                                <td className="py-2">
                                  Discount ({activeInvoice.discountReason || "Special Waiver"})
                                </td>
                                <td className="py-2 text-right font-black">
                                  - ₹{Number(activeInvoice.discount).toFixed(2)}
                                </td>
                              </tr>
                            )}
                          </>
                        )}

                        {/* TOTAL PAID ROWS (Supports Pay Later & Full Payment) */}
                        {Number(activeInvoice.payLaterAmount) > 0 ? (
                          <>
                            <tr className="border-t border-slate-200 text-slate-700">
                              <td className="py-2 font-bold uppercase text-[11px] text-slate-500">
                                TOTAL BILL AMOUNT
                              </td>
                              <td className="py-2 text-right font-black text-xs text-slate-800">
                                ₹{Number(activeInvoice.totalAmountDue || (Number(activeInvoice.totalPaid || 0) + Number(activeInvoice.payLaterAmount || 0))).toFixed(2)}
                              </td>
                            </tr>
                            <tr className="border-t border-slate-100 text-slate-900">
                              <td className="py-2 font-black uppercase text-xs text-emerald-700">
                                AMOUNT PAID TODAY ({displayPaymentMode})
                              </td>
                              <td className="py-2 text-right font-black text-sm text-emerald-600">
                                ₹{Number(activeInvoice.totalPaid || 0).toFixed(2)}
                              </td>
                            </tr>
                            <tr className="border-t-2 border-amber-400 bg-amber-50/70 text-amber-950 font-black">
                              <td className="py-2.5 px-2 font-black uppercase text-xs text-amber-900 flex items-center gap-1.5">
                                <span className="w-2 h-2 rounded-full bg-amber-500 inline-block"></span>
                                <span>REMAINING NEED TO PAY (PAY LATER)</span>
                              </td>
                              <td className="py-2.5 px-2 text-right font-black text-sm text-amber-800">
                                ₹{Number(activeInvoice.payLaterAmount).toFixed(2)}
                              </td>
                            </tr>
                          </>
                        ) : (
                          <tr className="border-t-2 border-slate-900 text-slate-900">
                            <td className="py-2.5 font-black uppercase text-xs">
                              TOTAL PAID ({displayPaymentMode})
                            </td>
                            <td className="py-2.5 text-right font-black text-sm">
                              ₹{displayTotal}
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* 7. RECEIPT METADATA & DISCLAIMER */}
                <div className="text-[10px] text-slate-400 font-medium space-y-1 mb-4">
                  <div>
                    Payment ID: <span className="font-mono text-slate-600">{activeInvoice.invoiceId || "WALKIN_COUNTER_UPI"}</span>
                  </div>
                  <div>
                    Issued At: {formattedIssuedDate}
                  </div>
                  <div className="text-center pt-2 text-[10px] text-slate-400 italic">
                    This is a computer generated bill. No signature is required.
                  </div>
                </div>

                {/* 8. BOTTOM GREEN FOOTER BAR */}
                <div className="rounded-lg bg-[#84cc16] px-4 py-2 text-white flex flex-wrap items-center justify-between text-[11px] font-extrabold tracking-tight">
                  <div className="flex items-center gap-1.5">
                    <Phone size={12} className="fill-white" />
                    <span>{getBranchPhone(activeInvoice.branch || appointment?.branch || "KPHB Branch")}</span>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <Mail size={12} />
                    <span>support@spiritualhomeo.com</span>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <Globe size={12} />
                    <span>spiritualhomeoclinic.com</span>
                  </div>

                  <div className="flex items-center gap-1.5 uppercase">
                    <MapPin size={12} />
                    <span>{(activeInvoice.branch || appointment?.branch || "KPHB Branch").toUpperCase()}</span>
                  </div>
                </div>

                {/* 9. ATTACHED 30-DAY DIET PLAN SHEETS (2 PAGES: DAYS 1-15 & DAYS 16-30) */}
                {Boolean(activeInvoice.dietPlan || (activeInvoice.dietPlanFee && activeInvoice.dietPlanFee > 0) || (activeInvoice.dietFee && activeInvoice.dietFee > 0)) && (
                  (() => {
                    const fullSchedule = generate30DayDietSchedule([], 30, "Normal");
                    const page1Days = fullSchedule.filter((d) => d.day <= 15);
                    const page2Days = fullSchedule.filter((d) => d.day > 15);

                    return (
                      <div className="mt-8 space-y-8">
                        {/* SHEET 1: DAYS 1 TO 15 */}
                        <div className="diet-sheet-page rounded-xl border border-slate-300 p-5 bg-white shadow-xs">
                          {/* Header */}
                          <div className="flex items-start justify-between border-b border-slate-200 pb-3 mb-3">
                            <div className="flex items-center gap-2">
                              {/* eslint-disable-next-line @next/next/no-img-element */}
                              <img src="/assets/SH logo.png" alt="Logo" className="h-10 w-auto object-contain" />
                              <div>
                                <h3 className="text-sm font-black text-slate-900 tracking-tight">
                                  SPIRITUAL HOMEOPATHY CLINICS
                                </h3>
                                <p className="text-[10px] font-bold text-sky-700 uppercase tracking-wider">
                                  Personalized 30-Day Regimen • Sheet 1 of 2 (Days 01 – 15)
                                </p>
                              </div>
                            </div>
                            <div className="text-right text-[10px] font-semibold text-slate-500">
                              <div>Patient: <strong className="text-slate-800">{activeInvoice.patientName}</strong></div>
                              <div>Reg ID: {activeInvoice.registrationId || activeInvoice.patientId || "SPH-REC"}</div>
                              <div>Branch: {activeInvoice.branch || "Clinic"}</div>
                            </div>
                          </div>

                          {/* Critical 30-min water rule banner */}
                          <div className="mb-3 p-2 bg-amber-50 border border-amber-200 rounded-lg text-[10px] text-amber-950 font-bold leading-tight">
                            ⚠️ Mandatory Homeopathic 30-Min Protocol: DO NOT drink water 30 minutes before or 30 minutes after your meal. Sip lukewarm water between meals (Total 2.5–3.5 Liters).
                          </div>

                          {/* Days 1-15 Table */}
                          <table className="w-full text-left text-[10px] border-collapse border border-slate-300">
                            <thead>
                              <tr className="bg-slate-100 text-slate-900 font-black uppercase text-[9px] border-b border-slate-300">
                                <th className="p-1.5 border-r border-slate-300 text-center w-12">Day</th>
                                <th className="p-1.5 border-r border-slate-300 w-[24%] bg-amber-50/70 text-amber-950">Breakfast (08:30 AM)</th>
                                <th className="p-1.5 border-r border-slate-300 w-[24%] bg-sky-50/70 text-sky-950">Lunch (01:15 PM)</th>
                                <th className="p-1.5 border-r border-slate-300 w-[24%] bg-emerald-50/70 text-emerald-950">Snacks (05:00 PM)</th>
                                <th className="p-1.5 w-[24%] bg-slate-100 text-slate-900">Dinner (07:45 PM)</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-200">
                              {page1Days.map((d) => (
                                <tr key={d.day} className={d.day % 2 === 0 ? "bg-slate-50/40" : "bg-white"}>
                                  <td className="p-1.5 border-r border-slate-300 font-black text-center text-sky-800">Day {d.day}</td>
                                  <td className="p-1.5 border-r border-slate-300 leading-tight">{d.breakfast}</td>
                                  <td className="p-1.5 border-r border-slate-300 leading-tight">{d.lunch}</td>
                                  <td className="p-1.5 border-r border-slate-300 leading-tight">{d.snacks}</td>
                                  <td className="p-1.5 leading-tight">{d.dinner}</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>

                          <div className="mt-3 text-right text-[9px] text-slate-400 italic">
                            Sheet 1 of 2 • Follow strictly as prescribed by your treating doctor.
                          </div>
                        </div>

                        {/* SHEET 2: DAYS 16 TO 30 */}
                        <div className="diet-sheet-page rounded-xl border border-slate-300 p-5 bg-white shadow-xs">
                          {/* Header */}
                          <div className="flex items-start justify-between border-b border-slate-200 pb-3 mb-3">
                            <div className="flex items-center gap-2">
                              {/* eslint-disable-next-line @next/next/no-img-element */}
                              <img src="/assets/SH logo.png" alt="Logo" className="h-10 w-auto object-contain" />
                              <div>
                                <h3 className="text-sm font-black text-slate-900 tracking-tight">
                                  SPIRITUAL HOMEOPATHY CLINICS
                                </h3>
                                <p className="text-[10px] font-bold text-sky-700 uppercase tracking-wider">
                                  Personalized 30-Day Regimen • Sheet 2 of 2 (Days 16 – 30)
                                </p>
                              </div>
                            </div>
                            <div className="text-right text-[10px] font-semibold text-slate-500">
                              <div>Patient: <strong className="text-slate-800">{activeInvoice.patientName}</strong></div>
                              <div>Reg ID: {activeInvoice.registrationId || activeInvoice.patientId || "SPH-REC"}</div>
                              <div>Branch: {activeInvoice.branch || "Clinic"}</div>
                            </div>
                          </div>

                          {/* Critical 30-min water rule banner */}
                          <div className="mb-3 p-2 bg-emerald-50 border border-emerald-200 rounded-lg text-[10px] text-emerald-950 font-bold leading-tight">
                            🌿 Weeks 3 & 4 Focus: Cellular Repair, Hormone Harmony & Metabolic Stabilization. Adhere to light dinners before 8:00 PM.
                          </div>

                          {/* Days 16-30 Table */}
                          <table className="w-full text-left text-[10px] border-collapse border border-slate-300">
                            <thead>
                              <tr className="bg-slate-100 text-slate-900 font-black uppercase text-[9px] border-b border-slate-300">
                                <th className="p-1.5 border-r border-slate-300 text-center w-12">Day</th>
                                <th className="p-1.5 border-r border-slate-300 w-[24%] bg-amber-50/70 text-amber-950">Breakfast (08:30 AM)</th>
                                <th className="p-1.5 border-r border-slate-300 w-[24%] bg-sky-50/70 text-sky-950">Lunch (01:15 PM)</th>
                                <th className="p-1.5 border-r border-slate-300 w-[24%] bg-emerald-50/70 text-emerald-950">Snacks (05:00 PM)</th>
                                <th className="p-1.5 w-[24%] bg-slate-100 text-slate-900">Dinner (07:45 PM)</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-200">
                              {page2Days.map((d) => (
                                <tr key={d.day} className={d.day % 2 === 0 ? "bg-slate-50/40" : "bg-white"}>
                                  <td className="p-1.5 border-r border-slate-300 font-black text-center text-sky-800">Day {d.day}</td>
                                  <td className="p-1.5 border-r border-slate-300 leading-tight">{d.breakfast}</td>
                                  <td className="p-1.5 border-r border-slate-300 leading-tight">{d.lunch}</td>
                                  <td className="p-1.5 border-r border-slate-300 leading-tight">{d.snacks}</td>
                                  <td className="p-1.5 leading-tight">{d.dinner}</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>

                          <div className="mt-3 text-right text-[9px] text-slate-400 italic">
                            Sheet 2 of 2 • Book follow-up consultation with your doctor after Day 30.
                          </div>
                        </div>
                      </div>
                    );
                  })()
                )}

              </div>

              {/* ACTION BUTTONS AT BOTTOM OF MODAL */}
              <div className="mt-5 flex items-center justify-between flex-wrap gap-2 no-print border-t border-slate-100 pt-3">
                <div className="flex items-center gap-2 flex-wrap">
                  <button
                    type="button"
                    onClick={handleShareWhatsApp}
                    disabled={sharingPdf}
                    className="flex items-center gap-1.5 rounded-xl border border-emerald-300 bg-emerald-50 px-4 py-2 text-xs font-black text-emerald-700 hover:bg-emerald-100 transition cursor-pointer disabled:opacity-50"
                  >
                    <Share2 size={14} />
                    <span>{sharingPdf ? "Sharing PDF..." : "Share PDF"}</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleDownloadInvoicePDF}
                    className="flex items-center gap-1.5 rounded-xl border border-sky-300 bg-sky-50 px-4 py-2 text-xs font-black text-sky-700 hover:bg-sky-100 transition cursor-pointer"
                  >
                    <Download size={14} />
                    <span>Download PDF</span>
                  </button>

                  <button
                    type="button"
                    onClick={handlePrintReceipt}
                    className="flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-xs font-black text-white hover:bg-slate-800 transition cursor-pointer"
                  >
                    <Printer size={14} />
                    <span>Print Receipt</span>
                  </button>
                </div>

                <button
                  type="button"
                  onClick={onClose}
                  className="rounded-xl bg-slate-100 px-5 py-2 text-xs font-black text-slate-700 hover:bg-slate-200 transition cursor-pointer"
                >
                  Close & Return
                </button>
              </div>

            </div>
          )}

        </div>
      </div>

      {/* PAY LATER POPUP MODAL */}
      {isPayLaterModalOpen && (
        <div className="fixed inset-0 z-60 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4 animate-in fade-in duration-150">
          <div className="bg-white rounded-2xl max-w-md w-full p-5 space-y-4 shadow-2xl border border-slate-200">
            <div className="flex items-center justify-between pb-2 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-xl bg-amber-500 text-white flex items-center justify-center font-black shadow-2xs">
                  <Clock size={16} />
                </div>
                <div>
                  <h4 className="font-extrabold text-slate-900 text-sm">Pay Later (Partial Payment)</h4>
                  <p className="text-[11px] text-slate-500">Patient clears remaining balance in next visit</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsPayLaterModalOpen(false)}
                className="w-7 h-7 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-500 flex items-center justify-center cursor-pointer"
              >
                <X size={15} />
              </button>
            </div>

            <div className="space-y-3">
              {/* Total Bill Box */}
              <div className="flex items-center justify-between p-3 rounded-xl bg-slate-50 border border-slate-200">
                <span className="text-xs font-bold text-slate-600">Total Bill Amount</span>
                <span className="text-base font-black text-slate-900">₹{grandTotalDue.toLocaleString()}</span>
              </div>

              {/* Amount Paid Today */}
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Amount Paid Today (₹) <span className="text-red-500">*</span>
                </label>
                <div className="relative">
                  <span className="absolute left-3 top-2.5 text-xs font-bold text-slate-400">₹</span>
                  <input
                    type="number"
                    min="0"
                    max={grandTotalDue}
                    value={amountPaidNow || ""}
                    onChange={(e) => {
                      const val = Math.max(0, Math.min(grandTotalDue, parseFloat(e.target.value) || 0));
                      setAmountPaidNow(val);
                    }}
                    placeholder="e.g. 1500"
                    className="w-full pl-7 pr-3 py-2 rounded-xl border border-amber-300 bg-white text-xs font-black text-emerald-700 focus:outline-none focus:ring-2 focus:ring-amber-500"
                  />
                </div>

                {/* Quick % buttons */}
                <div className="flex gap-1.5 mt-2">
                  {[0.25, 0.5, 0.75].map((pct) => (
                    <button
                      key={pct}
                      type="button"
                      onClick={() => setAmountPaidNow(Math.round(grandTotalDue * pct))}
                      className="flex-1 py-1 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-[11px] font-bold text-slate-700 cursor-pointer"
                    >
                      {pct * 100}% (₹{Math.round(grandTotalDue * pct)})
                    </button>
                  ))}
                </div>
              </div>

              {/* Remaining Need to Pay */}
              <div className="p-3 rounded-xl bg-amber-50 border border-amber-200/80 flex items-center justify-between">
                <div>
                  <span className="text-[11px] font-bold text-amber-900 block">Remaining Need to Pay Later</span>
                  <span className="text-[10px] text-amber-700">Will be recorded in patient file as pending</span>
                </div>
                <span className="text-base font-black text-amber-700">
                  ₹{Math.max(0, grandTotalDue - (Number(amountPaidNow) || 0)).toLocaleString()}
                </span>
              </div>

              {/* Notes */}
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Pay Later Notes / Reason (Optional)</label>
                <input
                  type="text"
                  placeholder="e.g. Remaining balance to be paid next week"
                  value={payLaterNotes}
                  onChange={(e) => setPayLaterNotes(e.target.value)}
                  className="w-full px-3 py-1.5 rounded-xl border border-slate-200 text-xs text-slate-700 focus:outline-none focus:ring-1 focus:ring-amber-500"
                />
              </div>
            </div>

            {/* Modal Actions */}
            <div className="flex items-center justify-between pt-2 border-t border-slate-100 gap-2">
              <button
                type="button"
                onClick={() => {
                  setIsPayLater(false);
                  setAmountPaidNow(grandTotalDue);
                  setIsPayLaterModalOpen(false);
                }}
                className="px-3 py-2 rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-100 text-xs font-bold cursor-pointer"
              >
                Clear / Full Pay
              </button>

              <button
                type="button"
                onClick={() => {
                  if (amountPaidNow >= grandTotalDue) {
                    alert("Amount paid today equals or exceeds total bill. Pay Later is not needed.");
                    setIsPayLater(false);
                  } else {
                    setIsPayLater(true);
                  }
                  setIsPayLaterModalOpen(false);
                }}
                className="flex-1 px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-white text-xs font-black shadow-xs cursor-pointer"
              >
                Apply Pay Later
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Razorpay Dynamic QR Modal */}
      <RazorpayQRModal
        isOpen={isRazorpayQROpen}
        appointmentId={appointment?.id}
        patientName={appointment?.patientName || "Patient"}
        phone={appointment?.phoneNumber || appointment?.phone || ""}
        amount={razorpayQRAmount || (isPayLater ? amountPaidNow : grandTotalDue)}
        skipDbWrite={true}
        billingSnapshot={{
          paymentType: isPackageMode ? "package" : paymentType,
          consultationFee: includeConsultFee ? consultationFee : 0,
          medicineFee: includeMedicineFee ? totalMedicineAmount : 0,
          dietPlanFee: dietFee,
          otherCharges,
          discount,
          discountReason,
          totalAmountDue: grandTotalDue,
          hasPackage: isPackageMode,
          isRegularBilling: !isPackageMode,
          skipPackagePayment: !isPackageMode,
          packageInstallmentPaid: isPackageMode ? (isPayLater ? amountPaidNow : grandTotalDue) : undefined,
          medicinesList: medicineItems,
          medicineDuration,
        }}
        onClose={() => setIsRazorpayQROpen(false)}
        onPaymentSuccess={async (updated) => {
          setIsRazorpayQROpen(false);
          if (paymentMode === "Split") {
            setIsSplitUpiPaid(true);
            setSplitUpiRef(updated?.paymentId || updated?.razorpayPaymentId || `PAY-${Date.now().toString().slice(-6)}`);
            alert(`Online UPI payment of ₹${razorpayQRAmount || splitUpi} received & verified via Razorpay! Now complete any remaining split payment.`);
            return;
          }
          if (isMultiPayApplicable && isMultiPayEnabled) {
            await handleConfirmMultiPayment("UPI / QR Code");
            return;
          }
          try {
            const validWebMeds = (Array.isArray(medicineItems) ? medicineItems : []).filter(
              (m) =>
                (m.name && m.name.trim().length > 0) ||
                Number(m.amount) > 0 ||
                (m.type && m.type.toLowerCase() === "reserve") ||
                (m.timing && m.timing.toLowerCase() === "reserve")
            );
            const webMedsToSend = validWebMeds.length > 0
              ? validWebMeds
              : (!isPackageMode && (includeMedicineFee || paymentType === "consult_and_med") ? medicineItems : []);

            const invoicePayload = {
              appointmentId: appointment?.id,
              paymentType: isPackageMode ? "package" : paymentType,
              consultationFee: includeConsultFee ? consultationFee : 0,
              medicineFee: includeMedicineFee ? totalMedicineAmount : 0,
              medicines: webMedsToSend,
              medicinesList: webMedsToSend,
              medicineDuration: (includeMedicineFee || paymentType === "consult_and_med") ? medicineDuration : "",
              dietPlanFee: dietFee,
              otherCharges,
              discount,
              discountReason,
              totalAmountDue: grandTotalDue,
              totalPaid: isPayLater ? amountPaidNow : grandTotalDue,
              payLaterAmount: isPayLater ? calculatedPayLater : 0,
              paymentMethod: paymentMode === "Split" ? "Split" : "ONLINE_UPI",
              paymentMode: paymentMode === "Split" ? "Split" : "UPI / QR Code",
              splitDetails: paymentMode === "Split" ? {
                upi: splitUpi,
                cash: splitCash,
                card: splitCard,
                counterUpi: splitCounterUpi,
              } : undefined,
              paidAt: new Date().toISOString(),
              invoiceId: `INV-${Date.now().toString().slice(-6)}`,
              isFeeCollected: true,
              preConsultationPayment: isPreConsultOnline,
              status: isPreConsultOnline ? (appointment?.status || "SCHEDULED") : "COMPLETED",
            };

            if (onSubmitPayment) {
              const submitRes = await onSubmitPayment(invoicePayload);
              if (submitRes && submitRes.success === false) {
                throw new Error((submitRes as any).error || "Failed to complete payment in database.");
              }
              setCompletedInvoice(submitRes?.appointment || updated || { ...appointment, ...invoicePayload });
            } else {
              const res = await fetch("/api/reception/payment", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(invoicePayload),
              });
              const data = await res.json();
              if (!res.ok || !data.success) {
                throw new Error(data.error || "Failed to complete payment in database.");
              }
              setCompletedInvoice(data.appointment || updated || { ...appointment, ...invoicePayload });
            }
            setCurrentStep("invoice_receipt");
          } catch (e: any) {
            console.error("Payment finalize error:", e);
            alert(e?.message || "Payment was detected in Razorpay, but saving the appointment completion failed. Please tap Confirm Payment again.");
          }
        }}
      />

      {/* PRESCRIPTION LIGHTBOX MODAL */}
      {previewRxUrl && (
        <div className="fixed inset-0 z-60 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="relative w-full max-w-4xl max-h-[90vh] bg-slate-900 rounded-2xl p-2 shadow-2xl flex flex-col items-center">
            <div className="w-full flex items-center justify-between flex-wrap gap-2 px-3 py-2 border-b border-slate-800 text-white">
              <span className="text-xs font-bold text-slate-300">Prescription Preview</span>
              <div className="flex items-center gap-1.5 flex-wrap">
                <button
                  type="button"
                  onClick={() => setRxZoomScale((z) => Math.max(0.5, Math.round((z - 0.25) * 100) / 100))}
                  disabled={rxZoomScale <= 0.5}
                  title="Zoom Out"
                  className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 disabled:opacity-40 cursor-pointer"
                >
                  <ZoomOut size={14} />
                </button>
                <span className="text-[11px] font-bold text-slate-300 min-w-[42px] text-center">
                  {Math.round(rxZoomScale * 100)}%
                </span>
                <button
                  type="button"
                  onClick={() => setRxZoomScale((z) => Math.min(3, Math.round((z + 0.25) * 100) / 100))}
                  disabled={rxZoomScale >= 3}
                  title="Zoom In"
                  className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 disabled:opacity-40 cursor-pointer"
                >
                  <ZoomIn size={14} />
                </button>
                <button
                  type="button"
                  onClick={() => setRxRotation((r) => (r + 90) % 360)}
                  title="Rotate 90°"
                  className="px-2 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs text-slate-200 flex items-center gap-1 cursor-pointer"
                >
                  <RotateCw size={12} />
                  <span>90°</span>
                </button>
                {(rxZoomScale !== 1 || rxRotation !== 0) && (
                  <button
                    type="button"
                    onClick={() => {
                      setRxZoomScale(1);
                      setRxRotation(0);
                    }}
                    className="px-2 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-bold text-sky-400 cursor-pointer"
                  >
                    Reset
                  </button>
                )}
                <a
                  href={previewRxUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs text-slate-200 flex items-center gap-1"
                >
                  <ExternalLink size={12} />
                  <span>Original</span>
                </a>
                <button
                  type="button"
                  onClick={() => {
                    setPreviewRxUrl(null);
                    setRxZoomScale(1);
                    setRxRotation(0);
                  }}
                  className="p-1 rounded-lg hover:bg-slate-800 text-slate-400 hover:text-white cursor-pointer"
                >
                  <X size={18} />
                </button>
              </div>
            </div>
            <div className="w-full h-[75vh] flex items-center justify-center p-2">
              <ZoomableImageViewer
                src={previewRxUrl}
                alt="Prescription preview"
                zoom={rxZoomScale}
                onZoomChange={setRxZoomScale}
                rotation={rxRotation}
                className="w-full h-full rounded-lg"
                imgClassName="max-w-full max-h-[72vh] object-contain rounded-lg"
              />
            </div>
          </div>
        </div>
      )}
    </>
  );
};

export default FeeCheckoutAndInvoiceModal;

