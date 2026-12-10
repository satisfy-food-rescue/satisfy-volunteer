import "server-only";
// Collection routes and their stops (the supermarkets and shops on each), as
// coordinators set them up. A route's name is what volunteers see on the
// roster and on driver help shifts; its stops are listed on each shift. Set
// up once from the reference data, then changed here (Admin > Routes). The
// server actions in src/app/admin/route-actions.ts check requireAdmin().
import { z } from "zod";
import { db } from "./db";
import type { ActionResult } from "./volunteer-actions";

export const routeSchema = z.object({
  /** Null adds a new route. */
  id: z.string().min(1).nullable(),
  name: z.string().trim().min(2, "Give the route a name.").max(60, "Keep the name to 60 characters."),
  area: z.string().trim().max(60, "Keep the area to 60 characters."),
  /** Driven by a volunteer, not a paid driver: its driver help shifts need no staff driver. */
  isVolunteerDriven: z.boolean(),
});
export type RouteInput = z.input<typeof routeSchema>;

export const stopSchema = z.object({
  /** Null adds a new stop. */
  id: z.string().min(1).nullable(),
  routeId: z.string().min(1),
  name: z.string().trim().min(2, "Give the stop a name.").max(80, "Keep the name to 80 characters."),
  suburb: z.string().trim().max(60, "Keep the suburb to 60 characters."),
});
export type StopInput = z.input<typeof stopSchema>;

const firstIssue = (e: z.ZodError) => e.issues[0]?.message ?? "Please check the form.";

export async function saveRoute(input: RouteInput): Promise<ActionResult> {
  const parsed = routeSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: firstIssue(parsed.error) };
  const { id, ...d } = parsed.data;
  const clash = await db.route.findFirst({ where: { name: { equals: d.name, mode: "insensitive" }, ...(id ? { id: { not: id } } : {}) }, select: { id: true } });
  if (clash) return { ok: false, error: "There is already a route with that name." };
  if (id) {
    const { count } = await db.route.updateMany({ where: { id }, data: d });
    if (count === 0) return { ok: false, error: "That route no longer exists.", notFound: true };
    return { ok: true, message: "Route saved. Volunteers see the new wording straight away." };
  }
  const last = await db.route.findFirst({ orderBy: { order: "desc" }, select: { order: true } });
  await db.route.create({ data: { ...d, order: (last?.order ?? 0) + 1 } });
  return { ok: true, message: "Route added. Pick it for a driver help or volunteer driver shift type under Shift types." };
}

/** Only a route no active shift type uses can go, so no shift to come loses
 *  its route. Retired shift types let go of it (the relation sets null). */
export async function deleteRoute(id: string): Promise<ActionResult> {
  const route = await db.route.findUnique({ where: { id }, include: { templates: { where: { active: true }, select: { name: true } } } });
  if (!route) return { ok: false, error: "That route no longer exists.", notFound: true };
  if (route.templates.length > 0) {
    return { ok: false, error: `${route.templates.map((t) => t.name).join(", ")} ${route.templates.length === 1 ? "uses" : "use"} this route. Move ${route.templates.length === 1 ? "it" : "them"} to another route first.` };
  }
  // Its stops go with it.
  await db.route.delete({ where: { id } });
  return { ok: true, message: `${route.name} removed.` };
}

export async function saveStop(input: StopInput): Promise<ActionResult> {
  const parsed = stopSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: firstIssue(parsed.error) };
  const { id, routeId, name, suburb } = parsed.data;
  if (!(await db.route.findUnique({ where: { id: routeId }, select: { id: true } }))) return { ok: false, error: "That route no longer exists.", notFound: true };
  if (id) {
    const { count } = await db.donor.updateMany({ where: { id, routeId }, data: { name, suburb } });
    if (count === 0) return { ok: false, error: "That stop no longer exists.", notFound: true };
    return { ok: true, message: "Stop saved." };
  }
  await db.donor.create({ data: { routeId, name, suburb } });
  return { ok: true, message: `${name} added to the route.` };
}

export async function deleteStop(id: string): Promise<ActionResult> {
  const stop = await db.donor.findUnique({ where: { id } });
  if (!stop) return { ok: false, error: "That stop no longer exists.", notFound: true };
  await db.donor.delete({ where: { id } });
  return { ok: true, message: `${stop.name} removed from the route.` };
}
