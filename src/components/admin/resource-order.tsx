"use client";

import { useState } from "react";
import { DndContext, KeyboardSensor, PointerSensor, closestCenter, useSensor, useSensors, type Announcements, type DragEndEvent, type Modifier } from "@dnd-kit/core";
import { SortableContext, arrayMove, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { ArrowDownAZ, ArrowUpDown, Check, GripVertical, Loader2, X } from "lucide-react";
import { reorderResources } from "@/app/admin/document-actions";
import { useAction } from "@/components/admin/volunteer-admin-controls";
import { Button } from "@/components/ui/button";
import type { ResourceKind } from "@/lib/domain";
import { cn } from "@/lib/utils";

type Item = { id: string; title: string };

/** By title, reading numbers as numbers: "2. Privacy" before "10. Vehicles". */
const byTitle = (a: Item, b: Item) => a.title.localeCompare(b.title, "en-NZ", { numeric: true, sensitivity: "base" });

const upAndDown: Modifier = ({ transform }) => ({ ...transform, x: 0 });

/** One heading on Resources. "Change order" swaps its cards for a short list
 *  to drag into order (or move with the arrow keys, or sort by title), saved
 *  in one go. */
export function ResourceSection({ kind, title, hint, items, children }: { kind: ResourceKind; title: string; hint: string; items: Item[]; children: React.ReactNode }) {
  const [ordering, setOrdering] = useState(false);
  return (
    <section className="flex flex-col gap-3" aria-labelledby={`res-${kind}-h`}>
      <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-3">
        <div>
          <h2 id={`res-${kind}-h`} className="text-2xl text-ink">{title}</h2>
          <p className="mt-1 text-sm text-muted-foreground">{hint}</p>
        </div>
        {!ordering && items.length > 1 && (
          <Button variant="outline" size="sm" className="h-9" aria-label={`Change order of ${title.toLowerCase()}`} onClick={() => setOrdering(true)}>
            <ArrowUpDown className="size-4" aria-hidden /> Change order
          </Button>
        )}
      </div>
      {ordering ? <OrderList kind={kind} title={title} items={items} onDone={() => setOrdering(false)} /> : children}
    </section>
  );
}

function OrderList({ kind, title, items, onDone }: { kind: ResourceKind; title: string; items: Item[]; onDone: () => void }) {
  const [order, setOrder] = useState(items);
  const [pending, run] = useAction();
  const sensors = useSensors(useSensor(PointerSensor), useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }));
  const changed = order.some((o, i) => o.id !== items[i]?.id);
  const sorted = order.every((o, i) => i === 0 || byTitle(order[i - 1]!, o) <= 0);

  const onDragEnd = ({ active, over }: DragEndEvent) => {
    if (!over || active.id === over.id) return;
    setOrder((o) => arrayMove(o, o.findIndex((x) => x.id === active.id), o.findIndex((x) => x.id === over.id)));
  };

  const name = (id: string | number) => order.find((o) => o.id === id)?.title ?? "";
  const place = (id: string | number) => `${order.findIndex((o) => o.id === id) + 1} of ${order.length}`;
  const announcements: Announcements = {
    onDragStart: ({ active }) => `Picked up ${name(active.id)}, ${place(active.id)}.`,
    onDragOver: ({ active, over }) => (over ? `${name(active.id)} is now ${place(over.id)}.` : undefined),
    onDragEnd: ({ active, over }) => (over ? `${name(active.id)} put down, ${place(over.id)}.` : `${name(active.id)} put back.`),
    onDragCancel: ({ active }) => `${name(active.id)} put back.`,
  };

  return (
    <div className="flex flex-col gap-3 rounded-2xl border border-teal/25 bg-teal-tint-soft p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-ink-soft">Drag by the handle to move one. Volunteers see them in this order.</p>
        <Button type="button" variant="outline" size="sm" className="h-9" disabled={sorted || pending} onClick={() => setOrder([...order].sort(byTitle))}>
          <ArrowDownAZ className="size-4" aria-hidden /> Sort by title
        </Button>
      </div>
      <DndContext
        sensors={sensors}
        collisionDetection={closestCenter}
        modifiers={[upAndDown]}
        onDragEnd={onDragEnd}
        accessibility={{ announcements, screenReaderInstructions: { draggable: "Press space to pick it up, the up and down arrow keys to move it, and space again to put it down. Escape puts it back." } }}
      >
        <SortableContext items={order} strategy={verticalListSortingStrategy} disabled={pending}>
          <ol className="flex flex-col gap-1.5" aria-label={`Order of ${title.toLowerCase()}`}>
            {order.map((o) => <OrderRow key={o.id} item={o} />)}
          </ol>
        </SortableContext>
      </DndContext>
      {/* Stays in view under a long list. */}
      <div className="sticky bottom-0 -mx-4 -mb-4 flex gap-2 rounded-b-2xl border-t border-teal/25 bg-teal-tint-soft p-4">
        <Button type="button" size="sm" className="h-10 px-4" disabled={!changed || pending} onClick={() => run(() => reorderResources({ kind, ids: order.map((o) => o.id) }), onDone)}>
          {pending ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Check className="size-4" aria-hidden />} Save order
        </Button>
        <Button type="button" variant="ghost" size="sm" className="h-10 px-4" disabled={pending} onClick={onDone}><X className="size-4" aria-hidden /> Cancel</Button>
      </div>
    </div>
  );
}

function OrderRow({ item }: { item: Item }) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id: item.id });
  return (
    <li
      ref={setNodeRef}
      style={{ transform: transform ? `translate3d(0, ${Math.round(transform.y)}px, 0)` : undefined, transition }}
      className={cn("flex min-h-11 items-center gap-1 rounded-xl border bg-card pr-3 motion-reduce:transition-none!", isDragging ? "relative z-10 border-teal shadow-md" : "border-border")}
    >
      <button
        ref={setActivatorNodeRef}
        type="button"
        {...attributes}
        {...listeners}
        aria-label={`Move ${item.title}`}
        className={cn("flex size-11 shrink-0 touch-none items-center justify-center rounded-xl text-muted-foreground outline-none hover:text-ink focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset", isDragging ? "cursor-grabbing" : "cursor-grab")}
      >
        <GripVertical className="size-5" aria-hidden />
      </button>
      <span className="min-w-0 py-2 font-semibold text-ink">{item.title}</span>
    </li>
  );
}
