# Proposed Workouts environment manifest

Workouts has no checked-in `env.manifest.ts` in the source snapshot. This
fixture is the declarative shape planned for step 04, kept separate from the
legacy fixture so doctor/adoption tests cannot mistake a proposal for current
application state. It contains names, consumers, environments, and placement
metadata only; it contains no values or provider output.
