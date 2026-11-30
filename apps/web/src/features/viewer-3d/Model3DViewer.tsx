import { useEffect, useMemo, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { Eye, EyeOff, Layers, Maximize2, RotateCcw, Scissors } from 'lucide-react';
import { formatLengthFromMm } from '@orvexa/geometry-engine';
import type {
  DoorDrawingObject,
  DrawingDocument,
  PlotData,
  Point2D,
  RoomDrawingObject,
  StaircaseDrawingObject,
  WallDrawingObject,
  WindowDrawingObject,
} from '@orvexa/shared-types';
import { api } from '../../lib/api';
import { Button, Card } from '../../components/ui/primitives';

type CameraPreset = 'ISOMETRIC' | 'TOP' | 'FRONT' | 'REAR' | 'LEFT' | 'RIGHT';

interface SelectedElementMeta {
  id: string;
  kind: string;
  label: string;
  floorLabel: string;
  dimensionsMm: string;
}

interface WallOpeningInterval {
  kind: 'DOOR' | 'WINDOW';
  id: string;
  startM: number;
  endM: number;
  sillM: number;
  lintelM: number;
  widthMm: number;
  label: string;
}

const ROOM_FLOOR_TINTS: Record<string, number> = {
  LIVING: 0xe2e8f0,
  DINING: 0xe0e7ff,
  KITCHEN: 0xfef3c7,
  MASTER_BEDROOM: 0xdbeafe,
  BEDROOM: 0xe0f2fe,
  BATHROOM: 0xcffafe,
  POOJA: 0xfde68a,
  STAIRCASE: 0xcbd5e1,
  PARKING: 0xd6d3d1,
  COURTYARD: 0xdcfce7,
  BALCONY: 0xd1fae5,
};

function computeModelCenterMm(drawings: DrawingDocument[], plot: PlotData | null): Point2D {
  const pts: Point2D[] = [...(plot?.verticesMm ?? [])];
  for (const doc of drawings) {
    for (const o of doc.objects) {
      if (o.type === 'wall' || o.type === 'line') {
        pts.push(o.start, o.end);
      } else if (o.type === 'room') {
        pts.push(...o.polygon);
      }
    }
  }
  if (pts.length === 0) return { x: 5000, y: 6000 };
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const p of pts) {
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.y > maxY) maxY = p.y;
  }
  return { x: (minX + maxX) / 2, y: (minY + maxY) / 2 };
}

function getFloorBoundsM(
  doc: DrawingDocument,
  toWorld: (p: Point2D) => { x: number; z: number },
): { minX: number; maxX: number; minZ: number; maxZ: number } | null {
  const pts: Point2D[] = [];
  for (const o of doc.objects) {
    if (o.type === 'wall') pts.push(o.start, o.end);
    else if (o.type === 'room') pts.push(...o.polygon);
  }
  if (pts.length === 0) return null;
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (const p of pts) {
    const w = toWorld(p);
    if (w.x < minX) minX = w.x;
    if (w.x > maxX) maxX = w.x;
    if (w.z < minZ) minZ = w.z;
    if (w.z > maxZ) maxZ = w.z;
  }
  return { minX, maxX, minZ, maxZ };
}

export function Model3DViewer({
  projectId,
  plot,
}: {
  projectId: string;
  plot: PlotData | null;
}) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [selected, setSelected] = useState<SelectedElementMeta | null>(null);
  const [hiddenFloors, setHiddenFloors] = useState<Record<number, boolean>>({});
  const [showPlotPad, setShowPlotPad] = useState(true);
  const [showRoof, setShowRoof] = useState(true);
  const [sectionEnabled, setSectionEnabled] = useState(false);
  const [sectionHeightM, setSectionHeightM] = useState(6.0);
  const [dockCollapsed, setDockCollapsed] = useState(false);
  const [webglError, setWebglError] = useState<string | null>(null);

  const drawingsQuery = useQuery({
    queryKey: ['project-drawings', projectId],
    queryFn: () => api.get<DrawingDocument[]>(`/projects/${projectId}/drawings`),
  });

  const drawings = useMemo(
    () => [...(drawingsQuery.data ?? [])].sort((a, b) => a.floorLevel - b.floorLevel),
    [drawingsQuery.data],
  );

  const totalBuildingHeightM = useMemo(() => {
    const sumMm = drawings.reduce((acc, d) => acc + d.floorHeightMm, 0);
    return Math.max(4, Math.ceil((450 + sumMm + 1100) / 1000));
  }, [drawings]);

  useEffect(() => {
    setSectionHeightM(totalBuildingHeightM);
  }, [totalBuildingHeightM]);

  const sceneRefs = useRef<{
    floorGroups: Map<number, THREE.Group>;
    plotGroup: THREE.Group | null;
    roofGroup: THREE.Group | null;
    clipPlane: THREE.Plane;
    setPreset: (preset: CameraPreset) => void;
    requestRender: () => void;
    renderer: THREE.WebGLRenderer | null;
  }>({
    floorGroups: new Map(),
    plotGroup: null,
    roofGroup: null,
    clipPlane: new THREE.Plane(new THREE.Vector3(0, -1, 0), 100),
    setPreset: () => undefined,
    requestRender: () => undefined,
    renderer: null,
  });

  // Update floor/roof/plot visibility & clipping plane without rebuilding geometry
  useEffect(() => {
    const { floorGroups, plotGroup, roofGroup, clipPlane, renderer, requestRender } = sceneRefs.current;
    floorGroups.forEach((grp, level) => {
      grp.visible = !hiddenFloors[level];
    });
    if (plotGroup) plotGroup.visible = showPlotPad;
    if (roofGroup) roofGroup.visible = showRoof;
    if (renderer) {
      renderer.localClippingEnabled = sectionEnabled;
      clipPlane.constant = sectionEnabled ? sectionHeightM : 200;
    }
    requestRender();
  }, [hiddenFloors, showPlotPad, showRoof, sectionEnabled, sectionHeightM]);

  // Main Three.js scene assembly derived strictly from central CAD DrawingDocument[] + PlotData
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    setWebglError(null);
    const width = Math.max(320, container.clientWidth);
    const height = Math.max(360, container.clientHeight);

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        powerPreference: 'high-performance',
      });
    } catch {
      setWebglError('WebGL context could not be initialized in this browser environment.');
      return;
    }

    const gl = renderer.getContext();
    const dbg = gl.getExtension('WEBGL_debug_renderer_info');
    const glRendererName = dbg ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) ?? '') : '';
    const isSoftwareGl = /SwiftShader|llvmpipe|Software|Mesa/i.test(glRendererName);

    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.setSize(width, height);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.localClippingEnabled = sectionEnabled;
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const onContextLost = (e: Event) => {
      e.preventDefault();
      setWebglError('3D WebGL context was interrupted. Reload or reset viewport to restore.');
    };
    const onContextRestored = () => {
      setWebglError(null);
      requestRender();
    };
    renderer.domElement.addEventListener('webglcontextlost', onContextLost);
    renderer.domElement.addEventListener('webglcontextrestored', onContextRestored);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0xe7eef6);
    scene.fog = new THREE.FogExp2(0xe7eef6, 0.0055);

    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;

    const camera = new THREE.PerspectiveCamera(42, width / height, 0.1, 250);
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.07;
    controls.maxPolarAngle = Math.PI / 2 - 0.02;
    controls.minDistance = 3;
    controls.maxDistance = 85;

    // Studio Architectural Lighting
    const hemi = new THREE.HemisphereLight(0xe0f2fe, 0xcbd5e1, 0.65);
    scene.add(hemi);
    const keyLight = new THREE.DirectionalLight(0xfff7ed, 1.35);
    keyLight.position.set(16, 26, 18);
    if (!isSoftwareGl) {
      keyLight.castShadow = true;
      keyLight.shadow.mapSize.set(1024, 1024);
      keyLight.shadow.camera.near = 2;
      keyLight.shadow.camera.far = 70;
      const d = 18;
      keyLight.shadow.camera.left = -d;
      keyLight.shadow.camera.right = d;
      keyLight.shadow.camera.top = d;
      keyLight.shadow.camera.bottom = -d;
      keyLight.shadow.bias = -0.0005;
    }
    scene.add(keyLight);

    const fillLight = new THREE.DirectionalLight(0xdbeafe, 0.4);
    fillLight.position.set(-14, 12, -16);
    scene.add(fillLight);

    // Subtle Ground Grid
    const gridHelper = new THREE.GridHelper(48, 48, 0xcbd5e1, 0xe2e8f0);
    gridHelper.position.y = -0.02;
    scene.add(gridHelper);

    const clipPlane = sceneRefs.current.clipPlane;
    clipPlane.constant = sectionEnabled ? sectionHeightM : 200;

    // Shared architectural PBR materials
    const disposables: Array<{ dispose: () => void }> = [envTex, pmrem];
    const regMat = <T extends THREE.Material>(m: T): T => {
      disposables.push(m);
      return m;
    };
    const regGeo = <T extends THREE.BufferGeometry>(g: T): T => {
      disposables.push(g);
      return g;
    };

    const matPlot = regMat(
      new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.92, metalness: 0.0 }),
    );
    const matPlinth = regMat(
      new THREE.MeshStandardMaterial({
        color: 0x64748b,
        roughness: 0.85,
        clippingPlanes: [clipPlane],
        clipShadows: true,
      }),
    );
    const matSlab = regMat(
      new THREE.MeshStandardMaterial({
        color: 0x7b8ba1,
        roughness: 0.78,
        clippingPlanes: [clipPlane],
        clipShadows: true,
      }),
    );
    const matExtWall = regMat(
      new THREE.MeshStandardMaterial({
        color: 0xf4efe6,
        roughness: 0.74,
        metalness: 0.02,
        clippingPlanes: [clipPlane],
        clipShadows: true,
      }),
    );
    const matIntWall = regMat(
      new THREE.MeshStandardMaterial({
        color: 0xe2e8f0,
        roughness: 0.78,
        metalness: 0.02,
        clippingPlanes: [clipPlane],
        clipShadows: true,
      }),
    );
    const matParapet = regMat(
      new THREE.MeshStandardMaterial({
        color: 0xd6cfc4,
        roughness: 0.78,
        clippingPlanes: [clipPlane],
      }),
    );
    const matDoorFrame = regMat(
      new THREE.MeshStandardMaterial({
        color: 0x451a03,
        roughness: 0.6,
        metalness: 0.05,
        clippingPlanes: [clipPlane],
      }),
    );
    const matDoorLeaf = regMat(
      new THREE.MeshStandardMaterial({
        color: 0x6b3f24,
        roughness: 0.56,
        metalness: 0.04,
        clippingPlanes: [clipPlane],
      }),
    );
    const matWindowFrame = regMat(
      new THREE.MeshStandardMaterial({
        color: 0x334155,
        roughness: 0.38,
        metalness: 0.65,
        clippingPlanes: [clipPlane],
      }),
    );
    const matGlass = regMat(
      new THREE.MeshPhysicalMaterial({
        color: 0x7dd3fc,
        roughness: 0.1,
        metalness: 0.05,
        transparent: true,
        opacity: 0.42,
        clippingPlanes: [clipPlane],
      }),
    );
    const matStair = regMat(
      new THREE.MeshStandardMaterial({
        color: 0x475569,
        roughness: 0.7,
        clippingPlanes: [clipPlane],
      }),
    );

    const centerMm = computeModelCenterMm(drawings, plot);
    const toWorldXZ = (p: Point2D) => ({
      x: (p.x - centerMm.x) / 1000,
      z: -(p.y - centerMm.y) / 1000,
    });

    const pickables: THREE.Object3D[] = [];
    const floorGroups = new Map<number, THREE.Group>();

    // Plot Pad Group
    const plotGroup = new THREE.Group();
    plotGroup.visible = showPlotPad;
    if (plot && plot.verticesMm.length >= 3) {
      const shape = new THREE.Shape();
      plot.verticesMm.forEach((v, idx) => {
        const w = toWorldXZ(v);
        if (idx === 0) shape.moveTo(w.x, -w.z);
        else shape.lineTo(w.x, -w.z);
      });
      shape.closePath();
      const geo = regGeo(
        new THREE.ExtrudeGeometry(shape, { depth: 0.08, bevelEnabled: false }),
      );
      geo.rotateX(-Math.PI / 2);
      const padMesh = new THREE.Mesh(geo, matPlot);
      padMesh.position.y = -0.08;
      padMesh.receiveShadow = !isSoftwareGl;
      padMesh.userData = {
        id: plot.id,
        kind: 'Plot Boundary',
        label: `${plot.shapeType} Plot`,
        floorLabel: 'Site Datum',
        dimensionsMm: `${plot.validation.areaSqFt.toLocaleString()} sq.ft (${plot.validation.areaSqM} sq.m)`,
      };
      plotGroup.add(padMesh);
      pickables.push(padMesh);

      // Boundary edge highlight line
      const edgePts = plot.verticesMm.map((v) => {
        const w = toWorldXZ(v);
        return new THREE.Vector3(w.x, 0.01, w.z);
      });
      edgePts.push(edgePts[0].clone());
      const lineGeo = regGeo(new THREE.BufferGeometry().setFromPoints(edgePts));
      const lineMat = regMat(new THREE.LineBasicMaterial({ color: 0x0284c7 }));
      plotGroup.add(new THREE.Line(lineGeo, lineMat));
    }
    scene.add(plotGroup);

    // Build Floor Groups strictly from DrawingDocument[]
    let baseElevM = 0.45; // 450mm plinth datum matching Elevation & Section generator
    let lastBounds: { minX: number; maxX: number; minZ: number; maxZ: number } | null = null;

    for (let fIdx = 0; fIdx < drawings.length; fIdx += 1) {
      const doc = drawings[fIdx];
      const floorH = doc.floorHeightMm / 1000;
      const floorGroup = new THREE.Group();
      floorGroup.visible = !hiddenFloors[doc.floorLevel];
      floorGroups.set(doc.floorLevel, floorGroup);

      const bounds = getFloorBoundsM(doc, toWorldXZ);
      if (bounds) lastBounds = bounds;

      // Plinth on ground floor or structural floor slab
      if (bounds) {
        const slabW = Math.max(0.5, bounds.maxX - bounds.minX + 0.3);
        const slabD = Math.max(0.5, bounds.maxZ - bounds.minZ + 0.3);
        const cx = (bounds.minX + bounds.maxX) / 2;
        const cz = (bounds.minZ + bounds.maxZ) / 2;

        if (fIdx === 0) {
          const plinthGeo = regGeo(new THREE.BoxGeometry(slabW, 0.45, slabD));
          const plinth = new THREE.Mesh(plinthGeo, matPlinth);
          plinth.position.set(cx, 0.225, cz);
          plinth.castShadow = !isSoftwareGl;
          plinth.receiveShadow = !isSoftwareGl;
          floorGroup.add(plinth);
        } else {
          const slabGeo = regGeo(new THREE.BoxGeometry(slabW, 0.15, slabD));
          const slab = new THREE.Mesh(slabGeo, matSlab);
          slab.position.set(cx, baseElevM - 0.075, cz);
          slab.castShadow = !isSoftwareGl;
          slab.receiveShadow = !isSoftwareGl;
          floorGroup.add(slab);
        }
      }

      // Rooms (thin floor finish pads)
      const rooms = doc.objects.filter((o): o is RoomDrawingObject => o.type === 'room');
      for (const r of rooms) {
        if (r.polygon.length < 3) continue;
        const shape = new THREE.Shape();
        r.polygon.forEach((p, idx) => {
          const w = toWorldXZ(p);
          if (idx === 0) shape.moveTo(w.x, -w.z);
          else shape.lineTo(w.x, -w.z);
        });
        shape.closePath();
        const rGeo = regGeo(
          new THREE.ExtrudeGeometry(shape, { depth: 0.02, bevelEnabled: false }),
        );
        rGeo.rotateX(-Math.PI / 2);
        const tint = ROOM_FLOOR_TINTS[r.roomType] ?? 0xe2e8f0;
        const rMat = regMat(
          new THREE.MeshStandardMaterial({
            color: tint,
            roughness: 0.85,
            clippingPlanes: [clipPlane],
          }),
        );
        const rMesh = new THREE.Mesh(rGeo, rMat);
        rMesh.position.y = baseElevM + 0.005;
        rMesh.receiveShadow = !isSoftwareGl;
        rMesh.userData = {
          id: r.id,
          kind: `Room (${r.roomType.replace(/_/g, ' ')})`,
          label: r.name,
          floorLabel: doc.floorLabel,
          dimensionsMm: `${formatLengthFromMm(r.widthMm, doc.displayUnit)} × ${formatLengthFromMm(r.depthMm, doc.displayUnit)}`,
        };
        floorGroup.add(rMesh);
        pickables.push(rMesh);
      }

      // Walls + Recessed Door & Window Openings
      const walls = doc.objects.filter((o): o is WallDrawingObject => o.type === 'wall');
      const doors = doc.objects.filter((o): o is DoorDrawingObject => o.type === 'door');
      const windows = doc.objects.filter((o): o is WindowDrawingObject => o.type === 'window');

      const addWallBox = (
        cx: number,
        cy: number,
        cz: number,
        lenM: number,
        hM: number,
        thickM: number,
        rotY: number,
        mat: THREE.Material,
        meta: SelectedElementMeta,
      ) => {
        if (lenM < 0.02 || hM < 0.02) return;
        const g = regGeo(new THREE.BoxGeometry(lenM, hM, thickM));
        const m = new THREE.Mesh(g, mat);
        m.position.set(cx, cy, cz);
        m.rotation.y = rotY;
        m.castShadow = !isSoftwareGl;
        m.receiveShadow = !isSoftwareGl;
        m.userData = meta;
        floorGroup.add(m);
        pickables.push(m);
      };

      for (const wall of walls) {
        const a = toWorldXZ(wall.start);
        const b = toWorldXZ(wall.end);
        const dx = b.x - a.x;
        const dz = b.z - a.z;
        const lenM = Math.hypot(dx, dz);
        if (lenM < 0.05) continue;

        const ux = dx / lenM;
        const uz = dz / lenM;
        const rotY = -Math.atan2(dz, dx);
        const thickM = Math.max(0.08, wall.thicknessMm / 1000);
        const wallMat = wall.isExternal ? matExtWall : matIntWall;
        const wallMeta: SelectedElementMeta = {
          id: wall.id,
          kind: wall.isExternal ? 'External Wall' : 'Internal Wall',
          label: `${Math.round(lenM * 1000)} mm segment`,
          floorLabel: doc.floorLabel,
          dimensionsMm: `L ${Math.round(lenM * 1000)} mm · T ${wall.thicknessMm} mm · H ${doc.floorHeightMm} mm`,
        };

        // Collect openings hosted on this wall
        const intervals: WallOpeningInterval[] = [];
        for (const d of doors) {
          const p = toWorldXZ(d.position);
          const t = (p.x - a.x) * ux + (p.z - a.z) * uz;
          const perpDist = Math.abs((p.x - a.x) * -uz + (p.z - a.z) * ux);
          const matched = d.hostWallId === wall.id || (perpDist < 0.25 && t >= 0 && t <= lenM);
          if (matched) {
            const halfW = d.widthMm / 2000;
            intervals.push({
              kind: 'DOOR',
              id: d.id,
              startM: Math.max(0.05, t - halfW),
              endM: Math.min(lenM - 0.05, t + halfW),
              sillM: 0,
              lintelM: Math.min(floorH - 0.15, 2.1),
              widthMm: d.widthMm,
              label: `Door (${d.swingDirection})`,
            });
          }
        }
        for (const w of windows) {
          const p = toWorldXZ(w.position);
          const t = (p.x - a.x) * ux + (p.z - a.z) * uz;
          const perpDist = Math.abs((p.x - a.x) * -uz + (p.z - a.z) * ux);
          const matched = w.hostWallId === wall.id || (perpDist < 0.25 && t >= 0 && t <= lenM);
          if (matched) {
            const halfW = w.widthMm / 2000;
            intervals.push({
              kind: 'WINDOW',
              id: w.id,
              startM: Math.max(0.05, t - halfW),
              endM: Math.min(lenM - 0.05, t + halfW),
              sillM: Math.max(0.1, w.sillHeightMm / 1000),
              lintelM: Math.min(floorH - 0.15, w.lintelHeightMm / 1000),
              widthMm: w.widthMm,
              label: `Window (${w.sillHeightMm}/${w.lintelHeightMm})`,
            });
          }
        }

        intervals.sort((i1, i2) => i1.startM - i2.startM);
        let cursor = 0;

        for (const iv of intervals) {
          if (iv.startM > cursor + 0.02) {
            const segL = iv.startM - cursor;
            const mid = cursor + segL / 2;
            addWallBox(
              a.x + ux * mid,
              baseElevM + floorH / 2,
              a.z + uz * mid,
              segL,
              floorH,
              thickM,
              rotY,
              wallMat,
              wallMeta,
            );
          }

          const opL = Math.max(0.2, iv.endM - iv.startM);
          const opMid = iv.startM + opL / 2;
          const opX = a.x + ux * opMid;
          const opZ = a.z + uz * opMid;

          // Sill wall below window
          if (iv.sillM > 0.03) {
            addWallBox(
              opX,
              baseElevM + iv.sillM / 2,
              opZ,
              opL,
              iv.sillM,
              thickM,
              rotY,
              wallMat,
              wallMeta,
            );
          }

          // Lintel wall above door/window
          const lintelH = floorH - iv.lintelM;
          if (lintelH > 0.03) {
            addWallBox(
              opX,
              baseElevM + iv.lintelM + lintelH / 2,
              opZ,
              opL,
              lintelH,
              thickM,
              rotY,
              wallMat,
              wallMeta,
            );
          }

          // Frame & Leaf / Glazing inside opening
          const opH = Math.max(0.3, iv.lintelM - iv.sillM);
          if (iv.kind === 'DOOR') {
            addWallBox(
              opX,
              baseElevM + opH / 2,
              opZ,
              opL,
              opH,
              0.055,
              rotY,
              matDoorLeaf,
              {
                id: iv.id,
                kind: 'Door',
                label: iv.label,
                floorLabel: doc.floorLabel,
                dimensionsMm: `W ${Math.round(iv.widthMm)} mm × H ${Math.round(opH * 1000)} mm`,
              },
            );
            // Frame head bar + vertical jamb stiles
            addWallBox(
              opX,
              baseElevM + opH - 0.03,
              opZ,
              opL + 0.06,
              0.06,
              thickM + 0.02,
              rotY,
              matDoorFrame,
              wallMeta,
            );
            const jambOffset = opL / 2 - 0.02;
            addWallBox(
              opX - ux * jambOffset,
              baseElevM + opH / 2,
              opZ - uz * jambOffset,
              0.05,
              opH,
              thickM + 0.02,
              rotY,
              matDoorFrame,
              wallMeta,
            );
            addWallBox(
              opX + ux * jambOffset,
              baseElevM + opH / 2,
              opZ + uz * jambOffset,
              0.05,
              opH,
              thickM + 0.02,
              rotY,
              matDoorFrame,
              wallMeta,
            );
          } else {
            addWallBox(
              opX,
              baseElevM + iv.sillM + opH / 2,
              opZ,
              opL,
              opH,
              0.03,
              rotY,
              matGlass,
              {
                id: iv.id,
                kind: 'Window',
                label: iv.label,
                floorLabel: doc.floorLabel,
                dimensionsMm: `W ${Math.round(iv.widthMm)} mm × H ${Math.round(opH * 1000)} mm`,
              },
            );
            // Window frame sill & head
            addWallBox(
              opX,
              baseElevM + iv.sillM + 0.025,
              opZ,
              opL + 0.04,
              0.05,
              thickM + 0.02,
              rotY,
              matWindowFrame,
              wallMeta,
            );
            addWallBox(
              opX,
              baseElevM + iv.lintelM - 0.025,
              opZ,
              opL + 0.04,
              0.05,
              thickM + 0.02,
              rotY,
              matWindowFrame,
              wallMeta,
            );
          }

          cursor = Math.max(cursor, iv.endM);
        }

        // Trailing wall segment
        if (lenM - cursor > 0.02) {
          const segL = lenM - cursor;
          const mid = cursor + segL / 2;
          addWallBox(
            a.x + ux * mid,
            baseElevM + floorH / 2,
            a.z + uz * mid,
            segL,
            floorH,
            thickM,
            rotY,
            wallMat,
            wallMeta,
          );
        }
      }

      // Staircase Treads / Risers (CAD +X = widthMm -> +X world; CAD +Y = lengthMm -> -Z world)
      const stairs = doc.objects.filter((o): o is StaircaseDrawingObject => o.type === 'staircase');
      for (const st of stairs) {
        const stairGrp = new THREE.Group();
        const origin = toWorldXZ(st.origin);
        stairGrp.position.set(origin.x, baseElevM, origin.z);
        stairGrp.rotation.y = -(st.rotationDeg * Math.PI) / 180;

        const wM = st.widthMm / 1000;
        const lM = st.lengthMm / 1000;
        const stepsPerFlight = Math.max(4, Math.floor(st.riserCount / st.flightCount));
        const stepDepth = lM / stepsPerFlight;
        const stepRise = floorH / st.riserCount;
        const flightW = st.flightCount === 2 ? Math.max(0.4, wM / 2 - 0.04) : wM;

        for (let s = 0; s < stepsPerFlight; s += 1) {
          const h1 = (s + 1) * stepRise;
          const g1 = regGeo(new THREE.BoxGeometry(flightW, h1, stepDepth));
          const m1 = new THREE.Mesh(g1, matStair);
          m1.position.set(flightW / 2, h1 / 2, -stepDepth * (s + 0.5));
          m1.userData = {
            id: st.id,
            kind: 'Staircase',
            label: `${st.flightCount}-Flight Stair (${st.riserCount} risers)`,
            floorLabel: doc.floorLabel,
            dimensionsMm: `${st.widthMm} × ${st.lengthMm} mm`,
          };
          stairGrp.add(m1);
          pickables.push(m1);

          if (st.flightCount === 2) {
            const h2 = floorH / 2 + (s + 1) * stepRise;
            const g2 = regGeo(new THREE.BoxGeometry(flightW, h2, stepDepth));
            const m2 = new THREE.Mesh(g2, matStair);
            m2.position.set(wM - flightW / 2, h2 / 2, -(lM - stepDepth * (s + 0.5)));
            m2.userData = m1.userData;
            stairGrp.add(m2);
            pickables.push(m2);
          }
        }
        floorGroup.add(stairGrp);
      }

      scene.add(floorGroup);
      baseElevM += floorH;
    }

    // Roof Slab + Parapet Wall Group above top floor
    const roofGroup = new THREE.Group();
    roofGroup.visible = showRoof;
    if (lastBounds && drawings.length > 0) {
      const rw = Math.max(0.5, lastBounds.maxX - lastBounds.minX + 0.3);
      const rd = Math.max(0.5, lastBounds.maxZ - lastBounds.minZ + 0.3);
      const cx = (lastBounds.minX + lastBounds.maxX) / 2;
      const cz = (lastBounds.minZ + lastBounds.maxZ) / 2;

      const roofSlabGeo = regGeo(new THREE.BoxGeometry(rw, 0.16, rd));
      const roofSlab = new THREE.Mesh(roofSlabGeo, matSlab);
      roofSlab.position.set(cx, baseElevM + 0.08, cz);
      roofSlab.castShadow = !isSoftwareGl;
      roofSlab.receiveShadow = !isSoftwareGl;
      roofSlab.userData = {
        id: 'roof-slab',
        kind: 'Terrace Roof Slab',
        label: 'RCC Terrace Slab',
        floorLabel: 'Terrace Level',
        dimensionsMm: `${Math.round(rw * 1000)} × ${Math.round(rd * 1000)} mm`,
      };
      roofGroup.add(roofSlab);
      pickables.push(roofSlab);

      // 900mm parapet perimeter
      const pH = 0.9;
      const pT = 0.15;
      const parapetDefs = [
        [cx, baseElevM + 0.16 + pH / 2, lastBounds.minZ - 0.075, rw, pH, pT],
        [cx, baseElevM + 0.16 + pH / 2, lastBounds.maxZ + 0.075, rw, pH, pT],
        [lastBounds.minX - 0.075, baseElevM + 0.16 + pH / 2, cz, pT, pH, rd],
        [lastBounds.maxX + 0.075, baseElevM + 0.16 + pH / 2, cz, pT, pH, rd],
      ];
      for (const [px, py, pz, pw, ph, pd] of parapetDefs) {
        const pg = regGeo(new THREE.BoxGeometry(pw, ph, pd));
        const pm = new THREE.Mesh(pg, matParapet);
        pm.position.set(px, py, pz);
        pm.castShadow = !isSoftwareGl;
        roofGroup.add(pm);
      }
    }
    scene.add(roofGroup);

    // Camera Presets & Coalesced Damped Rendering (frame entire multi-storey + plot cleanly above bottom dock)
    const totalH = baseElevM + 1.1;
    const spanXZ = lastBounds
      ? Math.hypot(lastBounds.maxX - lastBounds.minX, lastBounds.maxZ - lastBounds.minZ)
      : 12;
    const targetY = Math.max(1.2, totalH * 0.36);
    const radius = Math.max(16, spanXZ * 1.45, totalH * 1.85);

    let animTargetPos: THREE.Vector3 | null = null;
    let animTargetLook: THREE.Vector3 | null = null;
    let rafId = 0;
    let renderPending = false;

    const frame = () => {
      rafId = 0;
      renderPending = false;
      let needsAnother = false;

      if (animTargetPos && animTargetLook) {
        camera.position.lerp(animTargetPos, 0.18);
        controls.target.lerp(animTargetLook, 0.18);
        if (camera.position.distanceTo(animTargetPos) < 0.06) {
          camera.position.copy(animTargetPos);
          controls.target.copy(animTargetLook);
          animTargetPos = null;
          animTargetLook = null;
        } else {
          needsAnother = true;
        }
      }

      if (controls.update()) {
        needsAnother = true;
      }

      renderer.render(scene, camera);

      if (needsAnother) {
        requestRender();
      }
    };

    const requestRender = () => {
      if (renderPending || rafId) return;
      renderPending = true;
      rafId = window.requestAnimationFrame(frame);
    };

    const setPreset = (preset: CameraPreset) => {
      const look = new THREE.Vector3(0, targetY, 0);
      let pos: THREE.Vector3;
      switch (preset) {
        case 'TOP':
          pos = new THREE.Vector3(0, radius * 1.45, 0.01);
          break;
        case 'FRONT':
          pos = new THREE.Vector3(0, targetY + 1.5, radius);
          break;
        case 'REAR':
          pos = new THREE.Vector3(0, targetY + 1.5, -radius);
          break;
        case 'LEFT':
          pos = new THREE.Vector3(-radius, targetY + 1.5, 0);
          break;
        case 'RIGHT':
          pos = new THREE.Vector3(radius, targetY + 1.5, 0);
          break;
        default:
          pos = new THREE.Vector3(radius * 0.78, targetY + radius * 0.62, radius * 0.85);
      }
      animTargetPos = pos;
      animTargetLook = look;
      requestRender();
    };

    // Initial Isometric framing without lerp stall
    camera.position.set(radius * 0.78, targetY + radius * 0.62, radius * 0.85);
    controls.target.set(0, targetY, 0);
    controls.update();
    renderer.render(scene, camera);

    controls.addEventListener('change', requestRender);

    // Raycast selection on clean click (ignore drag orbit)
    const raycaster = new THREE.Raycaster();
    const mouse = new THREE.Vector2();
    let downX = 0;
    let downY = 0;

    const onPointerDown = (e: PointerEvent) => {
      downX = e.clientX;
      downY = e.clientY;
    };

    const onPointerUp = (e: PointerEvent) => {
      if (Math.hypot(e.clientX - downX, e.clientY - downY) > 5) return;
      const rect = renderer.domElement.getBoundingClientRect();
      mouse.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      mouse.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(mouse, camera);
      const hits = raycaster.intersectObjects(pickables, false);
      if (hits.length > 0 && hits[0].object.userData?.kind) {
        setSelected(hits[0].object.userData as SelectedElementMeta);
      } else {
        setSelected(null);
      }
    };

    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointerup', onPointerUp);

    const resizeObs = new ResizeObserver(() => {
      if (!container) return;
      const w = Math.max(320, container.clientWidth);
      const h = Math.max(360, container.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      requestRender();
    });
    resizeObs.observe(container);

    sceneRefs.current = {
      floorGroups,
      plotGroup,
      roofGroup,
      clipPlane,
      setPreset,
      requestRender,
      renderer,
    };

    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      resizeObs.disconnect();
      controls.removeEventListener('change', requestRender);
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', onContextRestored);
      controls.dispose();
      for (const d of disposables) d.dispose();
      renderer.dispose();
    };
  }, [drawings, plot]);

  if (drawingsQuery.isLoading) {
    return <Card className="p-6 text-sm text-slate-500">Building 3D scene from CAD model...</Card>;
  }

  return (
    <div className="space-y-4">
      <Card className="p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold text-slate-900">
            Step 10 · 3D Architectural Model Viewer (Single Source of Truth)
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Generated live from your multi-floor CAD walls, recessed door/window openings, slabs, staircases, and plot geometry.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {(['ISOMETRIC', 'TOP', 'FRONT', 'REAR', 'LEFT', 'RIGHT'] as CameraPreset[]).map((p) => (
            <Button
              key={p}
              size="sm"
              variant="outline"
              onClick={() => sceneRefs.current.setPreset(p)}
            >
              {p.charAt(0) + p.slice(1).toLowerCase()}
            </Button>
          ))}
        </div>
      </Card>

      {drawings.every((d) => d.objects.length === 0) ? (
        <Card className="p-8 text-center space-y-2">
          <div className="text-sm font-medium text-slate-800">
            No building geometry in CAD drawings yet
          </div>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            Generate and select a design alternative (Steps 7–8) or draw walls and openings in the CAD Editor (Step 9) to inspect the coordinated 3D building model.
          </p>
        </Card>
      ) : (
        <Card className="overflow-hidden border border-slate-200">
          {/* Main 3D Viewport */}
          <div className="relative h-[540px] w-full bg-slate-100">
            {webglError ? (
              <div className="h-full flex flex-col items-center justify-center p-6 text-center space-y-3 bg-slate-50">
                <div className="text-sm font-semibold text-slate-900">3D Viewport Unavailable</div>
                <p className="text-xs text-slate-600 max-w-md">{webglError}</p>
                <Button size="sm" variant="outline" onClick={() => setWebglError(null)}>
                  <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Retry Viewport</span>
                </Button>
              </div>
            ) : (
              <div
                ref={containerRef}
                data-testid="orvexa-3d-canvas-host"
                className="w-full h-full cursor-grab active:cursor-grabbing"
              />
            )}

            {/* Raycast Element Inspector Overlay (Opaque, no backdrop-filter) */}
            <div className="absolute top-3 left-3 z-10 bg-white/95 border border-slate-200 rounded-md px-3 py-2 text-xs shadow-sm max-w-xs">
              {selected ? (
                <div className="space-y-0.5">
                  <div className="font-semibold text-slate-900">
                    {selected.kind} · {selected.label}
                  </div>
                  <div className="text-slate-600">
                    {selected.floorLabel} · <span className="font-mono tabular-nums">{selected.dimensionsMm}</span>
                  </div>
                </div>
              ) : (
                <div className="text-slate-600">
                  Drag to orbit · Scroll to zoom · Right-drag to pan · Click any element to inspect
                </div>
              )}
            </div>

            {/* Collapsible Bottom Control Dock (no backdrop-filter) */}
            <div className="absolute bottom-3 left-3 right-3 z-10 bg-white border border-slate-200 rounded-md shadow-sm">
              <div className="px-3 py-2 flex items-center justify-between gap-3 border-b border-slate-100">
                <div className="flex items-center gap-2 text-xs font-semibold text-slate-800">
                  <Layers className="w-3.5 h-3.5 text-blue-700" aria-hidden="true" />
                  <span>Floor Visibility & Horizontal Section Cut</span>
                </div>
                <button
                  type="button"
                  onClick={() => setDockCollapsed((c) => !c)}
                  className="text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
                >
                  {dockCollapsed ? 'Expand Controls' : 'Collapse'}
                </button>
              </div>

              {!dockCollapsed && (
                <div className="px-3 py-2.5 flex flex-wrap items-center justify-between gap-4 text-xs">
                  {/* Floor & Context Toggles */}
                  <div className="flex flex-wrap items-center gap-2">
                    {drawings.map((d) => {
                      const isHidden = Boolean(hiddenFloors[d.floorLevel]);
                      return (
                        <button
                          key={d.id}
                          type="button"
                          onClick={() =>
                            setHiddenFloors((prev) => ({
                              ...prev,
                              [d.floorLevel]: !prev[d.floorLevel],
                            }))
                          }
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded border text-xs font-medium cursor-pointer ${
                            isHidden
                              ? 'bg-slate-50 border-slate-200 text-slate-400'
                              : 'bg-blue-50 border-blue-200 text-blue-800'
                          }`}
                        >
                          {isHidden ? (
                            <EyeOff className="w-3 h-3" aria-hidden="true" />
                          ) : (
                            <Eye className="w-3 h-3" aria-hidden="true" />
                          )}
                          <span>{d.floorLabel}</span>
                        </button>
                      );
                    })}
                    <button
                      type="button"
                      onClick={() => setShowRoof((r) => !r)}
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded border text-xs font-medium cursor-pointer ${
                        showRoof
                          ? 'bg-slate-100 border-slate-300 text-slate-800'
                          : 'bg-white border-slate-200 text-slate-400'
                      }`}
                    >
                      <span>Roof & Parapet</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowPlotPad((p) => !p)}
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded border text-xs font-medium cursor-pointer ${
                        showPlotPad
                          ? 'bg-slate-100 border-slate-300 text-slate-800'
                          : 'bg-white border-slate-200 text-slate-400'
                      }`}
                    >
                      <span>Plot Pad</span>
                    </button>
                  </div>

                  {/* Horizontal Section Cut Slider */}
                  <div className="flex items-center gap-3">
                    <label className="flex items-center gap-1.5 font-medium text-slate-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={sectionEnabled}
                        onChange={(e) => setSectionEnabled(e.target.checked)}
                      />
                      <Scissors className="w-3.5 h-3.5 text-slate-600" aria-hidden="true" />
                      <span>Section Cut</span>
                    </label>
                    <input
                      type="range"
                      min={0.6}
                      max={totalBuildingHeightM}
                      step={0.1}
                      disabled={!sectionEnabled}
                      aria-label="Section cut elevation metres"
                      value={sectionHeightM}
                      onChange={(e) => setSectionHeightM(Number(e.target.value))}
                      className="w-36"
                    />
                    <span className="font-mono tabular-nums text-slate-700 w-16 text-right">
                      {sectionHeightM.toFixed(1)} m
                    </span>
                    <button
                      type="button"
                      title="Reset Isometric Camera"
                      onClick={() => sceneRefs.current.setPreset('ISOMETRIC')}
                      className="p-1.5 rounded border border-slate-200 hover:bg-slate-50 text-slate-700 cursor-pointer"
                    >
                      <Maximize2 className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </Card>
      )}
    </div>
  );
}
