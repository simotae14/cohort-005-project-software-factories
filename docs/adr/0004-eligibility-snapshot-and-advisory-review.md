# Record eligibility figures when the request is raised, and treat breaches at review as advisory

When a Refund Request is raised, we store the Learner's figures at that moment (lessons completed, hours watched, days since purchase) on the request. Platform Admins see them next to the live figures. Refund Eligibility is a hard gate only when the request is raised. The Learner keeps access while the request is Open, so their live figures can go past a limit afterwards. That is shown as a warning, and the Platform Admin may still approve.

## Considered Options

- **Compute the figures live only.** Rejected: once the Learner keeps watching, you can no longer tell what the request was judged on, and that history can't be rebuilt later.
- **Block approval when the live figures break a rule.** Rejected: it punishes a Learner who raised a valid request and kept studying while waiting for a decision.

## Consequences

The stored figures copy data that exists elsewhere on purpose. Don't "normalise" them away. Requests raised before the figures were recorded show them as "not recorded".
