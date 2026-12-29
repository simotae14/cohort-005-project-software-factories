import { describe, it, expect } from "vitest";
import { RefundRequestStatus, RefundStatus } from "~/db/schema";
import {
  REFUND_WATCH_LIMIT_SECONDS,
  buildRefundApprovedEmail,
  buildRefundRequestDeclinedEmail,
  buildRefundRequestedEmail,
  checkRefundEligibility,
  decideRefundRequest,
  isActiveRefundRequest,
  nextRefundStatus,
  type RefundEligibilityFacts,
} from "./refunds";

// Local-time noon, so the calendar-day arithmetic is the same in any timezone.
function localNoon(year: number, month: number, day: number) {
  return new Date(year, month - 1, day, 12, 0, 0);
}

function facts(overrides: Partial<RefundEligibilityFacts> = {}) {
  return {
    purchasedAt: localNoon(2026, 3, 1).toISOString(),
    amountPaid: 7900,
    today: localNoon(2026, 3, 5),
    hasActiveRefundRequest: false,
    hasClaimedTeamSeat: false,
    completedLessonCount: 0,
    totalLessonCount: 10,
    watchedSeconds: 0,
    ...overrides,
  } satisfies RefundEligibilityFacts;
}

describe("checkRefundEligibility", () => {
  it("offers the full amount paid, not the list price", () => {
    // The list price may have changed since the purchase. A Refund is always
    // what the learner was actually charged.
    expect(checkRefundEligibility(facts({ amountPaid: 2370 }))).toEqual({
      eligible: true,
      amount: 2370,
      lastDayInWindow: "2026-03-15",
    });
  });

  it("is open on the fourteenth day and closed on the fifteenth", () => {
    expect(
      checkRefundEligibility(facts({ today: localNoon(2026, 3, 15) })).eligible
    ).toBe(true);

    const closed = checkRefundEligibility(
      facts({ today: localNoon(2026, 3, 16) })
    );
    expect(closed).toMatchObject({ eligible: false, reason: "window-closed" });
  });

  it("counts the window in calendar days, so a late-night buyer keeps day fourteen", () => {
    const purchasedAt = new Date(2026, 2, 1, 23, 0, 0).toISOString();
    const lastMinute = new Date(2026, 2, 15, 23, 59, 0);
    expect(
      checkRefundEligibility(facts({ purchasedAt, today: lastMinute })).eligible
    ).toBe(true);
  });

  it("refuses while another request on the purchase is not Declined", () => {
    expect(
      checkRefundEligibility(facts({ hasActiveRefundRequest: true }))
    ).toMatchObject({ eligible: false, reason: "active-refund-request" });
  });

  it("refuses a claimed team seat", () => {
    expect(
      checkRefundEligibility(facts({ hasClaimedTeamSeat: true }))
    ).toMatchObject({ eligible: false, reason: "claimed-team-seat" });
  });

  it("refuses once half the lessons are completed", () => {
    expect(
      checkRefundEligibility(facts({ completedLessonCount: 4 })).eligible
    ).toBe(true);
    expect(
      checkRefundEligibility(facts({ completedLessonCount: 5 }))
    ).toMatchObject({ eligible: false, reason: "completed-too-much" });
  });

  it("ignores completion for a course with no lessons", () => {
    expect(
      checkRefundEligibility(
        facts({ completedLessonCount: 0, totalLessonCount: 0 })
      ).eligible
    ).toBe(true);
  });

  it("refuses once two hours have been watched", () => {
    expect(
      checkRefundEligibility(
        facts({ watchedSeconds: REFUND_WATCH_LIMIT_SECONDS - 1 })
      ).eligible
    ).toBe(true);
    expect(
      checkRefundEligibility(
        facts({ watchedSeconds: REFUND_WATCH_LIMIT_SECONDS })
      )
    ).toMatchObject({ eligible: false, reason: "watched-too-much" });
  });
});

describe("isActiveRefundRequest", () => {
  it("treats only a Declined request as no longer blocking a new one", () => {
    expect(isActiveRefundRequest(RefundRequestStatus.Open)).toBe(true);
    expect(isActiveRefundRequest(RefundRequestStatus.Approved)).toBe(true);
    expect(isActiveRefundRequest(RefundRequestStatus.Declined)).toBe(false);
  });
});

describe("decideRefundRequest", () => {
  it("approves or declines an Open request", () => {
    expect(decideRefundRequest(RefundRequestStatus.Open, "approve")).toBe(
      RefundRequestStatus.Approved
    );
    expect(decideRefundRequest(RefundRequestStatus.Open, "decline")).toBe(
      RefundRequestStatus.Declined
    );
  });

  it("does not change a request that has already been decided", () => {
    for (const status of [
      RefundRequestStatus.Approved,
      RefundRequestStatus.Declined,
    ]) {
      expect(decideRefundRequest(status, "approve")).toBeNull();
      expect(decideRefundRequest(status, "decline")).toBeNull();
    }
  });
});

describe("nextRefundStatus", () => {
  it("moves a Pending Refund to Issued or Failed", () => {
    expect(nextRefundStatus(RefundStatus.Pending, "issued")).toBe(
      RefundStatus.Issued
    );
    expect(nextRefundStatus(RefundStatus.Pending, "failed")).toBe(
      RefundStatus.Failed
    );
  });

  it("retries a Failed Refund as the same Refund, Pending again", () => {
    expect(nextRefundStatus(RefundStatus.Failed, "retry")).toBe(
      RefundStatus.Pending
    );
  });

  it("treats Issued as final", () => {
    for (const event of ["issued", "failed", "retry"] as const) {
      expect(nextRefundStatus(RefundStatus.Issued, event)).toBeNull();
    }
  });

  it("rejects events that do not apply", () => {
    expect(nextRefundStatus(RefundStatus.Pending, "retry")).toBeNull();
    expect(nextRefundStatus(RefundStatus.Failed, "issued")).toBeNull();
  });
});

describe("refund emails", () => {
  const input = {
    learnerName: "Liam",
    learnerEmail: "liam@example.com",
    courseTitle: "Introduction to TypeScript",
    amount: 7900,
  };

  it("names the request, never a reversal or chargeback", () => {
    for (const email of [
      buildRefundRequestedEmail(input),
      buildRefundApprovedEmail(input),
      buildRefundRequestDeclinedEmail(input),
    ]) {
      expect(email.to).toBe("liam@example.com");
      expect(`${email.subject}\n${email.body}`).not.toMatch(
        /reversal|chargeback/i
      );
    }
  });

  it("titles each email after what happened", () => {
    expect(buildRefundRequestedEmail(input).subject).toBe(
      "Refund requested — Introduction to TypeScript"
    );
    expect(buildRefundApprovedEmail(input).subject).toBe(
      "Refund approved — Introduction to TypeScript"
    );
    expect(buildRefundRequestDeclinedEmail(input).subject).toBe(
      "Refund request declined — Introduction to TypeScript"
    );
  });
});
