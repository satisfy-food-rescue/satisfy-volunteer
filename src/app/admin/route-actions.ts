"use server";

// Thin wrappers: the rules live in src/lib/routes-admin.ts.
import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/session";
import * as R from "@/lib/routes-admin";
import type { ActionResult } from "@/lib/volunteer-actions";

async function run(action: () => Promise<ActionResult>): Promise<ActionResult> {
  await requireAdmin();
  const r = await action();
  // Route names and stops show on the roster and on shifts, for volunteers too.
  if (r.ok) {
    revalidatePath("/app", "layout");
    revalidatePath("/admin", "layout");
  }
  return r;
}

export async function saveRoute(input: R.RouteInput): Promise<ActionResult> {
  return run(() => R.saveRoute(input));
}

export async function deleteRoute(id: string): Promise<ActionResult> {
  return run(() => R.deleteRoute(id));
}

export async function saveStop(input: R.StopInput): Promise<ActionResult> {
  return run(() => R.saveStop(input));
}

export async function deleteStop(id: string): Promise<ActionResult> {
  return run(() => R.deleteStop(id));
}
