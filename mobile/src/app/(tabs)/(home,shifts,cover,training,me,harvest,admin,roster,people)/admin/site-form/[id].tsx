import { useLocalSearchParams } from "expo-router";

import { SiteFormScreen } from "@/screens/admin/site-form";

export default function Route() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <SiteFormScreen id={id} />;
}
