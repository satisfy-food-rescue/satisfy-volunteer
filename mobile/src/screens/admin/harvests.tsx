import { View } from "react-native";

import { AdminShiftRow, Stat } from "@/components/admin/rows";
import { QueryScreen } from "@/components/screen";
import { Section } from "@/components/ui/section";
import { EmptyLine } from "@/components/ui/states";
import { Text } from "@/components/ui/text";
import { useAdminHarvests } from "@/lib/queries";

/** Harvests coming up, drafts included, and the last two months. */
export function AdminHarvestsScreen() {
  const query = useAdminHarvests();
  return (
    <QueryScreen query={query}>
      {(d) => (
        <>
          <View style={{ flexDirection: "row", gap: 10 }}>
            <Stat value={d.pool} label="in the harvest pool" />
            <Stat value={d.trained} label="trained to pick" />
          </View>
          <Section title="Coming up">
            {d.upcoming.length === 0 ? <EmptyLine text="No harvests planned. Plan one on the website when the fruit is ready." /> : d.upcoming.map((s) => <AdminShiftRow key={s.id} shift={s} showDate />)}
          </Section>
          {d.past.length > 0 && (
            <Section title="Recent">
              {d.past.map((s) => <AdminShiftRow key={s.id} shift={s} showDate />)}
            </Section>
          )}
          <Text variant="small" tone="mutedText">
            Planning a harvest and writing its site induction are done on the website.
          </Text>
        </>
      )}
    </QueryScreen>
  );
}
