import { useEffect } from "react";
import { useFetcher } from "react-router";
import { toast } from "sonner";
import { z } from "zod";
import type { Route } from "./+types/admin.refunds";
import { getCurrentUserId } from "~/lib/session";
import { parseFormData } from "~/lib/validation";
import { RefundStatus, UserRole, users } from "~/db/schema";
import { db } from "~/db";
import { eq } from "drizzle-orm";
import { Card, CardContent, CardHeader } from "~/components/ui/card";
import { Button } from "~/components/ui/button";
import { AlertTriangle } from "lucide-react";
import { data, isRouteErrorResponse, Link } from "react-router";
import { formatPrice } from "~/lib/utils";
import {
  buildRefundApprovedEmail,
  buildRefundRequestDeclinedEmail,
  logEmail,
} from "~/lib/refunds";
import {
  decideOpenRefundRequest,
  getAllRefunds,
  getOpenRefundRequests,
  recordRefundEvent,
} from "~/lib/refunds.server";

const adminRefundActionSchema = z.discriminatedUnion("intent", [
  z.object({
    intent: z.enum(["approve", "decline"]),
    refundRequestId: z.coerce.number().int(),
  }),
  z.object({
    intent: z.enum(["issued", "failed", "retry"]),
    refundId: z.coerce.number().int(),
  }),
]);

type ActionResult = { success: string } | { error: string };

export function meta() {
  return [
    { title: "Refunds — Cadence" },
    { name: "description", content: "Review refund requests and refunds" },
  ];
}

async function requireAdmin(request: Request) {
  const currentUserId = await getCurrentUserId(request);

  if (!currentUserId) {
    throw data("Select a user from the DevUI panel to review refunds.", {
      status: 401,
    });
  }

  const currentUser = db
    .select()
    .from(users)
    .where(eq(users.id, currentUserId))
    .get();

  if (!currentUser || currentUser.role !== UserRole.Admin) {
    throw data("Only admins can review refunds.", { status: 403 });
  }

  return currentUser;
}

export async function loader({ request }: Route.LoaderArgs) {
  await requireAdmin(request);

  return {
    openRefundRequests: getOpenRefundRequests(),
    refunds: getAllRefunds(),
  };
}

export async function action({ request }: Route.ActionArgs) {
  const admin = await requireAdmin(request);

  const formData = await request.formData();
  const parsed = parseFormData(formData, adminRefundActionSchema);

  if (!parsed.success) {
    return data<ActionResult>({ error: "Invalid input." }, { status: 400 });
  }

  const input = parsed.data;

  if ("refundRequestId" in input) {
    const decided = decideOpenRefundRequest(
      input.refundRequestId,
      input.intent,
      admin.id
    );

    if (!decided) {
      return data<ActionResult>(
        { error: "That refund request is no longer open." },
        { status: 409 }
      );
    }

    const emailInput = {
      learnerName: decided.learnerName,
      learnerEmail: decided.learnerEmail,
      courseTitle: decided.courseTitle,
      amount: decided.amountPaid,
    };
    logEmail(
      input.intent === "approve"
        ? buildRefundApprovedEmail(emailInput)
        : buildRefundRequestDeclinedEmail(emailInput)
    );

    return data<ActionResult>({
      success:
        input.intent === "approve"
          ? "Refund request approved."
          : "Refund request declined.",
    });
  }

  if (!recordRefundEvent(input.refundId, input.intent)) {
    return data<ActionResult>(
      { error: "That refund cannot make this change." },
      { status: 409 }
    );
  }

  return data<ActionResult>({ success: "Refund updated." });
}

function useActionToast() {
  const fetcher = useFetcher<ActionResult>();

  useEffect(() => {
    if (fetcher.state !== "idle" || !fetcher.data) return;
    if ("success" in fetcher.data) toast.success(fetcher.data.success);
    else toast.error(fetcher.data.error);
  }, [fetcher.state, fetcher.data]);

  return fetcher;
}

function OpenRefundRequestRow({
  request,
}: {
  request: Route.ComponentProps["loaderData"]["openRefundRequests"][number];
}) {
  const fetcher = useActionToast();
  const isSubmitting = fetcher.state !== "idle";

  return (
    <div className="rounded-md border p-3">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="font-medium">{request.courseTitle}</p>
          <p className="text-sm text-muted-foreground">
            {request.learnerName} · {formatPrice(request.amountPaid)} ·
            requested {new Date(request.requestedAt).toLocaleDateString()}
          </p>
        </div>
        <fetcher.Form method="post" className="flex shrink-0 gap-2">
          <input type="hidden" name="refundRequestId" value={request.id} />
          <Button
            type="submit"
            name="intent"
            value="approve"
            size="sm"
            disabled={isSubmitting}
          >
            Approve
          </Button>
          <Button
            type="submit"
            name="intent"
            value="decline"
            size="sm"
            variant="outline"
            disabled={isSubmitting}
          >
            Decline
          </Button>
        </fetcher.Form>
      </div>
      <p className="mt-2 text-sm">{request.reason}</p>
    </div>
  );
}

const refundStatusLabel: Record<RefundStatus, string> = {
  [RefundStatus.Pending]: "Pending",
  [RefundStatus.Issued]: "Issued",
  [RefundStatus.Failed]: "Failed",
};

function RefundRow({
  refund,
}: {
  refund: Route.ComponentProps["loaderData"]["refunds"][number];
}) {
  const fetcher = useActionToast();
  const isSubmitting = fetcher.state !== "idle";

  return (
    <div className="flex items-center justify-between gap-3 rounded-md border p-3">
      <div>
        <p className="font-medium">{refund.courseTitle}</p>
        <p className="text-sm text-muted-foreground">
          {refund.learnerName} · {formatPrice(refund.amount)} ·{" "}
          {refundStatusLabel[refund.status]} since{" "}
          {new Date(refund.statusChangedAt).toLocaleDateString()}
        </p>
      </div>
      <fetcher.Form method="post" className="flex shrink-0 gap-2">
        <input type="hidden" name="refundId" value={refund.id} />
        {refund.status === RefundStatus.Pending && (
          <>
            <Button
              type="submit"
              name="intent"
              value="issued"
              size="sm"
              disabled={isSubmitting}
            >
              Mark issued
            </Button>
            <Button
              type="submit"
              name="intent"
              value="failed"
              size="sm"
              variant="outline"
              disabled={isSubmitting}
            >
              Mark failed
            </Button>
          </>
        )}
        {refund.status === RefundStatus.Failed && (
          <Button
            type="submit"
            name="intent"
            value="retry"
            size="sm"
            disabled={isSubmitting}
          >
            Retry
          </Button>
        )}
      </fetcher.Form>
    </div>
  );
}

export default function AdminRefunds({ loaderData }: Route.ComponentProps) {
  const { openRefundRequests, refunds } = loaderData;

  return (
    <div className="mx-auto max-w-4xl p-6 lg:p-8">
      <nav className="mb-6 text-sm text-muted-foreground">
        <Link to="/" className="hover:text-foreground">
          Home
        </Link>
        <span className="mx-2">/</span>
        <span className="text-foreground">Refunds</span>
      </nav>

      <div className="mb-8">
        <h1 className="text-3xl font-bold">Refunds</h1>
        <p className="mt-1 text-muted-foreground">
          Approve or decline refund requests, and track the refunds they create
        </p>
      </div>

      <Card className="mb-8">
        <CardHeader>
          <h2 className="text-lg font-semibold">Open refund requests</h2>
        </CardHeader>
        <CardContent className="space-y-4">
          {openRefundRequests.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              No refund requests are waiting.
            </p>
          ) : (
            openRefundRequests.map((request) => (
              <OpenRefundRequestRow key={request.id} request={request} />
            ))
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <h2 className="text-lg font-semibold">Refunds</h2>
        </CardHeader>
        <CardContent className="space-y-4">
          {refunds.length === 0 ? (
            <p className="text-sm text-muted-foreground">No refunds yet.</p>
          ) : (
            refunds.map((refund) => (
              <RefundRow key={refund.id} refund={refund} />
            ))
          )}
        </CardContent>
      </Card>
    </div>
  );
}

export function ErrorBoundary({ error }: Route.ErrorBoundaryProps) {
  let title = "Something went wrong";
  let message = "An unexpected error occurred while loading refunds.";

  if (isRouteErrorResponse(error)) {
    if (error.status === 401) {
      title = "Sign in required";
      message =
        typeof error.data === "string"
          ? error.data
          : "Please select a user from the DevUI panel.";
    } else if (error.status === 403) {
      title = "Access denied";
      message =
        typeof error.data === "string"
          ? error.data
          : "Only admins can review refunds.";
    } else {
      title = `Error ${error.status}`;
      message = typeof error.data === "string" ? error.data : error.statusText;
    }
  }

  return (
    <div className="flex min-h-[50vh] items-center justify-center p-6">
      <div className="text-center">
        <AlertTriangle className="mx-auto mb-4 size-12 text-muted-foreground" />
        <h1 className="mb-2 text-2xl font-bold">{title}</h1>
        <p className="mb-6 text-muted-foreground">{message}</p>
        <Link to="/">
          <Button>Go Home</Button>
        </Link>
      </div>
    </div>
  );
}
