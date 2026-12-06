// Which messages a coordinator can narrow to some roles, from Admin > Emails.
// No server-only imports, so the admin form shares it.
import type { EmailKind } from "./domain";
import type { TemplateSpec } from "./email-templates";

/** Sign-in and account messages, which have to reach whoever they are about. */
const ALWAYS_SENT: readonly EmailKind[] = ["ACCOUNT_INVITE", "PASSWORD_RESET", "ADMIN_ACCESS", "ALREADY_REGISTERED"];

/** What picks who gets a message: volunteers' roles, coordinators' types, or
 *  nothing to choose (account messages, and people who have only signed up). */
export function audienceChoice(spec: Pick<TemplateSpec, "audience" | "kind">): "volunteer" | "coordinator" | null {
  if (spec.audience === "applicant" || ALWAYS_SENT.includes(spec.kind)) return null;
  return spec.audience;
}

/** A message and its push version share one choice. */
export function audienceKey(templateKey: string): string {
  return templateKey.replace(/-push$/, "");
}
