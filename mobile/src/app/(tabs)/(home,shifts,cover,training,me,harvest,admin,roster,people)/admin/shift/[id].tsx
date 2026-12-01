import { useLocalSearchParams } from "expo-router";

import { AdminShiftScreen } from "@/screens/admin/shift";

export default function Route() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <AdminShiftScreen id={id} />;
}
