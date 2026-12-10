"use client";

import { useState } from "react";
import { Check, Loader2, Pencil, Plus, Store, Trash2, X } from "lucide-react";
import { deleteRoute, deleteStop, saveRoute, saveStop } from "@/app/admin/route-actions";
import type { RouteInput, StopInput } from "@/lib/routes-admin";
import { useAction } from "@/components/admin/volunteer-admin-controls";
import { ActionButton } from "@/components/app/action-button";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

const Spinner = () => <Loader2 className="size-4 animate-spin" aria-hidden />;

export type RouteForm = { id: string | null; name: string; area: string; isVolunteerDriven: boolean };

const BLANK_ROUTE: RouteForm = { id: null, name: "", area: "", isVolunteerDriven: false };

/** Adds a route, or edits one's name, area and who drives it. */
export function RouteEditor({ route }: { route?: RouteForm }) {
  const initial = route ?? BLANK_ROUTE;
  const [open, setOpen] = useState(false);
  const [v, setV] = useState(initial);
  const [pending, run] = useAction();
  if (!open) {
    return route ? (
      <Button variant="outline" size="sm" className="h-9" onClick={() => { setV(initial); setOpen(true); }}><Pencil className="size-4" aria-hidden /> Edit route</Button>
    ) : (
      <Button className="h-11 self-start" onClick={() => { setV(initial); setOpen(true); }}><Plus className="size-4" aria-hidden /> Add a route</Button>
    );
  }
  const key = v.id ?? "new";
  return (
    <form
      className="grid w-full basis-full gap-x-4 gap-y-5 rounded-xl border border-teal/25 bg-teal-tint-soft p-4 @xl/admin:grid-cols-2"
      onSubmit={(e) => {
        e.preventDefault();
        run(() => saveRoute(v satisfies RouteInput), () => setOpen(false));
      }}
    >
      {!route && <h2 className="text-xl text-ink @xl/admin:col-span-2">New route</h2>}
      <div className="flex flex-col gap-1.5">
        <Label htmlFor={`r-name-${key}`}>Name</Label>
        <Input id={`r-name-${key}`} required value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} aria-describedby={`r-name-hint-${key}`} className="h-11 bg-card text-base" placeholder="For example, Rangiora / Kaiapoi" />
        <p id={`r-name-hint-${key}`} className="text-xs text-muted-foreground">What volunteers see on the roster and on their shifts.</p>
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor={`r-area-${key}`}>Area <span className="font-normal text-muted-foreground">(optional)</span></Label>
        <Input id={`r-area-${key}`} value={v.area} onChange={(e) => setV({ ...v, area: e.target.value })} className="h-11 bg-card text-base" placeholder="For example, Waimakariri" />
      </div>
      <label className="flex cursor-pointer items-start gap-3 rounded-lg border border-border bg-card p-3 @xl/admin:col-span-2">
        <Checkbox className="mt-0.5 size-5" checked={v.isVolunteerDriven} onCheckedChange={(isVolunteerDriven) => setV({ ...v, isVolunteerDriven })} />
        <span className="flex flex-col">
          <span className="text-sm font-semibold text-ink">Driven by a volunteer</span>
          <span className="text-xs text-muted-foreground">No paid driver: its driver help shifts do not need a staff driver picked.</span>
        </span>
      </label>
      <div className="flex gap-2 @xl/admin:col-span-2">
        <Button type="submit" size="sm" className="h-10 px-4" disabled={pending}>{pending ? <Spinner /> : <Check className="size-4" aria-hidden />} {route ? "Save route" : "Add route"}</Button>
        <Button type="button" variant="ghost" size="sm" className="h-10 px-4" onClick={() => setOpen(false)}><X className="size-4" aria-hidden /> Cancel</Button>
      </div>
    </form>
  );
}

export function DeleteRouteButton({ id, name }: { id: string; name: string }) {
  return (
    <ActionButton variant="ghost" size="sm" className="h-9 text-status-bad hover:text-status-bad" action={() => deleteRoute(id)} confirm={{ title: `Remove ${name}?`, description: "Its stops go with it. Shift types no longer offer it.", confirmLabel: "Remove route", cancelLabel: "Keep it" }}>
      <Trash2 className="size-4" aria-hidden /> Remove
    </ActionButton>
  );
}

type Stop = { id: string; name: string; suburb: string };

/** The stops on a route: each one's name and suburb, edited in place. */
export function StopList({ routeId, stops }: { routeId: string; stops: Stop[] }) {
  const [adding, setAdding] = useState(false);
  return (
    <div className="flex flex-col gap-2">
      {stops.length === 0 && !adding && <p className="text-sm text-muted-foreground">No stops yet.</p>}
      {stops.length > 0 && (
        <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border">
          {stops.map((s) => <StopRow key={s.id} routeId={routeId} stop={s} />)}
        </ul>
      )}
      {adding ? (
        <StopForm routeId={routeId} stop={{ id: null, name: "", suburb: "" }} onDone={() => setAdding(false)} />
      ) : (
        <Button variant="outline" size="sm" className="h-9 self-start" onClick={() => setAdding(true)}><Plus className="size-4" aria-hidden /> Add a stop</Button>
      )}
    </div>
  );
}

function StopRow({ routeId, stop }: { routeId: string; stop: Stop }) {
  const [editing, setEditing] = useState(false);
  if (editing) {
    return (
      <li className="p-2">
        <StopForm routeId={routeId} stop={stop} onDone={() => setEditing(false)} />
      </li>
    );
  }
  return (
    <li className="flex min-h-12 items-center gap-3 px-3 py-1.5">
      <Store className="size-4 shrink-0 text-sky" aria-hidden />
      <span className="min-w-0 flex-1">
        <span className="font-semibold text-ink">{stop.name}</span>
        {stop.suburb && <span className="text-muted-foreground"> · {stop.suburb}</span>}
      </span>
      <Button variant="ghost" size="sm" className="h-9" onClick={() => setEditing(true)} aria-label={`Edit ${stop.name}`}><Pencil className="size-4" aria-hidden /></Button>
      <ActionButton variant="ghost" size="sm" className="h-9 text-status-bad hover:text-status-bad" action={() => deleteStop(stop.id)} confirm={{ title: `Remove ${stop.name} from the route?`, confirmLabel: "Remove stop", cancelLabel: "Keep it" }}>
        <Trash2 className="size-4" aria-hidden />
        <span className="sr-only">Remove {stop.name}</span>
      </ActionButton>
    </li>
  );
}

function StopForm({ routeId, stop, onDone }: { routeId: string; stop: { id: string | null; name: string; suburb: string }; onDone: () => void }) {
  const [v, setV] = useState(stop);
  const [pending, run] = useAction();
  const key = `${routeId}-${stop.id ?? "new"}`;
  return (
    <form
      className="flex flex-wrap items-end gap-2 rounded-xl border border-teal/25 bg-teal-tint-soft p-3"
      onSubmit={(e) => {
        e.preventDefault();
        run(() => saveStop({ ...v, routeId } satisfies StopInput), onDone);
      }}
    >
      <div className="flex min-w-48 flex-1 flex-col gap-1.5">
        <Label htmlFor={`s-name-${key}`}>Stop</Label>
        <Input id={`s-name-${key}`} required autoFocus value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} className="h-11 bg-card text-base" placeholder="For example, New World Rangiora" />
      </div>
      <div className="flex min-w-36 flex-col gap-1.5">
        <Label htmlFor={`s-sub-${key}`}>Suburb <span className="font-normal text-muted-foreground">(optional)</span></Label>
        <Input id={`s-sub-${key}`} value={v.suburb} onChange={(e) => setV({ ...v, suburb: e.target.value })} className="h-11 bg-card text-base" />
      </div>
      <div className="flex gap-2">
        <Button type="submit" size="sm" className="h-11 px-4" disabled={pending}>{pending ? <Spinner /> : <Check className="size-4" aria-hidden />} Save</Button>
        <Button type="button" variant="ghost" size="sm" className="h-11 px-3" onClick={onDone}><X className="size-4" aria-hidden /> Cancel</Button>
      </div>
    </form>
  );
}
