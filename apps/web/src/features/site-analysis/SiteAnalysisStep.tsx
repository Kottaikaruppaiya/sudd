import { useMutation, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, Droplets, Sun, Wind } from 'lucide-react';
import type { SiteAnalysisResultData } from '@orvexa/shared-types';
import { api, ApiRequestError } from '../../lib/api';
import { Button, Card } from '../../components/ui/primitives';

export function SiteAnalysisStep({
  projectId,
  analysis,
  hasPlot,
  onContinue,
}: {
  projectId: string;
  analysis: SiteAnalysisResultData | null;
  hasPlot: boolean;
  onContinue?: () => void;
}) {
  const queryClient = useQueryClient();

  const runMutation = useMutation({
    mutationFn: () => api.post<SiteAnalysisResultData>(`/projects/${projectId}/site-analysis`),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['project-site-analysis', projectId] });
      void queryClient.invalidateQueries({ queryKey: ['project', projectId] });
    },
  });

  if (!hasPlot) {
    return (
      <Card className="p-6 text-sm text-amber-800 bg-amber-50 border-amber-200">
        Configure and save Step 2 (Plot Geometry) before running Site Analysis.
      </Card>
    );
  }

  return (
    <div className="space-y-5">
      <Card className="p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-sm font-semibold text-slate-900">
            Step 6 · Environmental Site Analysis (Daylight, Ventilation & Drainage)
          </h2>
          <p className="text-xs text-slate-500 mt-1">
            Evaluates plot geometry, road openness, neighbor obstruction, and slope metadata with explicit heuristic disclosures.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button onClick={() => runMutation.mutate()} disabled={runMutation.isPending}>
            {runMutation.isPending ? 'Analyzing Site...' : analysis ? 'Re-run Site Analysis' : 'Run Site Analysis'}
          </Button>
          {analysis && onContinue && (
            <Button variant="outline" onClick={onContinue}>
              Proceed to Design Generation
            </Button>
          )}
        </div>
      </Card>

      {runMutation.isError && (
        <Card className="p-4 text-xs text-red-700 bg-red-50 border-red-200">
          {runMutation.error instanceof ApiRequestError
            ? runMutation.error.message
            : 'Failed to run site analysis.'}
        </Card>
      )}

      {analysis && (
        <div className="space-y-5">
          {/* Methodology Disclosure */}
          <Card className="p-4 border-amber-200 bg-amber-50/70 text-xs text-amber-900 space-y-2">
            <div className="flex items-center gap-2 font-semibold">
              <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>Estimated Engineering Screening (Not a Certified CFD / Radiance Simulation)</span>
            </div>
            <p>{analysis.methodologyDisclaimer}</p>
            {analysis.missingInputs.length > 0 && (
              <div>
                <strong>Missing site inputs:</strong> {analysis.missingInputs.join(' · ')}
              </div>
            )}
            <div>
              <strong>Assumptions:</strong> {analysis.assumptions.join(' · ')}
            </div>
          </Card>

          {/* 3 Environmental Metrics */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <Card className="p-4 space-y-2">
              <div className="flex items-center gap-2 text-xs font-semibold text-slate-800">
                <Sun className="w-4 h-4 text-amber-600" aria-hidden="true" />
                <span>Daylight Access</span>
              </div>
              <div className="text-2xl font-semibold font-mono tabular-nums text-slate-900">
                {analysis.daylight.scorePercent}% · {analysis.daylight.status}
              </div>
              <ul className="text-xs text-slate-600 space-y-1">
                {analysis.daylight.recommendations.map((r, i) => (
                  <li key={i}>· {r}</li>
                ))}
              </ul>
            </Card>

            <Card className="p-4 space-y-2">
              <div className="flex items-center gap-2 text-xs font-semibold text-slate-800">
                <Wind className="w-4 h-4 text-sky-600" aria-hidden="true" />
                <span>Natural Ventilation</span>
              </div>
              <div className="text-2xl font-semibold font-mono tabular-nums text-slate-900">
                {analysis.ventilation.scorePercent}% · {analysis.ventilation.status}
              </div>
              <div className="text-xs text-slate-500">
                Cross-vent pairs: {analysis.ventilation.crossVentilationPairs} · Courtyard/well:{' '}
                {analysis.ventilation.courtyardOrLightWellActive ? 'Active' : 'None'}
              </div>
              <ul className="text-xs text-slate-600 space-y-1">
                {analysis.ventilation.recommendations.map((r, i) => (
                  <li key={i}>· {r}</li>
                ))}
              </ul>
            </Card>

            <Card className="p-4 space-y-2">
              <div className="flex items-center gap-2 text-xs font-semibold text-slate-800">
                <Droplets className="w-4 h-4 text-blue-600" aria-hidden="true" />
                <span>Drainage & Open-to-Sky</span>
              </div>
              <div className="text-2xl font-semibold font-mono tabular-nums text-slate-900">
                Risk: {analysis.drainageAndRainwater.drainageRisk}
              </div>
              <div className="text-xs text-slate-500 font-mono tabular-nums">
                Roof catchment: {analysis.drainageAndRainwater.estimatedRoofCatchmentSqM} sq.m · Open sky:{' '}
                {analysis.openToSky.openToSkyPercentOfPlot}%
              </div>
              <ul className="text-xs text-slate-600 space-y-1">
                {analysis.drainageAndRainwater.recommendations.map((r, i) => (
                  <li key={i}>· {r}</li>
                ))}
              </ul>
            </Card>
          </div>

          {analysis.daylight.roomIndicators.length > 0 && (
            <Card className="overflow-hidden">
              <div className="px-5 py-3 border-b border-slate-200 text-xs font-semibold text-slate-900">
                Room-Level Daylight & Window Exposure
              </div>
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
                  <tr>
                    <th className="px-4 py-2 font-medium">Room</th>
                    <th className="px-4 py-2 font-medium">Orientation</th>
                    <th className="px-4 py-2 font-medium">Windows</th>
                    <th className="px-4 py-2 font-medium">Rating</th>
                    <th className="px-4 py-2 font-medium">Observation</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {analysis.daylight.roomIndicators.map((ri, i) => (
                    <tr key={i}>
                      <td className="px-4 py-2 font-medium text-slate-900">{ri.roomName}</td>
                      <td className="px-4 py-2 font-mono">{ri.orientation}</td>
                      <td className="px-4 py-2 font-mono">{ri.windowCount}</td>
                      <td className="px-4 py-2 font-medium text-slate-800">{ri.rating}</td>
                      <td className="px-4 py-2 text-slate-600">{ri.note}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Card>
          )}
        </div>
      )}
    </div>
  );
}
