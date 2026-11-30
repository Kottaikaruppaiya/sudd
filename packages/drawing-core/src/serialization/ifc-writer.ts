import crypto from 'node:crypto';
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

export interface IfcExportInput {
  projectName: string;
  projectCode: string;
  location: string;
  drawings: DrawingDocument[];
  plot: PlotData | null;
}

const IFC_B64 = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz_$';

function deterministicIfcGuid(seed: string): string {
  const digest = crypto.createHash('sha256').update(seed).digest();
  let out = '';
  for (let i = 0; i < 22; i += 1) {
    out += IFC_B64[digest[i % digest.length] % 64];
  }
  return out;
}

function escIfc(text: string): string {
  return text.replace(/'/g, "''").replace(/[\r\n]+/g, ' ');
}

function fmt(n: number): string {
  const r = Math.round(n * 1000) / 1000;
  return Number.isInteger(r) ? `${r}.` : `${r}`;
}

export function serializeDrawingsToIfc(input: IfcExportInput): string {
  const lines: string[] = [];
  let nextId = 1;
  const add = (expr: string): number => {
    const id = nextId++;
    lines.push(`#${id}=${expr};`);
    return id;
  };

  const nowIso = new Date().toISOString().replace(/\.\d+Z$/, '');
  const sortedDrawings = [...input.drawings].sort((a, b) => a.floorLevel - b.floorLevel);

  // Header
  const header = [
    'ISO-10303-21;',
    'HEADER;',
    `FILE_DESCRIPTION(('ViewDefinition [CoordinationView]'),'2;1');`,
    `FILE_NAME('${escIfc(input.projectCode)}.ifc','${nowIso}',('ORVEXA Architect'),('ORVEXA Technologies'),'ORVEXA IFC2X3 Serializer','ORVEXA Platform','Internal BIM Export');`,
    `FILE_SCHEMA(('IFC2X3'));`,
    'ENDSEC;',
    'DATA;',
  ];

  // Units & Context (Millimetres)
  const personId = add(`IFCPERSON($,'ORVEXA','Architect',$,$,$,$,$)`);
  const orgId = add(`IFCORGANIZATION($,'ORVEXA Technologies',$,$,$)`);
  const personOrgId = add(`IFCPERSONANDORGANIZATION(#${personId},#${orgId},$)`);
  const appId = add(`IFCAPPLICATION(#${orgId},'1.0','ORVEXA Architectural Platform','ORVEXA')`);
  const ownerHistoryId = add(`IFCOWNERHISTORY(#${personOrgId},#${appId},$,.NOCHANGE.,$,$,$,0)`);

  const originId = add(`IFCCARTESIANPOINT((0.,0.,0.))`);
  const dirZ = add(`IFCDIRECTION((0.,0.,1.))`);
  const dirX = add(`IFCDIRECTION((1.,0.,0.))`);
  const worldPlacement = add(`IFCAXIS2PLACEMENT3D(#${originId},#${dirZ},#${dirX})`);
  const contextId = add(`IFCGEOMETRICREPRESENTATIONCONTEXT($,'Model',3,1.E-05,#${worldPlacement},$)`);

  const lenUnit = add(`IFCSIUNIT(*,.LENGTHUNIT.,.MILLI.,.METRE.)`);
  const areaUnit = add(`IFCSIUNIT(*,.AREAUNIT.,$,.SQUARE_METRE.)`);
  const volUnit = add(`IFCSIUNIT(*,.VOLUMEUNIT.,$,.CUBIC_METRE.)`);
  const angleUnit = add(`IFCSIUNIT(*,.PLANEANGLEUNIT.,$,.RADIAN.)`);
  const unitAssign = add(`IFCUNITASSIGNMENT((#${lenUnit},#${areaUnit},#${volUnit},#${angleUnit}))`);

  const projectId = add(
    `IFCPROJECT('${deterministicIfcGuid(`proj-${input.projectCode}`)}',#${ownerHistoryId},'${escIfc(input.projectName)}','${escIfc(input.projectCode)}',$,$,$,(#${contextId}),#${unitAssign})`,
  );

  const sitePlacement = add(`IFCLOCALPLACEMENT($,#${worldPlacement})`);
  const siteId = add(
    `IFCSITE('${deterministicIfcGuid(`site-${input.projectCode}`)}',#${ownerHistoryId},'Project Site','${escIfc(input.location)}',$,#${sitePlacement},$,$,.ELEMENT.,$,$,$,$,$)`,
  );

  const bldgPlacement = add(`IFCLOCALPLACEMENT(#${sitePlacement},#${worldPlacement})`);
  const buildingId = add(
    `IFCBUILDING('${deterministicIfcGuid(`bldg-${input.projectCode}`)}',#${ownerHistoryId},'${escIfc(input.projectName)}',$,$,#${bldgPlacement},$,$,.ELEMENT.,$,$,$)`,
  );

  add(
    `IFCRELAGGREGATES('${deterministicIfcGuid(`rel-proj-site-${input.projectCode}`)}',#${ownerHistoryId},$,$,#${projectId},(#${siteId}))`,
  );
  add(
    `IFCRELAGGREGATES('${deterministicIfcGuid(`rel-site-bldg-${input.projectCode}`)}',#${ownerHistoryId},$,$,#${siteId},(#${buildingId}))`,
  );

  const storeyIds: number[] = [];
  let cumulativeElevMm = 450; // Plinth datum

  const makeBoxRep = (widthMm: number, depthMm: number, heightMm: number): number => {
    const p2d = add(`IFCCARTESIANPOINT((${fmt(widthMm / 2)},0.))`);
    const profAxis = add(`IFCAXIS2PLACEMENT2D(#${p2d},$)`);
    const rectProf = add(`IFCRECTANGLEPROFILEDEF(.AREA.,$,#${profAxis},${fmt(widthMm)},${fmt(depthMm)})`);
    const extOrigin = add(`IFCCARTESIANPOINT((0.,0.,0.))`);
    const extAxis = add(`IFCAXIS2PLACEMENT3D(#${extOrigin},#${dirZ},#${dirX})`);
    const solid = add(`IFCEXTRUDEDAREASOLID(#${rectProf},#${extAxis},#${dirZ},${fmt(heightMm)})`);
    const shapeRep = add(`IFCSHAPEREPRESENTATION(#${contextId},'Body','SweptSolid',(#${solid}))`);
    return add(`IFCPRODUCTDEFINITIONSHAPE($,$,(#${shapeRep}))`);
  };

  const makePolySlabRep = (pts: Point2D[], thicknessMm: number): number | null => {
    if (pts.length < 3) return null;
    const ptIds = pts.map((p) => add(`IFCCARTESIANPOINT((${fmt(p.x)},${fmt(p.y)}))`));
    ptIds.push(ptIds[0]);
    const poly = add(`IFCPOLYLINE((${ptIds.map((id) => `#${id}`).join(',')}))`);
    const prof = add(`IFCARBITRARYCLOSEDPROFILEDEF(.AREA.,$,#${poly})`);
    const extOrigin = add(`IFCCARTESIANPOINT((0.,0.,0.))`);
    const extAxis = add(`IFCAXIS2PLACEMENT3D(#${extOrigin},#${dirZ},#${dirX})`);
    const solid = add(`IFCEXTRUDEDAREASOLID(#${prof},#${extAxis},#${dirZ},${fmt(thicknessMm)})`);
    const shapeRep = add(`IFCSHAPEREPRESENTATION(#${contextId},'Body','SweptSolid',(#${solid}))`);
    return add(`IFCPRODUCTDEFINITIONSHAPE($,$,(#${shapeRep}))`);
  };

  for (const doc of sortedDrawings) {
    const stOrigin = add(`IFCCARTESIANPOINT((0.,0.,${fmt(cumulativeElevMm)}))`);
    const stAxis = add(`IFCAXIS2PLACEMENT3D(#${stOrigin},#${dirZ},#${dirX})`);
    const stPlacement = add(`IFCLOCALPLACEMENT(#${bldgPlacement},#${stAxis})`);
    const storeyId = add(
      `IFCBUILDINGSTOREY('${deterministicIfcGuid(`storey-${doc.id}`)}',#${ownerHistoryId},'${escIfc(doc.floorLabel)}',$,$,#${stPlacement},$,$,.ELEMENT.,${fmt(cumulativeElevMm)})`,
    );
    storeyIds.push(storeyId);

    const containedIds: number[] = [];

    // Floor Slab
    const rooms = doc.objects.filter((o): o is RoomDrawingObject => o.type === 'room');
    const walls = doc.objects.filter((o): o is WallDrawingObject => o.type === 'wall');
    const doors = doc.objects.filter((o): o is DoorDrawingObject => o.type === 'door');
    const windows = doc.objects.filter((o): o is WindowDrawingObject => o.type === 'window');
    const stairs = doc.objects.filter((o): o is StaircaseDrawingObject => o.type === 'staircase');

    const pts: Point2D[] = [];
    for (const w of walls) pts.push(w.start, w.end);
    for (const r of rooms) pts.push(...r.polygon);
    if (pts.length >= 3) {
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
      const slabRep = makePolySlabRep(
        [
          { x: minX, y: minY },
          { x: maxX, y: minY },
          { x: maxX, y: maxY },
          { x: minX, y: maxY },
        ],
        150,
      );
      if (slabRep) {
        const slabOrigin = add(`IFCCARTESIANPOINT((0.,0.,-150.))`);
        const slabAxis = add(`IFCAXIS2PLACEMENT3D(#${slabOrigin},#${dirZ},#${dirX})`);
        const slabPlace = add(`IFCLOCALPLACEMENT(#${stPlacement},#${slabAxis})`);
        const slabId = add(
          `IFCSLAB('${deterministicIfcGuid(`slab-${doc.id}`)}',#${ownerHistoryId},'${escIfc(doc.floorLabel)} Slab',$,$,#${slabPlace},#${slabRep},$,.FLOOR.)`,
        );
        containedIds.push(slabId);
      }
    }

    // Walls
    for (const w of walls) {
      const dx = w.end.x - w.start.x;
      const dy = w.end.y - w.start.y;
      const len = Math.hypot(dx, dy);
      if (len < 10) continue;
      const ux = dx / len;
      const uy = dy / len;
      const wOrig = add(`IFCCARTESIANPOINT((${fmt(w.start.x)},${fmt(w.start.y)},0.))`);
      const wDirX = add(`IFCDIRECTION((${fmt(ux)},${fmt(uy)},0.))`);
      const wAxis = add(`IFCAXIS2PLACEMENT3D(#${wOrig},#${dirZ},#${wDirX})`);
      const wPlace = add(`IFCLOCALPLACEMENT(#${stPlacement},#${wAxis})`);
      const wRep = makeBoxRep(len, w.thicknessMm, doc.floorHeightMm);
      const wallId = add(
        `IFCWALLSTANDARDCASE('${deterministicIfcGuid(`wall-${doc.id}-${w.id}`)}',#${ownerHistoryId},'${w.isExternal ? 'External Wall' : 'Internal Wall'}',$,$,#${wPlace},#${wRep},$)`,
      );
      containedIds.push(wallId);
    }

    // Doors
    for (const d of doors) {
      const rad = (d.angleDeg * Math.PI) / 180;
      const dOrig = add(
        `IFCCARTESIANPOINT((${fmt(d.position.x - (Math.cos(rad) * d.widthMm) / 2)},${fmt(d.position.y - (Math.sin(rad) * d.widthMm) / 2)},0.))`,
      );
      const dDirX = add(`IFCDIRECTION((${fmt(Math.cos(rad))},${fmt(Math.sin(rad))},0.))`);
      const dAxis = add(`IFCAXIS2PLACEMENT3D(#${dOrig},#${dirZ},#${dDirX})`);
      const dPlace = add(`IFCLOCALPLACEMENT(#${stPlacement},#${dAxis})`);
      const dRep = makeBoxRep(d.widthMm, 90, 2100);
      const doorId = add(
        `IFCDOOR('${deterministicIfcGuid(`door-${doc.id}-${d.id}`)}',#${ownerHistoryId},'Door ${Math.round(d.widthMm)}mm',$,$,#${dPlace},#${dRep},$,2100.,${fmt(d.widthMm)})`,
      );
      containedIds.push(doorId);
    }

    // Windows
    for (const win of windows) {
      const rad = (win.angleDeg * Math.PI) / 180;
      const h = Math.max(300, win.lintelHeightMm - win.sillHeightMm);
      const wOrig = add(
        `IFCCARTESIANPOINT((${fmt(win.position.x - (Math.cos(rad) * win.widthMm) / 2)},${fmt(win.position.y - (Math.sin(rad) * win.widthMm) / 2)},${fmt(win.sillHeightMm)}))`,
      );
      const wDirX = add(`IFCDIRECTION((${fmt(Math.cos(rad))},${fmt(Math.sin(rad))},0.))`);
      const wAxis = add(`IFCAXIS2PLACEMENT3D(#${wOrig},#${dirZ},#${wDirX})`);
      const wPlace = add(`IFCLOCALPLACEMENT(#${stPlacement},#${wAxis})`);
      const wRep = makeBoxRep(win.widthMm, 120, h);
      const winId = add(
        `IFCWINDOW('${deterministicIfcGuid(`win-${doc.id}-${win.id}`)}',#${ownerHistoryId},'Window ${Math.round(win.widthMm)}mm',$,$,#${wPlace},#${wRep},$,${fmt(h)},${fmt(win.widthMm)})`,
      );
      containedIds.push(winId);
    }

    // Staircases
    for (const st of stairs) {
      const rad = (st.rotationDeg * Math.PI) / 180;
      const sOrig = add(`IFCCARTESIANPOINT((${fmt(st.origin.x)},${fmt(st.origin.y)},0.))`);
      const sDirX = add(`IFCDIRECTION((${fmt(Math.cos(rad))},${fmt(Math.sin(rad))},0.))`);
      const sAxis = add(`IFCAXIS2PLACEMENT3D(#${sOrig},#${dirZ},#${sDirX})`);
      const sPlace = add(`IFCLOCALPLACEMENT(#${stPlacement},#${sAxis})`);
      const sRep = makeBoxRep(st.lengthMm, st.widthMm, doc.floorHeightMm);
      const stairId = add(
        `IFCSTAIR('${deterministicIfcGuid(`stair-${doc.id}-${st.id}`)}',#${ownerHistoryId},'Staircase (${st.flightCount} flights, ${st.riserCount} risers)',$,$,#${sPlace},#${sRep},$,.TWO_RETURN_STRAIGHT_RUN_STAIR.)`,
      );
      containedIds.push(stairId);
    }

    // Spaces (Rooms)
    const spaceIds: number[] = [];
    for (const r of rooms) {
      const rRep = makePolySlabRep(r.polygon, doc.floorHeightMm);
      if (!rRep) continue;
      const spPlace = add(`IFCLOCALPLACEMENT(#${stPlacement},#${worldPlacement})`);
      const spId = add(
        `IFCSPACE('${deterministicIfcGuid(`space-${doc.id}-${r.id}`)}',#${ownerHistoryId},'${escIfc(r.name)}','${r.roomType}',$,#${spPlace},#${rRep},$,.ELEMENT.,.INTERNAL.,$)`,
      );
      spaceIds.push(spId);
    }
    if (spaceIds.length > 0) {
      add(
        `IFCRELAGGREGATES('${deterministicIfcGuid(`rel-storey-spaces-${doc.id}`)}',#${ownerHistoryId},$,$,#${storeyId},(${spaceIds.map((id) => `#${id}`).join(',')}))`,
      );
    }

    if (containedIds.length > 0) {
      add(
        `IFCRELCONTAINEDINSPATIALSTRUCTURE('${deterministicIfcGuid(`rel-contain-${doc.id}`)}',#${ownerHistoryId},$,$,(${containedIds.map((id) => `#${id}`).join(',')}),#${storeyId})`,
      );
    }

    cumulativeElevMm += doc.floorHeightMm;
  }

  if (storeyIds.length > 0) {
    add(
      `IFCRELAGGREGATES('${deterministicIfcGuid(`rel-bldg-storeys-${input.projectCode}`)}',#${ownerHistoryId},$,$,#${buildingId},(${storeyIds.map((id) => `#${id}`).join(',')}))`,
    );
  }

  // Also include site boundary footprint polyline on site if present
  if (input.plot && input.plot.verticesMm.length >= 3) {
    const plotRep = makePolySlabRep(input.plot.verticesMm, 50);
    if (plotRep) {
      const pSlab = add(
        `IFCSLAB('${deterministicIfcGuid(`plot-pad-${input.projectCode}`)}',#${ownerHistoryId},'Site Plot Pad',$,$,#${sitePlacement},#${plotRep},$,.BASESLAB.)`,
      );
      add(
        `IFCRELCONTAINEDINSPATIALSTRUCTURE('${deterministicIfcGuid(`rel-site-pad-${input.projectCode}`)}',#${ownerHistoryId},$,$,(#${pSlab}),#${siteId})`,
      );
    }
  }

  return [...header, ...lines, 'ENDSEC;', 'END-ISO-10303-21;', ''].join('\n');
}
