import { useLocalSearchParams } from "expo-router";

import { AdminSessionScreen } from "@/screens/admin/session";

export default function Route() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <AdminSessionScreen id={id} />;
}
