import { and, desc, eq, inArray, isNotNull, ne, sql } from "drizzle-orm";
import { db } from "~/db";
import {
  LessonProgressStatus,
  RefundRequestStatus,
  RefundStatus,
  coupons,
  courses,
  lessonProgress,
  lessons,
  modules,
  purchases,
  refundRequests,
  refunds,
  users,
  videoWatchEvents,
} from "~/db/schema";
import {
  checkRefundEligibility,
  decideRefundRequest,
  nextRefundStatus,
  type RefundEligibility,
  type RefundEvent,
  type RefundRequestDecision,
} from "~/lib/refunds";

// ─── Eligibility ───

function getLatestPurchase(userId: number, courseId: number) {
  return db
    .select()
    .from(purchases)
    .where(and(eq(purchases.userId, userId), eq(purchases.courseId, courseId)))
    .orderBy(desc(purchases.createdAt))
    .get();
}

function hasActiveRefundRequest(purchaseId: number) {
  const row = db
    .select({ id: refundRequests.id })
    .from(refundRequests)
    .where(
      and(
        eq(refundRequests.purchaseId, purchaseId),
        ne(refundRequests.status, RefundRequestStatus.Declined)
      )
    )
    .get();
  return row !== undefined;
}

function hasClaimedTeamSeat(purchaseId: number) {
  const row = db
    .select({ id: coupons.id })
    .from(coupons)
    .where(
      and(eq(coupons.purchaseId, purchaseId), isNotNull(coupons.redeemedAt))
    )
    .get();
  return row !== undefined;
}

function getLessonIdsForCourse(courseId: number): number[] {
  return db
    .select({ id: lessons.id })
    .from(lessons)
    .innerJoin(modules, eq(lessons.moduleId, modules.id))
    .where(eq(modules.courseId, courseId))
    .all()
    .map((row) => row.id);
}

function getCompletedLessonCount(userId: number, lessonIds: number[]) {
  if (lessonIds.length === 0) return 0;
  const result = db
    .select({ count: sql<number>`count(*)` })
    .from(lessonProgress)
    .where(
      and(
        eq(lessonProgress.userId, userId),
        eq(lessonProgress.status, LessonProgressStatus.Completed),
        inArray(lessonProgress.lessonId, lessonIds)
      )
    )
    .get();
  return result?.count ?? 0;
}

function getWatchedSeconds(userId: number, lessonIds: number[]) {
  if (lessonIds.length === 0) return 0;
  return db
    .select({
      furthest: sql<number>`max(${videoWatchEvents.positionSeconds})`,
    })
    .from(videoWatchEvents)
    .where(
      and(
        eq(videoWatchEvents.userId, userId),
        inArray(videoWatchEvents.lessonId, lessonIds)
      )
    )
    .groupBy(videoWatchEvents.lessonId)
    .all()
    .reduce((total, row) => total + row.furthest, 0);
}

/**
 * Whether the learner may raise a Refund Request on their latest purchase of
 * this course. Null when they have not bought it.
 */
export function getRefundEligibility(
  userId: number,
  courseId: number
): { purchaseId: number; eligibility: RefundEligibility } | null {
  const purchase = getLatestPurchase(userId, courseId);
  if (!purchase) return null;

  const lessonIds = getLessonIdsForCourse(courseId);

  const eligibility = checkRefundEligibility({
    purchasedAt: purchase.createdAt,
    amountPaid: purchase.amountPaid,
    today: new Date(),
    hasActiveRefundRequest: hasActiveRefundRequest(purchase.id),
    hasClaimedTeamSeat: hasClaimedTeamSeat(purchase.id),
    completedLessonCount: getCompletedLessonCount(userId, lessonIds),
    totalLessonCount: lessonIds.length,
    watchedSeconds: getWatchedSeconds(userId, lessonIds),
  });

  return { purchaseId: purchase.id, eligibility };
}

export function createRefundRequest(purchaseId: number, reason: string) {
  return db
    .insert(refundRequests)
    .values({ purchaseId, reason, status: RefundRequestStatus.Open })
    .returning()
    .get();
}

// ─── Reading ───

/** A learner's Open and Approved requests, with the Refund where there is one. */
export function getActiveRefundRequestsForLearner(userId: number) {
  return db
    .select({
      id: refundRequests.id,
      status: refundRequests.status,
      reason: refundRequests.reason,
      requestedAt: refundRequests.requestedAt,
      courseTitle: courses.title,
      courseSlug: courses.slug,
      amountPaid: purchases.amountPaid,
      refundStatus: refunds.status,
    })
    .from(refundRequests)
    .innerJoin(purchases, eq(refundRequests.purchaseId, purchases.id))
    .innerJoin(courses, eq(purchases.courseId, courses.id))
    .leftJoin(refunds, eq(refunds.refundRequestId, refundRequests.id))
    .where(
      and(
        eq(purchases.userId, userId),
        ne(refundRequests.status, RefundRequestStatus.Declined)
      )
    )
    .orderBy(desc(refundRequests.requestedAt))
    .all();
}

export function getOpenRefundRequests() {
  return db
    .select({
      id: refundRequests.id,
      reason: refundRequests.reason,
      requestedAt: refundRequests.requestedAt,
      amountPaid: purchases.amountPaid,
      courseTitle: courses.title,
      learnerName: users.name,
      learnerEmail: users.email,
    })
    .from(refundRequests)
    .innerJoin(purchases, eq(refundRequests.purchaseId, purchases.id))
    .innerJoin(courses, eq(purchases.courseId, courses.id))
    .innerJoin(users, eq(purchases.userId, users.id))
    .where(eq(refundRequests.status, RefundRequestStatus.Open))
    .orderBy(refundRequests.requestedAt)
    .all();
}

export function getAllRefunds() {
  return db
    .select({
      id: refunds.id,
      amount: refunds.amount,
      status: refunds.status,
      statusChangedAt: refunds.statusChangedAt,
      courseTitle: courses.title,
      learnerName: users.name,
    })
    .from(refunds)
    .innerJoin(refundRequests, eq(refunds.refundRequestId, refundRequests.id))
    .innerJoin(purchases, eq(refundRequests.purchaseId, purchases.id))
    .innerJoin(courses, eq(purchases.courseId, courses.id))
    .innerJoin(users, eq(purchases.userId, users.id))
    .orderBy(desc(refunds.statusChangedAt))
    .all();
}

// ─── Changing ───

function getRefundRequestWithLearner(refundRequestId: number) {
  return db
    .select({
      id: refundRequests.id,
      status: refundRequests.status,
      amountPaid: purchases.amountPaid,
      courseTitle: courses.title,
      learnerName: users.name,
      learnerEmail: users.email,
    })
    .from(refundRequests)
    .innerJoin(purchases, eq(refundRequests.purchaseId, purchases.id))
    .innerJoin(courses, eq(purchases.courseId, courses.id))
    .innerJoin(users, eq(purchases.userId, users.id))
    .where(eq(refundRequests.id, refundRequestId))
    .get();
}

export type DecidedRefundRequest = NonNullable<
  ReturnType<typeof getRefundRequestWithLearner>
>;

/**
 * Approves or declines an Open request. Approving creates its one Refund,
 * Pending, for the full amount paid. Returns null if the request is missing
 * or no longer Open.
 */
export function decideOpenRefundRequest(
  refundRequestId: number,
  decision: RefundRequestDecision,
  staffUserId: number
): DecidedRefundRequest | null {
  return db.transaction((tx) => {
    const request = getRefundRequestWithLearner(refundRequestId);
    if (!request) return null;

    const nextStatus = decideRefundRequest(request.status, decision);
    if (!nextStatus) return null;

    const now = new Date().toISOString();

    tx.update(refundRequests)
      .set({ status: nextStatus, decidedAt: now, decidedByUserId: staffUserId })
      .where(eq(refundRequests.id, refundRequestId))
      .run();

    if (nextStatus === RefundRequestStatus.Approved) {
      tx.insert(refunds)
        .values({
          refundRequestId,
          amount: request.amountPaid,
          status: RefundStatus.Pending,
          createdAt: now,
          statusChangedAt: now,
        })
        .run();
    }

    return { ...request, status: nextStatus };
  });
}

/** Moves a Refund on. Returns false if the event does not apply to it. */
export function recordRefundEvent(refundId: number, event: RefundEvent) {
  const refund = db
    .select({ status: refunds.status })
    .from(refunds)
    .where(eq(refunds.id, refundId))
    .get();
  if (!refund) return false;

  const nextStatus = nextRefundStatus(refund.status, event);
  if (!nextStatus) return false;

  db.update(refunds)
    .set({ status: nextStatus, statusChangedAt: new Date().toISOString() })
    .where(eq(refunds.id, refundId))
    .run();
  return true;
}
