import { useSession } from "@/lib/queries";
import { AdminTodayScreen } from "@/screens/admin/today";
import { HomeScreen } from "@/screens/home";
import { StaffRosterScreen } from "@/screens/staff-roster";

/** A coordinator who does not volunteer starts on their Today instead, and
 *  an employee on the roster. */
export default function HomeRoute() {
  const { data } = useSession();
  if (data?.staff) return <StaffRosterScreen />;
  return data?.coordinator && !data.coordinator.alsoVolunteers ? <AdminTodayScreen /> : <HomeScreen />;
}
