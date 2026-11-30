import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, CheckCircle2, ShieldAlert } from 'lucide-react';
import { boundingBox, sqMmToSqFt } from '@orvexa/geometry-engine';
import type {
  ElevationViewData,
  PlotData,
  SectionViewData,
  ValidationResultData,
} from '@orvexa/shared-types';
import { api } from '../../lib/api';
import { Button, Card } from '../../components/ui/primitives';

export function ValidationElevationsStep({
  projectId,
  plot,
  latestValidation,
  onContinueToExport,
}: {
  projectId: string;
  plot: PlotData | null;
  latestValidation: ValidationResultData | null;
  onContinueToExport?: () => void;
}) {
  const queryClient = useQueryClient();
  const [sectionAxis, setSectionAxis] = useState<'X' | 'Y'>('X');

  const validateMutation = useMutation({
    mutationFn: () =>
      api.post<{ validation: ValidationResultData }>(`/projects/${projectId}/validation/run`),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['project', projectId] });
      void queryClient.invalidateQueries({ queryKey: ['project-validation', projectId] });
    },
  });

  const elevationsQuery = useQuery({
    queryKey: ['project-elevations', projectId],
    queryFn: () => api.get<ElevationViewData[]>(`/projects/${projectId}/elevations`),
  });

  const sectionQuery = useQuery({
    queryKey: ['project-section', projectId, sectionAxis],
    queryFn: () => api.get<SectionViewData>(`/projects/${projectId}/sections?axis=${sectionAxis}`),
  });

  const validation = validateMutation.data?.validation ?? latestValidation;

  const plotBox = plot ? boundingBox(plot.verticesMm) : { minX: 0, minY: 0, widthMm: 10000, heightMm: 15000, maxX: 10000, maxY: 15000 };
  const pad = 1500;

  return (
    <div className="space-y-6">
      <Card className="p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-sm font-semibold text-slate-900">
            Step 11 · Deterministic Validation, Elevations & Cross-Sections
          </h2>
          <p className="text-xs text-slate-500 mt-1">
            Evaluates setback compliance, ground coverage, FSI, wall connectivity, and renders model-derived 2D orthographic elevations and cross-sections.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button onClick={() => validateMutation.mutate()} disabled={validateMutation.isPending || !plot}>
            {validateMutation.isPending ? 'Running Checks...' : 'Run Full Validation'}
          </Button>
          {onContinueToExport && (
            <Button variant="outline" onClick={onContinueToExport}>
              Proceed to Exports
            </Button>
          )}
        </div>
      </Card>

      {validation && (
        <div className="space-y-5">
          {/* Disclaimer Banner */}
          <Card
            className={`p-4 text-xs flex items-start gap-2.5 ${
              validation.overallStatus === 'PASS'
                ? 'border-emerald-200 bg-emerald-50 text-emerald-950'
                : 'border-amber-200 bg-amber-50 text-amber-950'
            }`}
          >
            {validation.overallStatus === 'PASS' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" aria-hidden="true" />
            ) : (
              <ShieldAlert className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" aria-hidden="true" />
            )}
            <div className="space-y-1">
              <div className="font-semibold">
                Validation Status: {validation.overallStatus.replace(/_/g, ' ')}
              </div>
              <div>{validation.certificationDisclaimer}</div>
              {validation.missingRulesNotice && <div>{validation.missingRulesNotice}</div>}
            </div>
          </Card>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            {/* Visual Setback & Footprint Overlay */}
            <Card className="lg:col-span-5 p-4 space-y-3">
              <div className="text-xs font-semibold text-slate-900">
                Setback Envelope & Building Footprint Diagram
              </div>
              {plot && (
                <svg
                  viewBox={`${plotBox.minX - pad} ${-(plotBox.maxY + pad)} ${plotBox.widthMm + pad * 2} ${plotBox.heightMm + pad * 2}`}
                  className="w-full h-64 bg-slate-950 rounded border border-slate-800"
                >
                  <polygon
                    points={plot.verticesMm.map((p) => `${p.x},${-p.y}`).join(' ')}
                    fill="rgba(56, 189, 248, 0.08)"
                    stroke="#38bdf8"
                    strokeWidth={100}
                  />
                  {validation.buildableEnvelopeMm.length >= 3 && (
                    <polygon
                      points={validation.buildableEnvelopeMm.map((p) => `${p.x},${-p.y}`).join(' ')}
                      fill="rgba(16, 185, 129, 0.12)"
                      stroke="#10b981"
                      strokeWidth={90}
                      strokeDasharray="240 160"
                    />
                  )}
                  {validation.buildingFootprintMm.length >= 3 && (
                    <polygon
                      points={validation.buildingFootprintMm.map((p) => `${p.x},${-p.y}`).join(' ')}
                      fill="rgba(245, 158, 11, 0.2)"
                      stroke="#f59e0b"
                      strokeWidth={90}
                    />
                  )}
                </svg>
              )}
              <div className="grid grid-cols-2 gap-2 text-xs">
                <div className="p-2 bg-slate-50 rounded border border-slate-200">
                  <div className="text-slate-500">Ground Coverage</div>
                  <div className="font-mono font-semibold tabular-nums">
                    {validation.groundCoveragePercent}%
                  </div>
                </div>
                <div className="p-2 bg-slate-50 rounded border border-slate-200">
                  <div className="text-slate-500">Achieved FSI</div>
                  <div className="font-mono font-semibold tabular-nums">{validation.achievedFsi}</div>
                </div>
                <div className="p-2 bg-slate-50 rounded border border-slate-200">
                  <div className="text-slate-500">Total Built-up</div>
                  <div className="font-mono font-semibold tabular-nums">
                    {sqMmToSqFt(validation.totalBuiltUpAreaMm2).toLocaleString()} sq.ft
                  </div>
                </div>
                <div className="p-2 bg-slate-50 rounded border border-slate-200">
                  <div className="text-slate-500">Setbacks F/R/L/R (mm)</div>
                  <div className="font-mono tabular-nums">
                    {validation.setbacksEvaluated.frontMm}/{validation.setbacksEvaluated.rearMm}/
                    {validation.setbacksEvaluated.leftMm}/{validation.setbacksEvaluated.rightMm}
                  </div>
                </div>
              </div>
            </Card>

            {/* Issues & Rule Snapshots */}
            <Card className="lg:col-span-7 p-4 space-y-4">
              <div className="text-xs font-semibold text-slate-900">
                Compliance Findings & Geometry Checks ({validation.issues.length})
              </div>
              {validation.issues.length === 0 ? (
                <div className="text-xs text-emerald-700 p-3 bg-emerald-50 rounded border border-emerald-200">
                  No setback, FSI, coverage, wall connectivity, or room overlap defects detected.
                </div>
              ) : (
                <div className="space-y-2 max-h-60 overflow-y-auto">
                  {validation.issues.map((iss) => (
                    <div
                      key={iss.id}
                      className={`p-3 rounded border text-xs ${
                        iss.severity === 'ERROR'
                          ? 'border-red-200 bg-red-50 text-red-900'
                          : 'border-amber-200 bg-amber-50 text-amber-900'
                      }`}
                    >
                      <div className="font-semibold flex items-center gap-1.5">
                        <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                        <span>
                          [{iss.severity}] {iss.code}: {iss.message}
                        </span>
                      </div>
                      <div className="mt-1 opacity-90">{iss.details}</div>
                    </div>
                  ))}
                </div>
              )}

              <div className="pt-2 border-t border-slate-200">
                <div className="text-xs font-semibold text-slate-900 mb-2">
                  Applied Rule Version Snapshots
                </div>
                {validation.ruleSnapshotsUsed.length === 0 ? (
                  <div className="text-xs text-slate-500">
                    No verified rules matched this project authority yet. Verify Tamil Nadu rules under Regulatory Rules.
                  </div>
                ) : (
                  <div className="space-y-1 text-xs font-mono">
                    {validation.ruleSnapshotsUsed.map((r) => (
                      <div key={r.ruleId} className="flex justify-between text-slate-700">
                        <span>
                          {r.code} (v{r.versionNumber}) · {r.category}
                        </span>
                        <span>
                          {r.valueMmOrRatio} · {r.verificationStatus}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </Card>
          </div>
        </div>
      )}

      {/* Model-Derived Elevations & Cross-Section */}
      <Card className="p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">
              Model-Derived Orthographic Elevations & Cross-Section
            </h3>
            <p className="text-xs text-slate-500">
              Projected deterministically from multi-floor CAD wall, door, and window geometry.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Button
              size="sm"
              variant={sectionAxis === 'X' ? 'primary' : 'outline'}
              onClick={() => setSectionAxis('X')}
            >
              Section A–A (X)
            </Button>
            <Button
              size="sm"
              variant={sectionAxis === 'Y' ? 'primary' : 'outline'}
              onClick={() => setSectionAxis('Y')}
            >
              Section B–B (Y)
            </Button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {(elevationsQuery.data ?? []).map((ev) => (
            <div key={ev.view} className="border border-slate-200 rounded p-3 space-y-2">
              <div className="flex justify-between text-xs font-semibold text-slate-800">
                <span>{ev.view} ELEVATION</span>
                <span className="font-mono text-slate-500">
                  W {Math.round(ev.totalWidthMm)} mm × H {Math.round(ev.totalHeightMm)} mm
                </span>
              </div>
              <svg
                viewBox={`-600 -${ev.totalHeightMm + 1200} ${Math.max(4000, ev.totalWidthMm + 1200)} ${Math.max(4000, ev.totalHeightMm + 1800)}`}
                className="w-full h-52 bg-slate-950 rounded"
              >
                {/* Ground Line */}
                <line
                  x1={-500}
                  y1={0}
                  x2={ev.totalWidthMm + 500}
                  y2={0}
                  stroke="#94a3b8"
                  strokeWidth={60}
                />
                {/* Plinth (+450 mm) */}
                {ev.levels.length > 0 && ev.levels[0].baseElevationMm > 0 && (
                  <rect
                    x={0}
                    y={-ev.levels[0].baseElevationMm}
                    width={ev.totalWidthMm}
                    height={ev.levels[0].baseElevationMm}
                    fill="rgba(100, 116, 139, 0.35)"
                    stroke="#94a3b8"
                    strokeWidth={45}
                  />
                )}
                {ev.levels.map((lv) => {
                  const h = lv.topElevationMm - lv.baseElevationMm;
                  return (
                    <g key={lv.floorLevel}>
                      <rect
                        x={0}
                        y={-lv.topElevationMm}
                        width={ev.totalWidthMm}
                        height={h}
                        fill="rgba(226, 232, 240, 0.06)"
                        stroke="#e2e8f0"
                        strokeWidth={55}
                      />
                      <rect
                        x={0}
                        y={-lv.topElevationMm}
                        width={ev.totalWidthMm}
                        height={150}
                        fill="rgba(148, 163, 184, 0.25)"
                      />
                      {lv.openings.map((op, idx) => (
                        <rect
                          key={idx}
                          x={op.x}
                          y={-(lv.baseElevationMm + op.sillOffsetMm + op.heightMm)}
                          width={op.width}
                          height={op.heightMm}
                          fill={op.kind === 'WINDOW' ? 'rgba(56, 189, 248, 0.3)' : 'rgba(245, 158, 11, 0.35)'}
                          stroke={op.kind === 'WINDOW' ? '#38bdf8' : '#f59e0b'}
                          strokeWidth={40}
                        />
                      ))}
                      <text
                        x={200}
                        y={-(lv.baseElevationMm + h / 2)}
                        fill="#94a3b8"
                        fontSize={360}
                        fontFamily="monospace"
                      >
                        {lv.label}
                      </text>
                    </g>
                  );
                })}
                {/* Parapet */}
                <rect
                  x={0}
                  y={-ev.totalHeightMm}
                  width={ev.totalWidthMm}
                  height={ev.parapetHeightMm}
                  fill="rgba(148, 163, 184, 0.15)"
                  stroke="#94a3b8"
                  strokeWidth={45}
                />
              </svg>
            </div>
          ))}
        </div>

        {sectionQuery.data && (
          <div className="border border-slate-200 rounded p-3 space-y-2">
            <div className="flex justify-between text-xs font-semibold text-slate-800">
              <span>{sectionQuery.data.label}</span>
              <span className="font-mono text-slate-500">
                Cut @ {Math.round(sectionQuery.data.cutCoordinateMm)} mm · Roof Slab{' '}
                {Math.round(sectionQuery.data.roofSlabTopMm)} mm
              </span>
            </div>
            <svg
              viewBox={`-600 -${sectionQuery.data.parapetTopMm + 800} ${Math.max(4000, sectionQuery.data.totalWidthMm + 1200)} ${Math.max(4000, sectionQuery.data.parapetTopMm + 1400)}`}
              className="w-full h-48 bg-slate-950 rounded"
            >
              <line
                x1={-500}
                y1={0}
                x2={sectionQuery.data.totalWidthMm + 500}
                y2={0}
                stroke="#10b981"
                strokeWidth={70}
              />
              {sectionQuery.data.floors.map((fl) => (
                <g key={fl.floorLevel}>
                  <rect
                    x={0}
                    y={-(fl.floorTopMm)}
                    width={sectionQuery.data!.totalWidthMm}
                    height={150}
                    fill="#64748b"
                  />
                  {fl.cutWalls.map((cw, idx) => (
                    <rect
                      key={idx}
                      x={cw.positionMm - cw.thicknessMm / 2}
                      y={-(fl.floorTopMm + fl.clearHeightMm)}
                      width={cw.thicknessMm}
                      height={fl.clearHeightMm}
                      fill="#f8fafc"
                    />
                  ))}
                  <text
                    x={250}
                    y={-(fl.floorTopMm + fl.clearHeightMm / 2)}
                    fill="#94a3b8"
                    fontSize={360}
                    fontFamily="monospace"
                  >
                    {fl.label} ({fl.clearHeightMm} mm clear)
                  </text>
                </g>
              ))}
              <rect
                x={0}
                y={-sectionQuery.data.roofSlabTopMm}
                width={sectionQuery.data.totalWidthMm}
                height={150}
                fill="#94a3b8"
              />
            </svg>
          </div>
        )}
      </Card>
    </div>
  );
}
