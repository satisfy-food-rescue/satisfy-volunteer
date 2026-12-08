import { useLocalSearchParams } from "expo-router";

import { HarvestFormScreen } from "@/screens/admin/harvest-form";

/** Plans a harvest, or edits one with `id`. */
export default function Route() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  return <HarvestFormScreen id={id} />;
}
