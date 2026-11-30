# ORVEXA Architect — Database & Geometry Design

## 1. Relational Schema (`apps/api/prisma/schema.prisma`)
Covers 32 normalized models across Auth/RBAC (`User`, `Role`, `Permission`, `Session`, `AuditLog`), Projects (`Project`, `ProjectAssignment`, `ProjectRevision`), Plot/Site (`Plot`, `PlotBoundarySide`, `RoadInfo`, `NeighborInfo`), Requirements/Vastu (`BuildingRequirements`, `FloorConfig`, `RoomRequirement`, `VastuProfile`), Regulatory (`Jurisdiction`, `RegulatoryRule`, `RegulatoryRuleVersion`), Design/CAD (`DesignAlternative`, `Drawing`, `DrawingLayer`, `DrawingObject`, `DrawingVersion`, `ElevationView`, `SectionView`), Exports & Telemetry (`ValidationResult`, `SiteAnalysisResult`, `GeneratedFile`, `BackgroundJob`, `SystemMetric`, `SystemConfig`).

## 2. PostGIS Spatial Migration (`apps/api/prisma/migrations/0001_init_postgis/migration.sql`)
Adds `postgis` extension and spatial `geometry(Polygon, 0)` columns for plots (`geom_mm`), buildable envelopes, and room footprints using canonical millimetre coordinates.

## 3. Runtime Storage Mode
- **AI Studio Preview Sandbox**: Uses atomic server-side JSON store (`./storage/runtime/orvexa-db.json`) because PostgreSQL/PostGIS binaries are not installed inside the preview container.
- **VPS Production**: Run `docker-compose.yml` (`postgis/postgis:16-3.4-alpine` + `redis:7-alpine`) and apply Prisma/PostGIS migrations.

## 4. Geometry Engine Canonical Rules
- Internal unit: **millimetres (`mm`)**, origin bottom-left `(0, 0)`, counter-clockwise rings.
- Display unit conversions (`ft`, `in`, `m`, `cm`, `mm`) happen solely at input/render boundaries.
- Setbacks offset each plot edge inward along its inward normal based on road-facing vs side/rear classification.
