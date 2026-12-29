import { data, redirect } from "react-router";
import { z } from "zod";
import type { Route } from "./+types/courses.$slug.refund";
import { getCurrentUserId } from "~/lib/session";
import { db } from "~/db";
import { courses, users } from "~/db/schema";
import { eq } from "drizzle-orm";
import { parseFormData, parseParams } from "~/lib/validation";
import {
  buildRefundRequestedEmail,
  logEmail,
  type RefundIneligibility,
} from "~/lib/refunds";
import {
  createRefundRequest,
  getRefundEligibility,
} from "~/lib/refunds.server";

const refundParamsSchema = z.object({
  slug: z.string().min(1),
});

const refundRequestActionSchema = z.object({
  reason: z
    .string()
    .trim()
    .min(10, "Tell us a little more about why you want a refund.")
    .max(1000, "Please keep your reason under 1000 characters."),
});

const ineligibleStatus: Record<RefundIneligibility, number> = {
  "active-refund-request": 409,
  "claimed-team-seat": 403,
  "window-closed": 403,
  "completed-too-much": 403,
  "watched-too-much": 403,
};

export async function action({ params, request }: Route.ActionArgs) {
  const currentUserId = await getCurrentUserId(request);

  if (!currentUserId) {
    throw data("You must be logged in to request a refund.", { status: 401 });
  }

  const { slug } = parseParams(params, refundParamsSchema);
  const course = db.select().from(courses).where(eq(courses.slug, slug)).get();

  if (!course) {
    throw data("Course not found", { status: 404 });
  }

  const learner = db
    .select()
    .from(users)
    .where(eq(users.id, currentUserId))
    .get();

  if (!learner) {
    throw data("User not found", { status: 404 });
  }

  const result = getRefundEligibility(currentUserId, course.id);

  if (!result) {
    throw data("You have not bought this course.", { status: 403 });
  }

  const { purchaseId, eligibility } = result;

  if (!eligibility.eligible) {
    throw data(eligibility.message, {
      status: ineligibleStatus[eligibility.reason],
    });
  }

  const formData = await request.formData();
  const parsed = parseFormData(formData, refundRequestActionSchema);

  if (!parsed.success) {
    return data({ errors: parsed.errors }, { status: 400 });
  }

  createRefundRequest(purchaseId, parsed.data.reason);

  logEmail(
    buildRefundRequestedEmail({
      learnerName: learner.name,
      learnerEmail: learner.email,
      courseTitle: course.title,
      amount: eligibility.amount,
    })
  );

  return redirect("/settings");
}
