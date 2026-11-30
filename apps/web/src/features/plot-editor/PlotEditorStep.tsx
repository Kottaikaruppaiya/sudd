import { useEffect, useMemo, useRef, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  Compass,
  Move,
  Plus,
  Redo2,
  RotateCw,
  Trash2,
  Undo2,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  boundingBox,
  buildRectangularPlotVertices,
  buildTrapezoidalPlotVertices,
  distanceBetween,
  formatLengthFromMm,
  fromMm,
  rotatePolygon,
  roundMm,
  toMm,
  validatePlotGeometry,
} from '@orvexa/geometry-engine';
import { CommandHistory } from '@orvexa/drawing-core';
import type {
  BuildingType,
  DimensionUnit,
  PlotBoundarySide,
  PlotData,
  PlotShapeType,
  Point2D,
  ProjectRecord,
} from '@orvexa/shared-types';
import { api, ApiRequestError } from '../../lib/api';
import { Button, Card, Input, Label, Select } from '../../components/ui/primitives';
import { ProjectDocumentsPanel } from '../projects/ProjectDocumentsPanel';

interface PlotEditorStepProps {
  project: ProjectRecord;
  plot: PlotData | null;
  activeStep: 1 | 2;
  onSavedStep1?: () => void;
  onSavedStep2?: () => void;
}

function defaultBoundarySide(idx: number, a: Point2D, b: Point2D, existing?: PlotBoundarySide): PlotBoundarySide {
  const len = distanceBetween(a, b);
  if (existing) {
    return {
      ...existing,
      edgeIndex: idx,
      computedLengthMm: len,
    };
  }
  return {
    id: `side-${idx + 1}`,
    edgeIndex: idx,
    label: idx === 0 ? 'Front (Road Edge)' : idx === 1 ? 'Right Side' : idx === 2 ? 'Rear Side' : idx === 3 ? 'Left Side' : `Edge ${idx + 1}`,
    classification: idx === 0 ? 'PUBLIC_ROAD' : 'NEIGHBOR_BUILDING',
    enteredLengthMm: null,
    computedLengthMm: len,
    isRoadFacing: idx === 0,
    road:
      idx === 0
        ? {
            widthMm: 9000,
            displayWidth: 30,
            displayUnit: 'ft',
            direction: 'N',
            roadLevelOffsetMm: 0,
            hasStormwaterDrain: true,
            accessNotes: '',
          }
        : null,
    neighbor:
      idx === 0
        ? null
        : {
            buildingPresent: false,
            estimatedHeightMm: 0,
            distanceFromBoundaryMm: 1500,
            obstructionNotes: '',
            knownWindowFacingBoundary: false,
          },
  };
}

export function PlotEditorStep({
  project,
  plot,
  activeStep,
  onSavedStep1,
  onSavedStep2,
}: PlotEditorStepProps) {
  const queryClient = useQueryClient();

  // Step 1: Project Info state
  const [projName, setProjName] = useState(project.name);
  const [projLocation, setProjLocation] = useState(project.location);
  const [projState, setProjState] = useState(project.state);
  const [projDistrict, setProjDistrict] = useState(project.district);
  const [projAuthority, setProjAuthority] = useState(project.localAuthority);
  const [projBuildingType, setProjBuildingType] = useState<BuildingType>(project.buildingType);
  const [clientName, setClientName] = useState(project.clientName ?? '');
  const [clientPhone, setClientPhone] = useState(project.clientPhone ?? '');
  const [clientEmail, setClientEmail] = useState(project.clientEmail ?? '');
  const [expectedCompletionDate, setExpectedCompletionDate] = useState(
    project.expectedCompletionDate ?? '',
  );
  const [internalNotes, setInternalNotes] = useState(project.internalNotes ?? '');
  const [step1Msg, setStep1Msg] = useState<string | null>(null);

  useEffect(() => {
    setProjName(project.name);
    setProjLocation(project.location);
    setProjState(project.state);
    setProjDistrict(project.district);
    setProjAuthority(project.localAuthority);
    setProjBuildingType(project.buildingType);
    setClientName(project.clientName ?? '');
    setClientPhone(project.clientPhone ?? '');
    setClientEmail(project.clientEmail ?? '');
    setExpectedCompletionDate(project.expectedCompletionDate ?? '');
    setInternalNotes(project.internalNotes ?? '');
  }, [project]);

  const saveProjectMutation = useMutation({
    mutationFn: (payload: Partial<ProjectRecord>) => api.patch<ProjectRecord>(`/projects/${project.id}`, payload),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['project', project.id] });
      void queryClient.invalidateQueries({ queryKey: ['projects'] });
      setStep1Msg('Project metadata updated.');
      onSavedStep1?.();
    },
  });

  // Step 2: Plot & Geometry State
  const initialVertices: Point2D[] = plot?.verticesMm ?? buildRectangularPlotVertices(9144, 15240);
  const [displayUnit, setDisplayUnit] = useState<DimensionUnit>(plot?.displayUnit ?? 'ft');
  const [shapeType, setShapeType] = useState<PlotShapeType>(plot?.shapeType ?? 'RECTANGULAR');
  const [northAngleDeg, setNorthAngleDeg] = useState<number>(plot?.northAngleDeg ?? 0);
  const [rotationDeg, setRotationDeg] = useState<number>(plot?.rotationDeg ?? 0);
  const [frontWidthInput, setFrontWidthInput] = useState<number>(
    fromMm(plot?.frontWidthMm ?? 9144, plot?.displayUnit ?? 'ft'),
  );
  const [rearWidthInput, setRearWidthInput] = useState<number>(
    fromMm(plot?.rearWidthMm ?? 9144, plot?.displayUnit ?? 'ft'),
  );
  const [leftLengthInput, setLeftLengthInput] = useState<number>(
    fromMm(plot?.leftLengthMm ?? 15240, plot?.displayUnit ?? 'ft'),
  );
  const [rightLengthInput, setRightLengthInput] = useState<number>(
    fromMm(plot?.rightLengthMm ?? 15240, plot?.displayUnit ?? 'ft'),
  );
  const [enteredAreaSqFt, setEnteredAreaSqFt] = useState<string>(
    plot?.enteredAreaSqFt ? String(plot.enteredAreaSqFt) : '',
  );

  const historyRef = useRef(new CommandHistory<Point2D[]>(initialVertices));
  const [vertices, setVertices] = useState<Point2D[]>(initialVertices);
  const [sides, setSides] = useState<PlotBoundarySide[]>(
    plot?.boundarySides ??
      initialVertices.map((v, i) =>
        defaultBoundarySide(i, v, initialVertices[(i + 1) % initialVertices.length]),
      ),
  );
  const [shapeWarning, setShapeWarning] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saveOk, setSaveOk] = useState<string | null>(null);

  // Interactive SVG canvas state
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [zoom, setZoom] = useState(1);
  const [panMm, setPanMm] = useState<Point2D>({ x: 0, y: 0 });
  const [dragIdx, setDragIdx] = useState<number | null>(null);
  const [isPanning, setIsPanning] = useState(false);
  const panStartRef = useRef<{ clientX: number; clientY: number; pan: Point2D } | null>(null);
  const [addMode, setAddMode] = useState(false);

  useEffect(() => {
    if (plot) {
      setDisplayUnit(plot.displayUnit);
      setShapeType(plot.shapeType);
      setNorthAngleDeg(plot.northAngleDeg);
      setRotationDeg(plot.rotationDeg);
      setFrontWidthInput(fromMm(plot.frontWidthMm ?? 9144, plot.displayUnit));
      setRearWidthInput(fromMm(plot.rearWidthMm ?? 9144, plot.displayUnit));
      setLeftLengthInput(fromMm(plot.leftLengthMm ?? 15240, plot.displayUnit));
      setRightLengthInput(fromMm(plot.rightLengthMm ?? 15240, plot.displayUnit));
      setEnteredAreaSqFt(plot.enteredAreaSqFt ? String(plot.enteredAreaSqFt) : '');
      historyRef.current.reset(plot.verticesMm);
      setVertices(plot.verticesMm);
      setSides(plot.boundarySides);
    }
  }, [plot]);

  const syncSides = (nextVerts: Point2D[]) => {
    setSides((prev) =>
      nextVerts.map((v, i) =>
        defaultBoundarySide(i, v, nextVerts[(i + 1) % nextVerts.length], prev[i]),
      ),
    );
  };

  const commitVertices = (nextVerts: Point2D[]) => {
    const pushed = historyRef.current.push(nextVerts);
    setVertices(pushed);
    syncSides(pushed);
  };

  const applyParametricDimensions = () => {
    setShapeWarning(null);
    const fw = toMm(Math.max(1, frontWidthInput), displayUnit);
    const rw = toMm(Math.max(1, shapeType === 'SQUARE' ? frontWidthInput : rearWidthInput), displayUnit);
    const ll = toMm(Math.max(1, shapeType === 'SQUARE' ? frontWidthInput : leftLengthInput), displayUnit);
    const rl = toMm(Math.max(1, shapeType === 'SQUARE' ? frontWidthInput : rightLengthInput), displayUnit);

    let generated: Point2D[] = [];
    if (shapeType === 'RECTANGULAR' || shapeType === 'SQUARE') {
      generated = buildRectangularPlotVertices(fw, ll);
    } else if (shapeType === 'TRAPEZOIDAL') {
      const res = buildTrapezoidalPlotVertices(fw, rw, ll, rl);
      generated = res.vertices;
      setShapeWarning(res.warning);
    } else {
      generated = buildRectangularPlotVertices(fw, ll);
    }

    if (rotationDeg !== 0) {
      generated = rotatePolygon(generated, rotationDeg);
    }
    commitVertices(generated);
  };

  const validation = useMemo(() => validatePlotGeometry(vertices, sides), [vertices, sides]);

  const bbox = useMemo(() => {
    const b = boundingBox(vertices);
    const pad = Math.max(3000, Math.max(b.widthMm, b.heightMm) * 0.28);
    return {
      minX: b.minX - pad,
      minY: b.minY - pad,
      width: Math.max(8000, b.widthMm + pad * 2),
      height: Math.max(8000, b.heightMm + pad * 2),
    };
  }, [vertices]);

  const viewBoxStr = useMemo(() => {
    const w = bbox.width / zoom;
    const h = bbox.height / zoom;
    const cx = bbox.minX + bbox.width / 2 - panMm.x;
    const cy = bbox.minY + bbox.height / 2 - panMm.y;
    return `${cx - w / 2} ${-(cy + h / 2)} ${w} ${h}`;
  }, [bbox, zoom, panMm]);

  const clientToWorldMm = (clientX: number, clientY: number): Point2D => {
    const svg = svgRef.current;
    if (!svg) return { x: 0, y: 0 };
    const rect = svg.getBoundingClientRect();
    const w = bbox.width / zoom;
    const h = bbox.height / zoom;
    const cx = bbox.minX + bbox.width / 2 - panMm.x;
    const cy = bbox.minY + bbox.height / 2 - panMm.y;
    const vbX = cx - w / 2;
    const vbY = -(cy + h / 2);

    const sx = vbX + ((clientX - rect.left) / rect.width) * w;
    const sy = vbY + ((clientY - rect.top) / rect.height) * h;
    return {
      x: roundMm(Math.round(sx / 100) * 100),
      y: roundMm(Math.round(-sy / 100) * 100),
    };
  };

  const savePlotMutation = useMutation({
    mutationFn: () =>
      api.post<PlotData>(`/projects/${project.id}/plot`, {
        shapeType,
        displayUnit,
        northAngleDeg,
        rotationDeg,
        frontWidthMm: toMm(frontWidthInput, displayUnit),
        rearWidthMm: toMm(rearWidthInput, displayUnit),
        leftLengthMm: toMm(leftLengthInput, displayUnit),
        rightLengthMm: toMm(rightLengthInput, displayUnit),
        enteredAreaSqFt: enteredAreaSqFt ? Number(enteredAreaSqFt) : null,
        verticesMm: vertices,
        boundarySides: sides.map((s, idx) => ({
          ...s,
          edgeIndex: idx,
          computedLengthMm: distanceBetween(vertices[idx], vertices[(idx + 1) % vertices.length]),
        })),
        plotLevelOffsetMm: plot?.plotLevelOffsetMm ?? 150,
        surfaceSlopeDirection: plot?.surfaceSlopeDirection ?? null,
        soilOrDrainageNotes: plot?.soilOrDrainageNotes ?? '',
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['project-plot', project.id] });
      void queryClient.invalidateQueries({ queryKey: ['project', project.id] });
      setSaveError(null);
      setSaveOk('Plot geometry saved.');
      onSavedStep2?.();
    },
    onError: (err) => {
      setSaveOk(null);
      setSaveError(err instanceof ApiRequestError ? err.message : 'Failed to save plot.');
    },
  });

  if (activeStep === 1) {
    return (
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        <Card className="xl:col-span-6 p-6 space-y-4">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              Step 1 · Project Identification, Client Info & Authority
            </h2>
            <p className="text-xs text-slate-500 mt-1">
              Establish client dossier and jurisdiction metadata used to select Tamil Nadu regulatory templates and export title blocks.
            </p>
          </div>
          <div className="space-y-3">
            <div>
              <Label htmlFor="step1-name">Project Name</Label>
              <Input id="step1-name" value={projName} onChange={(e) => setProjName(e.target.value)} />
            </div>
            <div>
              <Label htmlFor="step1-loc">Site Address / Street</Label>
              <Input id="step1-loc" value={projLocation} onChange={(e) => setProjLocation(e.target.value)} />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label htmlFor="step1-state">State</Label>
                <Input id="step1-state" value={projState} onChange={(e) => setProjState(e.target.value)} />
              </div>
              <div>
                <Label htmlFor="step1-district">District</Label>
                <Input id="step1-district" value={projDistrict} onChange={(e) => setProjDistrict(e.target.value)} />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label htmlFor="step1-auth">Local Authority (CMDA / DTCP / Panchayat)</Label>
                <Input
                  id="step1-auth"
                  value={projAuthority}
                  onChange={(e) => setProjAuthority(e.target.value)}
                />
              </div>
              <div>
                <Label htmlFor="step1-btype">Building Type</Label>
                <Select
                  id="step1-btype"
                  value={projBuildingType}
                  onChange={(e) => setProjBuildingType(e.target.value as BuildingType)}
                >
                  <option value="DETACHED_RESIDENTIAL">Detached Residential</option>
                  <option value="DUPLEX">Duplex</option>
                  <option value="VILLA">Villa</option>
                  <option value="SEMI_DETACHED">Semi-Detached</option>
                  <option value="ROW_HOUSE">Row House</option>
                  <option value="APARTMENT_LOW_RISE">Low-Rise Apartment</option>
                </Select>
              </div>
            </div>

            <div className="pt-2 border-t border-slate-200 grid grid-cols-2 gap-3">
              <div>
                <Label htmlFor="step1-client-name">Client Full Name</Label>
                <Input
                  id="step1-client-name"
                  placeholder="Optional"
                  value={clientName}
                  onChange={(e) => setClientName(e.target.value)}
                />
              </div>
              <div>
                <Label htmlFor="step1-client-phone">Client Phone</Label>
                <Input
                  id="step1-client-phone"
                  placeholder="+91 ..."
                  value={clientPhone}
                  onChange={(e) => setClientPhone(e.target.value)}
                />
              </div>
              <div>
                <Label htmlFor="step1-client-email">Client Email</Label>
                <Input
                  id="step1-client-email"
                  type="email"
                  placeholder="client@example.com"
                  value={clientEmail}
                  onChange={(e) => setClientEmail(e.target.value)}
                />
              </div>
              <div>
                <Label htmlFor="step1-target-date">Target Completion Date</Label>
                <Input
                  id="step1-target-date"
                  type="date"
                  value={expectedCompletionDate}
                  onChange={(e) => setExpectedCompletionDate(e.target.value)}
                />
              </div>
            </div>

            <div>
              <Label htmlFor="step1-notes">Internal Architectural Brief / Notes</Label>
              <textarea
                id="step1-notes"
                rows={2}
                value={internalNotes}
                onChange={(e) => setInternalNotes(e.target.value)}
                placeholder="Site constraints, setbacks observed at site, or client preferences..."
                className="w-full rounded-md border border-slate-300 px-3 py-2 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            {step1Msg && <div className="text-xs text-emerald-700">{step1Msg}</div>}
            <div className="pt-2">
              <Button
                onClick={() =>
                  saveProjectMutation.mutate({
                    name: projName,
                    location: projLocation,
                    state: projState,
                    district: projDistrict,
                    localAuthority: projAuthority,
                    buildingType: projBuildingType,
                    clientName,
                    clientPhone,
                    clientEmail,
                    expectedCompletionDate: expectedCompletionDate || null,
                    internalNotes,
                  })
                }
                disabled={saveProjectMutation.isPending}
              >
                {saveProjectMutation.isPending ? 'Saving...' : 'Save Project Info & Continue'}
              </Button>
            </div>
          </div>
        </Card>

        <div className="xl:col-span-6">
          <ProjectDocumentsPanel projectId={project.id} />
        </div>
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
      {/* Left: Dimension & Parametric Controls */}
      <Card className="xl:col-span-5 p-5 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-slate-900">Step 2 · Plot Shape & Dimensions</h2>
          <span className="text-xs font-mono text-slate-500">Canonical unit: mm</span>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <Label htmlFor="plot-shape">Plot Shape</Label>
            <Select
              id="plot-shape"
              value={shapeType}
              onChange={(e) => setShapeType(e.target.value as PlotShapeType)}
            >
              <option value="RECTANGULAR">Rectangular</option>
              <option value="SQUARE">Square</option>
              <option value="TRAPEZOIDAL">Trapezoidal</option>
              <option value="IRREGULAR_POLYGON">Irregular Polygon</option>
              <option value="USER_DEFINED">User-Defined Polygon</option>
            </Select>
          </div>
          <div>
            <Label htmlFor="plot-unit">Display Unit</Label>
            <Select
              id="plot-unit"
              value={displayUnit}
              onChange={(e) => {
                const next = e.target.value as DimensionUnit;
                setFrontWidthInput(fromMm(toMm(frontWidthInput, displayUnit), next));
                setRearWidthInput(fromMm(toMm(rearWidthInput, displayUnit), next));
                setLeftLengthInput(fromMm(toMm(leftLengthInput, displayUnit), next));
                setRightLengthInput(fromMm(toMm(rightLengthInput, displayUnit), next));
                setDisplayUnit(next);
              }}
            >
              <option value="ft">Feet (ft)</option>
              <option value="m">Metres (m)</option>
              <option value="cm">Centimetres (cm)</option>
              <option value="in">Inches (in)</option>
              <option value="mm">Millimetres (mm)</option>
            </Select>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <Label htmlFor="plot-fw">Front Width ({displayUnit})</Label>
            <Input
              id="plot-fw"
              type="number"
              step="0.1"
              value={frontWidthInput}
              onChange={(e) => setFrontWidthInput(Number(e.target.value))}
            />
          </div>
          <div>
            <Label htmlFor="plot-rw">Rear Width ({displayUnit})</Label>
            <Input
              id="plot-rw"
              type="number"
              step="0.1"
              disabled={shapeType === 'RECTANGULAR' || shapeType === 'SQUARE'}
              value={shapeType === 'RECTANGULAR' || shapeType === 'SQUARE' ? frontWidthInput : rearWidthInput}
              onChange={(e) => setRearWidthInput(Number(e.target.value))}
            />
          </div>
          <div>
            <Label htmlFor="plot-ll">Left Depth ({displayUnit})</Label>
            <Input
              id="plot-ll"
              type="number"
              step="0.1"
              disabled={shapeType === 'SQUARE'}
              value={shapeType === 'SQUARE' ? frontWidthInput : leftLengthInput}
              onChange={(e) => setLeftLengthInput(Number(e.target.value))}
            />
          </div>
          <div>
            <Label htmlFor="plot-rl">Right Depth ({displayUnit})</Label>
            <Input
              id="plot-rl"
              type="number"
              step="0.1"
              disabled={shapeType === 'RECTANGULAR' || shapeType === 'SQUARE'}
              value={shapeType === 'RECTANGULAR' || shapeType === 'SQUARE' ? leftLengthInput : rightLengthInput}
              onChange={(e) => setRightLengthInput(Number(e.target.value))}
            />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3 items-end">
          <div>
            <Label htmlFor="plot-entered-area">Deed Area (sq.ft optional)</Label>
            <Input
              id="plot-entered-area"
              type="number"
              placeholder="e.g. 1500"
              value={enteredAreaSqFt}
              onChange={(e) => setEnteredAreaSqFt(e.target.value)}
            />
          </div>
          <Button variant="outline" onClick={applyParametricDimensions}>
            Generate Shape Vertices
          </Button>
        </div>

        {shapeWarning && (
          <div className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded p-2">
            {shapeWarning}
          </div>
        )}

        {/* North Compass & Plot Rotation */}
        <div className="pt-2 border-t border-slate-200 grid grid-cols-2 gap-3">
          <div>
            <Label htmlFor="north-angle">
              North Compass Angle: <span className="font-mono">{northAngleDeg}°</span>
            </Label>
            <input
              id="north-angle"
              type="range"
              min={0}
              max={359}
              value={northAngleDeg}
              onChange={(e) => setNorthAngleDeg(Number(e.target.value))}
              className="w-full"
            />
          </div>
          <div>
            <Label htmlFor="plot-rot">
              Rotate Plot Geometry: <span className="font-mono">{rotationDeg}°</span>
            </Label>
            <div className="flex items-center gap-2">
              <Input
                id="plot-rot"
                type="number"
                value={rotationDeg}
                onChange={(e) => setRotationDeg(Number(e.target.value))}
              />
              <Button
                size="sm"
                variant="outline"
                title="Apply 15° rotation"
                onClick={() => {
                  setRotationDeg((r) => (r + 15) % 360);
                  commitVertices(rotatePolygon(vertices, 15));
                }}
              >
                <RotateCw className="w-3.5 h-3.5" />
              </Button>
            </div>
          </div>
        </div>

        {/* Vertex Table */}
        <div className="pt-2 border-t border-slate-200 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-800">
              Boundary Vertices ({vertices.length})
            </span>
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                const last = vertices[vertices.length - 1] ?? { x: 0, y: 0 };
                commitVertices([...vertices, { x: last.x + 1500, y: last.y + 1500 }]);
                setShapeType('IRREGULAR_POLYGON');
              }}
            >
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Add Vertex</span>
            </Button>
          </div>
          <div className="max-h-44 overflow-y-auto border border-slate-200 rounded divide-y divide-slate-100 text-xs">
            {vertices.map((v, idx) => (
              <div key={idx} className="px-2.5 py-1.5 flex items-center gap-2">
                <span className="font-mono text-slate-500 w-6">V{idx + 1}</span>
                <input
                  aria-label={`Vertex ${idx + 1} X mm`}
                  type="number"
                  value={Math.round(v.x)}
                  onChange={(e) => {
                    const next = [...vertices];
                    next[idx] = { ...v, x: Number(e.target.value) };
                    commitVertices(next);
                  }}
                  className="w-24 border border-slate-300 rounded px-1.5 py-0.5 font-mono tabular-nums"
                />
                <input
                  aria-label={`Vertex ${idx + 1} Y mm`}
                  type="number"
                  value={Math.round(v.y)}
                  onChange={(e) => {
                    const next = [...vertices];
                    next[idx] = { ...v, y: Number(e.target.value) };
                    commitVertices(next);
                  }}
                  className="w-24 border border-slate-300 rounded px-1.5 py-0.5 font-mono tabular-nums"
                />
                <span className="text-slate-500 font-mono truncate flex-1">
                  Edge: {formatLengthFromMm(distanceBetween(v, vertices[(idx + 1) % vertices.length]), displayUnit)}
                </span>
                {vertices.length > 3 && (
                  <button
                    type="button"
                    aria-label={`Remove vertex ${idx + 1}`}
                    onClick={() => commitVertices(vertices.filter((_, j) => j !== idx))}
                    className="p-1 text-slate-400 hover:text-red-600 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>

        {/* Computed Geometry Readout */}
        <div className="p-3 rounded border border-slate-200 bg-slate-50 space-y-1.5 text-xs">
          <div className="flex justify-between">
            <span className="text-slate-500">Calculated Area</span>
            <span className="font-mono font-semibold tabular-nums text-slate-900">
              {validation.areaSqFt.toLocaleString()} sq.ft · {validation.areaSqM} sq.m
            </span>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-500">Perimeter</span>
            <span className="font-mono tabular-nums text-slate-800">
              {formatLengthFromMm(validation.perimeterMm, displayUnit)} ({Math.round(validation.perimeterMm)} mm)
            </span>
          </div>
          {validation.errors.map((err, i) => (
            <div key={i} className="text-red-700 font-medium">
              Error: {err}
            </div>
          ))}
          {validation.warnings.map((w, i) => (
            <div key={i} className="text-amber-700">
              Note: {w}
            </div>
          ))}
        </div>

        {saveError && (
          <div className="text-xs text-red-700 bg-red-50 border border-red-200 rounded p-2">
            {saveError}
          </div>
        )}
        {saveOk && (
          <div className="text-xs text-emerald-700 bg-emerald-50 border border-emerald-200 rounded p-2">
            {saveOk}
          </div>
        )}

        <Button
          className="w-full"
          disabled={savePlotMutation.isPending || !validation.isValid}
          onClick={() => savePlotMutation.mutate()}
        >
          {savePlotMutation.isPending ? 'Saving Plot...' : 'Save Plot Geometry & Continue'}
        </Button>
      </Card>

      {/* Right: Interactive SVG Boundary Editor */}
      <Card className="xl:col-span-7 p-4 flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3">
          <div className="flex items-center gap-2">
            <Button
              size="sm"
              variant={addMode ? 'primary' : 'outline'}
              onClick={() => setAddMode((v) => !v)}
            >
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{addMode ? 'Click Canvas to Add Vertex' : 'Add Vertex Mode'}</span>
            </Button>
            <Button
              size="sm"
              variant="outline"
              disabled={!historyRef.current.canUndo}
              onClick={() => {
                const prev = historyRef.current.undo();
                setVertices(prev);
                syncSides(prev);
              }}
            >
              <Undo2 className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Undo</span>
            </Button>
            <Button
              size="sm"
              variant="outline"
              disabled={!historyRef.current.canRedo}
              onClick={() => {
                const next = historyRef.current.redo();
                setVertices(next);
                syncSides(next);
              }}
            >
              <Redo2 className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Redo</span>
            </Button>
          </div>
          <div className="flex items-center gap-1.5">
            <Button size="sm" variant="outline" aria-label="Zoom out" onClick={() => setZoom((z) => Math.max(0.4, z * 0.85))}>
              <ZoomOut className="w-3.5 h-3.5" />
            </Button>
            <span className="text-xs font-mono tabular-nums w-12 text-center">
              {Math.round(zoom * 100)}%
            </span>
            <Button size="sm" variant="outline" aria-label="Zoom in" onClick={() => setZoom((z) => Math.min(4, z * 1.15))}>
              <ZoomIn className="w-3.5 h-3.5" />
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                setZoom(1);
                setPanMm({ x: 0, y: 0 });
              }}
            >
              <Move className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Fit</span>
            </Button>
          </div>
        </div>

        <div className="relative flex-1 min-h-[460px] bg-slate-950 rounded border border-slate-800 overflow-hidden select-none">
          {/* North Compass Overlay */}
          <div className="absolute top-3 right-3 z-10 bg-slate-900/90 border border-slate-700 rounded px-2.5 py-1.5 flex items-center gap-2 text-xs text-slate-200 pointer-events-none">
            <Compass
              className="w-4 h-4 text-sky-400"
              style={{ transform: `rotate(${northAngleDeg}deg)` }}
            />
            <span className="font-mono">N {northAngleDeg}°</span>
          </div>

          <svg
            ref={svgRef}
            viewBox={viewBoxStr}
            className="w-full h-[480px] cursor-crosshair"
            onMouseDown={(e) => {
              if (e.button === 1 || e.shiftKey) {
                setIsPanning(true);
                panStartRef.current = { clientX: e.clientX, clientY: e.clientY, pan: panMm };
                return;
              }
              if (addMode && dragIdx === null) {
                const pt = clientToWorldMm(e.clientX, e.clientY);
                commitVertices([...vertices, pt]);
                setShapeType('USER_DEFINED');
              }
            }}
            onMouseMove={(e) => {
              if (isPanning && panStartRef.current && svgRef.current) {
                const rect = svgRef.current.getBoundingClientRect();
                const dxPx = e.clientX - panStartRef.current.clientX;
                const dyPx = e.clientY - panStartRef.current.clientY;
                const scaleX = bbox.width / zoom / rect.width;
                const scaleY = bbox.height / zoom / rect.height;
                setPanMm({
                  x: panStartRef.current.pan.x + dxPx * scaleX,
                  y: panStartRef.current.pan.y - dyPx * scaleY,
                });
                return;
              }
              if (dragIdx !== null) {
                const pt = clientToWorldMm(e.clientX, e.clientY);
                setVertices((prev) => prev.map((v, i) => (i === dragIdx ? pt : v)));
              }
            }}
            onMouseUp={() => {
              if (isPanning) setIsPanning(false);
              if (dragIdx !== null) {
                setDragIdx(null);
                commitVertices(vertices);
                setShapeType('IRREGULAR_POLYGON');
              }
            }}
          >
            {/* Subtle Architectural Grid */}
            <defs>
              <pattern id="plot-grid-1000" width="1000" height="1000" patternUnits="userSpaceOnUse">
                <path d="M 1000 0 L 0 0 0 1000" fill="none" stroke="#1e293b" strokeWidth="30" />
              </pattern>
            </defs>
            <rect
              x={bbox.minX - 50000}
              y={-(bbox.minY + bbox.height + 50000)}
              width={bbox.width + 100000}
              height={bbox.height + 100000}
              fill="url(#plot-grid-1000)"
            />

            {/* Plot Polygon */}
            <polygon
              points={vertices.map((v) => `${v.x},${-v.y}`).join(' ')}
              fill={validation.isValid ? 'rgba(56, 189, 248, 0.12)' : 'rgba(239, 68, 68, 0.16)'}
              stroke={validation.isValid ? '#38bdf8' : '#ef4444'}
              strokeWidth={110}
            />

            {/* Edge Dimension Callouts */}
            {vertices.map((a, idx) => {
              const b = vertices[(idx + 1) % vertices.length];
              const mx = (a.x + b.x) / 2;
              const my = -(a.y + b.y) / 2;
              const lenStr = formatLengthFromMm(distanceBetween(a, b), displayUnit);
              const side = sides[idx];
              return (
                <g key={`edge-${idx}`}>
                  {side?.isRoadFacing && (
                    <line
                      x1={a.x}
                      y1={-a.y}
                      x2={b.x}
                      y2={-b.y}
                      stroke="#f59e0b"
                      strokeWidth={160}
                      strokeDasharray="350 200"
                    />
                  )}
                  <text
                    x={mx}
                    y={my - 220}
                    textAnchor="middle"
                    fill="#e2e8f0"
                    fontSize={380}
                    fontFamily="monospace"
                  >
                    {lenStr} {side?.isRoadFacing ? '(ROAD)' : ''}
                  </text>
                </g>
              );
            })}

            {/* Draggable Vertices */}
            {vertices.map((v, idx) => (
              <g
                key={`v-${idx}`}
                className="cursor-grab"
                onMouseDown={(e) => {
                  e.stopPropagation();
                  setDragIdx(idx);
                }}
              >
                <circle cx={v.x} cy={-v.y} r={280} fill="#0f172a" stroke="#38bdf8" strokeWidth={85} />
                <text
                  x={v.x + 350}
                  y={-v.y - 250}
                  fill="#94a3b8"
                  fontSize={340}
                  fontFamily="monospace"
                >
                  V{idx + 1}
                </text>
              </g>
            ))}
          </svg>
        </div>

        <p className="text-xs text-slate-500">
          Drag vertices V1..V{vertices.length} (snaps to 100 mm increments) or hold Shift + drag to pan. Amber dashed line marks road-facing edge(s).
        </p>
      </Card>
    </div>
  );
}
