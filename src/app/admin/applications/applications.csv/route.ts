import { requireAdmin } from "@/lib/session";
import { todayISO } from "@/lib/dates";
import { applicationCsv } from "@/lib/application-report";

// Every application, to add sign-ups to the CRM, from Applications.
export async function GET() {
  await requireAdmin();
  return new Response(await applicationCsv(), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="satisfy-applications-${todayISO()}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
