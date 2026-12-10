import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";
import * as mailer from "@/lib/mailer";
import { addDays, dateToISO, isoToDate, todayISO } from "@/lib/dates";
import { changeRoles, openRolePeriods } from "@/lib/roles";
import { requestRoleChange, setHarvestPool } from "@/lib/volunteer-actions";
import { volunteerReport } from "@/lib/volunteer-report";
import { setEmployeeVolunteering } from "@/lib/staff";
import { IN_POOL } from "@/lib/pool";
import { makeVolunteer, resetDb } from "./helpers";

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

describe("role history", () => {
  beforeEach(async () => {
    await resetDb();
    vi.spyOn(mailer, "sendEmail").mockResolvedValue("re");
  });
  afterEach(() => vi.restoreAllMocks());

  it("closes the roles removed and opens the ones added, dated today", async () => {
    const today = todayISO();
    const v = await makeVolunteer({ roles: ["TRAINING"] });
    await db.$transaction((tx) => openRolePeriods(tx, v.id, ["TRAINING"], addDays(today, -30)));

    expect(await changeRoles(v.id, ["TRAINING"], ["WAREHOUSE"])).toMatchObject({ added: ["WAREHOUSE"], removed: ["TRAINING"] });
    const periods = await db.rolePeriod.findMany({ where: { volunteerId: v.id }, orderBy: { role: "asc" } });
    expect(periods.map((p) => ({ role: p.role, started: dateToISO(p.startedOn), ended: p.endedOn && dateToISO(p.endedOn) }))).toEqual([
      { role: "TRAINING", started: addDays(today, -30), ended: today },
      { role: "WAREHOUSE", started: today, ended: null },
    ]);
    expect((await db.volunteer.findUniqueOrThrow({ where: { id: v.id } })).roles).toEqual(["WAREHOUSE"]);
  });

  it("follows the harvest pool as volunteers join and leave it", async () => {
    const v = await makeVolunteer({ roles: ["WAREHOUSE"] });
    await setHarvestPool(v, true);
    await setHarvestPool(await db.volunteer.findUniqueOrThrow({ where: { id: v.id } }), false);
    const harvest = await db.rolePeriod.findMany({ where: { volunteerId: v.id, role: "HARVEST" } });
    expect(harvest).toHaveLength(1);
    expect(harvest[0]!.endedOn).not.toBeNull();
  });

  it("lets an employee volunteer too, and puts them in the pool only while they do", async () => {
    const admin = await makeVolunteer({ role: "ADMIN" });
    const sam = await db.volunteer.create({ data: { firstName: "Sam", lastName: "Staff", email: "sam@staff.example.org", role: "STAFF", roles: ["STAFF"] } });
    const inPool = async () => (await db.volunteer.count({ where: { id: sam.id, ...IN_POOL } })) === 1;
    const samNow = async () => {
      const v = await db.volunteer.findUniqueOrThrow({ where: { id: sam.id } });
      return { role: v.role, roles: [...v.roles].sort(), alsoVolunteers: v.alsoVolunteers };
    };

    expect(await setEmployeeVolunteering(admin, { employeeId: sam.id, roles: ["HARVEST", "WAREHOUSE"] })).toMatchObject({ ok: true, message: expect.stringContaining("Sam volunteers too") });
    expect(await samNow()).toEqual({ role: "STAFF", roles: ["HARVEST", "STAFF", "WAREHOUSE"], alsoVolunteers: true });
    expect(await inPool()).toBe(true);
    expect(await db.contactLog.findFirstOrThrow({ where: { volunteerId: sam.id } })).toMatchObject({ kind: "ROLES_CHANGED", authorId: admin.id });
    expect(await setEmployeeVolunteering(admin, { employeeId: sam.id, roles: ["HARVEST", "WAREHOUSE"] })).toEqual({ ok: true, message: "No change." });

    // Leaving the harvest pool from the app keeps them volunteering in the warehouse.
    await setHarvestPool(await db.volunteer.findUniqueOrThrow({ where: { id: sam.id } }), false);
    expect(await samNow()).toEqual({ role: "STAFF", roles: ["STAFF", "WAREHOUSE"], alsoVolunteers: true });

    expect(await setEmployeeVolunteering(admin, { employeeId: sam.id, roles: [] })).toMatchObject({ ok: true });
    expect(await samNow()).toEqual({ role: "STAFF", roles: ["STAFF"], alsoVolunteers: false });
    expect(await inPool()).toBe(false);

    // An employee can join the harvest pool themselves.
    await setHarvestPool(await db.volunteer.findUniqueOrThrow({ where: { id: sam.id } }), true);
    expect(await samNow()).toEqual({ role: "STAFF", roles: ["HARVEST", "STAFF"], alsoVolunteers: true });
    expect(await inPool()).toBe(true);

    // Only employees, and only volunteer roles.
    const vol = await makeVolunteer();
    expect(await setEmployeeVolunteering(admin, { employeeId: vol.id, roles: ["HARVEST"] })).toMatchObject({ ok: false, notFound: true });
    expect(await setEmployeeVolunteering(admin, { employeeId: sam.id, roles: ["STAFF" as never] })).toMatchObject({ ok: false });
  });

  it("asks the coordinators when a harvest-only volunteer would like to help regularly, without changing roles", async () => {
    const emma = await makeVolunteer({ firstName: "Emma", roles: ["HARVEST"] });

    expect(await requestRoleChange(emma, "Warehouse sorting on Tuesdays")).toMatchObject({ ok: true });
    expect((await db.volunteer.findUniqueOrThrow({ where: { id: emma.id } })).roles).toEqual(["HARVEST"]);
    expect(await db.rolePeriod.count({ where: { volunteerId: emma.id, role: "TRAINING" } })).toBe(0);
    expect(await db.contactLog.findFirstOrThrow({ where: { volunteerId: emma.id } })).toMatchObject({ kind: "ROLE_REQUEST", summary: "Warehouse sorting on Tuesdays" });
    const email = await db.email.findFirstOrThrow({ where: { volunteerId: null, kind: "ROLE_CHANGE_REQUEST" } });
    expect(email.subject).toBe("Emma Test would like to change roles");
    expect(email.body).toContain("Warehouse sorting on Tuesdays");
  });

  it("reports role start dates, MOJ checks and stages marked not applicable", async () => {
    const today = todayISO();
    const t1 = await db.trainingModule.create({ data: { code: "T1", name: "T1 in-person training", description: "", requiredRoles: ["TRAINING", "WAREHOUSE"], delivery: "IN_PERSON" } });
    const v = await makeVolunteer({ firstName: "Grace", roles: ["WAREHOUSE"] });
    await db.$transaction((tx) => openRolePeriods(tx, v.id, ["WAREHOUSE"], "2024-03-01"));
    await db.mojCheck.create({ data: { volunteerId: v.id, checkedOn: isoToDate("2025-06-01") } });
    await db.trainingRecord.create({ data: { volunteerId: v.id, moduleId: t1.id, completedAt: isoToDate(today), method: "NOT_APPLICABLE" } });
    await makeVolunteer({ firstName: "Harvey", roles: ["HARVEST"] });

    const csv = await volunteerReport({ status: "active", role: "WAREHOUSE" }, today);
    const [header, row, ...rest] = csv.replace(/^﻿/, "").trim().split("\r\n");
    expect(rest).toHaveLength(0);
    const cells = Object.fromEntries(header!.split(",").map((h, i) => [h, row!.split(",")[i]]));
    expect(cells).toMatchObject({ Name: "Grace Test", "Sorting since": "2024-03-01", "In training since": "", "MOJ check dated": "2025-06-01", "MOJ check renews": "2028-06-01", "T1 in-person training": "Not applicable" });
  });
});
