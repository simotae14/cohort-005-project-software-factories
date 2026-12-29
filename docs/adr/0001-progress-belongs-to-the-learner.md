# Progress belongs to the Learner, not the Enrollment

When an Enrollment ends (an Approved Refund Request, a voided Seat), we keep the Learner's lesson progress, quiz attempts and watch history rather than deleting them. Refund Eligibility counts everything the Learner has ever done in a course, across every Purchase and Claimed Seat, so that history is the evidence for the decision and the thing that stops buy → watch → refund → buy again cycles. It also means a returning Learner picks up where they left off, whether they come back through a new Individual Purchase or a Seat.

## Considered Options

- **Delete progress when the Enrollment ends.** Feels tidier, but it is irreversible, destroys the evidence a Platform Admin decided on, and resets Refund Eligibility to zero so a Learner could refund the same course repeatedly.
- **Scope progress to each Purchase.** Same loophole, and a Learner moving from an Individual Purchase to a Seat would lose their place.

## Consequences

Never cascade-delete progress or watch events from an Enrollment, Purchase or Refund Request. Not having an Enrollment is what hides the progress, so nothing else needs to be done to hide it.
