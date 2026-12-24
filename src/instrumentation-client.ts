import { reportBrowserError } from "@/lib/browser-errors";

// Runs in the browser before the page becomes interactive. Errors React
// catches go through src/app/error.tsx instead.
window.addEventListener("error", (event) => reportBrowserError(event.error, "window"));
window.addEventListener("unhandledrejection", (event) => reportBrowserError(event.reason, "window"));
