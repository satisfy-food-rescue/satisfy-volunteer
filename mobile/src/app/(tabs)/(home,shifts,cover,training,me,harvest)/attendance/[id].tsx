import { useLocalSearchParams } from "expo-router";

import { AttendanceShiftScreen } from "@/screens/attendance-shift";

export default function AttendanceShiftRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <AttendanceShiftScreen id={id} />;
}
