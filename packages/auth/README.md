# @appelent/auth

Shared Clerk↔Convex authentication glue for Appelent apps: prebuilt sign-in /
sign-up / forgot-password / profile UI (Base UI primitives, themeable), a
config provider for per-app branding, light/dark theme helpers, and a dev-only
test-login button that is structurally impossible to ship to production.

This README is the source of truth for consuming the package — it is
tool-agnostic (readable by Claude, Codex, and humans), unlike any Claude-only
skill.

## Install

Private GitHub Packages scope. The consuming app needs `.npmrc` mapping the
scope to the registry (token in user-level `~/.npmrc`, never committed — see
`PUBLISHING.md`):

```
@appelent:registry=https://npm.pkg.github.com
```

```bash
pnpm add @appelent/auth
```

**Peer dependencies** (the app provides these): `react` ^19, `react-dom` ^19,
`@clerk/clerk-react` ^5.61. The app owns the `<ClerkProvider>` and the
Clerk↔Convex JWT bridge; this package supplies the UI and helpers on top.

## Consume

Wrap the app once with `AuthConfigProvider` (per-app branding + social
providers) and inject the theme-init script to avoid a flash of the wrong
theme — `workouts` does this in `src/routes/__root.tsx`:

```tsx
import {
	AuthConfigProvider,
	DEFAULT_AUTH_CONFIG,
	THEME_INIT_SCRIPT,
} from "@appelent/auth";

// in <head>: <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />

<AuthConfigProvider value={DEFAULT_AUTH_CONFIG}>
	<App />
</AuthConfigProvider>;
```

Then drop the forms into routes (each Clerk-backed, `ssr: false`):

```tsx
import { AuthCard, SignInForm } from "@appelent/auth";

<AuthCard title="Sign in" subtitle="Welcome back.">
	<SignInForm onSuccess={() => navigate({ to: "/dashboard" })} />
</AuthCard>;
```

Optional design tokens for the auth UI are a separate export:

```ts
import "@appelent/auth/tokens.css";
```

`workouts` is the reference implementation: `AuthCard`/`SignInForm`/`SignUpForm`/
`ForgotPasswordForm` in `src/routes/{sign-in,sign-up,forgot-password}.tsx`,
`HeaderUser` in the sidebar, `ProfilePanel` at `/account`.

## Protected routes (Convex-backed)

This package doesn't own routing — each app wires its own route guard for
Convex-backed layouts. Gate the redirect on Clerk's `isSignedIn`
(`@clerk/clerk-react`'s `useAuth()`), **not** on Convex's
`useConvexAuth().isAuthenticated`. Right after a fresh sign-in, Convex's
Clerk-token handshake can lag or even hang; if the guard redirects to
`/sign-in` whenever Convex hasn't confirmed auth yet, it disagrees with the
sign-in page (which navigates away as soon as Clerk reports signed-in), and
the two routes ping-pong forever. Treat "Clerk says signed in, Convex hasn't
confirmed yet" as a loading state, not a reason to redirect:

```tsx
const { isLoaded, isSignedIn } = useAuth(); // @clerk/clerk-react
const { isAuthenticated } = useConvexAuth(); // convex/react

useEffect(() => {
  if (isLoaded && !isSignedIn) navigate({ to: "/sign-in" });
}, [isLoaded, isSignedIn, navigate]);

if (!isLoaded || (isSignedIn && !isAuthenticated)) return <Loading />;
if (!isSignedIn) return null;
```

`gather`'s `src/routes/_app.tsx` is the reference implementation.

## Dev test login

`TestLoginButton` (rendered by `SignInForm`) shows a "▶ Dev: log in as test
user" button **only** when `shouldShowTestLogin(env)` is true — i.e. the Clerk
key is a *test* key (`pk_test_…`, never `pk_live_…`) **and** both
`VITE_TEST_USER_EMAIL` / `VITE_TEST_USER_PASSWORD` are set. Both conditions must
hold, so the button can never appear in production. Use it to authenticate when
verifying auth-gated pages locally or on a non-prod preview.

## Public API

- **Providers / config**: `AuthConfigProvider`, `DEFAULT_AUTH_CONFIG`,
  `useAuthConfig`; type `AuthConfig`.
- **Forms & cards**: `AuthCard`, `SignInForm`, `SignUpForm`,
  `ForgotPasswordForm`, `ProfilePanel`, `AppearanceSettings`.
- **Primitives**: `AuthButton`, `AuthField`, `AuthError`; types
  `SlotClassNames`, `SocialProvider`; helper `clerkErrorMessage`.
- **Header / nav**: `HeaderUser`.
- **Theme**: `ThemeSync`, `applyThemeMode`, `getInitialMode`, `reconcileTheme`,
  `setThemeMode`, `THEME_INIT_SCRIPT`; type `ThemeMode`.
- **Dev login**: `TestLoginButton`, `shouldShowTestLogin`.
- **Styles**: `@appelent/auth/tokens.css`.

## Native/headless auth

Native consumers import `@appelent/auth/native`. The entrypoint has no Clerk,
Expo, DOM, or navigation dependency. It provides translated error normalization,
`resolveNativeAuthPhase`, and adapters for both Clerk generations:

- `createCore3PasswordSignInAdapter` adapts `@clerk/expo`'s `{ error }` result
  and required `finalize()` call.
- `createCore2PasswordSignInAdapter` adapts `@clerk/clerk-react`'s throwing
  `create()` and `setActive()` flow.

Pass the app's own error dictionary to `readClerkError`, `pickClerkError`, or
`readThrownClerkError`; provider messages are never shown directly. Navigation,
user provisioning, sign-out cleanup, and Clerk's official native token cache
remain app-owned.
## Develop & publish

```bash
pnpm --filter @appelent/auth build       # tsup → dist/
pnpm --filter @appelent/auth test        # vitest
pnpm --filter @appelent/auth typecheck
pnpm --filter @appelent/auth lint         # biome
```

Publish per the repo's `PUBLISHING.md` (`build`, then
`pnpm --filter @appelent/auth publish --no-git-checks`; needs `NODE_AUTH_TOKEN`).
