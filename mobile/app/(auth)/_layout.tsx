import { Stack } from "expo-router";

/** Stacks the sign-in screens without a navigation header. */
export default function AuthLayout() {
  return <Stack screenOptions={{ headerShown: false }} />;
}
