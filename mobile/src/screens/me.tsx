import { Host, Switch } from "@expo/ui";
import { router, type Href } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import { useEffect, useState } from "react";
import { Alert, AppState, Linking, Platform, Pressable, View } from "react-native";

import type { Me, MobileSession, ProfileInput, SecurityOverview } from "@satisfy/core/api";
import { formatDate } from "@satisfy/core/dates";
import { AGREEMENTS_TITLE, HARVEST_ROLE, RESOURCES_TITLE, fullName, harvestOnly, inTraining, isRegularRole, ROLE_LABEL, volunteerRolesOf, type VolunteerRole } from "@satisfy/core/domain";
import { AppleMark } from "@/components/brand/apple-mark";
import { ConsentForm } from "@/components/consent";
import { LegalLinks } from "@/components/legal-links";
import { QueryScreen } from "@/components/screen";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Chip } from "@/components/ui/chip";
import { Field, FieldGroup } from "@/components/ui/field";
import { Icon, type IconName } from "@/components/ui/icon";
import { Text } from "@/components/ui/text";
import { useAuth } from "@/lib/auth";
import { pushAvailability, pushPermission, registerForPush } from "@/lib/push";
import { actions, useAction, useAppleSupported, useSecurity, useSession } from "@/lib/queries";
import { addPasskey, connectApple, passkeysSupported } from "@/lib/sign-in";
import { radius, useTheme } from "@/theme";

export function MeScreen() {
  const query = useSession();
  return (
    <QueryScreen query={query} automaticallyAdjustKeyboardInsets>
      {(session) => <Profile session={session} />}
    </QueryScreen>
  );
}

function Profile({ session }: { session: MobileSession }) {
  const { me } = session;
  // A coordinator who does not volunteer, and an employee, have no roles,
  // shifts or induction of their own here.
  const staff = session.staff;
  const volunteers = !staff && (!session.coordinator || session.coordinator.alsoVolunteers);
  return (
    <>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 16 }}>
        <Avatar person={me} size="lg" />
        <View style={{ flex: 1, gap: 2 }}>
          <Text variant="title">{fullName(me)}</Text>
          <Text variant="small" tone="mutedText">
            {staff ? `Employee, with Satisfy since ${formatDate(me.joinedISO)}` : session.coordinator ? (volunteers ? `Coordinator, volunteering since ${formatDate(me.joinedISO)}` : "Coordinator") : `Volunteer since ${formatDate(me.joinedISO)}`}
          </Text>
        </View>
      </View>
      {volunteers && <Roles me={me} />}
      <Links badges={session.badges} onlyHarvest={harvestOnly(me)} attendance={session.attendance === true} coordinator={session.coordinator} staffRoles={staff ? volunteerRolesOf(me) : null} mojCheck={session.mojCheck === true} />
      {(volunteers || staff) && <NotificationsRow staff={staff} />}
      {!session.demo && <SignInSecurity />}
      <ProfileForm me={me} volunteers={volunteers} coordinator={!!session.coordinator} />
      {(volunteers || staff) && (
        <Card style={{ gap: 12 }}>
          <Text variant="title">Photos and video</Text>
          <ConsentForm key={`${me.photoConsent}-${me.videoConsent}`} photo={me.photoConsent} video={me.videoConsent} />
        </Card>
      )}
      <SignOut demo={session.demo} />
      <LegalLinks />
      {/* Employees are taken off by a coordinator, not by themselves. */}
      {!session.demo && !staff && <DeleteAccountLink />}
    </>
  );
}

function Roles({ me }: { me: Me }) {
  return (
    <Card style={{ gap: 12 }}>
      <View style={{ gap: 2 }}>
        <Text variant="title">My roles</Text>
        <Text variant="small" tone="mutedText">
          Your roles decide which shifts you can book and which training applies.
        </Text>
      </View>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
        {me.roles.map((r) => (
          <Chip key={r} tone={r === "TRAINING" ? "info" : "good"} label={ROLE_LABEL[r]} />
        ))}
      </View>
      {inTraining(me) && (
        <Text variant="small" tone="inkSoft">
          Once your induction and training are done, the coordinator gives you a role and its shifts open.
        </Text>
      )}
      {harvestOnly(me) ? <HelpRegularly /> : <Button label="Ask to change my roles" variant="outline" size="md" onPress={() => router.push("/role-request")} />}
    </Card>
  );
}

/** For a harvest-only volunteer who would like to help regularly: a request
 *  to the coordinator, who starts their training if they agree. */
function HelpRegularly() {
  const t = useTheme();
  return (
    <View style={{ gap: 10, padding: 12, borderRadius: radius.md, borderCurve: "continuous", borderWidth: 1, borderColor: t.tealTint, backgroundColor: t.tealTintSoft }}>
      <Text variant="small">
        <Text variant="smallSemibold">Like to help regularly too?</Text>{" "}
        Warehouse sorting and driver help start with an induction and in-person training. Ask the coordinator and they will be in touch. You can keep picking at harvests either way.
      </Text>
      <Button label="Ask to help regularly" variant="outline" size="md" onPress={() => router.push({ pathname: "/role-request", params: { regular: "1" } })} />
    </View>
  );
}

/** Harvest-only volunteers have Harvest as a tab and no regular slot. */
const NOT_FOR_HARVEST_ONLY = new Set<Href>(["/slot", "/harvest"]);

/** A coordinator who does not volunteer only has these. */
const COORDINATOR_ONLY = new Set<Href>(["/resources"]);

/** An employee has the resources, and Harvest to join the harvest pool. One
 *  who volunteers too also has their induction and agreements, and their
 *  regular slot and cover for regular roles. One whose Ministry of Justice
 *  check is tracked has the induction for it. */
function staffLinks(roles: readonly VolunteerRole[], mojCheck: boolean): Set<Href> {
  const harvest = roles.includes(HARVEST_ROLE);
  const regular = roles.some(isRegularRole);
  return new Set<Href>([
    "/resources",
    ...(harvest ? [] : ["/harvest" as const]),
    ...(roles.length ? ["/induction" as const, "/agreements" as const] : mojCheck ? ["/induction" as const] : []),
    ...(regular ? ["/slot" as const, "/cover" as const] : []),
  ]);
}

const LINKS: { href: Href; label: string; icon: IconName; count?: (badges: MobileSession["badges"]) => number }[] = [
  // Coordinators have Admin in place of the Cover tab.
  { href: "/cover", label: "Shifts needing cover", icon: "cover", count: (b) => b.cover },
  { href: "/slot", label: "My regular slot and absences", icon: "calendarCheck" },
  { href: "/harvest", label: "Harvest", icon: "leaf" },
  { href: "/attendance", label: "Harvest attendance", icon: "attendance" },
  { href: "/induction", label: "Induction", icon: "induction", count: (b) => b.induction },
  { href: "/agreements", label: AGREEMENTS_TITLE, icon: "signature" },
  { href: "/resources", label: RESOURCES_TITLE, icon: "book" },
];

/** Harvest attendance is for a harvest's lead, and coordinators (who also
 *  have it in the admin, so it is only listed for a lead). Cover is a tab
 *  for everyone but coordinators. */
function Links({ badges, onlyHarvest, attendance, coordinator, staffRoles, mojCheck }: { badges: MobileSession["badges"]; onlyHarvest: boolean; attendance: boolean; coordinator: MobileSession["coordinator"]; staffRoles: readonly VolunteerRole[] | null; mojCheck: boolean }) {
  const t = useTheme();
  const staffOnly = staffRoles && staffLinks(staffRoles, mojCheck);
  const links = LINKS.filter((l) => {
    if (staffOnly) return staffOnly.has(l.href) || (l.href === "/attendance" && attendance);
    if (coordinator && !coordinator.alsoVolunteers) return COORDINATOR_ONLY.has(l.href);
    if (l.href === "/cover") return !!coordinator && !onlyHarvest;
    if (l.href === "/attendance") return attendance && !coordinator;
    return !(onlyHarvest && NOT_FOR_HARVEST_ONLY.has(l.href));
  });
  return (
    <Card padded={false}>
      {links.map((l, i) => {
        const count = l.count?.(badges) ?? 0;
        return (
          <Pressable
            key={l.label}
            onPress={() => router.push(l.href)}
            accessibilityRole="button"
            accessibilityLabel={count ? `${l.label}, ${count} to do` : l.label}
            style={({ pressed }) => ({
              flexDirection: "row",
              alignItems: "center",
              gap: 12,
              minHeight: 56,
              paddingHorizontal: 16,
              borderTopWidth: i === 0 ? 0 : 1,
              borderTopColor: t.border,
              backgroundColor: pressed ? t.muted : "transparent",
            })}
          >
            <Icon name={l.icon} size={20} color={t.tealText} />
            <Text variant="bodySemibold" style={{ flex: 1 }}>
              {l.label}
            </Text>
            {count > 0 && (
              <View style={{ minWidth: 24, height: 24, paddingHorizontal: 6, borderRadius: 12, alignItems: "center", justifyContent: "center", backgroundColor: t.orange }}>
                <Text variant="labelBold" tone="onOrange" tabular>
                  {count}
                </Text>
              </View>
            )}
            <Icon name="chevronRight" size={16} color={t.mutedText} />
          </Pressable>
        );
      })}
    </Card>
  );
}

/** Whether cover requests can reach this phone, and how to fix it if not. */
function NotificationsRow({ staff = false }: { staff?: boolean }) {
  const t = useTheme();
  const availability = pushAvailability();
  const [status, setStatus] = useState<Awaited<ReturnType<typeof pushPermission>>>(null);
  useEffect(() => {
    const read = () => pushPermission().then(setStatus);
    read();
    const sub = AppState.addEventListener("change", (s) => s === "active" && read());
    return () => sub.remove();
  }, []);
  const on = availability === "available" && status === "granted";
  const text =
    availability === "expoGo"
      ? "Expo Go on Android can't receive notifications. The Satisfy app build can."
      : availability === "simulator"
      ? "Notifications need a real phone. Simulators can't receive them."
      : availability === "unlinked"
        ? "This build isn't set up for notifications yet."
        : on
          ? staff
            ? "Changes to your shifts and training sessions come straight to this phone."
            : "Cover requests and reminders come straight to this phone."
          : staff
            ? "Turn them on to hear when you are put on a shift or session."
            : "Turn them on to hear about shifts that need cover.";
  return (
    <Card style={{ gap: 12 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
        <Icon name={on ? "bell" : "bellOff"} size={20} color={on ? t.greenText : t.mutedText} />
        <View style={{ flex: 1 }}>
          <Text variant="bodySemibold">Notifications {on ? "on" : "off"}</Text>
          <Text variant="small" tone="mutedText">
            {text}
          </Text>
        </View>
      </View>
      {availability === "available" && !on && (
        <Button
          label={status === "denied" ? "Open settings" : "Turn on notifications"}
          variant="outline"
          size="md"
          onPress={async () => {
            if (status === "denied") return Linking.openSettings();
            setStatus(await registerForPush({ ask: true }));
          }}
        />
      )}
    </Card>
  );
}

/** Passkeys on this phone are created here (a phone's passkey has to be made
 *  on the phone), and Apple is connected here on iOS, where it is the phone's
 *  own sign-in; the password and Google are managed on the website. */
function SignInSecurity() {
  const query = useSecurity();
  if (!query.data) return null;
  return <SecurityCard security={query.data} />;
}

function SecurityCard({ security }: { security: SecurityOverview }) {
  const t = useTheme();
  const add = useAction(addPasskey);
  const remove = useAction(actions.removePasskey);
  const connect = useAction(connectApple);
  const disconnect = useAction(actions.disconnectApple);
  const canAdd = security.passkeysAvailable && passkeysSupported();
  const appleOnThisPhone = useAppleSupported();
  const canConnectApple = security.appleAvailable && !security.apple && Platform.OS === "ios" && appleOnThisPhone;
  const methods = [
    security.hasPassword && "a password",
    security.google && "Google",
    security.apple && "Apple",
    security.passkeys.length > 0 && "a passkey",
  ].filter(Boolean);
  return (
    <Card style={{ gap: 12 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
        <Icon name="key" size={20} color={t.tealText} />
        <View style={{ flex: 1 }}>
          <Text variant="bodySemibold">Sign-in and security</Text>
          <Text variant="small" tone="mutedText">
            {methods.length ? `You sign in with ${methods.join(", ").replace(/, ([^,]*)$/, " or $1")}.` : "No sign-in method set up yet."}
          </Text>
        </View>
      </View>
      {security.passkeys.map((p) => (
        <View key={p.id} style={{ flexDirection: "row", alignItems: "center", gap: 12, paddingTop: 12, borderTopWidth: 1, borderTopColor: t.border }}>
          <Icon name="passkey" size={20} color={t.mutedText} />
          <View style={{ flex: 1 }}>
            <Text variant="bodySemibold">{p.name}</Text>
            <Text variant="caption" tone="mutedText">
              Added {p.addedLabel}
              {p.lastUsedLabel ? ` · last used ${p.lastUsedLabel}` : ""}
            </Text>
          </View>
          <Button
            label="Remove"
            variant="ghost"
            size="md"
            loading={remove.isPending && remove.variables === p.id}
            onPress={() =>
              Alert.alert("Remove this passkey?", `You won't be able to sign in with "${p.name}" any more.`, [
                { text: "Cancel", style: "cancel" },
                { text: "Remove", style: "destructive", onPress: () => remove.mutate(p.id) },
              ])
            }
          />
        </View>
      ))}
      {security.apple && (
        <View style={{ flexDirection: "row", alignItems: "center", gap: 12, paddingTop: 12, borderTopWidth: 1, borderTopColor: t.border }}>
          <AppleMark size={20} color={t.mutedText} />
          <View style={{ flex: 1 }}>
            <Text variant="bodySemibold">Apple</Text>
            <Text variant="caption" tone="mutedText">
              {security.apple.email ? `Connected as ${security.apple.email}` : "Connected, email hidden"}
            </Text>
          </View>
          <Button
            label="Disconnect"
            variant="ghost"
            size="md"
            loading={disconnect.isPending}
            onPress={() =>
              Alert.alert("Disconnect Apple?", "You won't be able to sign in with Apple until you connect it again.", [
                { text: "Cancel", style: "cancel" },
                { text: "Disconnect", style: "destructive", onPress: () => disconnect.mutate() },
              ])
            }
          />
        </View>
      )}
      {canConnectApple && (
        <Button label="Connect Apple" leading={<AppleMark size={18} color={t.ink} />} variant="outline" size="md" loading={connect.isPending} onPress={() => connect.mutate()} />
      )}
      {canAdd && (
        <Button
          label="Add a passkey on this phone"
          icon="passkey"
          variant="outline"
          size="md"
          loading={add.isPending}
          onPress={() => add.mutate()}
        />
      )}
      <Button
        label={Platform.OS === "ios" || !security.appleAvailable ? "Password and Google on the website" : "Password, Google and Apple on the website"}
        icon="external"
        variant="ghost"
        size="md"
        onPress={() => WebBrowser.openBrowserAsync(security.manageUrl)}
      />
    </Card>
  );
}

type Draft = Required<Omit<ProfileInput, "lastMinuteOk">>;

function toDraft(me: Me): Draft {
  return {
    phone: me.phone ?? "",
    streetAddress: me.streetAddress ?? "",
    suburb: me.suburb ?? "",
    postcode: me.postcode ?? "",
    emergencyName: me.emergencyName ?? "",
    emergencyPhone: me.emergencyPhone ?? "",
    availabilityNote: me.availabilityNote ?? "",
  };
}

function ProfileForm({ me, volunteers, coordinator }: { me: Me; volunteers: boolean; coordinator: boolean }) {
  const saved = toDraft(me);
  const savedKey = JSON.stringify(saved);
  const [draft, setDraft] = useState(saved);
  const [base, setBase] = useState(saved);
  const save = useAction(actions.updateProfile);
  // Pick up server changes, after a save or the switch below, keeping any
  // field the volunteer is still editing.
  if (savedKey !== JSON.stringify(base)) {
    const next = { ...saved };
    for (const key of Object.keys(saved) as (keyof Draft)[]) if (draft[key] !== base[key]) next[key] = draft[key];
    setBase(saved);
    setDraft(next);
  }
  const dirty = JSON.stringify(draft) !== savedKey;
  const set = (key: keyof Draft) => (value: string) => setDraft((d) => ({ ...d, [key]: value }));

  return (
    <View style={{ gap: 20 }}>
      <FieldGroup title="Contact">
        <Field label="Email" value={me.email} editable={false} hint={coordinator ? "This is the email you sign in with." : "This is the email you sign in with. Ask the coordinator to change it."} />
        <Field label="Mobile" value={draft.phone} onChangeText={set("phone")} keyboardType="phone-pad" textContentType="telephoneNumber" autoComplete="tel" maxLength={30} />
        <Field label="Street address" value={draft.streetAddress} onChangeText={set("streetAddress")} textContentType="fullStreetAddress" autoComplete="street-address" autoCapitalize="words" maxLength={120} />
        <Field label="Suburb or town" value={draft.suburb} onChangeText={set("suburb")} textContentType="addressCity" autoComplete="postal-address-locality" maxLength={60} />
        <Field label="Postcode" value={draft.postcode} onChangeText={set("postcode")} keyboardType="number-pad" textContentType="postalCode" autoComplete="postal-code" maxLength={4} />
      </FieldGroup>
      <FieldGroup title="Emergency contact">
        <Field label="Name and relationship" value={draft.emergencyName} onChangeText={set("emergencyName")} placeholder="e.g. Sam, partner" maxLength={80} />
        <Field label="Phone" value={draft.emergencyPhone} onChangeText={set("emergencyPhone")} keyboardType="phone-pad" maxLength={30} />
      </FieldGroup>
      {volunteers && (
        <FieldGroup title="Availability">
          <Field label="When can you usually help?" value={draft.availabilityNote} onChangeText={set("availabilityNote")} placeholder="e.g. Most weekday mornings, not Fridays" multiline maxLength={300} />
          <LastMinuteSwitch me={me} />
        </FieldGroup>
      )}
      <Button label="Save changes" icon="check" block disabled={!dirty} loading={save.isPending} onPress={() => save.mutate({ ...draft, lastMinuteOk: me.lastMinuteOk })} />
    </View>
  );
}

const LAST_MINUTE = "Send me last-minute cover requests";

/** Saves as soon as it is flipped, like a switch in Settings, from the saved
 *  profile so it never sends fields still being edited above. */
function LastMinuteSwitch({ me }: { me: Me }) {
  const save = useAction((on: boolean) => actions.updateProfile({ ...toDraft(me), lastMinuteOk: on }), {
    message: (on) => (on ? "You'll get last-minute cover requests." : "Last-minute cover requests are off."),
  });
  // Shows the new position while it saves, and springs back if that fails.
  const on = save.isPending ? save.variables : me.lastMinuteOk;
  const toggle = (value: boolean) => {
    if (!save.isPending) save.mutate(value);
  };
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 16 }}>
      {/* One element for screen readers: the text is the switch's label, and
          tapping it flips the switch too. */}
      <Pressable
        accessibilityRole="switch"
        accessibilityLabel={LAST_MINUTE}
        accessibilityState={{ checked: on, busy: save.isPending }}
        accessibilityHint="Saves straight away."
        onPress={() => toggle(!on)}
        style={{ flex: 1 }}
      >
        <Text variant="bodySemibold">{LAST_MINUTE}</Text>
        <Text variant="small" tone="mutedText">
          Get a notification when a shift you can do needs cover at short notice.
        </Text>
      </Pressable>
      <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <Host matchContents>
          <Switch value={on} onValueChange={toggle} />
        </Host>
      </View>
    </View>
  );
}

function SignOut({ demo }: { demo: boolean }) {
  const { signOut } = useAuth();
  const [busy, setBusy] = useState(false);
  return (
    <View style={{ gap: 8, paddingTop: 8 }}>
      <Button
        label={demo ? "Switch persona" : "Sign out"}
        icon="signOut"
        variant="outline"
        block
        loading={busy}
        onPress={async () => {
          setBusy(true);
          await signOut();
        }}
      />
      {demo && (
        <Text variant="caption" tone="mutedText" center>
          Demo only: returns to the persona picker.
        </Text>
      )}
    </View>
  );
}

/** Last on the page, after the legal links: the one thing here that cannot
 *  be undone, so it is never next to Sign out. The sheet explains and asks. */
function DeleteAccountLink() {
  const t = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Delete my account"
      onPress={() => router.push("/delete-account")}
      style={({ pressed }) => ({ alignSelf: "center", flexDirection: "row", alignItems: "center", gap: 6, minHeight: 44, paddingHorizontal: 12, opacity: pressed ? 0.6 : 1 })}
    >
      <Icon name="trash" size={16} color={t.mutedText} />
      <Text variant="smallBold" tone="mutedText">
        Delete my account
      </Text>
    </Pressable>
  );
}
