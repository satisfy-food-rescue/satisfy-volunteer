"use client";

import { useRef, useState } from "react";
import { toast } from "sonner";
import { ImagePlus, Loader2, Trash2 } from "lucide-react";
import type { UploadedSiteImage } from "@satisfy/core/api";
import { MAX_IMAGE_CAPTION, MAX_SITE_FORM_IMAGES, type SiteFormImage } from "@satisfy/core/site-form";
import { uploadSiteImage } from "@/app/admin/actions";
import { SiteImage } from "@/components/shared/site-image";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { shrinkImage } from "@/lib/shrink-image";

const imagesIn = (data: DataTransfer | null) => [...(data?.files ?? [])].filter((f) => f.type.startsWith("image/"));

/** Uploads chosen, dropped or pasted images one by one and hands each to its
 *  question. They join the form when it is saved. */
export function useImageUploads(count: number, onAdded: (field: string, image: UploadedSiteImage) => void) {
  // How many are on their way, by question.
  const [waiting, setWaiting] = useState<Record<string, number>>({});
  const total = Object.values(waiting).reduce((a, b) => a + b, 0);
  const step = (field: string, by: number) => setWaiting((w) => ({ ...w, [field]: (w[field] ?? 0) + by }));

  const add = async (field: string, files: File[]) => {
    const room = MAX_SITE_FORM_IMAGES - count - total;
    if (files.length > room) toast.error(`A form can have up to ${MAX_SITE_FORM_IMAGES} images.`);
    const taken = files.slice(0, Math.max(0, room));
    if (taken.length === 0) return;
    step(field, taken.length);
    for (const file of taken) {
      try {
        const image = await shrinkImage(file);
        if (!image) {
          toast.error(`${file.name} can't be read here. Save it as a JPEG or PNG and try again.`);
          continue;
        }
        const data = new FormData();
        data.set("image", image, "image");
        const r = await uploadSiteImage(data);
        if (r.ok) onAdded(field, r.image);
        else toast.error(r.error);
      } catch {
        toast.error(`${file.name} did not upload. Check your connection and try again.`);
      } finally {
        step(field, -1);
      }
    }
  };

  return {
    add,
    busy: total > 0,
    waitingFor: (field: string) => waiting[field] ?? 0,
    /** For the box around a question: drop an image on it, or paste a snip
     *  while writing in it. Pasted words are left alone. */
    dropProps: (field: string) => ({
      onPaste: (e: React.ClipboardEvent) => {
        const files = imagesIn(e.clipboardData);
        // Copying from Word or a web page can bring a picture of the text.
        if (files.length === 0 || e.clipboardData.types.includes("text/plain")) return;
        e.preventDefault();
        void add(field, files);
      },
      onDragOver: (e: React.DragEvent) => {
        if (e.dataTransfer.types.includes("Files")) e.preventDefault();
      },
      onDrop: (e: React.DragEvent) => {
        if (!e.dataTransfer.types.includes("Files")) return;
        e.preventDefault();
        const files = imagesIn(e.dataTransfer);
        if (files.length > 0) void add(field, files);
        else toast.error("Only images can be added here.");
      },
    }),
  };
}

/** The photos and maps under one question, each with a caption. */
export function SiteFormImages({
  field,
  label,
  images,
  onChange,
  uploads,
  disabled,
}: {
  field: string;
  label: string;
  images: SiteFormImage[];
  onChange: (change: (images: SiteFormImage[]) => SiteFormImage[]) => void;
  uploads: ReturnType<typeof useImageUploads>;
  disabled: boolean;
}) {
  const input = useRef<HTMLInputElement>(null);
  const waiting = uploads.waitingFor(field);
  return (
    <div className="flex flex-col gap-3">
      {images.length > 0 && (
        <ul className="grid gap-3 @2xl/admin:grid-cols-2" aria-label={`Images for ${label}`}>
          {images.map((image, i) => (
            <li key={image.id} className="flex flex-col gap-2 rounded-xl border border-border p-2">
              <SiteImage image={image} alt={image.caption || `${label}, image ${i + 1}`} className="aspect-[4/3] w-full rounded-lg bg-muted object-contain" />
              <div className="flex items-center gap-1">
                <Input
                  aria-label={`Caption for ${label}, image ${i + 1}`}
                  placeholder="Caption (optional)"
                  value={image.caption}
                  maxLength={MAX_IMAGE_CAPTION}
                  onChange={(e) => onChange((all) => all.map((x) => (x.id === image.id ? { ...x, caption: e.target.value } : x)))}
                  className="h-11 text-base"
                />
                <Button type="button" variant="ghost" size="icon" className="size-11 shrink-0 text-muted-foreground hover:text-status-bad" aria-label={`Remove ${label}, image ${i + 1}`} onClick={() => onChange((all) => all.filter((x) => x.id !== image.id))}>
                  <Trash2 className="size-4" aria-hidden />
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}
      {!disabled && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <input
            ref={input}
            type="file"
            accept="image/*"
            multiple
            hidden
            aria-label={`Add images to ${label}`}
            onChange={(e) => {
              const files = [...(e.target.files ?? [])];
              // So the same file can be picked again after removing it.
              e.target.value = "";
              void uploads.add(field, files);
            }}
          />
          <Button type="button" variant="outline" size="sm" className="h-10" disabled={waiting > 0} onClick={() => input.current?.click()}>
            {waiting > 0 ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <ImagePlus className="size-4" aria-hidden />}
            {waiting > 0 ? (waiting === 1 ? "Adding image" : `Adding ${waiting} images`) : "Add images"}
            <span className="sr-only"> to {label}</span>
          </Button>
          <p className="hidden text-xs text-muted-foreground @2xl/admin:block">Or drop a photo here, or paste a map snip into the box.</p>
        </div>
      )}
    </div>
  );
}
