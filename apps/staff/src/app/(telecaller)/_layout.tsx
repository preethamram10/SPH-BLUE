import { Stack } from "expo-router";

export default function TelecallerLayout() {
  return (
    <Stack
      screenOptions={{
        headerShown: false,
        animation: "slide_from_right",
        animationDuration: 260,
        gestureEnabled: true,
        gestureDirection: "horizontal",
      }}
    >
      <Stack.Screen name="index" />
      <Stack.Screen name="daily-activities/index" />
      <Stack.Screen name="punch/index" />
      <Stack.Screen name="working-hours/index" />
    </Stack>
  );
}
