"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { badgeLabel, isActive, navFor, type NavAudience, type NavBadges } from "./nav";
import type { VolunteerRole } from "@/lib/domain";
import { cn } from "@/lib/utils";

export function BottomNav({
  badges = {},
  audience = "volunteer",
  attendance = false,
  volunteerRoles,
  mojCheck,
  className,
}: {
  badges?: NavBadges;
  audience?: NavAudience;
  attendance?: boolean;
  volunteerRoles?: VolunteerRole[];
  /** An employee whose Ministry of Justice check is tracked. */
  mojCheck?: boolean;
  className?: string;
}) {
  const pathname = usePathname();
  const nav = navFor(audience, attendance, volunteerRoles, mojCheck);
  const tabs = [...nav.primary, nav.me];
  return (
    <nav
      aria-label="Main"
      className={cn("fixed inset-x-0 bottom-0 z-40 border-t border-border bg-card/95 pb-[env(safe-area-inset-bottom)] backdrop-blur", className)}
    >
      <ul className={cn("mx-auto grid w-full max-w-[36rem]", tabs.length === 3 ? "grid-cols-3" : tabs.length === 4 ? "grid-cols-4" : "grid-cols-5")}>
        {tabs.map((t) => {
          const active = isActive(t, pathname);
          const Icon = t.icon;
          const badge = badges[t.href];
          return (
            <li key={t.href}>
              <Link
                href={t.href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "relative flex min-h-16 flex-col items-center justify-center gap-1 font-display text-xs font-bold transition-colors",
                  active ? "text-teal" : "text-muted-foreground hover:text-ink",
                )}
              >
                <span className={cn("relative flex h-8 w-14 items-center justify-center rounded-full transition-colors", active && "text-white")}>
                  {/* Mounts with the tab it marks, so it opens out from the
                      icon whenever that tab becomes the current one. */}
                  {active && <span aria-hidden className="absolute inset-0 animate-indicator rounded-full bg-teal" />}
                  <Icon className="relative size-5" aria-hidden />
                  {badge ? (
                    // Keyed by the count, so a new number pops in.
                    <span key={badge} aria-hidden className="absolute -right-1 -top-1 flex h-5 min-w-5 animate-pop items-center justify-center rounded-full bg-orange px-1 text-xs font-bold text-ink ring-2 ring-card tabular">
                      {badge}
                    </span>
                  ) : null}
                </span>
                {t.label}
                {badge ? <span className="sr-only">, {badgeLabel(t, badge)}</span> : null}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
