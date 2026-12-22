import { useEffect } from "react";
import { Stack, useRouter } from "expo-router";
import { StatusBar } from "expo-status-bar";
import * as Notifications from "expo-notifications";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { registerPatientPushToken } from "../services/notifications";

export default function RootLayout() {
  const router = useRouter();

  useEffect(() => {
    registerPatientPushToken();
    const sub = Notifications.addNotificationResponseReceivedListener((resp) => {
      const route = resp?.notification?.request?.content?.data?.route;
      if (typeof route === "string" && route.startsWith("/")) {
        router.push(route as any);
      }
    });
    return () => sub.remove();
  }, [router]);

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <StatusBar style="dark" />
      <Stack screenOptions={{ headerShown: false, animation: "slide_from_right" }}>
        <Stack.Screen name="index" />
        <Stack.Screen name="(auth)/login" />
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="request-form/index" />
        <Stack.Screen name="diet-plan/index" />
        <Stack.Screen name="notifications" />
        <Stack.Screen name="rewards/index" />
        <Stack.Screen name="shared-media/index" />
        <Stack.Screen name="my-appointments/index" />
        <Stack.Screen name="pay-bill/index" />
        <Stack.Screen name="branches/index" />
        <Stack.Screen name="packages/index" />
      </Stack>
    </GestureHandlerRootView>
  );
}
