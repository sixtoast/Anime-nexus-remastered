# GSAP installation checkpoint — 2026-12-16

## Status

Implementation committed to the `chore/gsap-installation` branch. This is an installation and registration foundation only; no page animations have been added or changed.

## Repository baseline

- Framework: Next.js 16.5.1 / React 19.2.4
- Runtime: Node.js 22
- Baseline branch: `main`
- Baseline commit: `3d8fe2e5fb5b91610ec61794c7ff8cc480512b06`
- Baseline had no `package-lock.json` or `pnpm-lock.yaml`.

## Dependencies added

- `gsap@^3.15.1`
- `@gsap/react@^2.1.2`

The stable GSAP 3 line is used rather than the 4.0 beta. GSAP 3.13+ includes all plugins in the normal npm package, so no private registry, paid add-on, or separate plugin package is needed.

## Files changed

- `package.json`: added the two runtime dependencies.
- `lib/gsap/index.ts`: added a client-only central registry; imports, registers and exports the supplied GSAP plugins/eases and `useGSAP`.

## Plugin registry

Includes Draggable, DrawSVGPlugin, EaselPlugin, Flip, GSDevTools, InertiaPlugin, MotionPathHelper, MotionPathPlugin, MorphSVGPlugin, Observer, Physics2DPlugin, PhysicsPropsPlugin, PixiPlugin, ScrambleTextPlugin, ScrollTrigger, ScrollSmoother, ScrollToPlugin, SplitText, TextPlugin, RoughEase, ExpoScaleEase, SlowMo, CustomEase, CustomBounce and CustomWiggle, plus `useGSAP`.

Dependency order is respected: ScrollSmoother is registered with ScrollTrigger; CustomBounce and CustomWiggle are registered with CustomEase.

## Integration constraints

- Import `@/lib/gsap` only from client components that actually need animation.
- Do not import the registry from the root layout or server components.
- Registration loads the plugin modules when this registry is imported; avoid importing it globally so unused animation code does not inflate every route.
- EaselPlugin and PixiPlugin are adapters, not installations of EaselJS or PixiJS. Those rendering libraries are not added as dependencies.
- GSDevTools and MotionPathHelper are primarily development tools; keep their use out of user-facing production interactions.
- Follow `docs/ANIME_WORLD_EXPERIENCE.md`: purposeful cinematic motion, mobile/low-power fallbacks, reduced-motion support, no forced scroll trapping, and no paid AI inference.
- GSAP does not authorise use of anime footage or artwork; existing rights/provenance and spoiler-review rules remain unchanged.

## Verification still required

The repository connector can commit source changes but does not run npm install or the project build. Therefore these checks remain pending in a real Node 22 environment:

1. `npm install`
2. `npm run typecheck`
3. `npm run build`
4. Confirm the deployment install resolves the public npm packages.
5. Add a minimal client-component smoke test before the first production animation is shipped.

No lockfile is included because the baseline repository did not contain one and a genuine npm-generated lockfile cannot be produced by editing GitHub source files alone. Generate and commit `package-lock.json` with npm in the project environment before treating dependency resolution as fully reproducible.
