import { useEffect, useMemo, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Circle,
  Copy,
  DoorOpen,
  Eye,
  EyeOff,
  FlipHorizontal2,
  Grid3x3,
  History,
  Layers,
  Lock,
  Minus,
  MousePointer2,
  Move,
  Pentagon,
  Redo2,
  RotateCcw,
  RotateCw,
  Ruler,
  Save,
  Scissors,
  Square,
  Trash2,
  Type,
  Undo2,
  Unlock,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  boundingBox,
  distanceBetween,
  formatLengthFromMm,
  polygonAreaMm2,
  rotatePoint,
  roundMm,
} from '@orvexa/geometry-engine';
import {
  CommandHistory,
  joinCollinearWalls,
  projectOpeningOntoWall,
  snapPoint,
  splitWallAtPoint,
  wallLengthMm,
} from '@orvexa/drawing-core';
import type {
  CadLayerId,
  DoorDrawingObject,
  DrawingDocument,
  DrawingLayerConfig,
  DrawingObject,
  DrawingVersionRecord,
  PlotData,
  Point2D,
  RoomType,
  ValidationResultData,
  WallDrawingObject,
} from '@orvexa/shared-types';
import { api, ApiRequestError } from '../../lib/api';
import { Button, Card, Input, Label, Select } from '../../components/ui/primitives';

const ROOM_TYPE_OPTIONS: RoomType[] = [
  'LIVING',
  'DINING',
  'KITCHEN',
  'MASTER_BEDROOM',
  'BEDROOM',
  'BATHROOM',
  'POOJA',
  'STUDY',
  'HOME_OFFICE',
  'STORE',
  'UTILITY',
  'BALCONY',
  'TERRACE',
  'PARKING',
  'STAIRCASE',
  'LIFT',
  'COURTYARD',
  'LIGHT_WELL',
  'LAUNDRY',
];

type CadTool =
  | 'select'
  | 'move'
  | 'wall'
  | 'line'
  | 'rect'
  | 'polygon'
  | 'polyline'
  | 'circle'
  | 'arc'
  | 'door'
  | 'window'
  | 'staircase'
  | 'dimension'
  | 'text'
  | 'room'
  | 'split-wall'
  | 'join-walls';

function translateObject(obj: DrawingObject, dx: number, dy: number): DrawingObject {
  const shift = (p: Point2D): Point2D => ({ x: roundMm(p.x + dx), y: roundMm(p.y + dy) });
  switch (obj.type) {
    case 'wall':
    case 'line':
    case 'dimension':
      return { ...obj, start: shift(obj.start), end: shift(obj.end) };
    case 'door':
    case 'window':
    case 'text':
    case 'column':
      return { ...obj, position: shift(obj.position) };
    case 'staircase':
    case 'lift':
      return { ...obj, origin: shift(obj.origin) };
    case 'rect':
      return { ...obj, x: roundMm(obj.x + dx), y: roundMm(obj.y + dy) };
    case 'room':
      return { ...obj, polygon: obj.polygon.map(shift) };
    case 'polygon':
    case 'polyline':
      return { ...obj, points: obj.points.map(shift) };
    case 'circle':
    case 'arc':
      return { ...obj, center: shift(obj.center) };
  }
}

function objectAnchor(obj: DrawingObject): Point2D {
  switch (obj.type) {
    case 'wall':
    case 'line':
    case 'dimension':
      return obj.start;
    case 'door':
    case 'window':
    case 'text':
    case 'column':
      return obj.position;
    case 'staircase':
    case 'lift':
      return obj.origin;
    case 'rect':
      return { x: obj.x + obj.widthMm / 2, y: obj.y + obj.heightMm / 2 };
    case 'room':
      return obj.polygon[0] ?? { x: 0, y: 0 };
    case 'polygon':
    case 'polyline':
      return obj.points[0] ?? { x: 0, y: 0 };
    case 'circle':
    case 'arc':
      return obj.center;
  }
}

function rotateObject90(obj: DrawingObject, origin: Point2D): DrawingObject {
  const rot = (p: Point2D) => rotatePoint(p, origin, 90);
  switch (obj.type) {
    case 'wall':
    case 'line':
    case 'dimension':
      return { ...obj, start: rot(obj.start), end: rot(obj.end) };
    case 'door':
    case 'window':
      return { ...obj, position: rot(obj.position), angleDeg: (obj.angleDeg + 90) % 360 };
    case 'text':
    case 'column':
      return { ...obj, position: rot(obj.position), rotationDeg: (obj.rotationDeg + 90) % 360 };
    case 'staircase':
    case 'lift':
      return { ...obj, origin: rot(obj.origin), rotationDeg: (obj.rotationDeg + 90) % 360 };
    case 'rect': {
      const p1 = rot({ x: obj.x, y: obj.y });
      const p2 = rot({ x: obj.x + obj.widthMm, y: obj.y + obj.heightMm });
      return {
        ...obj,
        x: Math.min(p1.x, p2.x),
        y: Math.min(p1.y, p2.y),
        widthMm: obj.heightMm,
        heightMm: obj.widthMm,
      };
    }
    case 'room':
      return { ...obj, polygon: obj.polygon.map(rot) };
    case 'polygon':
    case 'polyline':
      return { ...obj, points: obj.points.map(rot) };
    case 'circle':
    case 'arc':
      return { ...obj, center: rot(obj.center) };
  }
}

function mirrorObjectX(obj: DrawingObject, axisX: number): DrawingObject {
  const mir = (p: Point2D): Point2D => ({ x: roundMm(2 * axisX - p.x), y: p.y });
  switch (obj.type) {
    case 'wall':
    case 'line':
    case 'dimension':
      return { ...obj, start: mir(obj.start), end: mir(obj.end) };
    case 'door':
    case 'window':
    case 'text':
    case 'column':
      return { ...obj, position: mir(obj.position) };
    case 'staircase':
    case 'lift':
      return { ...obj, origin: mir(obj.origin) };
    case 'rect':
      return { ...obj, x: roundMm(2 * axisX - (obj.x + obj.widthMm)) };
    case 'room':
      return { ...obj, polygon: obj.polygon.map(mir) };
    case 'polygon':
    case 'polyline':
      return { ...obj, points: obj.points.map(mir) };
    case 'circle':
    case 'arc':
      return { ...obj, center: mir(obj.center) };
  }
}

export function CadEditorStep({
  projectId,
  plot,
  onContinueToValidation,
}: {
  projectId: string;
  plot: PlotData | null;
  onContinueToValidation?: () => void;
}) {
  const queryClient = useQueryClient();

  const drawingsQuery = useQuery({
    queryKey: ['project-drawings', projectId],
    queryFn: () => api.get<DrawingDocument[]>(`/projects/${projectId}/drawings`),
  });

  const [activeFloorIdx, setActiveFloorIdx] = useState(0);
  const [ghostAdjacentFloor, setGhostAdjacentFloor] = useState(false);

  const serverDocs = drawingsQuery.data ?? [];
  const activeServerDoc = serverDocs[activeFloorIdx] ?? serverDocs[0] ?? null;

  const historyRef = useRef<CommandHistory<DrawingDocument> | null>(null);
  const [doc, setDoc] = useState<DrawingDocument | null>(null);
  const [dirty, setDirty] = useState(false);

  // Sync loaded floor doc into CommandHistory
  useEffect(() => {
    if (activeServerDoc) {
      historyRef.current = new CommandHistory<DrawingDocument>(activeServerDoc, 60);
      setDoc(structuredClone(activeServerDoc));
      setSelectedIds([]);
      setDirty(false);
    }
  }, [activeServerDoc?.id, activeServerDoc?.versionNumber]);

  const versionsQuery = useQuery({
    queryKey: ['drawing-versions', projectId, doc?.id],
    queryFn: () =>
      api.get<DrawingVersionRecord[]>(`/projects/${projectId}/drawings/${doc!.id}/versions`),
    enabled: Boolean(doc?.id),
  });

  // Tool & Snapping State
  const [tool, setTool] = useState<CadTool>('select');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [clipboard, setClipboard] = useState<DrawingObject[]>([]);
  const [showGrid, setShowGrid] = useState(true);
  const [gridSnap, setGridSnap] = useState(true);
  const [gridSizeMm, setGridSizeMm] = useState(250);
  const [endpointSnap, setEndpointSnap] = useState(true);
  const [midpointSnap, setMidpointSnap] = useState(true);
  const [orthoLock, setOrthoLock] = useState(false);

  // Drawing in-progress points
  const [draftPoints, setDraftPoints] = useState<Point2D[]>([]);
  const [cursorMm, setCursorMm] = useState<Point2D>({ x: 0, y: 0 });
  const [snapLabel, setSnapLabel] = useState<string>('FREE');
  const [joinFirstWallId, setJoinFirstWallId] = useState<string | null>(null);
  const [moveAnchorMm, setMoveAnchorMm] = useState<Point2D | null>(null);

  // Viewport Pan & Zoom
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [zoom, setZoom] = useState(1);
  const [panMm, setPanMm] = useState<Point2D>({ x: 0, y: 0 });
  const [isPanning, setIsPanning] = useState(false);
  const panStartRef = useRef<{ clientX: number; clientY: number; pan: Point2D } | null>(null);

  // Panels & Feedback
  const [showVersions, setShowVersions] = useState(false);
  const [commitMessage, setCommitMessage] = useState('');
  const [postEditValidation, setPostEditValidation] = useState<ValidationResultData | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const commitDoc = (updater: (prev: DrawingDocument) => DrawingDocument) => {
    if (!doc || !historyRef.current) return;
    const next = updater(structuredClone(doc));
    historyRef.current.push(next);
    setDoc(next);
    setDirty(true);
  };

  const saveMutation = useMutation({
    mutationFn: () =>
      api.patch<{ drawing: DrawingDocument; validation: ValidationResultData | null }>(
        `/projects/${projectId}/drawings/${doc!.id}`,
        {
          objects: doc!.objects,
          layers: doc!.layers,
          floorHeightMm: doc!.floorHeightMm,
          commitMessage: commitMessage.trim() || undefined,
        },
      ),
    onSuccess: (res) => {
      setPostEditValidation(res.validation);
      setCommitMessage('');
      setDirty(false);
      setStatusMessage(`Saved drawing v${res.drawing.versionNumber}.`);
      void queryClient.invalidateQueries({ queryKey: ['project-drawings', projectId] });
      void queryClient.invalidateQueries({ queryKey: ['drawing-versions', projectId, doc?.id] });
      void queryClient.invalidateQueries({ queryKey: ['project', projectId] });
    },
    onError: (err) => {
      setStatusMessage(err instanceof ApiRequestError ? err.message : 'Failed to save drawing.');
    },
  });

  const restoreVersionMutation = useMutation({
    mutationFn: (versionId: string) =>
      api.post<DrawingDocument>(`/projects/${projectId}/drawings/${doc!.id}/restore/${versionId}`),
    onSuccess: (restored) => {
      historyRef.current?.reset(restored);
      setDoc(structuredClone(restored));
      setDirty(false);
      setStatusMessage(`Restored snapshot as v${restored.versionNumber}.`);
      void queryClient.invalidateQueries({ queryKey: ['project-drawings', projectId] });
      void queryClient.invalidateQueries({ queryKey: ['drawing-versions', projectId, doc?.id] });
    },
  });

  const duplicateFloorMutation = useMutation({
    mutationFn: () =>
      api.post<DrawingDocument>(`/projects/${projectId}/drawings/${doc!.id}/duplicate`, {
        includeFurniture: false,
      }),
    onSuccess: (created) => {
      setStatusMessage(`Duplicated floor as "${created.floorLabel}".`);
      void queryClient.invalidateQueries({ queryKey: ['project-drawings', projectId] });
      void queryClient.invalidateQueries({ queryKey: ['project', projectId] });
      setActiveFloorIdx(serverDocs.length);
    },
    onError: (err) => {
      setStatusMessage(
        err instanceof ApiRequestError ? err.message : 'Unable to duplicate floor.',
      );
    },
  });

  const addFloorMutation = useMutation({
    mutationFn: () => api.post<DrawingDocument>(`/projects/${projectId}/drawings/floors`, {}),
    onSuccess: (created) => {
      setStatusMessage(`Added blank floor "${created.floorLabel}".`);
      void queryClient.invalidateQueries({ queryKey: ['project-drawings', projectId] });
      void queryClient.invalidateQueries({ queryKey: ['project', projectId] });
      setActiveFloorIdx(serverDocs.length);
    },
    onError: (err) => {
      setStatusMessage(err instanceof ApiRequestError ? err.message : 'Unable to add floor.');
    },
  });

  // Compute bounding viewBox
  const worldBounds = useMemo(() => {
    const pts: Point2D[] = [...(plot?.verticesMm ?? [])];
    for (const o of doc?.objects ?? []) {
      if (o.type === 'wall' || o.type === 'line' || o.type === 'dimension') {
        pts.push(o.start, o.end);
      } else if (o.type === 'rect') {
        pts.push({ x: o.x, y: o.y }, { x: o.x + o.widthMm, y: o.y + o.heightMm });
      } else if (o.type === 'room') {
        pts.push(...o.polygon);
      }
    }
    const b = boundingBox(pts.length > 0 ? pts : [{ x: 0, y: 0 }, { x: 12000, y: 15000 }]);
    const pad = Math.max(3000, Math.max(b.widthMm, b.heightMm) * 0.25);
    return {
      minX: b.minX - pad,
      minY: b.minY - pad,
      width: Math.max(8000, b.widthMm + pad * 2),
      height: Math.max(8000, b.heightMm + pad * 2),
    };
  }, [plot, doc]);

  const viewBoxStr = useMemo(() => {
    const w = worldBounds.width / zoom;
    const h = worldBounds.height / zoom;
    const cx = worldBounds.minX + worldBounds.width / 2 - panMm.x;
    const cy = worldBounds.minY + worldBounds.height / 2 - panMm.y;
    return `${cx - w / 2} ${-(cy + h / 2)} ${w} ${h}`;
  }, [worldBounds, zoom, panMm]);

  const screenToWorldMm = (clientX: number, clientY: number): Point2D => {
    const svg = svgRef.current;
    if (!svg) return { x: 0, y: 0 };
    const rect = svg.getBoundingClientRect();
    const w = worldBounds.width / zoom;
    const h = worldBounds.height / zoom;
    const cx = worldBounds.minX + worldBounds.width / 2 - panMm.x;
    const cy = worldBounds.minY + worldBounds.height / 2 - panMm.y;
    const vbX = cx - w / 2;
    const vbY = -(cy + h / 2);
    return {
      x: roundMm(vbX + ((clientX - rect.left) / rect.width) * w),
      y: roundMm(-(vbY + ((clientY - rect.top) / rect.height) * h)),
    };
  };

  const layerMap = useMemo(() => {
    const map = new Map<CadLayerId, DrawingLayerConfig>();
    for (const l of doc?.layers ?? []) map.set(l.id, l);
    return map;
  }, [doc]);

  const isLayerVisible = (layerId: CadLayerId) => layerMap.get(layerId)?.visible ?? true;
  const isLayerLocked = (layerId: CadLayerId) => layerMap.get(layerId)?.locked ?? false;

  const selectedObj = useMemo(() => {
    if (!doc || selectedIds.length !== 1) return null;
    return doc.objects.find((o) => o.id === selectedIds[0]) ?? null;
  }, [doc, selectedIds]);

  const findNearestWall = (pt: Point2D): WallDrawingObject | null => {
    if (!doc) return null;
    let best: WallDrawingObject | null = null;
    let bestDist = 450;
    for (const o of doc.objects) {
      if (o.type !== 'wall') continue;
      // distance to midpoint/projected segment
      const proj = projectOpeningOntoWall(o, pt);
      const d = distanceBetween(pt, proj.position);
      if (d < bestDist) {
        bestDist = d;
        best = o;
      }
    }
    return best;
  };

  const handleCanvasClick = (pt: Point2D, shiftKey: boolean) => {
    if (!doc) return;

    if (tool === 'select') {
      if (!shiftKey) setSelectedIds([]);
      return;
    }

    if (tool === 'move') {
      if (selectedIds.length === 0) return;
      if (!moveAnchorMm) {
        setMoveAnchorMm(pt);
        setStatusMessage('Click destination point to complete move.');
      } else {
        const dx = pt.x - moveAnchorMm.x;
        const dy = pt.y - moveAnchorMm.y;
        commitDoc((prev) => ({
          ...prev,
          objects: prev.objects.map((o) =>
            selectedIds.includes(o.id) && !isLayerLocked(o.layer) ? translateObject(o, dx, dy) : o,
          ),
        }));
        setMoveAnchorMm(null);
        setStatusMessage('Moved selected object(s).');
      }
      return;
    }

    if (tool === 'wall' || tool === 'line' || tool === 'dimension') {
      if (draftPoints.length === 0) {
        setDraftPoints([pt]);
      } else {
        const start = draftPoints[0];
        if (distanceBetween(start, pt) < 50) return;
        const id = `${tool}-${Date.now()}`;
        const newObj: DrawingObject =
          tool === 'wall'
            ? {
                id,
                type: 'wall',
                layer: 'internal-walls',
                unit: 'mm',
                start,
                end: pt,
                thicknessMm: 150,
                isExternal: false,
              }
            : tool === 'line'
              ? { id, type: 'line', layer: 'site-elements', unit: 'mm', start, end: pt }
              : {
                  id,
                  type: 'dimension',
                  layer: 'dimensions',
                  unit: 'mm',
                  start,
                  end: pt,
                  offsetMm: 350,
                };
        commitDoc((prev) => ({ ...prev, objects: [...prev.objects, newObj] }));
        setDraftPoints([]);
        setSelectedIds([id]);
      }
      return;
    }

    if (tool === 'rect' || tool === 'room') {
      if (draftPoints.length === 0) {
        setDraftPoints([pt]);
      } else {
        const a = draftPoints[0];
        const x = Math.min(a.x, pt.x);
        const y = Math.min(a.y, pt.y);
        const w = Math.max(300, Math.abs(pt.x - a.x));
        const h = Math.max(300, Math.abs(pt.y - a.y));
        const id = `${tool}-${Date.now()}`;
        const newObj: DrawingObject =
          tool === 'rect'
            ? { id, type: 'rect', layer: 'furniture', unit: 'mm', x, y, widthMm: w, heightMm: h }
            : {
                id,
                type: 'room',
                layer: 'room-labels',
                unit: 'mm',
                name: 'Custom Room',
                roomType: 'BEDROOM',
                floorLevel: doc.floorLevel,
                polygon: [
                  { x, y },
                  { x: x + w, y },
                  { x: x + w, y: y + h },
                  { x, y: y + h },
                ],
                areaMm2: Math.round(w * h),
                widthMm: w,
                depthMm: h,
              };
        commitDoc((prev) => ({ ...prev, objects: [...prev.objects, newObj] }));
        setDraftPoints([]);
        setSelectedIds([id]);
      }
      return;
    }

    if (tool === 'circle' || tool === 'arc') {
      if (draftPoints.length === 0) {
        setDraftPoints([pt]);
      } else {
        const center = draftPoints[0];
        const radiusMm = Math.max(150, distanceBetween(center, pt));
        const id = `${tool}-${Date.now()}`;
        const newObj: DrawingObject =
          tool === 'circle'
            ? { id, type: 'circle', layer: 'site-elements', unit: 'mm', center, radiusMm }
            : {
                id,
                type: 'arc',
                layer: 'site-elements',
                unit: 'mm',
                center,
                radiusMm,
                startAngleDeg: 0,
                endAngleDeg: 90,
              };
        commitDoc((prev) => ({ ...prev, objects: [...prev.objects, newObj] }));
        setDraftPoints([]);
        setSelectedIds([id]);
      }
      return;
    }

    if (tool === 'polygon' || tool === 'polyline') {
      setDraftPoints((prev) => [...prev, pt]);
      return;
    }

    if (tool === 'door' || tool === 'window') {
      const host = findNearestWall(pt);
      const proj = host ? projectOpeningOntoWall(host, pt) : { position: pt, angleDeg: 0 };
      const id = `${tool}-${Date.now()}`;
      const newObj: DrawingObject =
        tool === 'door'
          ? {
              id,
              type: 'door',
              layer: 'doors',
              unit: 'mm',
              hostWallId: host?.id ?? null,
              position: proj.position,
              angleDeg: proj.angleDeg,
              widthMm: 900,
              swingDirection: 'LEFT_IN',
            }
          : {
              id,
              type: 'window',
              layer: 'windows',
              unit: 'mm',
              hostWallId: host?.id ?? null,
              position: proj.position,
              angleDeg: proj.angleDeg,
              widthMm: 1200,
              sillHeightMm: 900,
              lintelHeightMm: 2100,
            };
      commitDoc((prev) => ({ ...prev, objects: [...prev.objects, newObj] }));
      setSelectedIds([id]);
      return;
    }

    if (tool === 'staircase') {
      const id = `stair-${Date.now()}`;
      commitDoc((prev) => ({
        ...prev,
        objects: [
          ...prev.objects,
          {
            id,
            type: 'staircase',
            layer: 'staircases',
            unit: 'mm',
            origin: pt,
            widthMm: 2100,
            lengthMm: 3600,
            rotationDeg: 0,
            flightCount: 2,
            riserCount: 18,
          },
        ],
      }));
      setSelectedIds([id]);
      return;
    }

    if (tool === 'text') {
      const id = `txt-${Date.now()}`;
      commitDoc((prev) => ({
        ...prev,
        objects: [
          ...prev.objects,
          {
            id,
            type: 'text',
            layer: 'room-labels',
            unit: 'mm',
            position: pt,
            text: 'NOTE',
            fontSizeMm: 240,
            rotationDeg: 0,
          },
        ],
      }));
      setSelectedIds([id]);
    }
  };

  const finishMultiPointShape = () => {
    if (!doc || draftPoints.length < 2) {
      setDraftPoints([]);
      return;
    }
    const id = `${tool}-${Date.now()}`;
    const newObj: DrawingObject =
      tool === 'polygon' && draftPoints.length >= 3
        ? {
            id,
            type: 'polygon',
            layer: 'site-elements',
            unit: 'mm',
            points: draftPoints,
            closed: true,
          }
        : {
            id,
            type: 'polyline',
            layer: 'site-elements',
            unit: 'mm',
            points: draftPoints,
          };
    commitDoc((prev) => ({ ...prev, objects: [...prev.objects, newObj] }));
    setDraftPoints([]);
    setSelectedIds([id]);
  };

  const handleObjectClick = (obj: DrawingObject, pt: Point2D, shiftKey: boolean) => {
    if (!doc) return;
    if (isLayerLocked(obj.layer)) {
      setStatusMessage(`Layer "${obj.layer}" is locked.`);
      return;
    }

    if (tool === 'split-wall' && obj.type === 'wall') {
      const res = splitWallAtPoint(obj, pt, `${obj.id}-a-${Date.now()}`, `${obj.id}-b-${Date.now()}`);
      if (!res) {
        setStatusMessage('Click directly along the wall segment to split.');
        return;
      }
      commitDoc((prev) => ({
        ...prev,
        objects: prev.objects.flatMap((o) => (o.id === obj.id ? res : [o])),
      }));
      setStatusMessage('Wall split into two editable segments.');
      return;
    }

    if (tool === 'join-walls' && obj.type === 'wall') {
      if (!joinFirstWallId) {
        setJoinFirstWallId(obj.id);
        setSelectedIds([obj.id]);
        setStatusMessage('Select second collinear touching wall to join.');
        return;
      }
      const first = doc.objects.find((o): o is WallDrawingObject => o.id === joinFirstWallId && o.type === 'wall');
      if (!first || first.id === obj.id) {
        setJoinFirstWallId(null);
        return;
      }
      const joined = joinCollinearWalls(first, obj, `wall-joined-${Date.now()}`);
      if (!joined) {
        setStatusMessage('Walls must be collinear and touch within 50 mm to join.');
        setJoinFirstWallId(null);
        return;
      }
      commitDoc((prev) => ({
        ...prev,
        objects: [...prev.objects.filter((o) => o.id !== first.id && o.id !== obj.id), joined],
      }));
      setJoinFirstWallId(null);
      setSelectedIds([joined.id]);
      setStatusMessage('Joined collinear walls.');
      return;
    }

    if (tool === 'select' || tool === 'move') {
      setSelectedIds((prev) =>
        shiftKey
          ? prev.includes(obj.id)
            ? prev.filter((id) => id !== obj.id)
            : [...prev, obj.id]
          : [obj.id],
      );
    }
  };

  const deleteSelected = () => {
    if (!doc || selectedIds.length === 0) return;
    commitDoc((prev) => ({
      ...prev,
      objects: prev.objects.filter((o) => !selectedIds.includes(o.id) || isLayerLocked(o.layer)),
    }));
    setSelectedIds([]);
  };

  const updateSelectedObject = (patch: Partial<DrawingObject>) => {
    if (!doc || selectedIds.length !== 1) return;
    commitDoc((prev) => ({
      ...prev,
      objects: prev.objects.map((o) =>
        o.id === selectedIds[0] ? ({ ...o, ...patch } as DrawingObject) : o,
      ),
    }));
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;

      if (e.key === 'Escape') {
        setDraftPoints([]);
        setMoveAnchorMm(null);
        setJoinFirstWallId(null);
        setSelectedIds([]);
        return;
      }

      if ((e.key === 'Delete' || e.key === 'Backspace') && selectedIds.length > 0) {
        e.preventDefault();
        deleteSelected();
        return;
      }

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !e.shiftKey) {
        if (historyRef.current?.canUndo) {
          e.preventDefault();
          setDoc(historyRef.current.undo());
          setDirty(true);
        }
        return;
      }

      if (
        (e.ctrlKey || e.metaKey) &&
        (e.key.toLowerCase() === 'y' || (e.shiftKey && e.key.toLowerCase() === 'z'))
      ) {
        if (historyRef.current?.canRedo) {
          e.preventDefault();
          setDoc(historyRef.current.redo());
          setDirty(true);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  if (drawingsQuery.isLoading || !doc) {
    return <Card className="p-6 text-sm text-slate-500">Loading CAD workspace...</Card>;
  }

  const adjacentDoc =
    ghostAdjacentFloor && serverDocs.length > 1
      ? serverDocs[activeFloorIdx > 0 ? activeFloorIdx - 1 : 1]
      : null;

  const toolButtons: Array<{ id: CadTool; label: string; icon: typeof MousePointer2 }> = [
    { id: 'select', label: 'Select', icon: MousePointer2 },
    { id: 'move', label: 'Move', icon: Move },
    { id: 'wall', label: 'Wall', icon: Minus },
    { id: 'door', label: 'Door', icon: DoorOpen },
    { id: 'window', label: 'Window', icon: Square },
    { id: 'room', label: 'Room', icon: Square },
    { id: 'staircase', label: 'Stair', icon: Layers },
    { id: 'dimension', label: 'Dim', icon: Ruler },
    { id: 'text', label: 'Text', icon: Type },
    { id: 'line', label: 'Line', icon: Minus },
    { id: 'rect', label: 'Rect', icon: Square },
    { id: 'polygon', label: 'Poly', icon: Pentagon },
    { id: 'polyline', label: 'Pline', icon: Pentagon },
    { id: 'circle', label: 'Circle', icon: Circle },
    { id: 'arc', label: 'Arc', icon: Circle },
    { id: 'split-wall', label: 'Split', icon: Scissors },
    { id: 'join-walls', label: 'Join', icon: Copy },
  ];

  return (
    <div className="space-y-4">
      {/* Floor Tabs & Primary Save Bar */}
      <Card className="p-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          {serverDocs.map((d, idx) => (
            <button
              key={d.id}
              type="button"
              onClick={() => setActiveFloorIdx(idx)}
              className={`px-3 py-1.5 rounded text-xs font-medium cursor-pointer ${
                idx === activeFloorIdx
                  ? 'bg-blue-700 text-white'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              {d.floorLabel} (v{d.versionNumber})
            </button>
          ))}
          <Button
            size="sm"
            variant="outline"
            onClick={() => duplicateFloorMutation.mutate()}
            disabled={duplicateFloorMutation.isPending}
            title="Duplicate active floor walls & layout to a new floor"
          >
            <Copy className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{duplicateFloorMutation.isPending ? 'Copying...' : 'Duplicate Floor'}</span>
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={() => addFloorMutation.mutate()}
            disabled={addFloorMutation.isPending}
          >
            <span>+ Add Floor</span>
          </Button>
          {serverDocs.length > 1 && (
            <label className="flex items-center gap-1.5 text-xs text-slate-700 ml-2 cursor-pointer">
              <input
                type="checkbox"
                checked={ghostAdjacentFloor}
                onChange={(e) => setGhostAdjacentFloor(e.target.checked)}
              />
              <span>Ghost adjacent floor</span>
            </label>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <label className="flex items-center gap-1.5 text-xs text-slate-600">
            <span>Floor Ht (mm)</span>
            <input
              type="number"
              min={2400}
              max={5000}
              step={50}
              aria-label="Floor height mm"
              value={doc.floorHeightMm}
              onChange={(e) => {
                const val = Math.max(2400, Math.min(5000, Number(e.target.value) || 3000));
                commitDoc((prev) => ({ ...prev, floorHeightMm: val }));
              }}
              className="h-8 w-20 rounded border border-slate-300 px-2 text-xs font-mono tabular-nums"
            />
          </label>
          <input
            aria-label="Revision note"
            placeholder="Commit note (optional)"
            value={commitMessage}
            onChange={(e) => setCommitMessage(e.target.value)}
            className="h-8 rounded border border-slate-300 px-2.5 text-xs w-44"
          />
          <Button
            size="sm"
            variant="outline"
            onClick={() => setShowVersions((v) => !v)}
          >
            <History className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Versions ({(versionsQuery.data ?? []).length})</span>
          </Button>
          <Button
            size="sm"
            onClick={() => saveMutation.mutate()}
            disabled={saveMutation.isPending}
          >
            <Save className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{saveMutation.isPending ? 'Saving...' : dirty ? 'Save CAD*' : 'Save CAD'}</span>
          </Button>
          {onContinueToValidation && (
            <Button size="sm" variant="secondary" onClick={onContinueToValidation}>
              Validate & Elevations
            </Button>
          )}
        </div>
      </Card>

      {/* Tool Palette + Snapping Toolbar */}
      <Card className="p-2.5 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1">
          {toolButtons.map((tb) => {
            const Icon = tb.icon;
            return (
              <button
                key={tb.id}
                type="button"
                onClick={() => {
                  setTool(tb.id);
                  setDraftPoints([]);
                  setMoveAnchorMm(null);
                  setJoinFirstWallId(null);
                }}
                className={`inline-flex items-center gap-1 px-2 py-1 rounded text-xs font-medium cursor-pointer ${
                  tool === tb.id
                    ? 'bg-slate-900 text-white'
                    : 'bg-white text-slate-700 hover:bg-slate-100 border border-slate-200'
                }`}
              >
                <Icon className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{tb.label}</span>
              </button>
            );
          })}
          {(tool === 'polygon' || tool === 'polyline') && draftPoints.length >= 2 && (
            <Button size="sm" onClick={finishMultiPointShape}>
              Finish {tool}
            </Button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          <Button
            size="sm"
            variant="outline"
            disabled={!historyRef.current?.canUndo}
            onClick={() => {
              if (!historyRef.current) return;
              setDoc(historyRef.current.undo());
              setDirty(true);
            }}
          >
            <Undo2 className="w-3.5 h-3.5" aria-hidden="true" />
          </Button>
          <Button
            size="sm"
            variant="outline"
            disabled={!historyRef.current?.canRedo}
            onClick={() => {
              if (!historyRef.current) return;
              setDoc(historyRef.current.redo());
              setDirty(true);
            }}
          >
            <Redo2 className="w-3.5 h-3.5" aria-hidden="true" />
          </Button>
          <Button
            size="sm"
            variant="outline"
            disabled={selectedIds.length === 0}
            title="Copy selected"
            onClick={() => setClipboard(doc.objects.filter((o) => selectedIds.includes(o.id)))}
          >
            <Copy className="w-3.5 h-3.5" />
          </Button>
          <Button
            size="sm"
            variant="outline"
            disabled={clipboard.length === 0}
            onClick={() => {
              const pasted = clipboard.map((o, idx) =>
                translateObject({ ...o, id: `${o.type}-cp-${Date.now()}-${idx}` }, 600, 600),
              );
              commitDoc((prev) => ({ ...prev, objects: [...prev.objects, ...pasted] }));
              setSelectedIds(pasted.map((p) => p.id));
            }}
          >
            Paste
          </Button>
          <Button
            size="sm"
            variant="outline"
            disabled={selectedIds.length === 0}
            title="Rotate selected 90°"
            onClick={() => {
              const first = doc.objects.find((o) => selectedIds.includes(o.id));
              if (!first) return;
              const origin = objectAnchor(first);
              commitDoc((prev) => ({
                ...prev,
                objects: prev.objects.map((o) =>
                  selectedIds.includes(o.id) ? rotateObject90(o, origin) : o,
                ),
              }));
            }}
          >
            <RotateCw className="w-3.5 h-3.5" />
          </Button>
          <Button
            size="sm"
            variant="outline"
            disabled={selectedIds.length === 0}
            title="Mirror selected horizontally"
            onClick={() => {
              const first = doc.objects.find((o) => selectedIds.includes(o.id));
              if (!first) return;
              const axisX = objectAnchor(first).x;
              commitDoc((prev) => ({
                ...prev,
                objects: prev.objects.map((o) =>
                  selectedIds.includes(o.id) ? mirrorObjectX(o, axisX) : o,
                ),
              }));
            }}
          >
            <FlipHorizontal2 className="w-3.5 h-3.5" />
          </Button>
          <Button
            size="sm"
            variant="outline"
            disabled={selectedIds.length === 0}
            title="Delete selected"
            onClick={deleteSelected}
          >
            <Trash2 className="w-3.5 h-3.5 text-red-600" />
          </Button>
        </div>
      </Card>

      {/* Main Workspace Grid: Canvas + Right Inspector/Layers */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
        <Card className="xl:col-span-9 p-3 space-y-2">
          {/* Precision & Snap Controls */}
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-700 pb-2 border-b border-slate-200">
            <div className="flex flex-wrap items-center gap-3">
              <label className="flex items-center gap-1 cursor-pointer">
                <input type="checkbox" checked={showGrid} onChange={(e) => setShowGrid(e.target.checked)} />
                <Grid3x3 className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Grid</span>
              </label>
              <label className="flex items-center gap-1 cursor-pointer">
                <input type="checkbox" checked={gridSnap} onChange={(e) => setGridSnap(e.target.checked)} />
                <span>Grid Snap</span>
              </label>
              <select
                aria-label="Grid snap step mm"
                value={gridSizeMm}
                onChange={(e) => setGridSizeMm(Number(e.target.value))}
                className="border border-slate-300 rounded px-1.5 py-0.5 bg-white font-mono"
              >
                <option value={100}>100 mm</option>
                <option value={250}>250 mm</option>
                <option value={500}>500 mm</option>
              </select>
              <label className="flex items-center gap-1 cursor-pointer">
                <input
                  type="checkbox"
                  checked={endpointSnap}
                  onChange={(e) => setEndpointSnap(e.target.checked)}
                />
                <span>Endpoint</span>
              </label>
              <label className="flex items-center gap-1 cursor-pointer">
                <input
                  type="checkbox"
                  checked={midpointSnap}
                  onChange={(e) => setMidpointSnap(e.target.checked)}
                />
                <span>Midpoint</span>
              </label>
              <label className="flex items-center gap-1 cursor-pointer">
                <input type="checkbox" checked={orthoLock} onChange={(e) => setOrthoLock(e.target.checked)} />
                <span>Ortho</span>
              </label>
            </div>

            <div className="flex items-center gap-1.5">
              <Button size="sm" variant="outline" onClick={() => setZoom((z) => Math.max(0.4, z * 0.85))}>
                <ZoomOut className="w-3.5 h-3.5" />
              </Button>
              <span className="font-mono tabular-nums w-11 text-center">{Math.round(zoom * 100)}%</span>
              <Button size="sm" variant="outline" onClick={() => setZoom((z) => Math.min(5, z * 1.15))}>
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
                Fit
              </Button>
            </div>
          </div>

          {/* Vector CAD Canvas */}
          <div className="relative bg-slate-950 rounded border border-slate-800 overflow-hidden">
            <svg
              ref={svgRef}
              viewBox={viewBoxStr}
              className="w-full h-[540px] cursor-crosshair"
              onMouseDown={(e) => {
                if (e.button === 1 || e.shiftKey) {
                  setIsPanning(true);
                  panStartRef.current = { clientX: e.clientX, clientY: e.clientY, pan: panMm };
                  return;
                }
                const raw = screenToWorldMm(e.clientX, e.clientY);
                const snapped = snapPoint(raw, doc.objects, {
                  gridSnap,
                  gridSizeMm,
                  endpointSnap,
                  midpointSnap,
                  orthoLock,
                  anchorPoint: draftPoints[draftPoints.length - 1] ?? moveAnchorMm,
                });
                handleCanvasClick(snapped.point, e.shiftKey);
              }}
              onMouseMove={(e) => {
                if (isPanning && panStartRef.current && svgRef.current) {
                  const rect = svgRef.current.getBoundingClientRect();
                  const dxPx = e.clientX - panStartRef.current.clientX;
                  const dyPx = e.clientY - panStartRef.current.clientY;
                  const scaleX = worldBounds.width / zoom / rect.width;
                  const scaleY = worldBounds.height / zoom / rect.height;
                  setPanMm({
                    x: panStartRef.current.pan.x + dxPx * scaleX,
                    y: panStartRef.current.pan.y - dyPx * scaleY,
                  });
                  return;
                }
                const raw = screenToWorldMm(e.clientX, e.clientY);
                const snapped = snapPoint(raw, doc.objects, {
                  gridSnap,
                  gridSizeMm,
                  endpointSnap,
                  midpointSnap,
                  orthoLock,
                  anchorPoint: draftPoints[draftPoints.length - 1] ?? moveAnchorMm,
                });
                setCursorMm(snapped.point);
                setSnapLabel(snapped.snapType);
              }}
              onMouseUp={() => setIsPanning(false)}
            >
              {showGrid && (
                <>
                  <defs>
                    <pattern id="cad-grid" width={gridSizeMm * 4} height={gridSizeMm * 4} patternUnits="userSpaceOnUse">
                      <path
                        d={`M ${gridSizeMm * 4} 0 L 0 0 0 ${gridSizeMm * 4}`}
                        fill="none"
                        stroke="#1e293b"
                        strokeWidth={25}
                      />
                    </pattern>
                  </defs>
                  <rect
                    x={worldBounds.minX - 50000}
                    y={-(worldBounds.minY + worldBounds.height + 50000)}
                    width={worldBounds.width + 100000}
                    height={worldBounds.height + 100000}
                    fill="url(#cad-grid)"
                  />
                </>
              )}

              {/* Plot Boundary */}
              {plot && isLayerVisible('plot-boundary') && (
                <polygon
                  points={plot.verticesMm.map((p) => `${p.x},${-p.y}`).join(' ')}
                  fill="none"
                  stroke="#0ea5e9"
                  strokeWidth={80}
                  strokeDasharray="300 150"
                />
              )}

              {/* Adjacent Floor Ghost Overlay */}
              {adjacentDoc &&
                adjacentDoc.objects
                  .filter((o) => o.type === 'wall')
                  .map((w) => {
                    const wall = w as WallDrawingObject;
                    return (
                      <line
                        key={`ghost-${wall.id}`}
                        x1={wall.start.x}
                        y1={-wall.start.y}
                        x2={wall.end.x}
                        y2={-wall.end.y}
                        stroke="#475569"
                        strokeOpacity={0.35}
                        strokeWidth={wall.thicknessMm}
                        strokeDasharray="200 150"
                      />
                    );
                  })}

              {/* Editable Drawing Objects */}
              {doc.objects.map((obj) => {
                if (!isLayerVisible(obj.layer)) return null;
                const isSel = selectedIds.includes(obj.id);
                const layerColor = layerMap.get(obj.layer)?.color ?? '#e2e8f0';
                const strokeColor = isSel ? '#38bdf8' : layerColor;

                const onObjMouseDown = (e: React.MouseEvent) => {
                  if (tool === 'select' || tool === 'move' || tool === 'split-wall' || tool === 'join-walls') {
                    e.stopPropagation();
                    const pt = screenToWorldMm(e.clientX, e.clientY);
                    handleObjectClick(obj, pt, e.shiftKey);
                  }
                };

                if (obj.type === 'room') {
                  const rb = boundingBox(obj.polygon);
                  return (
                    <g key={obj.id} onMouseDown={onObjMouseDown} className="cursor-pointer">
                      <polygon
                        points={obj.polygon.map((p) => `${p.x},${-p.y}`).join(' ')}
                        fill={isSel ? 'rgba(56, 189, 248, 0.22)' : 'rgba(148, 163, 184, 0.08)'}
                        stroke={isSel ? '#38bdf8' : '#334155'}
                        strokeWidth={isSel ? 80 : 30}
                      />
                      <text
                        x={rb.minX + rb.widthMm / 2}
                        y={-(rb.minY + rb.heightMm / 2)}
                        textAnchor="middle"
                        dominantBaseline="middle"
                        fill="#e2e8f0"
                        fontSize={240}
                        fontFamily="sans-serif"
                      >
                        {obj.name}
                      </text>
                      <text
                        x={rb.minX + rb.widthMm / 2}
                        y={-(rb.minY + rb.heightMm / 2) + 280}
                        textAnchor="middle"
                        dominantBaseline="middle"
                        fill="#94a3b8"
                        fontSize={170}
                        fontFamily="monospace"
                      >
                        {formatLengthFromMm(obj.widthMm, doc.displayUnit)} ×{' '}
                        {formatLengthFromMm(obj.depthMm, doc.displayUnit)}
                      </text>
                    </g>
                  );
                }

                if (obj.type === 'wall') {
                  return (
                    <line
                      key={obj.id}
                      onMouseDown={onObjMouseDown}
                      x1={obj.start.x}
                      y1={-obj.start.y}
                      x2={obj.end.x}
                      y2={-obj.end.y}
                      stroke={strokeColor}
                      strokeWidth={obj.thicknessMm}
                      strokeLinecap="square"
                      className="cursor-pointer"
                    />
                  );
                }

                if (obj.type === 'line') {
                  return (
                    <line
                      key={obj.id}
                      onMouseDown={onObjMouseDown}
                      x1={obj.start.x}
                      y1={-obj.start.y}
                      x2={obj.end.x}
                      y2={-obj.end.y}
                      stroke={strokeColor}
                      strokeWidth={60}
                      className="cursor-pointer"
                    />
                  );
                }

                if (obj.type === 'door') {
                  const r = obj.widthMm;
                  return (
                    <g
                      key={obj.id}
                      transform={`translate(${obj.position.x}, ${-obj.position.y}) rotate(${-obj.angleDeg})`}
                      onMouseDown={onObjMouseDown}
                      className="cursor-pointer"
                    >
                      <line x1={-r / 2} y1={0} x2={r / 2} y2={0} stroke="#0f172a" strokeWidth={250} />
                      <line x1={-r / 2} y1={0} x2={-r / 2} y2={-r} stroke={strokeColor} strokeWidth={55} />
                      <path
                        d={`M ${-r / 2} ${-r} A ${r} ${r} 0 0 1 ${r / 2} 0`}
                        fill="none"
                        stroke={strokeColor}
                        strokeWidth={35}
                        strokeDasharray="100 80"
                      />
                    </g>
                  );
                }

                if (obj.type === 'window') {
                  const w = obj.widthMm;
                  return (
                    <g
                      key={obj.id}
                      transform={`translate(${obj.position.x}, ${-obj.position.y}) rotate(${-obj.angleDeg})`}
                      onMouseDown={onObjMouseDown}
                      className="cursor-pointer"
                    >
                      <rect
                        x={-w / 2}
                        y={-110}
                        width={w}
                        height={220}
                        fill="#0f172a"
                        stroke={strokeColor}
                        strokeWidth={55}
                      />
                      <line x1={-w / 2} y1={0} x2={w / 2} y2={0} stroke={strokeColor} strokeWidth={35} />
                    </g>
                  );
                }

                if (obj.type === 'staircase') {
                  const treads = Math.max(4, Math.floor(obj.riserCount / 2));
                  return (
                    <g
                      key={obj.id}
                      transform={`translate(${obj.origin.x}, ${-obj.origin.y}) rotate(${-obj.rotationDeg})`}
                      onMouseDown={onObjMouseDown}
                      className="cursor-pointer"
                    >
                      <rect
                        x={0}
                        y={-obj.lengthMm}
                        width={obj.widthMm}
                        height={obj.lengthMm}
                        fill="rgba(255,255,255,0.04)"
                        stroke={strokeColor}
                        strokeWidth={55}
                      />
                      {Array.from({ length: treads }).map((_, idx) => {
                        const ty = -(idx + 1) * (obj.lengthMm / (treads + 1));
                        return (
                          <line
                            key={idx}
                            x1={0}
                            y1={ty}
                            x2={obj.widthMm}
                            y2={ty}
                            stroke={strokeColor}
                            strokeWidth={30}
                          />
                        );
                      })}
                    </g>
                  );
                }

                if (obj.type === 'dimension') {
                  const mx = (obj.start.x + obj.end.x) / 2;
                  const my = -(obj.start.y + obj.end.y) / 2;
                  return (
                    <g key={obj.id} onMouseDown={onObjMouseDown} className="cursor-pointer">
                      <line
                        x1={obj.start.x}
                        y1={-obj.start.y}
                        x2={obj.end.x}
                        y2={-obj.end.y}
                        stroke={strokeColor}
                        strokeWidth={35}
                      />
                      <text
                        x={mx}
                        y={my - 140}
                        textAnchor="middle"
                        fill={strokeColor}
                        fontSize={210}
                        fontFamily="monospace"
                      >
                        {obj.labelOverride ||
                          formatLengthFromMm(distanceBetween(obj.start, obj.end), doc.displayUnit)}
                      </text>
                    </g>
                  );
                }

                if (obj.type === 'text') {
                  return (
                    <text
                      key={obj.id}
                      onMouseDown={onObjMouseDown}
                      x={obj.position.x}
                      y={-obj.position.y}
                      fill={strokeColor}
                      fontSize={obj.fontSizeMm}
                      fontFamily="sans-serif"
                      className="cursor-pointer"
                    >
                      {obj.text}
                    </text>
                  );
                }

                if (obj.type === 'rect') {
                  return (
                    <rect
                      key={obj.id}
                      onMouseDown={onObjMouseDown}
                      x={obj.x}
                      y={-(obj.y + obj.heightMm)}
                      width={obj.widthMm}
                      height={obj.heightMm}
                      fill="none"
                      stroke={strokeColor}
                      strokeWidth={55}
                      className="cursor-pointer"
                    />
                  );
                }

                if (obj.type === 'circle' || obj.type === 'arc') {
                  return (
                    <circle
                      key={obj.id}
                      onMouseDown={onObjMouseDown}
                      cx={obj.center.x}
                      cy={-obj.center.y}
                      r={obj.radiusMm}
                      fill="none"
                      stroke={strokeColor}
                      strokeWidth={55}
                      strokeDasharray={obj.type === 'arc' ? '200 120' : undefined}
                      className="cursor-pointer"
                    />
                  );
                }

                if (obj.type === 'polygon' || obj.type === 'polyline') {
                  return (
                    <polyline
                      key={obj.id}
                      onMouseDown={onObjMouseDown}
                      points={
                        obj.type === 'polygon' && obj.closed && obj.points.length > 0
                          ? [...obj.points, obj.points[0]].map((p) => `${p.x},${-p.y}`).join(' ')
                          : obj.points.map((p) => `${p.x},${-p.y}`).join(' ')
                      }
                      fill="none"
                      stroke={strokeColor}
                      strokeWidth={55}
                      className="cursor-pointer"
                    />
                  );
                }

                return null;
              })}

              {/* Rubber-band preview while drawing */}
              {draftPoints.length > 0 && (
                <>
                  <polyline
                    points={[...draftPoints, cursorMm].map((p) => `${p.x},${-p.y}`).join(' ')}
                    fill="none"
                    stroke="#38bdf8"
                    strokeWidth={60}
                    strokeDasharray="160 100"
                  />
                  <text
                    x={cursorMm.x + 150}
                    y={-cursorMm.y - 150}
                    fill="#38bdf8"
                    fontSize={220}
                    fontFamily="monospace"
                  >
                    {formatLengthFromMm(
                      distanceBetween(draftPoints[draftPoints.length - 1], cursorMm),
                      doc.displayUnit,
                    )}
                  </text>
                </>
              )}
            </svg>

            {/* Coordinate Status Bar */}
            <div className="px-3 py-1.5 bg-slate-900 border-t border-slate-800 flex flex-wrap items-center justify-between text-[11px] font-mono text-slate-300">
              <span>
                X: {Math.round(cursorMm.x)} mm · Y: {Math.round(cursorMm.y)} mm · Snap: {snapLabel}
              </span>
              <span>
                Tool: {tool.toUpperCase()} · Objects: {doc.objects.length} · Selected: {selectedIds.length}
              </span>
            </div>
          </div>

          {statusMessage && <div className="text-xs text-blue-700 font-medium">{statusMessage}</div>}
          {postEditValidation && postEditValidation.issues.length > 0 && (
            <div className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded p-2.5 space-y-1">
              <div className="font-semibold">
                Post-Edit Validation ({postEditValidation.overallStatus}):
              </div>
              {postEditValidation.issues.slice(0, 4).map((iss) => (
                <div key={iss.id}>
                  · [{iss.severity}] {iss.message}
                </div>
              ))}
            </div>
          )}
        </Card>

        {/* Right Panel: Selected Object Properties + Layers */}
        <div className="xl:col-span-3 space-y-4">
          <Card className="p-4 space-y-3">
            <div className="text-xs font-semibold text-slate-900 border-b border-slate-200 pb-2">
              Properties Inspector
            </div>
            {!selectedObj ? (
              <div className="text-xs text-slate-500">
                Select any wall, room, door, window, staircase, shape, or annotation to inspect or edit exact millimetre properties.
              </div>
            ) : (
              <div className="space-y-2.5 text-xs">
                <div className="font-mono text-slate-700">
                  {selectedObj.type.toUpperCase()} · {selectedObj.layer}
                </div>
                {selectedObj.type === 'wall' && (
                  <>
                    <div>
                      <Label htmlFor="prop-wall-len">Length (mm)</Label>
                      <Input
                        id="prop-wall-len"
                        type="number"
                        value={Math.round(wallLengthMm(selectedObj))}
                        onChange={(e) => {
                          const newLen = Math.max(150, Number(e.target.value));
                          const cur = wallLengthMm(selectedObj) || 1;
                          const dx = ((selectedObj.end.x - selectedObj.start.x) / cur) * newLen;
                          const dy = ((selectedObj.end.y - selectedObj.start.y) / cur) * newLen;
                          updateSelectedObject({
                            end: {
                              x: roundMm(selectedObj.start.x + dx),
                              y: roundMm(selectedObj.start.y + dy),
                            },
                          });
                        }}
                      />
                    </div>
                    <div>
                      <Label htmlFor="prop-wall-thk">Thickness (mm)</Label>
                      <Input
                        id="prop-wall-thk"
                        type="number"
                        value={selectedObj.thicknessMm}
                        onChange={(e) =>
                          updateSelectedObject({ thicknessMm: Math.max(75, Number(e.target.value)) })
                        }
                      />
                    </div>
                    <label className="flex items-center gap-2 pt-1 text-slate-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={selectedObj.isExternal}
                        onChange={(e) =>
                          updateSelectedObject({
                            isExternal: e.target.checked,
                            layer: e.target.checked ? 'external-walls' : 'internal-walls',
                          })
                        }
                      />
                      <span>Exterior Envelope Wall (used in Elevations)</span>
                    </label>
                  </>
                )}
                {selectedObj.type === 'room' && (
                  <>
                    <div>
                      <Label htmlFor="prop-room-name">Room Label</Label>
                      <Input
                        id="prop-room-name"
                        value={selectedObj.name}
                        onChange={(e) => updateSelectedObject({ name: e.target.value })}
                      />
                    </div>
                    <div>
                      <Label htmlFor="prop-room-type">Room Function</Label>
                      <Select
                        id="prop-room-type"
                        value={selectedObj.roomType}
                        onChange={(e) =>
                          updateSelectedObject({ roomType: e.target.value as RoomType })
                        }
                      >
                        {ROOM_TYPE_OPTIONS.map((rt) => (
                          <option key={rt} value={rt}>
                            {rt.replace(/_/g, ' ')}
                          </option>
                        ))}
                      </Select>
                    </div>
                    <div className="font-mono text-slate-600">
                      Area: {(polygonAreaMm2(selectedObj.polygon) / 1_000_000).toFixed(2)} sq.m
                    </div>
                  </>
                )}
                {selectedObj.type === 'door' && (
                  <>
                    <div>
                      <Label htmlFor="prop-op-w">Door Width (mm)</Label>
                      <Input
                        id="prop-op-w"
                        type="number"
                        value={selectedObj.widthMm}
                        onChange={(e) =>
                          updateSelectedObject({ widthMm: Math.max(450, Number(e.target.value)) })
                        }
                      />
                    </div>
                    <div>
                      <Label htmlFor="prop-door-swing">Swing Direction</Label>
                      <Select
                        id="prop-door-swing"
                        value={selectedObj.swingDirection}
                        onChange={(e) =>
                          updateSelectedObject({
                            swingDirection: e.target.value as DoorDrawingObject['swingDirection'],
                          })
                        }
                      >
                        <option value="LEFT_IN">Left Inward</option>
                        <option value="RIGHT_IN">Right Inward</option>
                        <option value="LEFT_OUT">Left Outward</option>
                        <option value="RIGHT_OUT">Right Outward</option>
                        <option value="SLIDING">Sliding</option>
                      </Select>
                    </div>
                  </>
                )}
                {selectedObj.type === 'window' && (
                  <>
                    <div>
                      <Label htmlFor="prop-op-w">Window Width (mm)</Label>
                      <Input
                        id="prop-op-w"
                        type="number"
                        value={selectedObj.widthMm}
                        onChange={(e) =>
                          updateSelectedObject({ widthMm: Math.max(450, Number(e.target.value)) })
                        }
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <Label htmlFor="prop-win-sill">Sill (mm)</Label>
                        <Input
                          id="prop-win-sill"
                          type="number"
                          value={selectedObj.sillHeightMm}
                          onChange={(e) =>
                            updateSelectedObject({ sillHeightMm: Math.max(0, Number(e.target.value)) })
                          }
                        />
                      </div>
                      <div>
                        <Label htmlFor="prop-win-lintel">Lintel (mm)</Label>
                        <Input
                          id="prop-win-lintel"
                          type="number"
                          value={selectedObj.lintelHeightMm}
                          onChange={(e) =>
                            updateSelectedObject({ lintelHeightMm: Math.max(1200, Number(e.target.value)) })
                          }
                        />
                      </div>
                    </div>
                  </>
                )}
                {selectedObj.type === 'staircase' && (
                  <>
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <Label htmlFor="prop-stair-w">Width (mm)</Label>
                        <Input
                          id="prop-stair-w"
                          type="number"
                          value={selectedObj.widthMm}
                          onChange={(e) =>
                            updateSelectedObject({ widthMm: Math.max(900, Number(e.target.value)) })
                          }
                        />
                      </div>
                      <div>
                        <Label htmlFor="prop-stair-l">Length (mm)</Label>
                        <Input
                          id="prop-stair-l"
                          type="number"
                          value={selectedObj.lengthMm}
                          onChange={(e) =>
                            updateSelectedObject({ lengthMm: Math.max(1800, Number(e.target.value)) })
                          }
                        />
                      </div>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <Label htmlFor="prop-stair-flights">Flights</Label>
                        <Select
                          id="prop-stair-flights"
                          value={selectedObj.flightCount}
                          onChange={(e) =>
                            updateSelectedObject({
                              flightCount: Number(e.target.value) === 1 ? 1 : 2,
                            })
                          }
                        >
                          <option value={1}>1 Flight</option>
                          <option value={2}>2 Flights (Dog-Leg)</option>
                        </Select>
                      </div>
                      <div>
                        <Label htmlFor="prop-stair-risers">Risers</Label>
                        <Input
                          id="prop-stair-risers"
                          type="number"
                          value={selectedObj.riserCount}
                          onChange={(e) =>
                            updateSelectedObject({ riserCount: Math.max(4, Number(e.target.value)) })
                          }
                        />
                      </div>
                    </div>
                  </>
                )}
                {selectedObj.type === 'rect' && (
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <Label htmlFor="prop-rect-w">Width (mm)</Label>
                      <Input
                        id="prop-rect-w"
                        type="number"
                        value={selectedObj.widthMm}
                        onChange={(e) =>
                          updateSelectedObject({ widthMm: Math.max(100, Number(e.target.value)) })
                        }
                      />
                    </div>
                    <div>
                      <Label htmlFor="prop-rect-h">Height (mm)</Label>
                      <Input
                        id="prop-rect-h"
                        type="number"
                        value={selectedObj.heightMm}
                        onChange={(e) =>
                          updateSelectedObject({ heightMm: Math.max(100, Number(e.target.value)) })
                        }
                      />
                    </div>
                  </div>
                )}
                {(selectedObj.type === 'circle' || selectedObj.type === 'arc') && (
                  <div>
                    <Label htmlFor="prop-circle-r">Radius (mm)</Label>
                    <Input
                      id="prop-circle-r"
                      type="number"
                      value={selectedObj.radiusMm}
                      onChange={(e) =>
                        updateSelectedObject({ radiusMm: Math.max(50, Number(e.target.value)) })
                      }
                    />
                  </div>
                )}
                {selectedObj.type === 'dimension' && (
                  <div>
                    <Label htmlFor="prop-dim-label">Dimension Label Override</Label>
                    <Input
                      id="prop-dim-label"
                      placeholder="Auto-measured"
                      value={selectedObj.labelOverride ?? ''}
                      onChange={(e) =>
                        updateSelectedObject({ labelOverride: e.target.value || undefined })
                      }
                    />
                  </div>
                )}
                {selectedObj.type === 'text' && (
                  <>
                    <div>
                      <Label htmlFor="prop-txt">Label Text</Label>
                      <Input
                        id="prop-txt"
                        value={selectedObj.text}
                        onChange={(e) => updateSelectedObject({ text: e.target.value })}
                      />
                    </div>
                    <div>
                      <Label htmlFor="prop-txt-sz">Font Size (mm)</Label>
                      <Input
                        id="prop-txt-sz"
                        type="number"
                        value={selectedObj.fontSizeMm}
                        onChange={(e) =>
                          updateSelectedObject({ fontSizeMm: Math.max(80, Number(e.target.value)) })
                        }
                      />
                    </div>
                  </>
                )}
              </div>
            )}
          </Card>

          {/* 13 CAD Layers Panel */}
          <Card className="p-4 space-y-2.5">
            <div className="text-xs font-semibold text-slate-900 border-b border-slate-200 pb-2">
              CAD Layers ({doc.layers.length})
            </div>
            <div className="max-h-72 overflow-y-auto space-y-1 text-xs">
              {doc.layers.map((layer) => (
                <div
                  key={layer.id}
                  className="flex items-center justify-between gap-2 py-1 px-1.5 rounded hover:bg-slate-50"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className="w-2.5 h-2.5 rounded-sm shrink-0"
                      style={{ backgroundColor: layer.color }}
                    />
                    <span className="truncate text-slate-800">{layer.name}</span>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      aria-label={`Toggle visibility for ${layer.name}`}
                      onClick={() =>
                        commitDoc((prev) => ({
                          ...prev,
                          layers: prev.layers.map((l) =>
                            l.id === layer.id ? { ...l, visible: !l.visible } : l,
                          ),
                        }))
                      }
                      className="p-1 text-slate-500 hover:text-slate-900 cursor-pointer"
                    >
                      {layer.visible ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                    </button>
                    <button
                      type="button"
                      aria-label={`Toggle lock for ${layer.name}`}
                      onClick={() =>
                        commitDoc((prev) => ({
                          ...prev,
                          layers: prev.layers.map((l) =>
                            l.id === layer.id ? { ...l, locked: !l.locked } : l,
                          ),
                        }))
                      }
                      className="p-1 text-slate-500 hover:text-slate-900 cursor-pointer"
                    >
                      {layer.locked ? (
                        <Lock className="w-3.5 h-3.5 text-amber-600" />
                      ) : (
                        <Unlock className="w-3.5 h-3.5" />
                      )}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </Card>
        </div>
      </div>

      {/* Version History Panel */}
      {showVersions && (
        <Card className="p-4 space-y-3">
          <div className="text-xs font-semibold text-slate-900">
            Drawing Revision History ({doc.floorLabel})
          </div>
          <div className="divide-y divide-slate-100 text-xs">
            {(versionsQuery.data ?? []).map((ver) => (
              <div key={ver.id} className="py-2 flex items-center justify-between gap-4">
                <div>
                  <span className="font-mono font-semibold text-slate-900">
                    v{ver.versionNumber}
                  </span>{' '}
                  · <span className="text-slate-700">{ver.commitMessage}</span>
                  <div className="text-slate-400">
                    {ver.createdByName} · {ver.createdAt.slice(0, 19).replace('T', ' ')}
                  </div>
                </div>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={restoreVersionMutation.isPending}
                  onClick={() => restoreVersionMutation.mutate(ver.id)}
                >
                  <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Restore</span>
                </Button>
              </div>
            ))}
          </div>
        </Card>
      )}
    </div>
  );
}
