# Frontend UI Redesign & Micro-Interaction Gap Analysis

## 1. Purpose
This document audits the frontend after the initial design-system & micro-interaction rollout, identifies remaining visual inconsistencies and missing micro-interaction integrations across secondary pages, admin pages, modals, and form primitives, and defines the exact remediation plan.

---

## 2. Target Specification Checklist
Every page and shared component must conform to:
- **Unified Surfaces**: `.surface-panel` / `.table-shell` with consistent `rounded-2xl` geometry and dark/light mode tokens.
- **Unified Page Headers**: `PageHeader` component across all authenticated pages.
- **Unified Buttons & Forms**: `Button`, `MagneticButton`, `ProgressButton`, `HoldToConfirmButton`, `.form-input`, `Input`, `Textarea`, `ModernSelect`.
- **Unified Data Tables & Loading**: `SkeletonHandoff` + `SkeletonCardGrid` / `SkeletonTableRows` instead of raw `"Loading..."` text or unstyled spinners.
- **10 Required Micro-Interactions**:
  1. `ToggleSquash` (squash-and-stretch switches)
  2. `HoldToConfirmButton` (press-and-hold destructive confirmations)
  3. `MagneticButton` (cursor-attracted primary CTAs)
  4. `TapPillGlide` (gliding active pill tab/mode switchers)
  5. `SkeletonHandoff` (blur/fade handoff from skeleton to content)
  6. `ProgressButton` (submit/export button morphing to progress/loading state)
  7. `OriginAwareMenu` (trigger-origin-anchored dropdown menus)
  8. `SearchExpand` (collapsible expanding search bar)
  9. `VelocityTilt` (3D pointer-velocity perspective cards)
  10. `LiquidHeart` (liquid-fill favorite/pin toggle)

---

## 3. Identified Gaps

| Area | File | Current Gap | Target Fix |
| :--- | :--- | :--- | :--- |
| **Admin: System Activity** | `src/pages/admin/SystemActivity.tsx` | Uses ad-hoc header `div` and raw `<button>` for PDF export; plain `<input>` for search; raw loading text/spinner; no `PageHeader`, `SearchExpand`, `ProgressButton`, or `SkeletonHandoff`. | Replace header with `PageHeader` + `ProgressButton` for PDF export; integrate `SearchExpand` for log search; wrap log list/table with `SkeletonHandoff` + `SkeletonTableRows`; unify card surfaces to `surface-panel`. |
| **Admin: Analytics** | `src/pages/admin/Analytics.tsx` | Uses ad-hoc header `div`, raw `<button>` for refresh/CSV export, plain `Loading...` text, and static stat cards. | Replace header with `PageHeader`, `Button` (refresh), and `ProgressButton` (CSV export); wrap KPI cards with `VelocityTilt` + `LiquidHeart`; replace loading text with `SkeletonCardGrid` via `SkeletonHandoff`. |
| **Woreda Submissions** | `src/pages/WoredaSubmissions.tsx` | Uses ad-hoc header `div`, raw loading states, and standard submit buttons without `ProgressButton`. | Upgrade header to `PageHeader` with `MagneticButton` CTA; wrap KPI/status summary cards in `VelocityTilt`; wrap submission groups with `SkeletonHandoff`. |
| **Registered Detail** | `src/pages/RegisteredDetail.tsx` | Uses ad-hoc header/card styling, raw spinner loading state, and standard PDF/delete buttons. | Upgrade loading state to `SkeletonCardGrid` + `SkeletonHandoff`; upgrade PDF download to `ProgressButton`; add `LiquidHeart` bookmark toggle in the header actions; unify cards to `surface-panel`. |
| **Registered Table (Desktop)** | `src/pages/Registered.tsx` | Mobile list uses `SkeletonHandoff`, but desktop table still shows raw loading or un-wrapped rows; row actions lack `LiquidHeart` favorite/pinning. | Wrap desktop table body/container with `SkeletonHandoff` + `SkeletonTableRows` and add `LiquidHeart` bookmark column/action on rows. |
| **Zone Audit** | `src/pages/ZoneAudit.tsx` | Reject confirmation modal/action uses standard button instead of `HoldToConfirmButton`. | Use `HoldToConfirmButton` for destructive reject confirmation and `SkeletonHandoff` for queue loading. |
| **Reset Password** | `src/pages/ResetPassword.tsx` | Uses hard-coded `bg-gray-900` / `from-indigo-900` / `bg-card/10` inconsistent with `Auth.tsx` and `AppBackground`. | Align with `Auth.tsx` using `AppBackground`, `surface-panel`, `VelocityTilt`, and `ProgressButton`. |
| **NotFound (404)** | `src/pages/NotFound.tsx` | Plain `bg-muted` page with bare `<a>` link. | Upgrade to `AppBackground`, `surface-panel` + `VelocityTilt`, and `MagneticButton` return-home CTA. |
| **Form Select & ModernSelect** | `src/components/form/FormSelect.tsx`, `src/components/ModernSelect.tsx` | `FormSelect` uses `rounded-lg` while `form-input` uses `rounded-xl`. `ModernSelect` trigger uses `rounded-xl` but can align border/focus ring tokens. | Standardize `FormSelect` and `ModernSelect` to `.form-input` / `rounded-xl` border and focus-ring tokens. |
| **User Management Search** | `src/pages/admin/UserManagement.tsx` | Uses a static search input instead of `SearchExpand`, and user active toggle is a plain button. | Integrate `SearchExpand` in the user filter bar and `ToggleSquash` for user active status where applicable. |

---

## 4. Remediation Order
1. **Secondary & Admin Pages**: `SystemActivity.tsx`, `Analytics.tsx`, `WoredaSubmissions.tsx`, `RegisteredDetail.tsx`, `ResetPassword.tsx`, `NotFound.tsx`.
2. **Table, Audit & Form Primitives**: `Registered.tsx` (desktop `SkeletonHandoff` + `LiquidHeart`), `ZoneAudit.tsx` (`HoldToConfirmButton` on reject), `UserManagement.tsx` (`SearchExpand`), `FormSelect.tsx` (`.form-input` alignment).
3. **Final Verification**: `npx tsc --noEmit` and `npm run build`.
