import { useEffect, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { fromMm, toMm } from '@orvexa/geometry-engine';
import type {
  BoundaryClassification,
  CompassDirection,
  PlotBoundarySide,
  PlotData,
} from '@orvexa/shared-types';
import { api, ApiRequestError } from '../../lib/api';
import { Button, Card, Input, Label, Select } from '../../components/ui/primitives';

export function RoadsNeighborsStep({
  projectId,
  plot,
  onSaved,
}: {
  projectId: string;
  plot: PlotData | null;
  onSaved?: () => void;
}) {
  const queryClient = useQueryClient();
  const [sides, setSides] = useState<PlotBoundarySide[]>(plot?.boundarySides ?? []);
  const [plotLevelOffsetMm, setPlotLevelOffsetMm] = useState<number>(plot?.plotLevelOffsetMm ?? 150);
  const [slopeDir, setSlopeDir] = useState<CompassDirection | ''>(plot?.surfaceSlopeDirection ?? '');
  const [drainNotes, setDrainNotes] = useState<string>(plot?.soilOrDrainageNotes ?? '');
  const [msg, setMsg] = useState<string | null>(null);
  const [errMsg, setErrMsg] = useState<string | null>(null);

  useEffect(() => {
    if (plot) {
      setSides(plot.boundarySides);
      setPlotLevelOffsetMm(plot.plotLevelOffsetMm);
      setSlopeDir(plot.surfaceSlopeDirection ?? '');
      setDrainNotes(plot.soilOrDrainageNotes ?? '');
    }
  }, [plot]);

  const mutation = useMutation({
    mutationFn: () => {
      if (!plot) throw new Error('Plot missing');
      return api.patch<PlotData>(`/projects/${projectId}/plot`, {
        shapeType: plot.shapeType,
        displayUnit: plot.displayUnit,
        northAngleDeg: plot.northAngleDeg,
        rotationDeg: plot.rotationDeg,
        frontWidthMm: plot.frontWidthMm,
        rearWidthMm: plot.rearWidthMm,
        leftLengthMm: plot.leftLengthMm,
        rightLengthMm: plot.rightLengthMm,
        enteredAreaSqFt: plot.enteredAreaSqFt,
        verticesMm: plot.verticesMm,
        boundarySides: sides,
        plotLevelOffsetMm,
        surfaceSlopeDirection: slopeDir || null,
        soilOrDrainageNotes: drainNotes,
      });
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['project-plot', projectId] });
      setMsg('Road, neighbor, and site level metadata saved.');
      setErrMsg(null);
      onSaved?.();
    },
    onError: (err) => {
      setErrMsg(err instanceof ApiRequestError ? err.message : 'Failed to save boundary data.');
    },
  });

  if (!plot) {
    return (
      <Card className="p-6 text-sm text-amber-800 bg-amber-50 border-amber-200">
        Save Step 2 (Plot Shape & Dimensions) first to classify roads and neighboring boundaries.
      </Card>
    );
  }

  const updateSide = (idx: number, patch: Partial<PlotBoundarySide>) => {
    setSides((prev) =>
      prev.map((s, i) => {
        if (i !== idx) return s;
        const next = { ...s, ...patch };
        next.isRoadFacing =
          next.classification === 'PUBLIC_ROAD' || next.classification === 'PRIVATE_ROAD';
        if (next.isRoadFacing && !next.road) {
          next.road = {
            widthMm: 9000,
            displayWidth: 30,
            displayUnit: 'ft',
            direction: 'N',
            roadLevelOffsetMm: 0,
            hasStormwaterDrain: true,
            accessNotes: '',
          };
        }
        if (!next.isRoadFacing && !next.neighbor) {
          next.neighbor = {
            buildingPresent: false,
            estimatedHeightMm: 0,
            distanceFromBoundaryMm: 1500,
            obstructionNotes: '',
            knownWindowFacingBoundary: false,
          };
        }
        return next;
      }),
    );
  };

  return (
    <div className="space-y-5">
      <Card className="p-5 space-y-4">
        <div>
          <h2 className="text-sm font-semibold text-slate-900">
            Step 3 · Per-Edge Road Access & Neighbor Context
          </h2>
          <p className="text-xs text-slate-500 mt-1">
            Classify each plot boundary edge to determine front/rear/side setbacks and daylight obstruction.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {sides.map((side, idx) => (
            <div key={side.id} className="border border-slate-200 rounded-md p-4 space-y-3 bg-slate-50/50">
              <div className="flex items-center justify-between gap-2">
                <Input
                  aria-label={`Boundary edge ${idx + 1} label`}
                  value={side.label}
                  onChange={(e) => updateSide(idx, { label: e.target.value })}
                  className="font-medium h-8"
                />
                <span className="text-xs font-mono text-slate-500 shrink-0">
                  {fromMm(side.computedLengthMm, plot.displayUnit)} {plot.displayUnit}
                </span>
              </div>

              <div>
                <Label htmlFor={`side-cls-${idx}`}>Boundary Classification</Label>
                <Select
                  id={`side-cls-${idx}`}
                  value={side.classification}
                  onChange={(e) =>
                    updateSide(idx, { classification: e.target.value as BoundaryClassification })
                  }
                >
                  <option value="PUBLIC_ROAD">Public Road</option>
                  <option value="PRIVATE_ROAD">Private Road / Passage</option>
                  <option value="NEIGHBOR_BUILDING">Adjacent Neighbor Building</option>
                  <option value="VACANT_LAND">Vacant Land / Plot</option>
                  <option value="OPEN_LAND">Open Land / Park</option>
                  <option value="WATER_BODY">Water Body / Canal</option>
                  <option value="OTHER">Other Boundary</option>
                </Select>
              </div>

              {(side.classification === 'PUBLIC_ROAD' || side.classification === 'PRIVATE_ROAD') &&
                side.road && (
                  <div className="grid grid-cols-2 gap-2.5 pt-1 text-xs">
                    <div>
                      <Label htmlFor={`road-w-${idx}`}>Road Width (ft)</Label>
                      <Input
                        id={`road-w-${idx}`}
                        type="number"
                        value={fromMm(side.road.widthMm, 'ft')}
                        onChange={(e) => {
                          const wFt = Number(e.target.value);
                          updateSide(idx, {
                            road: {
                              ...side.road!,
                              displayWidth: wFt,
                              displayUnit: 'ft',
                              widthMm: toMm(wFt, 'ft'),
                            },
                          });
                        }}
                      />
                    </div>
                    <div>
                      <Label htmlFor={`road-dir-${idx}`}>Facing Direction</Label>
                      <Select
                        id={`road-dir-${idx}`}
                        value={side.road.direction}
                        onChange={(e) =>
                          updateSide(idx, {
                            road: { ...side.road!, direction: e.target.value as CompassDirection },
                          })
                        }
                      >
                        {(['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'] as CompassDirection[]).map(
                          (d) => (
                            <option key={d} value={d}>
                              {d}
                            </option>
                          ),
                        )}
                      </Select>
                    </div>
                    <label className="col-span-2 flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={side.road.hasStormwaterDrain}
                        onChange={(e) =>
                          updateSide(idx, {
                            road: { ...side.road!, hasStormwaterDrain: e.target.checked },
                          })
                        }
                      />
                      <span>Stormwater drain available along road edge</span>
                    </label>
                  </div>
                )}

              {side.classification === 'NEIGHBOR_BUILDING' && side.neighbor && (
                <div className="space-y-2 pt-1 text-xs">
                  <label className="flex items-center gap-2 text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={side.neighbor.buildingPresent}
                      onChange={(e) =>
                        updateSide(idx, {
                          neighbor: { ...side.neighbor!, buildingPresent: e.target.checked },
                        })
                      }
                    />
                    <span>Existing adjacent structure present</span>
                  </label>
                  {side.neighbor.buildingPresent && (
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <Label htmlFor={`nb-h-${idx}`}>Height (m)</Label>
                        <Input
                          id={`nb-h-${idx}`}
                          type="number"
                          step="0.5"
                          value={fromMm(side.neighbor.estimatedHeightMm, 'm')}
                          onChange={(e) =>
                            updateSide(idx, {
                              neighbor: {
                                ...side.neighbor!,
                                estimatedHeightMm: toMm(Number(e.target.value), 'm'),
                              },
                            })
                          }
                        />
                      </div>
                      <div>
                        <Label htmlFor={`nb-d-${idx}`}>Offset from edge (m)</Label>
                        <Input
                          id={`nb-d-${idx}`}
                          type="number"
                          step="0.5"
                          value={fromMm(side.neighbor.distanceFromBoundaryMm, 'm')}
                          onChange={(e) =>
                            updateSide(idx, {
                              neighbor: {
                                ...side.neighbor!,
                                distanceFromBoundaryMm: toMm(Number(e.target.value), 'm'),
                              },
                            })
                          }
                        />
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          ))}
        </div>
      </Card>

      <Card className="p-5 space-y-4">
        <h3 className="text-sm font-semibold text-slate-900">Plot Level & Drainage Context</h3>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div>
            <Label htmlFor="plot-level-offset">Plot Level vs Road (mm)</Label>
            <Input
              id="plot-level-offset"
              type="number"
              value={plotLevelOffsetMm}
              onChange={(e) => setPlotLevelOffsetMm(Number(e.target.value))}
            />
            <span className="text-[11px] text-slate-500">
              Positive = plot higher than road; negative = below road crown
            </span>
          </div>
          <div>
            <Label htmlFor="plot-slope">Surface Slope Direction</Label>
            <Select
              id="plot-slope"
              value={slopeDir}
              onChange={(e) => setSlopeDir(e.target.value as CompassDirection | '')}
            >
              <option value="">Flat / Unknown</option>
              {(['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'] as CompassDirection[]).map((d) => (
                <option key={d} value={d}>
                  Slopes toward {d}
                </option>
              ))}
            </Select>
          </div>
          <div>
            <Label htmlFor="drain-notes">Soil / Drainage Notes</Label>
            <Input
              id="drain-notes"
              value={drainNotes}
              onChange={(e) => setDrainNotes(e.target.value)}
              placeholder="e.g., Sandy loam, high water table"
            />
          </div>
        </div>

        {msg && <div className="text-xs text-emerald-700">{msg}</div>}
        {errMsg && <div className="text-xs text-red-700">{errMsg}</div>}

        <Button onClick={() => mutation.mutate()} disabled={mutation.isPending}>
          {mutation.isPending ? 'Saving...' : 'Save Road & Neighbor Context'}
        </Button>
      </Card>
    </div>
  );
}
