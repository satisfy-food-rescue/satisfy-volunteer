// CSV for coordinators' downloads (the volunteer report, the Reports
// charts), shaped for Excel and Google Sheets. No server-only imports, so the
// charts can build theirs in the browser.

/** A cell as Excel and Sheets read it: quoted when it needs to be, and with a
 *  leading apostrophe when it would otherwise run as a formula. */
export function csvCell(value: string | number | null | undefined): string {
  let s = value === null || value === undefined ? "" : String(value);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function toCsv(rows: readonly (readonly (string | number | null | undefined)[])[]): string {
  // The byte order mark tells Excel the file is UTF-8, so macrons survive.
  return `﻿${rows.map((r) => r.map(csvCell).join(",")).join("\r\n")}\r\n`;
}
