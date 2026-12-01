import { AdminSessionRow } from "@/components/admin/rows";
import { QueryScreen } from "@/components/screen";
import { Section } from "@/components/ui/section";
import { EmptyLine } from "@/components/ui/states";
import { Text } from "@/components/ui/text";
import { useAdminSessions } from "@/lib/queries";

/** In-person training sessions: mark who came to the recent ones. */
export function AdminSessionsScreen() {
  const query = useAdminSessions();
  return (
    <QueryScreen query={query}>
      {({ upcoming, recent }) => (
        <>
          <Section title="Coming up">
            {upcoming.length === 0 ? <EmptyLine text="No sessions booked." /> : upcoming.map((s) => <AdminSessionRow key={s.id} session={s} showDate />)}
          </Section>
          {recent.length > 0 && (
            <Section title="Last two weeks">
              {recent.map((s) => <AdminSessionRow key={s.id} session={s} showDate />)}
            </Section>
          )}
          <Text variant="small" tone="mutedText">Adding, moving and cancelling sessions is done on the website.</Text>
        </>
      )}
    </QueryScreen>
  );
}
