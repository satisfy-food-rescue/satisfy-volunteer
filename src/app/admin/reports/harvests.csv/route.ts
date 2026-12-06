import { requireAdmin } from "@/lib/session";
import { todayISO } from "@/lib/dates";
import { harvestCsv } from "@/lib/harvest-report";

// Who was at each harvest in the last twelve months, from Reports.
export async function GET() {
  await requireAdmin();
  const today = todayISO();
  return new Response(await harvestCsv(today), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="satisfy-harvests-${today}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
