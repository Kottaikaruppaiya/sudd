import { useMutation, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2 } from 'lucide-react';
import { boundingBox, sqMmToSqFt } from '@orvexa/geometry-engine';
import type {
  DesignAlternativeRecord,
  PlotData,
  RoomDrawingObject,
  WallDrawingObject,
} from '@orvexa/shared-types';
import { api } from '../../lib/api';
import { Button, Card } from '../../components/ui/primitives';

function FloorThumbnailSvg({
  alternative,
  plot,
}: {
  alternative: DesignAlternativeRecord;
  plot: PlotData | null;
}) {
  const ground = alternative.floorDrawings[0];
  if (!ground) return null;
  const rooms = ground.objects.filter((o): o is RoomDrawingObject => o.type === 'room');
  const walls = ground.objects.filter((o): o is WallDrawingObject => o.type === 'wall');

  const pts = [
    ...(plot?.verticesMm ?? []),
    ...walls.flatMap((w) => [w.start, w.end]),
  ];
  const box = boundingBox(pts.length > 0 ? pts : [{ x: 0, y: 0 }, { x: 10000, y: 12000 }]);
  const pad = 1200;
  const vx = box.minX - pad;
  const vy = -(box.maxY + pad);
  const vw = Math.max(4000, box.widthMm + pad * 2);
  const vh = Math.max(4000, box.heightMm + pad * 2);

  return (
    <svg
      viewBox={`${vx} ${vy} ${vw} ${vh}`}
      className="w-full h-56 bg-slate-950 rounded border border-slate-800"
    >
      {plot && (
        <polygon
          points={plot.verticesMm.map((p) => `${p.x},${-p.y}`).join(' ')}
          fill="none"
          stroke="#475569"
          strokeWidth={80}
          strokeDasharray="240 160"
        />
      )}
      {alternative.validationSummary.buildableEnvelopeMm.length >= 3 && (
        <polygon
          points={alternative.validationSummary.buildableEnvelopeMm
            .map((p) => `${p.x},${-p.y}`)
            .join(' ')}
          fill="none"
          stroke="#0284c7"
          strokeWidth={60}
          strokeDasharray="180 120"
        />
      )}
      {rooms.map((rm) => {
        const rb = boundingBox(rm.polygon);
        return (
          <g key={rm.id}>
            <polygon
              points={rm.polygon.map((p) => `${p.x},${-p.y}`).join(' ')}
              fill="rgba(59, 130, 246, 0.14)"
              stroke="#334155"
              strokeWidth={30}
            />
            <text
              x={rb.minX + rb.widthMm / 2}
              y={-(rb.minY + rb.heightMm / 2)}
              textAnchor="middle"
              dominantBaseline="middle"
              fill="#e2e8f0"
              fontSize={Math.max(220, Math.min(420, rb.widthMm * 0.12))}
              fontFamily="sans-serif"
            >
              {rm.name}
            </text>
          </g>
        );
      })}
      {walls.map((w) => (
        <line
          key={w.id}
          x1={w.start.x}
          y1={-w.start.y}
          x2={w.end.x}
          y2={-w.end.y}
          stroke={w.isExternal ? '#f8fafc' : '#94a3b8'}
          strokeWidth={w.thicknessMm}
          strokeLinecap="square"
        />
      ))}
    </svg>
  );
}

export function DesignComparisonStep({
  projectId,
  plot,
  alternatives,
  onSelectedForCad,
}: {
  projectId: string;
  plot: PlotData | null;
  alternatives: DesignAlternativeRecord[];
  onSelectedForCad?: () => void;
}) {
  const queryClient = useQueryClient();

  const selectMutation = useMutation({
    mutationFn: (designId: string) =>
      api.post(`/projects/${projectId}/designs/${designId}/select`),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['project-designs', projectId] });
      void queryClient.invalidateQueries({ queryKey: ['project-drawings', projectId] });
      void queryClient.invalidateQueries({ queryKey: ['project', projectId] });
      onSelectedForCad?.();
    },
  });

  if (alternatives.length === 0) {
    return (
      <Card className="p-6 text-sm text-slate-600">
        No design alternatives generated yet. Complete Step 7 first.
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      {/* Side-by-side Quantitative Comparison Matrix */}
      <Card className="overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200">
          <h2 className="text-sm font-semibold text-slate-900">
            Step 8 · Multi-Alternative Architectural Comparison ({alternatives.length})
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Compare built-up area, FSI, ground coverage, Vastu score, and regulatory status before opening an option in the CAD editor.
          </p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
              <tr>
                <th className="px-4 py-2.5 font-medium">Option</th>
                <th className="px-4 py-2.5 font-medium">Source</th>
                <th className="px-4 py-2.5 font-medium text-right">Built-up (sq.ft)</th>
                <th className="px-4 py-2.5 font-medium text-right">Coverage</th>
                <th className="px-4 py-2.5 font-medium text-right">Achieved FSI</th>
                <th className="px-4 py-2.5 font-medium text-right">Vastu (Advisory)</th>
                <th className="px-4 py-2.5 font-medium">Regulatory Status</th>
                <th className="px-4 py-2.5 font-medium text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {alternatives.map((alt) => (
                <tr key={alt.id} className={alt.isSelected ? 'bg-blue-50/50' : ''}>
                  <td className="px-4 py-3">
                    <div className="font-semibold text-slate-900">{alt.title}</div>
                    <div className="text-slate-500">{alt.strategyLabel}</div>
                  </td>
                  <td className="px-4 py-3 font-mono text-slate-700">
                    {alt.generationSource === 'GEMINI_AI' ? alt.aiModel ?? 'GEMINI' : 'SOLVER'}
                  </td>
                  <td className="px-4 py-3 text-right font-mono tabular-nums">
                    {sqMmToSqFt(alt.totalBuiltUpAreaMm2).toLocaleString()}
                  </td>
                  <td className="px-4 py-3 text-right font-mono tabular-nums">
                    {alt.validationSummary.groundCoveragePercent}%
                  </td>
                  <td className="px-4 py-3 text-right font-mono tabular-nums">
                    {alt.validationSummary.achievedFsi}
                  </td>
                  <td className="px-4 py-3 text-right font-mono tabular-nums">
                    {alt.vastuEvaluation.scorePercent}%
                  </td>
                  <td className="px-4 py-3 font-medium text-slate-800">
                    {alt.validationSummary.overallStatus.replace(/_/g, ' ')}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <Button
                      size="sm"
                      variant={alt.isSelected ? 'secondary' : 'primary'}
                      disabled={selectMutation.isPending}
                      onClick={() => selectMutation.mutate(alt.id)}
                    >
                      {alt.isSelected ? 'Active in CAD' : 'Load in CAD'}
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      {/* SVG Floor Plan Previews */}
      <div className="grid grid-cols-1 lg:grid-cols-2 xl:grid-cols-3 gap-5">
        {alternatives.map((alt) => (
          <Card key={alt.id} className="p-4 flex flex-col gap-3">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">{alt.title}</h3>
                <div className="text-xs text-slate-500">{alt.strategyLabel}</div>
              </div>
              {alt.isSelected && (
                <span className="inline-flex items-center gap-1 text-xs font-semibold text-blue-700">
                  <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                  <span>Selected</span>
                </span>
              )}
            </div>

            <FloorThumbnailSvg alternative={alt} plot={plot} />

            <p className="text-xs text-slate-600">{alt.explanation}</p>

            <div className="grid grid-cols-3 gap-2 pt-2 border-t border-slate-100 text-xs">
              <div>
                <div className="text-slate-400">Utilization</div>
                <div className="font-mono tabular-nums text-slate-900">
                  {alt.spaceUtilizationPercent}%
                </div>
              </div>
              <div>
                <div className="text-slate-400">Stair Zone</div>
                <div className="font-mono text-slate-900">{alt.staircaseZone ?? 'N/A'}</div>
              </div>
              <div>
                <div className="text-slate-400">Vastu</div>
                <div className="font-mono tabular-nums text-slate-900">
                  {alt.vastuEvaluation.satisfiedCount}/{alt.vastuEvaluation.items.length}
                </div>
              </div>
            </div>

            <Button
              size="sm"
              variant={alt.isSelected ? 'outline' : 'primary'}
              disabled={selectMutation.isPending}
              onClick={() => selectMutation.mutate(alt.id)}
              className="mt-auto"
            >
              {alt.isSelected ? 'Open Selected Design in CAD Editor' : 'Select & Open in CAD Editor'}
            </Button>
          </Card>
        ))}
      </div>
    </div>
  );
}
