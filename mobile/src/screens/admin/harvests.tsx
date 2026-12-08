import { router } from "expo-router";
import { View } from "react-native";

import { AdminShiftRow, Stat } from "@/components/admin/rows";
import { QueryScreen } from "@/components/screen";
import { Button } from "@/components/ui/button";
import { Section } from "@/components/ui/section";
import { EmptyLine } from "@/components/ui/states";
import { Text } from "@/components/ui/text";
import { useAdminHarvests } from "@/lib/queries";

/** Harvests coming up, drafts included, and the last two months. A new one
 *  is planned from here, as on the website. */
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
          {d.harvestTypes.length > 0 && <Button label="Plan a harvest" icon="plus" block onPress={() => router.push("/admin/harvest-form")} />}
          <Section title="Coming up">
            {d.upcoming.length === 0 ? <EmptyLine text="No harvests planned. Plan one when the fruit is ready." /> : d.upcoming.map((s) => <AdminShiftRow key={s.id} shift={s} showDate />)}
          </Section>
          {d.past.length > 0 && (
            <Section title="Recent">
              {d.past.map((s) => <AdminShiftRow key={s.id} shift={s} showDate />)}
            </Section>
          )}
          {d.harvestTypes.length === 0 && (
            <Text variant="small" tone="mutedText">
              To plan harvests here, set up a harvest shift type on the website first.
            </Text>
          )}
        </>
      )}
    </QueryScreen>
  );
}
