import { RefundRequestStatus, RefundStatus } from "~/db/schema";
import { formatPrice } from "~/lib/utils";

// ─── Eligibility ───
// The one place that decides whether a learner may raise a Refund Request.
// The course page uses it to decide whether to offer the form, and the request
// endpoint uses it to decide whether to accept one — so the two cannot drift.

export const REFUND_WINDOW_DAYS = 14;
export const REFUND_WATCH_LIMIT_SECONDS = 2 * 60 * 60;
export const REFUND_COMPLETION_LIMIT = 0.5;

// The window is counted in whole days, not hours — someone who buys at 23:00
// should still get the whole of their fourteenth day.
export function calendarDay(when: Date): string {
  const month = String(when.getMonth() + 1).padStart(2, "0");
  const day = String(when.getDate()).padStart(2, "0");
  return `${when.getFullYear()}-${month}-${day}`;
}

export function lastDayOfRefundWindow(purchasedAtIso: string): string {
  const deadline = new Date(purchasedAtIso);
  deadline.setDate(deadline.getDate() + REFUND_WINDOW_DAYS);
  return calendarDay(deadline);
}

/** Any request that is not Declined blocks another on the same purchase. */
export function isActiveRefundRequest(status: RefundRequestStatus): boolean {
  return status !== RefundRequestStatus.Declined;
}

export interface RefundEligibilityFacts {
  purchasedAt: string;
  amountPaid: number;
  today: Date;
  hasActiveRefundRequest: boolean;
  hasClaimedTeamSeat: boolean;
  completedLessonCount: number;
  totalLessonCount: number;
  watchedSeconds: number;
}

export type RefundIneligibility =
  | "active-refund-request"
  | "claimed-team-seat"
  | "window-closed"
  | "completed-too-much"
  | "watched-too-much";

export type RefundEligibility =
  | { eligible: true; amount: number; lastDayInWindow: string }
  | { eligible: false; reason: RefundIneligibility; message: string };

function ineligible(
  reason: RefundIneligibility,
  message: string
): RefundEligibility {
  return { eligible: false, reason, message };
}

export function checkRefundEligibility(
  facts: RefundEligibilityFacts
): RefundEligibility {
  if (facts.hasActiveRefundRequest) {
    return ineligible(
      "active-refund-request",
      "You already have a refund request on this purchase."
    );
  }

  // A seat that came out of a team licence, and has been claimed, belongs to
  // the team — the learner cannot hand it back on their own.
  if (facts.hasClaimedTeamSeat) {
    return ineligible(
      "claimed-team-seat",
      "A claimed team seat cannot be refunded."
    );
  }

  const today = calendarDay(facts.today);
  const lastDayInWindow = lastDayOfRefundWindow(facts.purchasedAt);
  const purchasedDay = calendarDay(new Date(facts.purchasedAt));

  if (today < purchasedDay || today > lastDayInWindow) {
    return ineligible(
      "window-closed",
      `The ${REFUND_WINDOW_DAYS}-day window has closed.`
    );
  }

  if (
    facts.totalLessonCount > 0 &&
    facts.completedLessonCount / facts.totalLessonCount >=
      REFUND_COMPLETION_LIMIT
  ) {
    return ineligible(
      "completed-too-much",
      "You have completed too much of this course to request a refund."
    );
  }

  if (facts.watchedSeconds >= REFUND_WATCH_LIMIT_SECONDS) {
    return ineligible(
      "watched-too-much",
      "You have watched too much of this course to request a refund."
    );
  }

  // A Refund is always the full amount paid — never the list price, which
  // may have changed since, and never partial.
  return { eligible: true, amount: facts.amountPaid, lastDayInWindow };
}

// ─── Lifecycle ───

export type RefundRequestDecision = "approve" | "decline";

/** The status a decision moves an Open request to, or null if it is not Open. */
export function decideRefundRequest(
  status: RefundRequestStatus,
  decision: RefundRequestDecision
): RefundRequestStatus | null {
  if (status !== RefundRequestStatus.Open) return null;
  return decision === "approve"
    ? RefundRequestStatus.Approved
    : RefundRequestStatus.Declined;
}

export type RefundEvent = "issued" | "failed" | "retry";

/**
 * The status a Refund moves to on an event, or null if the event does not
 * apply. Issued is final; a Failed Refund is retried as the same Refund.
 */
export function nextRefundStatus(
  status: RefundStatus,
  event: RefundEvent
): RefundStatus | null {
  if (status === RefundStatus.Pending && event === "issued") {
    return RefundStatus.Issued;
  }
  if (status === RefundStatus.Pending && event === "failed") {
    return RefundStatus.Failed;
  }
  if (status === RefundStatus.Failed && event === "retry") {
    return RefundStatus.Pending;
  }
  return null;
}

// ─── Emails ───
// There is no mail transport wired up yet, so built messages go to the server
// log via logEmail.

export interface Email {
  to: string;
  subject: string;
  body: string;
}

interface EmailInput {
  learnerName: string;
  learnerEmail: string;
  courseTitle: string;
  amount: number;
}

function email(input: EmailInput, subject: string, lines: string[]): Email {
  return {
    to: input.learnerEmail,
    subject: `${subject} — ${input.courseTitle}`,
    body: [
      `Hi ${input.learnerName},`,
      "",
      ...lines,
      "",
      "— The Cadence team",
    ].join("\n"),
  };
}

export function buildRefundRequestedEmail(input: EmailInput): Email {
  return email(input, "Refund requested", [
    `We have your refund request for "${input.courseTitle}".`,
    `The refund request is for ${formatPrice(input.amount)}, the amount you paid.`,
    "",
    "Our team reviews every refund request by hand. You do not need to do anything else — we will email you again when it is done.",
  ]);
}

export function buildRefundApprovedEmail(input: EmailInput): Email {
  return email(input, "Refund approved", [
    `We have approved your refund request for "${input.courseTitle}".`,
    `${formatPrice(input.amount)} is on its way back to the card you paid with.`,
  ]);
}

export function buildRefundRequestDeclinedEmail(input: EmailInput): Email {
  return email(input, "Refund request declined", [
    `We have declined your refund request for "${input.courseTitle}".`,
    "If you think we got this wrong, reply to this email and tell us more.",
  ]);
}

export function logEmail(message: Email) {
  console.log(
    `[email] to=${message.to} subject=${message.subject}\n${message.body}`
  );
}
