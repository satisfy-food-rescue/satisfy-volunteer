import { useLocalSearchParams } from "expo-router";

import { AdminVolunteerScreen } from "@/screens/admin/volunteer";

export default function Route() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <AdminVolunteerScreen id={id} />;
}
