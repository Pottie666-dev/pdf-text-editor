import { Stack } from "expo-router";
import React from "react";

export default function TabsLayout() {
  return (
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Screen name="index" />
      <Stack.Screen name="edit/[id]" options={{ animation: "slide_from_right" }} />
    </Stack>
  );
}
