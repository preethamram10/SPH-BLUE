import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  View,
  Text,
  ScrollView,
  StyleSheet,
  Image,
  TouchableOpacity,
  Dimensions,
  RefreshControl,
  Linking,
  Modal,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useFocusEffect, useRouter } from "expo-router";
import { Ionicons, MaterialCommunityIcons } from "@expo/vector-icons";
import { getPatientProfile, patientFetch, PatientSessionProfile } from "../../../services/auth";
import {
  syncPatientDietPlanReminders,
  syncPatientFollowUpReminders,
  syncPatientMedicineReminders,
} from "../../../services/notifications";
import { DIET_MEAL_TIMES, getDietDayStatus } from "../../../utils/dietPlanSchedule";
import { API_BASE_URL } from "../../../config/api";
import {
  ActionableAppointment,
  fetchBranchPhoneMap,
  RescheduleAppointmentModal,
  UpcomingActionButtons,
} from "../../../components/UpcomingAppointmentActions";

const { width: SCREEN_WIDTH } = Dimensions.get("window");
const BANNER_WIDTH = SCREEN_WIDTH - 32;
const BRANCH_CARD_WIDTH = SCREEN_WIDTH - 52;
const SERVER_ORIGIN = API_BASE_URL.replace(/\/api$/, "");

interface BannerItem {
  id: string;
  title: string;
  subtitle?: string;
  imageUrl: string;
}

interface AppointmentItem {
  id: string;
  token?: string;
  patientName: string;
  doctorName?: string;
  branch?: string;
  consultationMode?: string;
  appointmentDate: string;
  timeSlot: string;
  diseases?: string;
  status: string;
}

function formatDateDDMMYYYY(dateStr?: string): string {
  if (!dateStr) return "—";
  const raw = dateStr.trim().split("T")[0];
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
    const [yyyy, mm, dd] = raw.split("-");
    return `${dd}-${mm}-${yyyy}`;
  }
  if (/^\d{2}-\d{2}-\d{4}$/.test(raw)) return raw;
  return dateStr;
}

interface BranchCardItem {
  id?: string;
  name: string;
  address: string;
  city?: string;
  timings: string;
  phone: string;
  doctorsCount?: number;
  photoUrl?: string;
  photoUrls?: string[];
}

const BRANCH_CARDS: BranchCardItem[] = [
  {
    name: "Kphb Branch",
    address: "Plot no 27, near Ideal Kitchen, KPHB Phase...",
    timings: "10:00 AM - 8:30 PM",
    phone: "+91 90301 76176",
  },
  {
    name: "Chandanagar Branch",
    address: "Main Road, Chandanagar, Hyderabad...",
    timings: "10:00 AM - 8:30 PM",
    phone: "+91 95531 76176",
  },
  {
    name: "Dilshuknagar Branch",
    address: "Near Metro Station, Dilshuknagar...",
    timings: "10:00 AM - 8:30 PM",
    phone: "+91 98041 76176",
  },
  {
    name: "Nallagandla Branch",
    address: "Nallagandla Main Road, Hyderabad...",
    timings: "10:00 AM - 8:30 PM",
    phone: "+91 91321 76176",
  },
];

export default function PatientDashboardScreen() {
  const router = useRouter();
  const [profile, setProfile] = useState<PatientSessionProfile | null>(null);
  const [banners, setBanners] = useState<BannerItem[]>([]);
  const [branchCards, setBranchCards] = useState<BranchCardItem[]>(BRANCH_CARDS);
  const [upcomingAppointments, setUpcomingAppointments] = useState<AppointmentItem[]>([]);
  const [pendingBills, setPendingBills] = useState<any[]>([]);
  const [rewardPoints, setRewardPoints] = useState(0);
  const [branchPhones, setBranchPhones] = useState<Record<string, string>>({});
  const [rescheduleTarget, setRescheduleTarget] = useState<ActionableAppointment | null>(null);
  const [selectedBranch, setSelectedBranch] = useState<BranchCardItem | null>(null);
  const [branchGalleryIdx, setBranchGalleryIdx] = useState(0);
  const [unreadNotifCount, setUnreadNotifCount] = useState(0);
  const [activeDietAppt, setActiveDietAppt] = useState<any>(null);
  const [dietQuickTab, setDietQuickTab] = useState<"TODAY" | "TOMORROW">("TODAY");
  const [activeBannerIdx, setActiveBannerIdx] = useState(0);
  const [videoTab, setVideoTab] = useState<"PUBLIC" | "SHARED">("PUBLIC");
  const [refreshing, setRefreshing] = useState(false);
  const bannerScrollRef = useRef<any>(null);
  const bannerScrollIdxRef = useRef(1);
  const bannerDraggingRef = useRef(false);
  const bannerSnapTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const bannerInitDoneRef = useRef(false);

  const loadData = useCallback(async () => {
    const prof = await getPatientProfile();
    setProfile(prof);

    const qs = prof?.phone ? `?phone=${encodeURIComponent(prof.phone)}` : "";

    let fetchedAppointments: any[] = [];
    let fetchedTimings: { enabled?: boolean; morningTime?: string; eveningTime?: string } | undefined;

    await Promise.all([
      patientFetch<any>("/banners?activeOnly=true")
        .then((res) => {
          if (res.success && Array.isArray(res.banners)) {
            setBanners(res.banners);
          }
        })
        .catch(() => { }),
      patientFetch<any>(`/patient-app/appointments${qs}`)
        .then((res) => {
          if (res?.success && Array.isArray(res.appointments)) {
            fetchedAppointments = res.appointments;
            syncPatientFollowUpReminders(res.appointments).catch(() => {});
            syncPatientDietPlanReminders(res.appointments).catch(() => {});
            const upcoming = res.appointments.filter((a: any) => {
              const st = String(a.status || "").toUpperCase();
              return st !== "COMPLETED" && st !== "CANCELLED";
            });
            setUpcomingAppointments(upcoming);
            const paidDiet = res.appointments.find(
              (a: any) =>
                Boolean(a?.dietPlan && String(a.dietPlan).trim().length > 0) &&
                Boolean(a?.isFeeCollected) &&
                String(a?.status || "").toUpperCase() === "COMPLETED"
            );
            setActiveDietAppt(paidDiet || null);
          }
        })
        .catch(() => { }),
      patientFetch<any>(`/patient-app/payments${qs}`)
        .then((res) => {
          if (res?.success && Array.isArray(res.pendingBills)) {
            setPendingBills(res.pendingBills);
          }
        })
        .catch(() => { }),
      patientFetch<any>(`/patient-app/rewards${qs}`)
        .then((res) => {
          if (res?.success) {
            if (res.wallet) {
              setRewardPoints(Number(res.wallet.activePoints || 0));
            }
            if (res.medicineNotificationTimings) {
              fetchedTimings = res.medicineNotificationTimings;
            }
          }
        })
        .catch(() => { }),
      fetchBranchPhoneMap().then(setBranchPhones),
      (() => {
        const clean10 = String(prof?.phone || "").replace(/\D/g, "").slice(-10);
        if (clean10.length !== 10) return Promise.resolve();
        const readerKey = `PATIENT_${clean10}`;
        return patientFetch<any>(
          `/notifications?role=PATIENT&userId=${encodeURIComponent(clean10)}&readerKey=${encodeURIComponent(readerKey)}`
        )
          .then((res) => {
            if (res?.success) setUnreadNotifCount(Number(res.unreadCount || 0));
          })
          .catch(() => {});
      })(),
      patientFetch<any>("/branches")
        .then((res) => {
          const raw = Array.isArray(res?.branches)
            ? res.branches
            : Array.isArray(res?.data)
              ? res.data
              : [];
          if (raw.length > 0) {
            setBranchCards(
              raw.map((b: any) => {
                const rawList: string[] = Array.isArray(b.photoUrls) ? b.photoUrls.filter(Boolean) : [];
                if (b.photoUrl && !rawList.includes(b.photoUrl)) {
                  rawList.unshift(b.photoUrl);
                }
                return {
                  id: b.id,
                  name: b.name || "Clinic Branch",
                  address: b.address || "Hyderabad",
                  city: b.city || "Hyderabad",
                  timings: b.timings || "10:00 AM - 8:30 PM",
                  phone: b.phone || "",
                  doctorsCount: Number(b.doctorsCount || 0),
                  photoUrl: rawList[0] || b.photoUrl || "",
                  photoUrls: rawList,
                };
              })
            );
          }
        })
        .catch(() => { }),
    ]);

    syncPatientMedicineReminders(fetchedAppointments, fetchedTimings).catch(() => {});
  }, []);

  useFocusEffect(
    useCallback(() => {
      loadData();
      const pollTimer = setInterval(async () => {
        try {
          const prof = await getPatientProfile();
          const qs = prof?.phone ? `?phone=${encodeURIComponent(prof.phone)}` : "";
          const res = await patientFetch<any>(`/patient-app/payments${qs}`);
          if (res?.success && Array.isArray(res.pendingBills)) {
            setPendingBills(res.pendingBills);
          }
        } catch {}
      }, 6000);
      return () => clearInterval(pollTimer);
    }, [loadData])
  );

  const loopBanners =
    banners.length > 1
      ? [
          { ...banners[banners.length - 1], _loopKey: "clone-head" },
          ...banners.map((b, i) => ({ ...b, _loopKey: `${b.id}-${i}` })),
          { ...banners[0], _loopKey: "clone-tail" },
        ]
      : banners.map((b, i) => ({ ...b, _loopKey: `${b.id}-${i}` }));

  useEffect(() => {
    if (banners.length <= 1) {
      bannerScrollIdxRef.current = 0;
      setActiveBannerIdx(0);
      return;
    }

    // Start on real index 1 (first banner)
    bannerInitDoneRef.current = false;
    bannerScrollIdxRef.current = 1;
    setActiveBannerIdx(0);
    const initTimeout = setTimeout(() => {
      if (!bannerInitDoneRef.current) {
        bannerInitDoneRef.current = true;
        bannerScrollRef.current?.scrollTo({ x: BANNER_WIDTH, animated: false });
      }
    }, 60);

    const timer = setInterval(() => {
      if (bannerDraggingRef.current) return;
      const nextIdx = bannerScrollIdxRef.current + 1;
      bannerScrollIdxRef.current = nextIdx;
      bannerScrollRef.current?.scrollTo({ x: nextIdx * BANNER_WIDTH, animated: true });

      if (nextIdx >= banners.length + 1) {
        setActiveBannerIdx(0);
        if (bannerSnapTimerRef.current) clearTimeout(bannerSnapTimerRef.current);
        bannerSnapTimerRef.current = setTimeout(() => {
          bannerScrollIdxRef.current = 1;
          bannerScrollRef.current?.scrollTo({ x: BANNER_WIDTH, animated: false });
        }, 420);
      } else {
        setActiveBannerIdx(nextIdx - 1);
      }
    }, 3500);

    return () => {
      clearTimeout(initTimeout);
      clearInterval(timer);
      if (bannerSnapTimerRef.current) clearTimeout(bannerSnapTimerRef.current);
    };
  }, [banners.length]);

  const onRefresh = async () => {
    setRefreshing(true);
    try {
      await loadData();
    } finally {
      setRefreshing(false);
    }
  };

  const resolveBannerUri = (url: string) => {
    if (!url) return "";
    return url.startsWith("http") ? url : `${SERVER_ORIGIN}${url}`;
  };

  const firstName = (profile?.patientName || "Patient").trim().split(/\s+/)[0];

  const quickAccess = [
    {
      label: "My Wallet",
      icon: "wallet-outline" as const,
      color: "#0284c7",
      bg: "#f0f9ff",
      route: "/rewards",
    },
    {
      label: "Find Doctors",
      icon: "stethoscope" as const,
      color: "#059669",
      bg: "#ecfdf5",
      route: "/(tabs)/doctors",
    },
    {
      label: "Find Clinics",
      icon: "hospital-box-outline" as const,
      color: "#7c3aed",
      bg: "#f5f3ff",
      route: "/(tabs)/book-appointment",
    },
    {
      label: "Diet Plan",
      icon: "heart-pulse" as const,
      color: "#db2777",
      bg: "#fdf2f8",
      route: "/diet-plan",
    },
  ];

  return (
    <SafeAreaView style={styles.safe} edges={["top"]}>
      {/* Top App Header */}
      <View style={styles.topHeader}>
        <Image
          source={require("../../../../assets/SH logo.png")}
          style={styles.headerLogo}
          resizeMode="contain"
        />

        <View style={styles.headerRight}>
          <TouchableOpacity
            style={styles.bellBtn}
            activeOpacity={0.75}
            onPress={() => router.push("/notifications" as any)}
          >
            <Ionicons name="notifications-outline" size={20} color="#475569" />
            {unreadNotifCount > 0 && <View style={styles.bellDot} />}
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.avatarBtn}
            activeOpacity={0.8}
            onPress={() => router.push("/(tabs)/my-profile" as any)}
          >
            <Ionicons name="person-outline" size={19} color="#475569" />
          </TouchableOpacity>
        </View>
      </View>

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} colors={["#268ec8"]} />
        }
      >
        {/* Greeting + Points */}
        <View style={styles.greetingRow}>
          <View style={styles.greetingTextCol}>
            <Text style={styles.greetingTitle}>Hello, {firstName} 👋</Text>
            <Text style={styles.greetingSub}>How can we help you today?</Text>
          </View>
          <TouchableOpacity
            style={styles.pointsPill}
            activeOpacity={0.8}
            onPress={() => router.push("/rewards" as any)}
          >
            <Ionicons name="wallet-outline" size={13} color="#0369a1" />
            <Text style={styles.pointsText}>{rewardPoints} pts</Text>
          </TouchableOpacity>
        </View>

        {/* First Section: Smooth Circular Auto-Scrolling Banner Carousel */}
        {banners.length > 0 ? (
          <View style={styles.bannerWrap}>
            <ScrollView
              ref={bannerScrollRef}
              horizontal
              pagingEnabled
              decelerationRate="fast"
              scrollEventThrottle={16}
              showsHorizontalScrollIndicator={false}
              onContentSizeChange={() => {
                if (banners.length > 1 && !bannerInitDoneRef.current) {
                  bannerInitDoneRef.current = true;
                  bannerScrollIdxRef.current = 1;
                  bannerScrollRef.current?.scrollTo({ x: BANNER_WIDTH, animated: false });
                }
              }}
              onScrollBeginDrag={() => {
                bannerDraggingRef.current = true;
                if (bannerSnapTimerRef.current) clearTimeout(bannerSnapTimerRef.current);
              }}
              onScrollEndDrag={() => {
                bannerDraggingRef.current = false;
              }}
              onMomentumScrollEnd={(e) => {
                bannerDraggingRef.current = false;
                if (banners.length <= 1) {
                  setActiveBannerIdx(0);
                  return;
                }
                const rawIdx = Math.round(e.nativeEvent.contentOffset.x / BANNER_WIDTH);
                if (rawIdx <= 0) {
                  bannerScrollIdxRef.current = banners.length;
                  setActiveBannerIdx(banners.length - 1);
                  bannerScrollRef.current?.scrollTo({
                    x: banners.length * BANNER_WIDTH,
                    animated: false,
                  });
                } else if (rawIdx >= banners.length + 1) {
                  bannerScrollIdxRef.current = 1;
                  setActiveBannerIdx(0);
                  bannerScrollRef.current?.scrollTo({
                    x: BANNER_WIDTH,
                    animated: false,
                  });
                } else {
                  bannerScrollIdxRef.current = rawIdx;
                  setActiveBannerIdx(rawIdx - 1);
                }
              }}
              style={styles.bannerScroll}
            >
              {loopBanners.map((b) => (
                <View key={b._loopKey} style={styles.bannerCard}>
                  <Image
                    source={{ uri: resolveBannerUri(b.imageUrl) }}
                    style={styles.bannerImage}
                    resizeMode="cover"
                  />
                </View>
              ))}
            </ScrollView>

            {banners.length > 1 && (
              <View style={styles.dotsRow}>
                {banners.map((b, i) => (
                  <View
                    key={b.id}
                    style={[styles.dot, i === activeBannerIdx && styles.dotActive]}
                  />
                ))}
              </View>
            )}
          </View>
        ) : (
          <View style={styles.fallbackBanner}>
            <View style={styles.decorCircleLarge} />
            <View style={styles.decorCircleSmall} />
            <View style={styles.fallbackBannerContent}>
              <View style={styles.fallbackTagPill}>
                <Text style={styles.fallbackTag}>CLASSICAL HOMEOPATHY</Text>
              </View>
              <Text style={styles.fallbackHeadline}>
                TRUSTED CARE FOR A{"\n"}HEALTHIER TOMORROW
              </Text>
              <Text style={styles.fallbackSub}>
                Personalized remedies &amp; holistic follow-ups
              </Text>
              <View style={styles.fallbackActions}>
                <TouchableOpacity
                  style={styles.fallbackPillBtn}
                  activeOpacity={0.85}
                  onPress={() => router.push("/(tabs)/book-appointment" as any)}
                >
                  <Text style={styles.fallbackPillText}>BOOK APPOINTMENT</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={styles.fallbackOutlineBtn}
                  activeOpacity={0.85}
                  onPress={() => router.push("/request-form" as any)}
                >
                  <Text style={styles.fallbackOutlineText}>REQUEST REFILL</Text>
                </TouchableOpacity>
              </View>
            </View>
          </View>
        )}

        {/* Quick Access */}
        <View style={styles.sectionBlock}>
          <Text style={styles.sectionHeading}>Quick Access</Text>
          <View style={styles.quickAccessCard}>
            {quickAccess.map((item) => (
              <TouchableOpacity
                key={item.label}
                style={styles.quickAccessItem}
                activeOpacity={0.72}
                onPress={() => router.push(item.route as any)}
              >
                <View style={[styles.quickIconCircle, { backgroundColor: item.bg }]}>
                  <MaterialCommunityIcons name={item.icon} size={23} color={item.color} />
                </View>
                <Text style={styles.quickAccessLabel} numberOfLines={1}>
                  {item.label}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
        </View>

        {/* Pay Clinic Bill (below Quick Access) */}
        <TouchableOpacity
          style={[
            styles.payBannerCard,
            pendingBills.length > 0 && styles.payBannerCardActive,
          ]}
          activeOpacity={0.85}
          onPress={() => router.push("/pay-bill" as any)}
        >
          <View style={styles.payBannerLeft}>
            <View
              style={[
                styles.payIconCircle,
                pendingBills.length > 0 && { backgroundColor: "#0369a1" },
              ]}
            >
              <Ionicons
                name="card-outline"
                size={21}
                color={pendingBills.length > 0 ? "#ffffff" : "#0369a1"}
              />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.payBannerTitle}>
                {pendingBills.length > 0
                  ? `Pay Clinic Bill (${pendingBills.length} Pending)`
                  : "Pay Clinic Bill"}
              </Text>
              <Text style={styles.payBannerSub} numberOfLines={1}>
                {pendingBills.length > 0
                  ? `Total Due: ₹${pendingBills.reduce((s, b) => s + Number(b.totalAmountDue || 0), 0).toLocaleString()} • Pay via UPI`
                  : "Pay bills sent from Reception via UPI"}
              </Text>
            </View>
          </View>
          <View
            style={[
              styles.payActionPill,
              pendingBills.length > 0 && { backgroundColor: "#0369a1" },
            ]}
          >
            <Text
              style={[
                styles.payActionText,
                pendingBills.length > 0 && { color: "#ffffff" },
              ]}
            >
              {pendingBills.length > 0 ? "Pay Now" : "Open"}
            </Text>
          </View>
        </TouchableOpacity>

        {/* Upcoming Appointments */}
        <View style={styles.sectionBlock}>
          <View style={styles.sectionHeaderRow}>
            <Text style={styles.sectionHeading}>Upcoming Appointments</Text>
            <TouchableOpacity onPress={() => router.push("/my-appointments" as any)}>
              <Text style={styles.viewAllText}>View All</Text>
            </TouchableOpacity>
          </View>

          {upcomingAppointments.length > 0 ? (
            <View style={{ gap: 12 }}>
              {upcomingAppointments.map((apt) => {
                const statusUpper = String(apt.status || "SCHEDULED").toUpperCase();
                const isWaiting = statusUpper === "WAITING";
                const isInConsult = statusUpper === "IN_CONSULTATION";
                const accentColor = isInConsult
                  ? "#059669"
                  : isWaiting
                    ? "#d97706"
                    : "#0284c7";
                const statusBg = isInConsult
                  ? "#ecfdf5"
                  : isWaiting
                    ? "#fffbeb"
                    : "#e0f2fe";
                const statusLabel = isInConsult
                  ? "IN CONSULTATION"
                  : statusUpper;

                return (
                  <TouchableOpacity
                    key={apt.id}
                    style={styles.aptCard}
                    activeOpacity={0.88}
                    onPress={() => router.push("/my-appointments" as any)}
                  >
                    <View style={styles.aptTopRow}>
                      <View style={{ flex: 1, minWidth: 0 }}>
                        <Text style={styles.aptPatientName} numberOfLines={1}>
                          {apt.patientName || "Patient"}
                        </Text>
                        <View style={styles.aptDoctorRow}>
                          <Ionicons name="medkit-outline" size={13} color="#0284c7" />
                          <Text style={styles.aptDoctorLine} numberOfLines={1}>
                            {apt.doctorName || "Clinic Specialist"}
                            {apt.diseases ? ` • ${apt.diseases}` : ""}
                          </Text>
                        </View>
                      </View>

                      {statusUpper !== "COLLECT_FEE" ? (
                        <View
                          style={[
                            styles.aptStatusPill,
                            { backgroundColor: statusBg, borderColor: `${accentColor}33` },
                          ]}
                        >
                          <View style={[styles.aptStatusDot, { backgroundColor: accentColor }]} />
                          <Text style={[styles.aptStatusText, { color: accentColor }]}>
                            {statusLabel}
                          </Text>
                        </View>
                      ) : null}
                    </View>

                    <View style={styles.aptMetaBox}>
                      <View style={styles.aptMetaItem}>
                        <Ionicons name="calendar-outline" size={13.5} color="#0284c7" />
                        <Text style={styles.aptMetaText}>
                          {formatDateDDMMYYYY(apt.appointmentDate)}
                        </Text>
                      </View>
                      <View style={styles.aptMetaDivider} />
                      <View style={styles.aptMetaItem}>
                        <Ionicons name="time-outline" size={13.5} color="#65a30d" />
                        <Text style={styles.aptMetaText}>{apt.timeSlot}</Text>
                      </View>
                      <View style={styles.aptMetaDivider} />
                      <View style={styles.aptMetaItem}>
                        <Ionicons
                          name={apt.consultationMode === "Online" ? "videocam-outline" : "location-outline"}
                          size={13.5}
                          color="#0284c7"
                        />
                        <Text style={styles.aptMetaText} numberOfLines={1}>
                          {apt.consultationMode === "Online" ? "Online" : apt.branch || "Clinic"}
                        </Text>
                      </View>
                    </View>

                    <UpcomingActionButtons
                      appointment={apt}
                      branchPhones={branchPhones}
                      onReschedulePress={setRescheduleTarget}
                      onCancelled={loadData}
                    />
                  </TouchableOpacity>
                );
              })}
            </View>
          ) : (
            <View style={styles.upcomingCard}>
              <View style={styles.upcomingTopRow}>
                <View style={styles.upcomingIconBox}>
                  <Ionicons name="calendar-outline" size={24} color="#7ea831" />
                </View>
                <View style={styles.upcomingTextCol}>
                  <Text style={styles.upcomingTitle}>No upcoming consultations</Text>
                  <Text style={styles.upcomingSub}>
                    Keep your health in check. Schedule a booking today.
                  </Text>
                </View>
              </View>

              <TouchableOpacity
                style={styles.bookBtn}
                activeOpacity={0.85}
                onPress={() => router.push("/(tabs)/book-appointment" as any)}
              >
                <Text style={styles.bookBtnText}>Book Appointment</Text>
                <Ionicons name="chevron-forward" size={16} color="#ffffff" />
              </TouchableOpacity>
            </View>
          )}
        </View>

        {/* Daily Diet Plan Quick Card (Today & Tomorrow) */}
        {(() => {
          if (!activeDietAppt) return null;
          const status = getDietDayStatus(activeDietAppt);
          if (status.days.length === 0 || status.isFinished) return null;
          const showTomorrow = dietQuickTab === "TOMORROW" || status.isPreStart;
          const targetMeal = showTomorrow ? status.tomorrowMeal : status.todayMeal;
          const targetDayNum = showTomorrow ? status.tomorrowDayNum : status.todayDayNum;
          if (!targetMeal && !status.isPreStart) return null;

          return (
            <View style={styles.sectionBlock}>
              <View style={styles.sectionHeaderRow}>
                <View style={styles.accentHeadingRow}>
                  <View style={[styles.blueAccentBar, { backgroundColor: "#65a30d" }]} />
                  <View>
                    <Text style={styles.sectionHeading}>Daily Diet Plan</Text>
                    <Text style={styles.sectionSub}>
                      {status.isPreStart
                        ? "Day 1 starts tomorrow"
                        : showTomorrow
                          ? `Tomorrow • Day ${targetDayNum}`
                          : `Today • Day ${targetDayNum}`}
                    </Text>
                  </View>
                </View>
                <TouchableOpacity onPress={() => router.push("/diet-plan" as any)}>
                  <Text style={styles.viewAllText}>Full Table</Text>
                </TouchableOpacity>
              </View>

              <View style={styles.dietQuickCard}>
                <View style={styles.dietTabRow}>
                  <TouchableOpacity
                    style={[
                      styles.dietTabBtn,
                      !showTomorrow && styles.dietTabBtnActive,
                      status.isPreStart && { opacity: 0.5 },
                    ]}
                    disabled={status.isPreStart}
                    onPress={() => setDietQuickTab("TODAY")}
                  >
                    <Text
                      style={[
                        styles.dietTabText,
                        !showTomorrow && styles.dietTabTextActive,
                      ]}
                    >
                      {status.isPreStart
                        ? "Today (Starts Tomorrow)"
                        : `Today (Day ${status.todayDayNum})`}
                    </Text>
                  </TouchableOpacity>

                  {status.tomorrowMeal && (
                    <TouchableOpacity
                      style={[
                        styles.dietTabBtn,
                        showTomorrow && styles.dietTabBtnActive,
                      ]}
                      onPress={() => setDietQuickTab("TOMORROW")}
                    >
                      <Text
                        style={[
                          styles.dietTabText,
                          showTomorrow && styles.dietTabTextActive,
                        ]}
                      >
                        Tomorrow (Day {status.tomorrowDayNum})
                      </Text>
                    </TouchableOpacity>
                  )}
                </View>

                {targetMeal ? (
                  <View style={styles.dietMealsList}>
                    {DIET_MEAL_TIMES.map((m, idx) => (
                      <View
                        key={m.key}
                        style={[
                          styles.dietMealRow,
                          idx < DIET_MEAL_TIMES.length - 1 && styles.dietMealRowBorder,
                        ]}
                      >
                        <View style={styles.dietTimeCol}>
                          <Text style={styles.dietTimeLabel}>{m.timeLabel}</Text>
                          <Text style={styles.dietMealName}>{m.label}</Text>
                        </View>
                        <Text style={styles.dietMealDesc} numberOfLines={2}>
                          {targetMeal[m.key] || "Follow prescribed diet"}
                        </Text>
                      </View>
                    ))}
                  </View>
                ) : null}
              </View>
            </View>
          );
        })()}

        {/* Our Branches */}
        <View style={styles.sectionBlock}>
          <View style={styles.sectionHeaderRow}>
            <View style={styles.accentHeadingRow}>
              <View style={styles.blueAccentBar} />
              <View>
                <Text style={styles.sectionHeading}>Our Branches</Text>
                <Text style={styles.sectionSub}>Select a clinic near you</Text>
              </View>
            </View>
            <TouchableOpacity onPress={() => router.push("/branches" as any)}>
              <Text style={styles.viewAllText}>View All</Text>
            </TouchableOpacity>
          </View>

          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            snapToInterval={BRANCH_CARD_WIDTH + 12}
            decelerationRate="fast"
            contentContainerStyle={styles.branchesScroll}
          >
            {branchCards.map((b) => (
              <TouchableOpacity
                key={b.name}
                style={styles.branchCard}
                activeOpacity={0.9}
                onPress={() => {
                  setSelectedBranch(b);
                  setBranchGalleryIdx(0);
                }}
              >
                <View style={styles.branchCardLeft}>
                  <Text style={styles.branchName} numberOfLines={1}>{b.name}</Text>
                  <Text style={styles.branchBrand}>Spiritual Homeopathy</Text>

                  <View style={styles.branchAddrRow}>
                    <Ionicons name="location-outline" size={13} color="#cbd5e1" />
                    <Text style={styles.branchAddrText} numberOfLines={1}>
                      {b.address}
                    </Text>
                  </View>

                  <View style={styles.branchTimePill}>
                    <Ionicons name="time-outline" size={12} color="#34d399" />
                    <Text style={styles.branchTimeText}>{b.timings}</Text>
                  </View>

                  <TouchableOpacity
                    style={styles.callBranchBtn}
                    activeOpacity={0.85}
                    onPress={(e) => {
                      e.stopPropagation();
                      Linking.openURL(`tel:${b.phone}`);
                    }}
                  >
                    <Ionicons name="call" size={13} color="#ffffff" />
                    <Text style={styles.callBranchText}>Call Branch</Text>
                  </TouchableOpacity>
                </View>

                <View style={[styles.branchCardRight, b.photoUrl ? { padding: 0 } : null]}>
                  {b.photoUrl ? (
                    <Image
                      source={{ uri: resolveBannerUri(b.photoUrl) }}
                      style={styles.branchPhotoImg}
                      resizeMode="cover"
                    />
                  ) : (
                    <>
                      <Image
                        source={require("../../../../assets/SH logo.png")}
                        style={styles.branchClinicLogo}
                        resizeMode="contain"
                      />
                      <Text style={styles.branchClinicTag}>Skin | Hair{"\n"}Diet | Nutrition</Text>
                    </>
                  )}
                </View>
              </TouchableOpacity>
            ))}
          </ScrollView>
        </View>

        {/* Videos & Social Updates */}
        <View style={styles.sectionBlock}>
          <View style={styles.accentHeadingRow}>
            <View style={styles.blueAccentBar} />
            <View>
              <Text style={styles.sectionHeading}>Videos &amp; Social Updates</Text>
              <Text style={styles.sectionSub}>Expert insights and health tips</Text>
            </View>
          </View>

          <View style={styles.segmentedContainer}>
            <TouchableOpacity
              style={[styles.segmentBtn, videoTab === "PUBLIC" && styles.segmentBtnActive]}
              onPress={() => setVideoTab("PUBLIC")}
            >
              <Text
                style={[styles.segmentText, videoTab === "PUBLIC" && styles.segmentTextActive]}
              >
                Public Videos
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.segmentBtn, videoTab === "SHARED" && styles.segmentBtnActive]}
              onPress={() => {
                setVideoTab("SHARED");
                router.push("/shared-media" as any);
              }}
            >
              <Text
                style={[styles.segmentText, videoTab === "SHARED" && styles.segmentTextActive]}
              >
                Shared with Me
              </Text>
            </TouchableOpacity>
          </View>

          <View style={styles.socialRow}>
            <TouchableOpacity
              style={styles.socialCard}
              activeOpacity={0.8}
              onPress={() => router.push("/shared-media" as any)}
            >
              <View style={styles.youtubeBadge}>
                <Ionicons name="logo-youtube" size={20} color="#dc2626" />
              </View>
              <View style={styles.socialTextCol}>
                <Text style={styles.socialSmall}>Subscribe on</Text>
                <Text style={[styles.socialTitle, { color: "#dc2626" }]}>YouTube</Text>
                <Text style={styles.socialCaption} numberOfLines={1}>
                  Health tips &amp; expert t...
                </Text>
              </View>
              <Ionicons name="chevron-forward" size={14} color="#94a3b8" />
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.socialCard}
              activeOpacity={0.8}
              onPress={() => router.push("/shared-media" as any)}
            >
              <View style={styles.instaBadge}>
                <Ionicons name="logo-instagram" size={20} color="#db2777" />
              </View>
              <View style={styles.socialTextCol}>
                <Text style={styles.socialSmall}>Follow on</Text>
                <Text style={[styles.socialTitle, { color: "#db2777" }]}>Instagram</Text>
                <Text style={styles.socialCaption} numberOfLines={1}>
                  Updates &amp; wellness ti...
                </Text>
              </View>
              <Ionicons name="chevron-forward" size={14} color="#94a3b8" />
            </TouchableOpacity>
          </View>
        </View>
      </ScrollView>

      <RescheduleAppointmentModal
        appointment={rescheduleTarget}
        onClose={() => setRescheduleTarget(null)}
        onRescheduled={loadData}
      />

      {/* Branch Details & Scrolling Photos Modal */}
      <Modal
        visible={Boolean(selectedBranch)}
        transparent
        animationType="slide"
        onRequestClose={() => setSelectedBranch(null)}
      >
        <View style={styles.branchModalOverlay}>
          <View style={styles.branchModalCard}>
            <View style={styles.branchModalHeader}>
              <View style={{ flex: 1 }}>
                <Text style={styles.branchModalTitle} numberOfLines={1}>
                  {selectedBranch?.name || "Clinic Branch"}
                </Text>
                <Text style={styles.branchModalSub}>
                  Spiritual Homeopathy • {selectedBranch?.city || "Hyderabad"}
                </Text>
              </View>
              <TouchableOpacity
                onPress={() => setSelectedBranch(null)}
                style={styles.branchModalCloseBtn}
              >
                <Ionicons name="close" size={20} color="#475569" />
              </TouchableOpacity>
            </View>

            {/* Scrolling Uploaded Branch Images */}
            {(() => {
              const photos =
                selectedBranch?.photoUrls && selectedBranch.photoUrls.length > 0
                  ? selectedBranch.photoUrls
                  : selectedBranch?.photoUrl
                    ? [selectedBranch.photoUrl]
                    : [];
              const galleryWidth = SCREEN_WIDTH - 56;
              return photos.length > 0 ? (
                <View style={styles.branchGalleryWrap}>
                  <ScrollView
                    horizontal
                    pagingEnabled
                    decelerationRate="fast"
                    showsHorizontalScrollIndicator={false}
                    onMomentumScrollEnd={(e) => {
                      const idx = Math.round(e.nativeEvent.contentOffset.x / galleryWidth);
                      setBranchGalleryIdx(idx);
                    }}
                    style={{ borderRadius: 16 }}
                  >
                    {photos.map((url, idx) => (
                      <Image
                        key={`${url}-${idx}`}
                        source={{ uri: resolveBannerUri(url) }}
                        style={{ width: galleryWidth, height: 190, borderRadius: 16 }}
                        resizeMode="cover"
                      />
                    ))}
                  </ScrollView>
                  {photos.length > 1 && (
                    <View style={styles.dotsRow}>
                      {photos.map((_, idx) => (
                        <View
                          key={idx}
                          style={[styles.dot, idx === branchGalleryIdx && styles.dotActive]}
                        />
                      ))}
                    </View>
                  )}
                </View>
              ) : (
                <View style={styles.branchGalleryEmpty}>
                  <Image
                    source={require("../../../../assets/SH logo.png")}
                    style={{ width: 90, height: 42 }}
                    resizeMode="contain"
                  />
                  <Text style={styles.branchGalleryEmptyText}>Spiritual Homeopathy Clinic</Text>
                </View>
              );
            })()}

            {/* Total Branch Info */}
            <View style={styles.branchInfoList}>
              <View style={styles.branchInfoRow}>
                <Ionicons name="location-outline" size={16} color="#0284c7" />
                <Text style={styles.branchInfoText}>
                  {selectedBranch?.address || "Clinic Address"}
                </Text>
              </View>
              <View style={styles.branchInfoRow}>
                <Ionicons name="time-outline" size={16} color="#65a30d" />
                <Text style={styles.branchInfoText}>
                  Timings: {selectedBranch?.timings || "10:00 AM - 8:30 PM"}
                </Text>
              </View>
              <View style={styles.branchInfoRow}>
                <Ionicons name="call-outline" size={16} color="#0284c7" />
                <Text style={styles.branchInfoText}>
                  Phone: {selectedBranch?.phone || "—"}
                </Text>
              </View>
              {Boolean(selectedBranch?.doctorsCount && selectedBranch.doctorsCount > 0) && (
                <View style={styles.branchInfoRow}>
                  <Ionicons name="medkit-outline" size={16} color="#65a30d" />
                  <Text style={styles.branchInfoText}>
                    Doctors Available: {selectedBranch?.doctorsCount}
                  </Text>
                </View>
              )}
            </View>

            <View style={styles.branchModalActions}>
              <TouchableOpacity
                style={styles.branchModalCallBtn}
                activeOpacity={0.85}
                onPress={() => {
                  if (selectedBranch?.phone) Linking.openURL(`tel:${selectedBranch.phone}`);
                }}
              >
                <Ionicons name="call" size={15} color="#0284c7" />
                <Text style={styles.branchModalCallText}>Call Branch</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.branchModalBookBtn}
                activeOpacity={0.85}
                onPress={() => {
                  const branchName = selectedBranch?.name || "";
                  setSelectedBranch(null);
                  router.push({
                    pathname: "/(tabs)/book-appointment",
                    params: { branch: branchName },
                  } as any);
                }}
              >
                <Text style={styles.branchModalBookText}>Book Appointment</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: "#f8fafc" },
  topHeader: {
    backgroundColor: "#ffffff",
    paddingHorizontal: 16,
    paddingVertical: 10,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    borderBottomWidth: 1,
    borderBottomColor: "#f1f5f9",
  },
  headerLogo: {
    width: 150,
    height: 38,
  },
  headerRight: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  bellBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: "transparent",
    borderWidth: 1,
    borderColor: "#cbd5e1",
    alignItems: "center",
    justifyContent: "center",
    position: "relative",
  },
  bellDot: {
    position: "absolute",
    top: 7,
    right: 8,
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: "#268ec8",
  },
  avatarBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: "transparent",
    borderWidth: 1,
    borderColor: "#cbd5e1",
    alignItems: "center",
    justifyContent: "center",
  },
  scrollContent: {
    paddingHorizontal: 16,
    paddingTop: 14,
    paddingBottom: 32,
    gap: 20,
  },
  greetingRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  greetingTextCol: {
    flex: 1,
    paddingRight: 10,
  },
  greetingTitle: {
    fontSize: 21,
    fontWeight: "800",
    color: "#0f172a",
  },
  greetingSub: {
    fontSize: 13,
    color: "#64748b",
    marginTop: 2,
  },
  pointsPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    backgroundColor: "#fef9e7",
    borderWidth: 1,
    borderColor: "#fde68a",
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 20,
  },
  pointsText: {
    fontSize: 12,
    fontWeight: "700",
    color: "#92400e",
  },
  bannerWrap: {
    backgroundColor: "transparent",
  },
  bannerScroll: { borderRadius: 20 },
  bannerCard: {
    width: BANNER_WIDTH,
    height: 174,
    borderRadius: 20,
    overflow: "hidden",
    backgroundColor: "transparent",
  },
  bannerImage: { width: "100%", height: "100%" },
  bannerOverlay: {
    position: "absolute",
    bottom: 0,
    left: 0,
    right: 0,
    backgroundColor: "rgba(15, 23, 42, 0.6)",
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  bannerTitle: { color: "#ffffff", fontSize: 14, fontWeight: "800" },
  bannerSub: { color: "#e2e8f0", fontSize: 11.5, marginTop: 2 },
  dotsRow: { flexDirection: "row", justifyContent: "center", gap: 6, marginTop: 9 },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: "#cbd5e1" },
  dotActive: { width: 20, backgroundColor: "#268ec8" },
  fallbackBanner: {
    backgroundColor: "#0d5c63",
    borderRadius: 20,
    padding: 20,
    minHeight: 168,
    justifyContent: "center",
    overflow: "hidden",
    position: "relative",
    shadowColor: "#0d5c63",
    shadowOpacity: 0.18,
    shadowOffset: { width: 0, height: 6 },
    shadowRadius: 12,
    elevation: 4,
  },
  decorCircleLarge: {
    position: "absolute",
    right: -28,
    top: -28,
    width: 140,
    height: 140,
    borderRadius: 70,
    backgroundColor: "rgba(168, 206, 58, 0.18)",
  },
  decorCircleSmall: {
    position: "absolute",
    right: 36,
    bottom: -36,
    width: 96,
    height: 96,
    borderRadius: 48,
    backgroundColor: "rgba(38, 142, 200, 0.28)",
  },
  fallbackBannerContent: {
    gap: 7,
  },
  fallbackTagPill: {
    alignSelf: "flex-start",
    backgroundColor: "rgba(168, 206, 58, 0.22)",
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: 10,
  },
  fallbackTag: {
    color: "#d9f99d",
    fontSize: 10,
    fontWeight: "800",
    letterSpacing: 0.8,
  },
  fallbackHeadline: {
    color: "#ffffff",
    fontSize: 18,
    fontWeight: "900",
    lineHeight: 23,
  },
  fallbackSub: {
    color: "#cbd5e1",
    fontSize: 12,
    fontWeight: "500",
  },
  fallbackActions: {
    flexDirection: "row",
    gap: 8,
    marginTop: 6,
  },
  fallbackPillBtn: {
    backgroundColor: "#a8ce3a",
    paddingHorizontal: 13,
    paddingVertical: 7,
    borderRadius: 14,
  },
  fallbackPillText: {
    fontSize: 10.5,
    fontWeight: "800",
    color: "#0f172a",
  },
  fallbackOutlineBtn: {
    backgroundColor: "rgba(255,255,255,0.14)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.35)",
    paddingHorizontal: 13,
    paddingVertical: 7,
    borderRadius: 14,
  },
  fallbackOutlineText: {
    fontSize: 10.5,
    fontWeight: "700",
    color: "#ffffff",
  },
  sectionBlock: {
    gap: 12,
  },
  sectionHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  accentHeadingRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  blueAccentBar: {
    width: 3.5,
    height: 30,
    borderRadius: 2,
    backgroundColor: "#268ec8",
  },
  sectionHeading: {
    fontSize: 16.5,
    fontWeight: "800",
    color: "#1e293b",
  },
  sectionSub: {
    fontSize: 12,
    color: "#64748b",
    marginTop: 1,
  },
  viewAllText: {
    fontSize: 13,
    fontWeight: "700",
    color: "#7ea831",
  },
  quickAccessCard: {
    flexDirection: "row",
    justifyContent: "space-between",
    backgroundColor: "#ffffff",
    borderRadius: 20,
    paddingVertical: 16,
    paddingHorizontal: 8,
    borderWidth: 1,
    borderColor: "#eef2f6",
    shadowColor: "#0f172a",
    shadowOpacity: 0.04,
    shadowOffset: { width: 0, height: 3 },
    shadowRadius: 10,
    elevation: 2,
  },
  quickAccessItem: {
    flex: 1,
    alignItems: "center",
    gap: 8,
  },
  quickIconCircle: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: "center",
    justifyContent: "center",
  },
  quickAccessLabel: {
    fontSize: 11.5,
    fontWeight: "600",
    color: "#334155",
    textAlign: "center",
  },
  payBannerCard: {
    backgroundColor: "#ffffff",
    borderRadius: 18,
    padding: 14,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
    borderWidth: 1,
    borderColor: "#e2e8f0",
    shadowColor: "#0f172a",
    shadowOpacity: 0.04,
    shadowOffset: { width: 0, height: 2 },
    shadowRadius: 8,
    elevation: 2,
  },
  payBannerCardActive: {
    backgroundColor: "#f0f9ff",
    borderColor: "#7dd3fc",
  },
  payBannerLeft: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    flex: 1,
  },
  payIconCircle: {
    width: 42,
    height: 42,
    borderRadius: 14,
    backgroundColor: "#e0f2fe",
    alignItems: "center",
    justifyContent: "center",
  },
  payBannerTitle: {
    fontSize: 14,
    fontWeight: "800",
    color: "#0f172a",
  },
  payBannerSub: {
    fontSize: 11.5,
    color: "#475569",
    marginTop: 2,
    fontWeight: "500",
  },
  payActionPill: {
    backgroundColor: "#e0f2fe",
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 10,
  },
  payActionText: {
    fontSize: 12,
    fontWeight: "800",
    color: "#0369a1",
  },
  aptCard: {
    backgroundColor: "#ffffff",
    borderRadius: 18,
    padding: 15,
    gap: 11,
    borderWidth: 1,
    borderColor: "#e2e8f0",
    shadowColor: "#0f172a",
    shadowOpacity: 0.04,
    shadowOffset: { width: 0, height: 2 },
    shadowRadius: 8,
    elevation: 2,
  },
  aptTopRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: 10,
  },
  aptStatusPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    backgroundColor: "#e0f2fe",
    borderWidth: 1,
    borderColor: "#bae6fd",
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
  },
  aptStatusDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  aptStatusText: { fontSize: 10, fontWeight: "800", color: "#0369a1", letterSpacing: 0.3 },
  aptPatientName: { fontSize: 15.5, fontWeight: "800", color: "#0f172a" },
  aptDoctorRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    marginTop: 3,
  },
  aptDoctorLine: { fontSize: 12.5, color: "#475569", fontWeight: "600", flex: 1 },
  aptMetaBox: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    gap: 8,
    backgroundColor: "#f8fafc",
    borderRadius: 11,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderWidth: 1,
    borderColor: "#f1f5f9",
  },
  aptMetaItem: { flexDirection: "row", alignItems: "center", gap: 4 },
  aptMetaDivider: {
    width: 1,
    height: 12,
    backgroundColor: "#cbd5e1",
  },
  aptMetaText: { fontSize: 11.5, fontWeight: "700", color: "#334155" },
  upcomingCard: {
    backgroundColor: "#ffffff",
    borderRadius: 20,
    padding: 16,
    gap: 16,
    borderWidth: 1,
    borderColor: "#eef2f6",
    shadowColor: "#000",
    shadowOpacity: 0.04,
    shadowOffset: { width: 0, height: 3 },
    shadowRadius: 10,
    elevation: 2,
  },
  upcomingTopRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
  },
  upcomingIconBox: {
    width: 50,
    height: 50,
    borderRadius: 14,
    backgroundColor: "#f3f9e8",
    alignItems: "center",
    justifyContent: "center",
  },
  upcomingTextCol: {
    flex: 1,
  },
  upcomingTitle: {
    fontSize: 14.5,
    fontWeight: "800",
    color: "#1e293b",
  },
  upcomingSub: {
    fontSize: 12.5,
    color: "#64748b",
    marginTop: 3,
    lineHeight: 17,
  },
  bookBtn: {
    backgroundColor: "#a8ce3a",
    borderRadius: 14,
    height: 46,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    shadowColor: "#a8ce3a",
    shadowOpacity: 0.25,
    shadowOffset: { width: 0, height: 4 },
    shadowRadius: 8,
    elevation: 2,
  },
  bookBtnText: {
    color: "#ffffff",
    fontSize: 14,
    fontWeight: "800",
  },
  branchesScroll: {
    gap: 12,
    paddingRight: 8,
  },
  branchCard: {
    width: BRANCH_CARD_WIDTH,
    height: 184,
    borderRadius: 20,
    overflow: "hidden",
    flexDirection: "row",
    backgroundColor: "#0d3326",
    shadowColor: "#000",
    shadowOpacity: 0.08,
    shadowOffset: { width: 0, height: 4 },
    shadowRadius: 10,
    elevation: 3,
  },
  branchCardLeft: {
    flex: 1.4,
    padding: 16,
    justifyContent: "space-between",
    gap: 6,
  },
  branchName: {
    color: "#ffffff",
    fontSize: 17,
    fontWeight: "800",
  },
  branchBrand: {
    color: "#34d399",
    fontSize: 12,
    fontWeight: "700",
  },
  branchAddrRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    marginTop: 4,
  },
  branchAddrText: {
    color: "#cbd5e1",
    fontSize: 11.5,
    flex: 1,
  },
  branchTimePill: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "flex-start",
    gap: 5,
    backgroundColor: "rgba(255,255,255,0.09)",
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 12,
    marginTop: 4,
  },
  branchTimeText: {
    color: "#34d399",
    fontSize: 11,
    fontWeight: "700",
  },
  callBranchBtn: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "flex-start",
    gap: 6,
    backgroundColor: "#10b981",
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 16,
    marginTop: 6,
  },
  callBranchText: {
    color: "#ffffff",
    fontSize: 12,
    fontWeight: "800",
  },
  branchCardRight: {
    flex: 0.9,
    backgroundColor: "#f1f5f9",
    alignItems: "center",
    justifyContent: "center",
    padding: 10,
    gap: 8,
  },
  branchClinicLogo: {
    width: 85,
    height: 45,
  },
  branchPhotoImg: {
    width: "100%",
    height: "100%",
  },
  branchClinicTag: {
    fontSize: 10.5,
    fontWeight: "700",
    color: "#1e293b",
    textAlign: "center",
  },
  segmentedContainer: {
    flexDirection: "row",
    backgroundColor: "#eef2f6",
    borderRadius: 14,
    padding: 4,
  },
  segmentBtn: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 11,
    alignItems: "center",
  },
  segmentBtnActive: {
    backgroundColor: "#ffffff",
    shadowColor: "#000",
    shadowOpacity: 0.05,
    shadowOffset: { width: 0, height: 1 },
    shadowRadius: 4,
    elevation: 1,
  },
  segmentText: {
    fontSize: 13,
    fontWeight: "700",
    color: "#64748b",
  },
  segmentTextActive: {
    color: "#1e293b",
  },
  socialRow: {
    flexDirection: "row",
    gap: 10,
  },
  socialCard: {
    flex: 1,
    backgroundColor: "#ffffff",
    borderRadius: 16,
    padding: 12,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    borderWidth: 1,
    borderColor: "#eef2f6",
    shadowColor: "#000",
    shadowOpacity: 0.03,
    shadowOffset: { width: 0, height: 2 },
    shadowRadius: 6,
    elevation: 1,
  },
  youtubeBadge: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: "#fef2f2",
    alignItems: "center",
    justifyContent: "center",
  },
  instaBadge: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: "#fdf2f8",
    alignItems: "center",
    justifyContent: "center",
  },
  socialTextCol: {
    flex: 1,
  },
  socialSmall: {
    fontSize: 10,
    color: "#64748b",
    fontWeight: "600",
  },
  socialTitle: {
    fontSize: 13,
    fontWeight: "800",
  },
  socialCaption: {
    fontSize: 10,
    color: "#94a3b8",
    marginTop: 1,
  },
  branchModalOverlay: {
    flex: 1,
    backgroundColor: "rgba(15, 23, 42, 0.55)",
    justifyContent: "flex-end",
  },
  branchModalCard: {
    backgroundColor: "#ffffff",
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingHorizontal: 20,
    paddingTop: 18,
    paddingBottom: 28,
    gap: 14,
  },
  branchModalHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
  },
  branchModalTitle: {
    fontSize: 18,
    fontWeight: "800",
    color: "#0f172a",
  },
  branchModalSub: {
    fontSize: 12,
    fontWeight: "600",
    color: "#0284c7",
    marginTop: 2,
  },
  branchModalCloseBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: "#f1f5f9",
    alignItems: "center",
    justifyContent: "center",
  },
  branchGalleryWrap: {
    gap: 6,
  },
  branchGalleryEmpty: {
    height: 130,
    borderRadius: 16,
    backgroundColor: "#f8fafc",
    borderWidth: 1,
    borderColor: "#e2e8f0",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
  },
  branchGalleryEmptyText: {
    fontSize: 12,
    fontWeight: "700",
    color: "#64748b",
  },
  branchInfoList: {
    backgroundColor: "#f8fafc",
    borderRadius: 14,
    padding: 14,
    gap: 10,
    borderWidth: 1,
    borderColor: "#eef2f6",
  },
  branchInfoRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 9,
  },
  branchInfoText: {
    flex: 1,
    fontSize: 13,
    fontWeight: "600",
    color: "#334155",
    lineHeight: 18,
  },
  branchModalActions: {
    flexDirection: "row",
    gap: 10,
  },
  branchModalCallBtn: {
    flex: 1,
    height: 44,
    borderRadius: 12,
    backgroundColor: "#e0f2fe",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
  },
  branchModalCallText: {
    fontSize: 13.5,
    fontWeight: "800",
    color: "#0284c7",
  },
  branchModalBookBtn: {
    flex: 1.4,
    height: 44,
    borderRadius: 12,
    backgroundColor: "#8ab82d",
    alignItems: "center",
    justifyContent: "center",
  },
  branchModalBookText: {
    fontSize: 13.5,
    fontWeight: "800",
    color: "#ffffff",
  },
  dietQuickCard: {
    backgroundColor: "#ffffff",
    borderRadius: 18,
    padding: 14,
    gap: 12,
    borderWidth: 1,
    borderColor: "#e2e8f0",
  },
  dietTabRow: {
    flexDirection: "row",
    gap: 8,
    backgroundColor: "#f1f5f9",
    borderRadius: 12,
    padding: 4,
  },
  dietTabBtn: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 9,
    alignItems: "center",
  },
  dietTabBtnActive: {
    backgroundColor: "#ffffff",
    shadowColor: "#0f172a",
    shadowOpacity: 0.05,
    shadowOffset: { width: 0, height: 1 },
    shadowRadius: 3,
    elevation: 1,
  },
  dietTabText: {
    fontSize: 11.5,
    fontWeight: "700",
    color: "#64748b",
  },
  dietTabTextActive: {
    color: "#0f172a",
    fontWeight: "800",
  },
  dietMealsList: {
    gap: 2,
  },
  dietMealRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 10,
    paddingVertical: 8,
  },
  dietMealRowBorder: {
    borderBottomWidth: 1,
    borderBottomColor: "#f1f5f9",
  },
  dietTimeCol: {
    width: 78,
  },
  dietTimeLabel: {
    fontSize: 11.5,
    fontWeight: "800",
    color: "#0369a1",
  },
  dietMealName: {
    fontSize: 11,
    fontWeight: "700",
    color: "#64748b",
    marginTop: 1,
  },
  dietMealDesc: {
    flex: 1,
    fontSize: 12,
    fontWeight: "600",
    color: "#1e293b",
    lineHeight: 17,
  },
});
