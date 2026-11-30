# ORVEXA Architect — System Architecture & Module Dependency Model

## 1. Architectural Separation
ORVEXA Architect strictly separates:
- **Frontend (`apps/web`)**: React 19 + TypeScript + Vite SPA communicating solely over `/api/v1/*` with HttpOnly session cookies. Never computes authoritative regulatory compliance or handles private API keys.
- **Backend API (`apps/api`)**: Modular Express server enforcing RBAC permissions, Zod request validation, private file streaming, job orchestration, and server-side Gemini AI synthesis.
- **Deterministic Packages (`packages/*`)**:
  - `@orvexa/shared-types`: Domain types across frontend, backend, and engines.
  - `@orvexa/shared-schemas`: Zod input validation contracts.
  - `@orvexa/geometry-engine`: Canonical **millimetre (mm)** polygon operations, shoelace area, self-intersection detection, inward setback edge offsets, and room/wall validation (`polygon-clipping`).
  - `@orvexa/regulatory-engine`: Versioned rule matching and setback/coverage/FSI/height evaluation with explicit verification-status gating (`UNVERIFIED` vs `VERIFIED`).
  - `@orvexa/drawing-core`: 13 CAD layers, grid/endpoint/midpoint/ortho snapping, split/join wall ops, `CommandHistory` undo/redo, orthographic elevation/cross-section generators, and AC1015 DXF serializer.
  - `@orvexa/design-contracts`: Zod AI layout contracts, advisory Vastu evaluator, heuristic site analysis, and deterministic envelope packing solver.

## 2. Dependency Direction
`apps/web` -> `packages/*` -> `@orvexa/shared-types`
`apps/api` -> `packages/*` -> `@orvexa/shared-types`
No frontend module imports backend code or touches `./storage/private`.
