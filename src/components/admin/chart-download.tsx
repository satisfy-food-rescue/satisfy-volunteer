"use client";

import { Download } from "lucide-react";
import { Button } from "@/components/ui/button";
import { toCsv } from "@/lib/csv";

/** Downloads the figures behind a chart as a CSV, for Excel, Google Sheets
 *  or a board report. Built in the browser from what the chart shows. */
export function ChartDownload({ filename, header, rows, label }: { filename: string; header: [string, string]; rows: [string, number][]; label: string }) {
  const download = () => {
    const url = URL.createObjectURL(new Blob([toCsv([header, ...rows])], { type: "text/csv;charset=utf-8" }));
    const a = Object.assign(document.createElement("a"), { href: url, download: `${filename}.csv` });
    a.click();
    URL.revokeObjectURL(url);
  };
  return (
    <Button variant="ghost" size="sm" className="h-9 shrink-0 px-2.5 text-teal" onClick={download} aria-label={`Download ${label} as CSV`}>
      <Download className="size-4" aria-hidden /> CSV
    </Button>
  );
}
