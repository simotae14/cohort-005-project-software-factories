# Access ends when a Refund Request is approved, and the Purchase ends with it

A Learner keeps their Enrollment while their Refund Request is Open, and loses it the moment a Platform Admin approves it, not when the money is confirmed as sent. Approval ends that Purchase for good: buying the course again is a new Purchase with its own 14-day window, never a reactivation of the old one.

## Considered Options

- **Revoke access when the Refund Request is raised.** Rejected: a Learner whose request is declined would have lost access for nothing.
- **Revoke access when the Refund is Issued.** Rejected: access would then depend on the money side (Pending, Issued and Failed Refunds), which is a separate concern. A Failed Refund leaves the Refund Request approved, so access must not hang on it. Whoever builds the money flow must not move this.
- **Reopen the old Purchase when a refunded Learner buys again.** Rejected: an Approved Refund Request is final, and keeping one Purchase per payment keeps the refund history clear.
