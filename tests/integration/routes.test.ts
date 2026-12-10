import { beforeEach, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { deleteRoute, deleteStop, saveRoute, saveStop } from "@/lib/routes-admin";
import { resetDb } from "./helpers";

describe("routes and their stops", () => {
  beforeEach(resetDb);

  it("adds, renames and removes a route and its stops", async () => {
    expect(await saveRoute({ id: null, name: "Rangiora / Kaiapoi", area: "Waimakariri", isVolunteerDriven: false })).toMatchObject({ ok: true });
    const route = await db.route.findFirstOrThrow();
    expect(await saveRoute({ id: null, name: "rangiora / kaiapoi", area: "", isVolunteerDriven: false })).toEqual({ ok: false, error: "There is already a route with that name." });
    expect(await saveRoute({ id: route.id, name: "Rangiora and Kaiapoi", area: "Waimakariri", isVolunteerDriven: true })).toMatchObject({ ok: true });
    expect(await db.route.findUniqueOrThrow({ where: { id: route.id } })).toMatchObject({ name: "Rangiora and Kaiapoi", isVolunteerDriven: true });

    expect(await saveStop({ id: null, routeId: route.id, name: "New World Rangiora", suburb: "Rangiora" })).toMatchObject({ ok: true, message: "New World Rangiora added to the route." });
    const stop = await db.donor.findFirstOrThrow();
    expect(await saveStop({ id: stop.id, routeId: route.id, name: "Woolworths Rangiora", suburb: "Rangiora" })).toMatchObject({ ok: true });
    expect((await db.donor.findUniqueOrThrow({ where: { id: stop.id } })).name).toBe("Woolworths Rangiora");
    expect(await saveStop({ id: null, routeId: route.id, name: "", suburb: "" })).toEqual({ ok: false, error: "Give the stop a name." });

    // A shift type keeps its route: it has to move first.
    const template = await db.shiftTemplate.create({ data: { kind: "DRIVERS_ASSISTANT", name: "Driver help: Rangiora", routeId: route.id, startTime: "08:00", endTime: "11:30", capacity: 1, needed: 1, weekdays: [1] } });
    expect(await deleteRoute(route.id)).toEqual({ ok: false, error: "Driver help: Rangiora uses this route. Move it to another route first." });
    // A retired shift type lets go of it.
    await db.shiftTemplate.update({ where: { id: template.id }, data: { active: false } });

    expect(await deleteStop(stop.id)).toMatchObject({ ok: true });
    await saveStop({ id: null, routeId: route.id, name: "PAK'nSAVE Kaiapoi", suburb: "Kaiapoi" });
    expect(await deleteRoute(route.id)).toMatchObject({ ok: true, message: "Rangiora and Kaiapoi removed." });
    expect(await db.donor.count()).toBe(0);
    expect((await db.shiftTemplate.findUniqueOrThrow({ where: { id: template.id } })).routeId).toBeNull();
  });
});
