import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";

export default function RootLayout() {
  return (
    <>
      <StatusBar style="dark" />
      <Stack screenOptions={{ headerShown: false }}>
        <Stack.Screen name="index" />
        <Stack.Screen name="(auth)/login" />
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="request-form/index" />
        <Stack.Screen name="diet-plan/index" />
        <Stack.Screen name="rewards/index" />
        <Stack.Screen name="shared-media/index" />
        <Stack.Screen name="my-appointments/index" />
        <Stack.Screen name="pay-bill/index" />
        <Stack.Screen name="branches/index" />
        <Stack.Screen name="packages/index" />
      </Stack>
    </>
  );
}
