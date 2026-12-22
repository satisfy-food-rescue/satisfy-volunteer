import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { File } from "expo-file-system";
import { useFocusEffect } from "expo-router";
import * as Haptics from "expo-haptics";
import { useCallback, useRef } from "react";

import type {
  AddToShiftInput,
  AdminAbsences,
  AdminApplications,
  AdminAttendanceInput,
  AdminAwayInput,
  AdminHarvests,
  AdminSessionDetail,
  AdminSessions,
  AdminShiftDetail,
  AdminToday,
  AdminVolunteerDetail,
  AdminVolunteerList,
  AdminWeek,
  AnnouncementInput,
  AnnouncementOptions,
  AudienceInput,
  AudiencePreview,
  ContactInput,
  DeclineInput,
  FirstAidInput,
  HarvestInput,
  HarvestSaved,
  RecordTrainingInput,
  AgreementList,
  AttendanceDetail,
  AttendanceInput,
  AttendanceList,
  AuthConfig,
  AwayInput,
  ConsentInput,
  CoverList,
  DocumentItem,
  HarvestOverview,
  Home,
  InductionOverview,
  MobileSession,
  MutationOk,
  ProfileInput,
  ResourceItem,
  ResourceList,
  SecurityOverview,
  ShiftDetail,
  ShiftsWeek,
  SignAgreementsInput,
  SignUpInput,
  SiteFormDetail,
  SiteFormInput,
  SlotOverview,
  StaffWeek,
  TrainingModuleDetail,
  TrainingOverview,
  UploadedSiteImage,
  WaitlistInput,
} from "@satisfy/core/api";
import { useToast } from "@/components/toast";

import { api } from "./api";
import { appleSupported } from "./sign-in";

export const keys = {
  session: ["session"],
  home: ["home"],
  week: (monday: string | null) => ["shifts", monday ?? "current"],
  shift: (id: string) => ["shift", id],
  cover: ["cover"],
  training: ["training"],
  module: (code: string) => ["module", code],
  slot: ["slot"],
  harvest: ["harvest"],
  induction: ["induction"],
  agreements: ["agreements"],
  agreement: (id: string) => ["agreement", id],
  resources: ["resources"],
  resource: (id: string) => ["resource", id],
  attendance: ["attendance"],
  attendanceShift: (id: string) => ["attendance", id],
  authConfig: ["auth-config"],
  staffWeek: (day: string | null) => ["staff", "week", day ?? "current"],
  admin: {
    today: ["admin", "today"],
    week: (day: string | null) => ["admin", "week", day ?? "current"],
    harvests: ["admin", "harvests"],
    shift: (id: string) => ["admin", "shift", id],
    volunteers: ["admin", "volunteers"],
    volunteer: (id: string) => ["admin", "volunteer", id],
    applications: ["admin", "applications"],
    absences: ["admin", "absences"],
    sessions: ["admin", "sessions"],
    session: (id: string) => ["admin", "session", id],
    siteForm: (shiftId: string) => ["admin", "site-form", shiftId],
    announcementOptions: ["admin", "announcement-options"],
    audience: (target: AudienceInput) => ["admin", "audience", target],
  },
  security: ["security"],
} as const;

export const useSession = () => useQuery({ queryKey: keys.session, queryFn: () => api<MobileSession>("/session") });
export const useHome = () => useQuery({ queryKey: keys.home, queryFn: () => api<Home>("/home") });
export const useShiftsWeek = (monday: string | null) =>
  useQuery({
    queryKey: keys.week(monday),
    queryFn: () => api<ShiftsWeek>(monday ? `/shifts?week=${monday}` : "/shifts"),
    placeholderData: (previous) => previous,
  });
export const useShift = (id: string) => useQuery({ queryKey: keys.shift(id), queryFn: () => api<ShiftDetail>(`/shifts/${encodeURIComponent(id)}`) });
export const useCover = () => useQuery({ queryKey: keys.cover, queryFn: () => api<CoverList>("/cover") });
export const useTraining = () => useQuery({ queryKey: keys.training, queryFn: () => api<TrainingOverview>("/training") });
export const useModule = (code: string) => useQuery({ queryKey: keys.module(code), queryFn: () => api<TrainingModuleDetail>(`/training/modules/${encodeURIComponent(code)}`) });
export const useSlot = () => useQuery({ queryKey: keys.slot, queryFn: () => api<SlotOverview>("/slot") });
export const useHarvest = () => useQuery({ queryKey: keys.harvest, queryFn: () => api<HarvestOverview>("/harvest") });
export const useInduction = () => useQuery({ queryKey: keys.induction, queryFn: () => api<InductionOverview>("/induction") });
export const useAgreements = () => useQuery({ queryKey: keys.agreements, queryFn: () => api<AgreementList>("/agreements") });
export const useAgreement = (id: string) => useQuery({ queryKey: keys.agreement(id), queryFn: () => api<DocumentItem>(`/agreements/${encodeURIComponent(id)}`) });
export const useResources = () => useQuery({ queryKey: keys.resources, queryFn: () => api<ResourceList>("/resources") });
export const useResource = (id: string) => useQuery({ queryKey: keys.resource(id), queryFn: () => api<ResourceItem>(`/resources/${encodeURIComponent(id)}`) });
export const useAttendance = () => useQuery({ queryKey: keys.attendance, queryFn: () => api<AttendanceList>("/attendance") });
export const useAttendanceShift = (id: string) => useQuery({ queryKey: keys.attendanceShift(id), queryFn: () => api<AttendanceDetail>(`/attendance/${encodeURIComponent(id)}`) });

// Employees (MobileSession.staff) ---------------------------------------------
export const useStaffWeek = (day: string | null) =>
  useQuery({ queryKey: keys.staffWeek(day), queryFn: () => api<StaffWeek>(day ? `/staff/roster?week=${day}` : "/staff/roster"), placeholderData: (previous) => previous });

// Coordinators (MobileSession.coordinator) ------------------------------------
const enc = encodeURIComponent;
export const useAdminToday = () => useQuery({ queryKey: keys.admin.today, queryFn: () => api<AdminToday>("/admin") });
export const useAdminWeek = (day: string | null) =>
  useQuery({ queryKey: keys.admin.week(day), queryFn: () => api<AdminWeek>(day ? `/admin/roster?week=${day}` : "/admin/roster"), placeholderData: (previous) => previous });
export const useAdminHarvests = () => useQuery({ queryKey: keys.admin.harvests, queryFn: () => api<AdminHarvests>("/admin/harvests") });
export const useAdminShift = (id: string) => useQuery({ queryKey: keys.admin.shift(id), queryFn: () => api<AdminShiftDetail>(`/admin/shifts/${enc(id)}`) });
export const useAdminVolunteers = () => useQuery({ queryKey: keys.admin.volunteers, queryFn: () => api<AdminVolunteerList>("/admin/volunteers") });
export const useAdminVolunteer = (id: string) => useQuery({ queryKey: keys.admin.volunteer(id), queryFn: () => api<AdminVolunteerDetail>(`/admin/volunteers/${enc(id)}`) });
export const useAdminApplications = () => useQuery({ queryKey: keys.admin.applications, queryFn: () => api<AdminApplications>("/admin/applications") });
export const useAdminAbsences = () => useQuery({ queryKey: keys.admin.absences, queryFn: () => api<AdminAbsences>("/admin/absences") });
export const useAdminSessions = () => useQuery({ queryKey: keys.admin.sessions, queryFn: () => api<AdminSessions>("/admin/training/sessions") });
export const useAdminSession = (id: string) => useQuery({ queryKey: keys.admin.session(id), queryFn: () => api<AdminSessionDetail>(`/admin/training/sessions/${enc(id)}`) });
export const useAdminSiteForm = (shiftId: string) => useQuery({ queryKey: keys.admin.siteForm(shiftId), queryFn: () => api<SiteFormDetail>(`/admin/shifts/${enc(shiftId)}/site-form`) });
export const useAnnouncementOptions = () => useQuery({ queryKey: keys.admin.announcementOptions, queryFn: () => api<AnnouncementOptions>("/admin/announcements") });
/** Who an announcement would reach. Off until an audience is complete. */
export const useAudiencePreview = (target: AudienceInput | null) =>
  useQuery({
    queryKey: keys.admin.audience(target ?? { audience: "ALL" }),
    queryFn: () => api<AudiencePreview>("/admin/announcements/audience", { method: "POST", body: target }),
    enabled: target !== null,
    placeholderData: (previous) => previous,
  });

/** Which sign-in methods the server offers. Read before signing in. */
export const useAuthConfig = () => useQuery({ queryKey: keys.authConfig, queryFn: () => api<AuthConfig>("/auth/config"), staleTime: 5 * 60_000 });
export const useSecurity = () => useQuery({ queryKey: keys.security, queryFn: () => api<SecurityOverview>("/security") });
/** Whether this phone can sign in with Apple (see appleSupported). */
export const useAppleSupported = () => useQuery({ queryKey: ["appleSupported"], queryFn: appleSupported, staleTime: Infinity }).data ?? false;

/** Screens in a tab stay mounted, so refetch stale data when one comes back
 *  into view (e.g. after booking a shift from another tab). */
export function useRefreshOnFocus(refetch: () => unknown) {
  const first = useRef(true);
  useFocusEffect(
    useCallback(() => {
      if (first.current) {
        first.current = false;
        return;
      }
      refetch();
    }, [refetch]),
  );
}

/** Runs a mutation, shows its message, and refreshes everything once it has
 *  landed: a booking changes Home, Shifts, Cover and the tab badges at once,
 *  and signing an agreement opens up training and shifts.
 *  The returned promise settles after the refresh, so buttons stay busy until
 *  the screen shows the new state. */
export function useAction<TInput = void, TResult extends MutationOk = MutationOk>(
  run: (input: TInput) => Promise<TResult>,
  options: { onSuccess?: () => void; /** In place of the server's message. */ message?: (input: TInput) => string } = {},
) {
  const queryClient = useQueryClient();
  const toast = useToast();
  return useMutation({
    mutationFn: run,
    onSuccess: async (result, input) => {
      await queryClient.invalidateQueries();
      if (process.env.EXPO_OS === "ios") Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      toast.show(options.message?.(input) ?? result.message, "success");
      options.onSuccess?.();
    },
    onError: (error) => {
      // Backing out of a system prompt (a passkey, say) is not an error.
      if (error.name === "Cancelled") return;
      if (process.env.EXPO_OS === "ios") Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
      toast.show(error.message, "error");
    },
  });
}

export const actions = {
  book: (shiftId: string) => api<MutationOk>(`/shifts/${encodeURIComponent(shiftId)}/book`, { method: "POST" }),
  /** Signs up having ticked that they read and accept the site induction. */
  bookAccepting: (shiftId: string) => api<MutationOk>(`/shifts/${encodeURIComponent(shiftId)}/book`, { method: "POST", body: { acceptSiteInduction: true } }),
  acceptSiteInduction: (shiftId: string) => api<MutationOk>(`/shifts/${encodeURIComponent(shiftId)}/site-induction`, { method: "POST" }),
  markAttendance: ({ shiftId, ...input }: AttendanceInput & { shiftId: string }) => api<MutationOk>(`/attendance/${encodeURIComponent(shiftId)}`, { method: "POST", body: input }),
  cancel: (assignmentId: string) => api<MutationOk>(`/assignments/${encodeURIComponent(assignmentId)}/cancel`, { method: "POST" }),
  markAway: (input: AwayInput) => api<MutationOk>("/absences", { method: "POST", body: input }),
  removeAbsence: (id: string) => api<MutationOk>(`/absences/${encodeURIComponent(id)}`, { method: "DELETE" }),
  completeModule: (moduleId: string) => api<MutationOk>(`/training/modules/${encodeURIComponent(moduleId)}/complete`, { method: "POST" }),
  rsvpSession: ({ id, going }: { id: string; going: boolean }) => api<MutationOk>(`/training/sessions/${encodeURIComponent(id)}/rsvp`, { method: "POST", body: { going } }),
  /** Signs every agreement at the version the volunteer read, together. */
  signAgreements: (input: SignAgreementsInput) => api<MutationOk>("/induction/agreements", { method: "POST", body: input }),
  setHarvestPool: (inPool: boolean) => api<MutationOk>("/harvest/pool", { method: "PUT", body: { inPool } }),
  setConsent: (input: ConsentInput) => api<MutationOk>("/profile/consent", { method: "PUT", body: input }),
  updateProfile: (input: ProfileInput) => api<MutationOk>("/profile", { method: "PATCH", body: input }),
  requestRoleChange: (message: string) => api<MutationOk>("/profile/role-request", { method: "POST", body: { message } }),
  disconnectApple: () => api<MutationOk>("/apple", { method: "DELETE" }),
  deleteAccount: () => api<MutationOk>("/account", { method: "DELETE" }),
  removePasskey: (id: string) => api<MutationOk>(`/passkeys/${encodeURIComponent(id)}`, { method: "DELETE" }),
  requestSignInLink: (email: string) => api<MutationOk>("/auth/link", { method: "POST", body: { email } }),
  signUp: (input: SignUpInput) => api<MutationOk>("/apply", { method: "POST", body: input }),
};

/** What coordinators change. Each refreshes everything once it lands (useAction). */
export const adminActions = {
  publish: ({ shiftId, callout }: { shiftId: string; callout: boolean }) => api<MutationOk>(`/admin/shifts/${enc(shiftId)}/publish`, { method: "POST", body: { callout } }),
  cancelShift: ({ shiftId, reason }: { shiftId: string; reason: string }) => api<MutationOk>(`/admin/shifts/${enc(shiftId)}/cancel`, { method: "POST", body: { reason } }),
  setLead: ({ shiftId, volunteerId }: { shiftId: string; volunteerId: string | null }) => api<MutationOk>(`/admin/shifts/${enc(shiftId)}/lead`, { method: "PUT", body: { volunteerId } }),
  addToShift: ({ shiftId, ...input }: AddToShiftInput & { shiftId: string }) => api<MutationOk>(`/admin/shifts/${enc(shiftId)}/crew`, { method: "POST", body: input }),
  removeFromShift: (assignmentId: string) => api<MutationOk>(`/admin/assignments/${enc(assignmentId)}`, { method: "DELETE" }),
  markAttendance: ({ assignmentId, ...input }: AdminAttendanceInput & { assignmentId: string }) => api<MutationOk>(`/admin/assignments/${enc(assignmentId)}/attendance`, { method: "POST", body: input }),
  setRoles: ({ volunteerId, roles }: { volunteerId: string; roles: string[] }) => api<MutationOk>(`/admin/volunteers/${enc(volunteerId)}/roles`, { method: "PUT", body: { roles } }),
  saveNotes: ({ volunteerId, notes }: { volunteerId: string; notes: string }) => api<MutationOk>(`/admin/volunteers/${enc(volunteerId)}/notes`, { method: "PUT", body: { notes } }),
  markAway: ({ volunteerId, ...input }: AdminAwayInput & { volunteerId: string }) => api<MutationOk>(`/admin/volunteers/${enc(volunteerId)}/absences`, { method: "POST", body: input }),
  logContact: ({ volunteerId, ...input }: ContactInput & { volunteerId: string }) => api<MutationOk>(`/admin/volunteers/${enc(volunteerId)}/contact`, { method: "POST", body: input }),
  recordTraining: ({ volunteerId, ...input }: RecordTrainingInput & { volunteerId: string }) => api<MutationOk>(`/admin/volunteers/${enc(volunteerId)}/training`, { method: "POST", body: input }),
  approve: (applicationId: string) => api<MutationOk>(`/admin/applications/${enc(applicationId)}/approve`, { method: "POST" }),
  decline: ({ applicationId, ...input }: DeclineInput & { applicationId: string }) => api<MutationOk>(`/admin/applications/${enc(applicationId)}/decline`, { method: "POST", body: input }),
  waitlist: ({ applicationId, ...input }: WaitlistInput & { applicationId: string }) => api<MutationOk>(`/admin/applications/${enc(applicationId)}/waitlist`, { method: "POST", body: input }),
  markSession: ({ rsvpId, attended }: { rsvpId: string; attended: boolean }) => api<MutationOk>(`/admin/training/rsvps/${enc(rsvpId)}/attendance`, { method: "POST", body: { attended } }),
  announce: (input: AnnouncementInput) => api<MutationOk>("/admin/announcements", { method: "POST", body: input }),
  setShiftStaff: ({ shiftId, staffId }: { shiftId: string; staffId: string | null }) => api<MutationOk>(`/admin/shifts/${enc(shiftId)}/staff`, { method: "PUT", body: { staffId } }),
  setTrainer: ({ sessionId, trainerId }: { sessionId: string; trainerId: string | null }) => api<MutationOk>(`/admin/training/sessions/${enc(sessionId)}/trainer`, { method: "PUT", body: { trainerId } }),
  setFirstAid: ({ volunteerId, ...input }: FirstAidInput & { volunteerId: string }) => api<MutationOk>(`/admin/volunteers/${enc(volunteerId)}/first-aid`, { method: "PUT", body: input }),
  /** Plans a harvest (no `shiftId`) or edits one still to come. */
  saveHarvest: ({ shiftId, ...input }: HarvestInput & { shiftId?: string }) =>
    api<HarvestSaved>(shiftId ? `/admin/shifts/${enc(shiftId)}` : "/admin/harvests", { method: shiftId ? "PUT" : "POST", body: input }),
  saveSiteForm: ({ shiftId, ...input }: SiteFormInput & { shiftId: string }) => api<MutationOk>(`/admin/shifts/${enc(shiftId)}/site-form`, { method: "PUT", body: input }),
};

/** Stores a photo or map for a site form; saving the form keeps it. */
export const uploadSiteImage = (uri: string) => {
  const body = new FormData();
  // Expo's fetch sends a File from the phone; a bare uri is not enough.
  body.append("image", new File(uri));
  return api<UploadedSiteImage>("/admin/site-images", { method: "POST", body });
};

/** An earlier harvest's site form to start from. Nothing is saved, so it
 *  is a plain request rather than an action that refreshes everything. */
export const copySiteForm = (shiftId: string, fromShiftId: string) => api<SiteFormDetail>(`/admin/shifts/${enc(shiftId)}/site-form/copy`, { method: "POST", body: { fromShiftId } });
