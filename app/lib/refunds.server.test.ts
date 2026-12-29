import { describe, it, expect, vi, beforeAll } from "vitest";
import { eq } from "drizzle-orm";

vi.mock("~/db", async () => {
  const { createTestDb } = await import("~/test/setup");
  return { db: createTestDb() };
});

import { db } from "~/db";
import { seedBaseData } from "~/test/setup";
import {
  RefundRequestStatus,
  RefundStatus,
  UserRole,
  courses,
  purchases,
  refunds,
  users,
} from "~/db/schema";
import {
  createRefundRequest,
  decideOpenRefundRequest,
  getActiveRefundRequestsForLearner,
  getOpenRefundRequests,
  getRefundEligibility,
  recordRefundEvent,
} from "./refunds.server";

let base: ReturnType<typeof seedBaseData>;
let staffId: number;
let learnerCount = 0;

beforeAll(() => {
  base = seedBaseData(db);
  staffId = db
    .insert(users)
    .values({ name: "Staff", email: "staff@example.com", role: UserRole.Admin })
    .returning()
    .get().id;
});

/** A fresh learner with a purchase made today, so the window is open. */
function newPurchase(amountPaid = 7900) {
  learnerCount += 1;
  const learner = db
    .insert(users)
    .values({
      name: `Learner ${learnerCount}`,
      email: `learner${learnerCount}@example.com`,
      role: UserRole.Student,
    })
    .returning()
    .get();
  const purchase = db
    .insert(purchases)
    .values({ userId: learner.id, courseId: base.course.id, amountPaid })
    .returning()
    .get();
  return { learner, purchase };
}

describe("refund request lifecycle", () => {
  it("offers the amount paid even when the list price is different", () => {
    db.update(courses)
      .set({ price: 9900 })
      .where(eq(courses.id, base.course.id))
      .run();
    const { learner } = newPurchase(7900);

    const result = getRefundEligibility(learner.id, base.course.id);
    expect(result?.eligibility).toMatchObject({ eligible: true, amount: 7900 });
  });

  it("approving creates one Pending Refund for the amount paid, and blocks a new request", () => {
    const { learner, purchase } = newPurchase(4500);
    const request = createRefundRequest(purchase.id, "Not what I expected.");

    expect(getOpenRefundRequests().map((r) => r.id)).toContain(request.id);
    expect(
      getRefundEligibility(learner.id, base.course.id)?.eligibility
    ).toMatchObject({ eligible: false, reason: "active-refund-request" });

    const decided = decideOpenRefundRequest(request.id, "approve", staffId);
    expect(decided?.status).toBe(RefundRequestStatus.Approved);

    const created = db
      .select()
      .from(refunds)
      .where(eq(refunds.refundRequestId, request.id))
      .all();
    expect(created).toHaveLength(1);
    expect(created[0]).toMatchObject({
      amount: 4500,
      status: RefundStatus.Pending,
    });

    // Approved still blocks: only a decline lets the learner ask again.
    expect(
      getRefundEligibility(learner.id, base.course.id)?.eligibility
    ).toMatchObject({ eligible: false, reason: "active-refund-request" });

    // A decided request cannot be decided again.
    expect(decideOpenRefundRequest(request.id, "decline", staffId)).toBeNull();
  });

  it("lets the learner ask again after a decline, with no Refund created", () => {
    const { learner, purchase } = newPurchase();
    const request = createRefundRequest(purchase.id, "Changed my mind.");

    decideOpenRefundRequest(request.id, "decline", staffId);

    expect(
      db.select().from(refunds).where(eq(refunds.refundRequestId, request.id)).all()
    ).toHaveLength(0);
    expect(getActiveRefundRequestsForLearner(learner.id)).toHaveLength(0);
    expect(
      getRefundEligibility(learner.id, base.course.id)?.eligibility.eligible
    ).toBe(true);
  });

  it("retries a Failed Refund as the same Refund until it is Issued", () => {
    const { learner, purchase } = newPurchase();
    const request = createRefundRequest(purchase.id, "Bought by mistake.");
    decideOpenRefundRequest(request.id, "approve", staffId);
    const refund = db
      .select()
      .from(refunds)
      .where(eq(refunds.refundRequestId, request.id))
      .get();
    if (!refund) throw new Error("expected a Refund");

    expect(recordRefundEvent(refund.id, "failed")).toBe(true);
    expect(recordRefundEvent(refund.id, "retry")).toBe(true);
    expect(recordRefundEvent(refund.id, "issued")).toBe(true);
    expect(recordRefundEvent(refund.id, "retry")).toBe(false);

    const [shown] = getActiveRefundRequestsForLearner(learner.id);
    expect(shown).toMatchObject({
      status: RefundRequestStatus.Approved,
      refundStatus: RefundStatus.Issued,
    });
    expect(
      db.select().from(refunds).where(eq(refunds.refundRequestId, request.id)).all()
    ).toHaveLength(1);
  });
});
