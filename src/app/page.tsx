import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowRight, CalendarCheck, Check, ClipboardList, Phone, Warehouse, type LucideIcon } from "lucide-react";
import { SHIFT_KIND_PHOTO } from "@satisfy/core/photos";
import { ROLE_DESCRIPTION, ROLE_LABEL } from "@/lib/domain";
import { currentUser } from "@/lib/session";
import { homePath } from "@/lib/auth-shared";
import { ORG, compactCount, formatCount } from "@/lib/brand";
import { getImpact, type Impact as ImpactFigures } from "@/lib/impact";
import { BrandFooter, FoodIcon, Logo, type FoodKind } from "@/components/brand/logo";
import { LegalLinks } from "@/components/auth/auth-shell";
import { Photo } from "@/components/shared/photo";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export const metadata: Metadata = {
  title: { absolute: `Volunteer with ${ORG.name}` },
  description: `Help rescue good kai for people across ${ORG.coverage}. Sign up to volunteer with ${ORG.name}, or sign in to book your shifts.`,
};
export const dynamic = "force-dynamic";

// The front door for anyone signed out. Signed-in people go straight to their
// own area, as they always have.
export default async function LandingPage() {
  const user = await currentUser();
  if (user) redirect(homePath(user.role));
  const impact = await getImpact();

  return (
    <>
      <header className="bg-teal">
        <div className={cn(CONTAINER, "flex items-center justify-between gap-4 py-5")}>
          <Link
            href="/"
            className="rounded-xl focus-visible:outline-3 focus-visible:outline-offset-4 focus-visible:outline-teal-on"
            aria-label={`${ORG.name} volunteers: home`}
          >
            <Logo tone="white" className="h-16 sm:h-20" />
          </Link>
          <Button variant="outline" className={cn(ON_TEAL_OUTLINE, "h-11 px-5 text-base")} render={<Link href="/sign-in" />}>
            Sign in
          </Button>
        </div>
      </header>

      <main id="main" className="flex flex-1 flex-col">
        <Hero />
        <Impact impact={impact} />
        <Roles />
        <Steps />
        <AlreadyVolunteering />
      </main>

      <Footer />
    </>
  );
}

const CONTAINER = "mx-auto w-full max-w-6xl px-4 sm:px-6 lg:px-8";
const ON_TEAL_SOLID = "bg-white text-teal hover:bg-teal-tint";
const ON_TEAL_OUTLINE = "border-white/50 bg-transparent text-white hover:bg-white/10 hover:text-white";

function Hero() {
  return (
    // Overlaps the header by a pixel so no hairline shows between the two teal
    // blocks when the page is scaled.
    // The one entrance on the site: the words settle in a beat apart and the
    // photo opens out to its frame. Once, on arrival; never on scroll.
    <section aria-labelledby="hero-h" className="-mt-px bg-teal pb-32 text-white [--rise-distance:0.75rem] sm:pb-36">
      <div className={cn(CONTAINER, "grid items-center gap-10 pt-6 md:grid-cols-[minmax(0,1fr)_minmax(0,0.9fr)] md:gap-12 md:pt-10 lg:gap-16")}>
        <div>
          <p className="eyebrow animate-rise text-teal-on">Volunteer with {ORG.name}</p>
          <h1 id="hero-h" className="mt-3 animate-rise text-balance [animation-delay:50ms] text-4xl text-white sm:text-5xl lg:text-6xl">
            Rescue good kai with us.
          </h1>
          <p className="mt-5 max-w-xl animate-rise text-pretty [animation-delay:110ms] text-lg leading-relaxed text-white/85">
            Our volunteers collect good food that would otherwise go to waste, sort it at our warehouse in Rangiora and get it to
            people across {ORG.coverage}.
          </p>
          <div className="mt-8 flex animate-rise flex-col gap-3 [animation-delay:170ms] sm:flex-row">
            <Button className={cn(ON_TEAL_SOLID, "h-12 px-6 text-base")} render={<Link href="/sign-up" />}>
              Sign up to volunteer
              <ArrowRight data-icon="inline-end" className="size-5" />
            </Button>
            <Button variant="outline" className={cn(ON_TEAL_OUTLINE, "h-12 px-6 text-base")} render={<Link href="/sign-in" />}>
              I already volunteer
            </Button>
          </div>
        </div>

        {/* One photo on a phone; on wider screens a second one overlaps it. */}
        <div className="relative md:pb-10 md:pl-10">
          <Photo
            photo="team"
            sizes="(min-width: 72rem) 30rem, (min-width: 48rem) 42vw, calc(100vw - 2rem)"
            preload
            className="aspect-[4/3] animate-unclip rounded-3xl ring-1 ring-white/15"
          />
          <Photo
            photo="harvest"
            sizes="12rem"
            className="absolute bottom-0 left-0 hidden aspect-square w-40 animate-rise rounded-2xl shadow-raised ring-4 ring-teal [--rise-distance:1.25rem] [animation-delay:320ms] md:block lg:w-48"
          />
        </div>
      </div>
    </section>
  );
}

function Impact({ impact }: { impact: ImpactFigures }) {
  const stats: { icon: FoodKind; value: string; label: string }[] = [
    { icon: "broccoli", value: `${compactCount(impact.kgRescued)} kg`, label: "of kai rescued" },
    { icon: "carrot", value: compactCount(impact.meals), label: "meals shared" },
    { icon: "apple", value: `${formatCount(impact.co2Tonnes)} t`, label: `CO₂e avoided in ${impact.co2Period}` },
  ];
  return (
    <section aria-labelledby="impact-h" className={cn(CONTAINER, "relative -mt-20")}>
      <div className="rounded-3xl border border-border bg-card p-6 shadow-raised sm:p-8">
        <h2 id="impact-h" className="eyebrow">
          {impact.yearsRunning} years of food rescue
        </h2>
        <dl className="mt-5 grid gap-5 sm:grid-cols-3 sm:gap-6">
          {stats.map((s) => (
            <div key={s.label} className="flex items-center gap-4 sm:border-l sm:border-border sm:pl-6 sm:first:border-l-0 sm:first:pl-0">
              <FoodIcon kind={s.icon} className="size-12" />
              <div className="flex flex-col-reverse">
                <dt className="text-ink-soft">{s.label}</dt>
                <dd className="font-display text-3xl font-bold text-ink tabular">{s.value}</dd>
              </div>
            </div>
          ))}
        </dl>
      </div>
    </section>
  );
}

const ROLES = ["WAREHOUSE", "DISTRIBUTION", "SITE_SUPPORT", "VOLUNTEER_DRIVER", "DRIVERS_ASSISTANT", "HARVEST"] as const;

function Roles() {
  return (
    <section aria-labelledby="roles-h" className={cn(CONTAINER, "py-16 sm:py-20")}>
      <SectionHeading id="roles-h" eyebrow="Ways to help" title="Find the job that suits you">
        Choose as many as you like when you sign up. You can change this later.
      </SectionHeading>
      <ul className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
        {ROLES.map((role) => (
          <li key={role} className="flex flex-col overflow-hidden rounded-3xl border border-border bg-card">
            <Photo photo={SHIFT_KIND_PHOTO[role]} sizes="(min-width: 64rem) 17rem, (min-width: 40rem) 45vw, calc(100vw - 2rem)" className="aspect-[4/3]" />
            <div className="flex flex-1 flex-col p-5">
              <h3 className="text-xl text-ink">{ROLE_LABEL[role]}</h3>
              <p className="mt-2 leading-relaxed text-ink-soft">{ROLE_DESCRIPTION[role]}</p>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

const STEPS: { icon: LucideIcon; title: string; body: string }[] = [
  { icon: ClipboardList, title: "Sign up", body: "Tell us a bit about yourself and what you would like to help with. It only takes a few minutes." },
  { icon: Phone, title: "We get in touch", body: "Our volunteer coordinator reads every application, emails you a sign-in invite and gives you a call to say hello." },
  { icon: Warehouse, title: "Visit the warehouse", body: "Meet the team and get shown around at your initial visit. Your induction and training are in the app." },
  { icon: CalendarCheck, title: "Book your first shift", body: "Then book shifts and choose a regular slot whenever it suits you." },
];

function Steps() {
  return (
    <section aria-labelledby="steps-h" className="border-y border-border bg-card py-16 sm:py-20">
      <div className={CONTAINER}>
        <SectionHeading id="steps-h" eyebrow="Getting started" title="From sign-up to your first shift" />
        <ol className="mt-10 grid gap-x-6 gap-y-8 sm:grid-cols-2 lg:grid-cols-4">
          {STEPS.map((s, i) => (
            <li key={s.title} className="flex gap-4 lg:flex-col">
              <span className="relative flex size-12 shrink-0 items-center justify-center rounded-full bg-teal-tint text-teal">
                <s.icon aria-hidden className="size-6" />
                <span className="absolute -right-1 -top-1 flex size-6 items-center justify-center rounded-full bg-teal text-xs font-bold text-white tabular">
                  {i + 1}
                </span>
              </span>
              <div>
                <h3 className="text-lg text-ink">{s.title}</h3>
                <p className="mt-1.5 leading-relaxed text-ink-soft">{s.body}</p>
              </div>
            </li>
          ))}
        </ol>
        <Button className="mt-10 h-12 w-full px-6 text-base sm:w-auto" render={<Link href="/sign-up" />}>
          Sign up to volunteer
          <ArrowRight data-icon="inline-end" className="size-5" />
        </Button>
      </div>
    </section>
  );
}

const APP_FEATURES = [
  "Book shifts and see your week",
  "Pick up shifts that need cover",
  "Keep your training up to date",
  "Let us know when you are away",
];

function AlreadyVolunteering() {
  return (
    <section aria-labelledby="signed-in-h" className={cn(CONTAINER, "py-16 sm:py-20")}>
      <div className="grid gap-8 rounded-3xl bg-teal-tint-soft p-6 sm:p-10 md:grid-cols-[minmax(0,1fr)_auto] md:items-center md:gap-12">
        <div>
          <p className="eyebrow">Already volunteering?</p>
          <h2 id="signed-in-h" className="mt-2 text-balance text-3xl text-ink">Your volunteering in one place</h2>
          <p className="mt-3 text-ink-soft">On this website or in the {ORG.shortName} Volunteers app on your phone.</p>
          <ul className="mt-5 grid gap-2.5 sm:grid-cols-2">
            {APP_FEATURES.map((f) => (
              <li key={f} className="flex items-start gap-2.5 text-ink">
                <Check aria-hidden className="mt-0.5 size-5 shrink-0 text-green-text" />
                {f}
              </li>
            ))}
          </ul>
        </div>
        <div className="flex flex-col gap-4 md:w-64">
          <Button className="h-12 w-full text-base" render={<Link href="/sign-in" />}>
            Sign in
          </Button>
          <p className="text-center text-sm text-ink-soft">
            Never signed in before?{" "}
            <Link href="/forgot-password?first=1" className="whitespace-nowrap font-semibold text-teal underline underline-offset-4">
              Set up your password
            </Link>
          </p>
        </div>
      </div>
    </section>
  );
}

function SectionHeading({ id, eyebrow, title, children }: { id: string; eyebrow: string; title: string; children?: React.ReactNode }) {
  return (
    <div className="max-w-2xl">
      <p className="eyebrow">{eyebrow}</p>
      <h2 id={id} className="mt-2 text-balance text-3xl text-ink sm:text-4xl">{title}</h2>
      {children && <p className="mt-3 text-lg text-ink-soft">{children}</p>}
    </div>
  );
}

function Footer() {
  const [local, domain] = ORG.coordinatorEmail.split("@");
  return (
    <footer className="mt-auto">
      <div className={CONTAINER}>
        <div className="flex flex-col items-center gap-6 border-t border-border pb-8 pt-10 text-center">
          <Logo className="h-16" />
          <div className="flex max-w-2xl flex-col gap-1 text-ink-soft">
            <p>
              Questions about volunteering? Email{" "}
              <a href={`mailto:${ORG.coordinatorEmail}`} className="break-words font-semibold text-teal underline underline-offset-4">
                {local}@<wbr />
                {domain}
              </a>
            </p>
            <p>
              More about {ORG.name} at{" "}
              <a href={ORG.website} target="_blank" rel="noopener noreferrer" className="font-semibold text-teal underline underline-offset-4">
                {ORG.website.replace(/^https:\/\/(www\.)?/, "")}
              </a>
            </p>
          </div>
          <LegalLinks />
        </div>
      </div>
      <BrandFooter className="pb-6" />
    </footer>
  );
}
