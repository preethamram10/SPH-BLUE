import { View, StyleSheet } from "react-native";
import { Tabs } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";

function TabIcon({
  name,
  activeName,
  focused,
  color,
}: {
  name: keyof typeof Ionicons.glyphMap;
  activeName: keyof typeof Ionicons.glyphMap;
  focused: boolean;
  color: string;
}) {
  return (
    <View style={[styles.iconPill, focused && styles.iconPillActive]}>
      <Ionicons name={focused ? activeName : name} size={21} color={color} />
    </View>
  );
}

export default function PatientTabsLayout() {
  const insets = useSafeAreaInsets();
  const bottomPad = Math.max(insets.bottom, 10);

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarHideOnKeyboard: true,
        tabBarActiveTintColor: "#268ec8",
        tabBarInactiveTintColor: "#94a3b8",
        tabBarStyle: {
          borderTopWidth: 1,
          borderTopColor: "#eef2f6",
          backgroundColor: "#ffffff",
          height: 58 + bottomPad,
          paddingBottom: bottomPad,
          paddingTop: 8,
          paddingHorizontal: 8,
          shadowColor: "#0f172a",
          shadowOpacity: 0.06,
          shadowOffset: { width: 0, height: -4 },
          shadowRadius: 12,
          elevation: 10,
        },
        tabBarLabelStyle: {
          fontSize: 11,
          fontWeight: "700",
          marginTop: 2,
        },
      }}
    >
      <Tabs.Screen
        name="dashboard/index"
        options={{
          title: "Home",
          tabBarIcon: ({ focused }) => (
            <TabIcon
              name="home-outline"
              activeName="home"
              focused={focused}
              color={focused ? "#268ec8" : "#94a3b8"}
            />
          ),
        }}
      />
      <Tabs.Screen
        name="book-appointment/index"
        options={{
          title: "Book",
          tabBarIcon: ({ focused }) => (
            <TabIcon
              name="calendar-outline"
              activeName="calendar"
              focused={focused}
              color={focused ? "#268ec8" : "#94a3b8"}
            />
          ),
        }}
      />
      <Tabs.Screen
        name="doctors/index"
        options={{
          title: "Doctors",
          tabBarIcon: ({ focused }) => (
            <TabIcon
              name="medkit-outline"
              activeName="medkit"
              focused={focused}
              color={focused ? "#268ec8" : "#94a3b8"}
            />
          ),
        }}
      />
      <Tabs.Screen
        name="my-profile/index"
        options={{
          title: "Profile",
          tabBarIcon: ({ focused }) => (
            <TabIcon
              name="person-outline"
              activeName="person"
              focused={focused}
              color={focused ? "#268ec8" : "#94a3b8"}
            />
          ),
        }}
      />
    </Tabs>
  );
}

const styles = StyleSheet.create({
  iconPill: {
    width: 44,
    height: 28,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
  },
  iconPillActive: {
    backgroundColor: "#eff8ff",
  },
});
