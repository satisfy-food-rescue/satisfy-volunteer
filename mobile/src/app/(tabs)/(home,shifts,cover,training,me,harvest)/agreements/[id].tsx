import { useLocalSearchParams } from "expo-router";

import { AgreementScreen } from "@/screens/agreement";

export default function AgreementRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <AgreementScreen id={id} />;
}
