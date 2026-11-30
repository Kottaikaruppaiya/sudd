-- PostGIS Spatial Extensions & GIST Indexes for ORVEXA Architect VPS Deployment
CREATE EXTENSION IF NOT EXISTS postgis;
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- Add spatial geometry column in local millimetre Cartesian SRID 0 for plots
ALTER TABLE "Plot"
  ADD COLUMN IF NOT EXISTS geom geometry(Polygon, 0);

CREATE INDEX IF NOT EXISTS idx_plot_geom_gist
  ON "Plot" USING GIST (geom);
