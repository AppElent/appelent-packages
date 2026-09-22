# Workouts legacy fixture

This is a small sanitized snapshot of Workouts's current source shapes.
The repository currently has no checked-in `env.manifest.ts`, so this fixture
also has none. The separate `../workouts-proposed/` fixture contains a proposed
step 04 declaration; it does not claim adoption has already happened.

This fixture retains custom seed/CLI scripts, the current parent env-copy T3
action, explicit Wrangler dev/prod vars, mobile/EAS identity shape, and CI/
preview workflow structure. Identifiers and example values are invented.
No source `.env*` file or provider export was read.
