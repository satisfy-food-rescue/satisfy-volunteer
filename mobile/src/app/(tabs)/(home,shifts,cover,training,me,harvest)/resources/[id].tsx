import { useLocalSearchParams } from "expo-router";

import { ResourceScreen } from "@/screens/resource";

export default function ResourceRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <ResourceScreen id={id} />;
}
