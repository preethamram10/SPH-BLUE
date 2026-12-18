import { View } from "react-native";
import { Tabs, usePathname, useRouter } from "expo-router";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import { runOnJS } from "react-native-reanimated";
import { AnimatedTabBar } from "../../components/AnimatedTabBar";

const TAB_ROUTES = [
  "/(tabs)/dashboard",
  "/(tabs)/book-appointment",
  "/(tabs)/doctors",
  "/(tabs)/my-profile",
] as const;

export default function PatientTabsLayout() {
  const pathname = usePathname();
  const router = useRouter();

  const currentIdx = TAB_ROUTES.findIndex((r) =>
    pathname.startsWith(r.replace("/(tabs)", ""))
  );

  const navigateByOffset = (delta: number) => {
    const idx = currentIdx >= 0 ? currentIdx : 0;
    const nextIdx = idx + delta;
    if (nextIdx >= 0 && nextIdx < TAB_ROUTES.length) {
      router.navigate(TAB_ROUTES[nextIdx] as any);
    }
  };

  // Deliberate horizontal swipe across screen switches between Home, Book, Doctors, Profile
  // while failOffsetY ensures vertical ScrollViews stay 100% responsive.
  const sectionSwipeGesture = Gesture.Pan()
    .activeOffsetX([-32, 32])
    .failOffsetY([-14, 14])
    .onEnd((e) => {
      if (e.translationX < -55 || e.velocityX < -650) {
        runOnJS(navigateByOffset)(1);
      } else if (e.translationX > 55 || e.velocityX > 650) {
        runOnJS(navigateByOffset)(-1);
      }
    });

  return (
    <GestureDetector gesture={sectionSwipeGesture}>
      <View style={{ flex: 1 }} collapsable={false}>
        <Tabs
          tabBar={(props) => <AnimatedTabBar {...props} />}
          screenOptions={{
            headerShown: false,
            tabBarHideOnKeyboard: true,
            animation: "shift",
            sceneStyle: {
              backgroundColor: "#f8fafc",
              paddingBottom: 78,
            },
          }}
        >
          <Tabs.Screen name="dashboard/index" options={{ title: "Home" }} />
          <Tabs.Screen name="book-appointment/index" options={{ title: "Book" }} />
          <Tabs.Screen name="doctors/index" options={{ title: "Doctors" }} />
          <Tabs.Screen name="my-profile/index" options={{ title: "Profile" }} />
        </Tabs>
      </View>
    </GestureDetector>
  );
}
