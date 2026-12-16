"use client";

import { useLayoutEffect, useRef } from "react";
import { usePathname } from "next/navigation";

/**
 * Wraps a layout's page area so a new page settles in rather than cuts in:
 * a short fade and a few pixels of rise when the path changes. Refreshes after
 * a save and filter changes (search params only) keep the page still, and so
 * does the first load, so content the server rendered is never hidden.
 * With reduced motion the new page only fades.
 */
export function RouteTransition({ as: Tag = "div", ...props }: { as?: "div" | "main" } & React.ComponentProps<"div">) {
  const pathname = usePathname();
  const ref = useRef<HTMLDivElement>(null);
  const shown = useRef<string | null>(null);

  // Layout effect: runs before the new page is painted, so its first frame is
  // already the start of the fade.
  useLayoutEffect(() => {
    const previous = shown.current;
    shown.current = pathname;
    const el = ref.current;
    if (previous === null || previous === pathname || !el || typeof el.animate !== "function") return;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const animation = el.animate(
      still
        ? [{ opacity: 0 }, { opacity: 1 }]
        : [
            { opacity: 0, translate: "0 0.375rem" },
            { opacity: 1, translate: "0 0" },
          ],
      { duration: still ? 160 : 280, easing: "cubic-bezier(0.16, 1, 0.3, 1)" },
    );
    return () => animation.cancel();
  }, [pathname]);

  return <Tag ref={ref} {...props} />;
}
