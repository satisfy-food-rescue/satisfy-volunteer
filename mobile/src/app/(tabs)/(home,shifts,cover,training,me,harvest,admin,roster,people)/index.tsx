import { useSession } from "@/lib/queries";
import { AdminTodayScreen } from "@/screens/admin/today";
import { HomeScreen } from "@/screens/home";

/** A coordinator who does not volunteer starts on their Today instead. */
export default function HomeRoute() {
  const { data } = useSession();
  return data?.coordinator && !data.coordinator.alsoVolunteers ? <AdminTodayScreen /> : <HomeScreen />;
}
