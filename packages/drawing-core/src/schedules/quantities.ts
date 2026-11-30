import type {
  DoorDrawingObject,
  DoorScheduleRow,
  DrawingDocument,
  EstimationRatesConfig,
  FloorAreaBreakdown,
  ModelSchedulesResult,
  PlotData,
  Point2D,
  QuantityCostLineItem,
  RoomDrawingObject,
  RoomScheduleRow,
  StaircaseDrawingObject,
  WallDrawingObject,
  WindowDrawingObject,
  WindowScheduleRow,
} from '@orvexa/shared-types';

const SQ_MM_PER_SQ_M = 1_000_000;
const SQ_MM_PER_SQ_FT = 92_903.04;

export const DEFAULT_ESTIMATION_RATES: EstimationRatesConfig = {
  currency: 'INR',
  masonryRatePerSqM: 1850,
  rccSlabRatePerSqM: 3200,
  doorUnitRate: 18500,
  windowUnitRate: 14000,
  staircasePerFloorRate: 85000,
  finishingAndServicesMultiplier: 1.35,
};

function polyAreaMm2(pts: Point2D[]): number {
  if (pts.length < 3) return 0;
  let sum = 0;
  for (let i = 0; i < pts.length; i += 1) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    sum += a.x * b.y - b.x * a.y;
  }
  return Math.abs(sum) / 2;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function segLenMm(a: Point2D, b: Point2D): number {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

function floorBuiltUpFootprintMm2(doc: DrawingDocument): number {
  const walls = doc.objects.filter((o): o is WallDrawingObject => o.type === 'wall');
  const rooms = doc.objects.filter((o): o is RoomDrawingObject => o.type === 'room');
  const netRooms = rooms.reduce((acc, r) => acc + (r.areaMm2 > 0 ? r.areaMm2 : polyAreaMm2(r.polygon)), 0);

  // Use external wall perimeter bounding polygon / hull if available, otherwise rooms + wall allowance
  const extWalls = walls.filter((w) => w.isExternal);
  if (extWalls.length >= 3) {
    const pts: Point2D[] = [];
    for (const w of extWalls) {
      pts.push(w.start, w.end);
    }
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
    const avgExtThick =
      extWalls.reduce((acc, w) => acc + w.thicknessMm, 0) / Math.max(1, extWalls.length);
    const outerBboxArea = Math.max(
      0,
      Math.round((maxX - minX + avgExtThick) * (maxY - minY + avgExtThick)),
    );
    if (netRooms > 0) {
      // Built-up = net room carpet area + wall thickness footprint (bounded by outer wall perimeter)
      const wallFootprint = walls.reduce((acc, w) => acc + segLenMm(w.start, w.end) * w.thicknessMm, 0);
      return Math.min(outerBboxArea, Math.round(netRooms + wallFootprint * 0.55));
    }
    return outerBboxArea;
  }

  const wallFootprint = walls.reduce((acc, w) => acc + segLenMm(w.start, w.end) * w.thicknessMm, 0);
  return Math.round(netRooms + wallFootprint);
}

export function computeModelSchedulesAndQuantities(
  drawings: DrawingDocument[],
  plot: PlotData | null,
  rateOverrides?: Partial<EstimationRatesConfig>,
): ModelSchedulesResult {
  const rates: EstimationRatesConfig = {
    ...DEFAULT_ESTIMATION_RATES,
    ...(rateOverrides ?? {}),
    currency: 'INR',
  };

  const sortedDrawings = [...drawings].sort((a, b) => a.floorLevel - b.floorLevel);
  const plotAreaMm2 = plot ? Math.round(plot.validation.areaMm2 || polyAreaMm2(plot.verticesMm)) : 0;
  const plotAreaSqM = round2(plotAreaMm2 / SQ_MM_PER_SQ_M);
  const plotAreaSqFt = round2(plotAreaMm2 / SQ_MM_PER_SQ_FT);

  const floorBreakdown: FloorAreaBreakdown[] = [];
  const roomSchedule: RoomScheduleRow[] = [];
  const doorGroups = new Map<string, DoorScheduleRow>();
  const windowGroups = new Map<string, WindowScheduleRow>();

  let extWallLenMm = 0;
  let intWallLenMm = 0;
  let grossWallSurfaceMm2 = 0;
  let openingsAreaMm2 = 0;
  let totalDoorsCount = 0;
  let totalWindowsCount = 0;
  let staircaseCount = 0;

  let doorSeq = 1;
  let winSeq = 1;

  for (const doc of sortedDrawings) {
    const rooms = doc.objects.filter((o): o is RoomDrawingObject => o.type === 'room');
    const walls = doc.objects.filter((o): o is WallDrawingObject => o.type === 'wall');
    const doors = doc.objects.filter((o): o is DoorDrawingObject => o.type === 'door');
    const windows = doc.objects.filter((o): o is WindowDrawingObject => o.type === 'window');
    const stairs = doc.objects.filter((o): o is StaircaseDrawingObject => o.type === 'staircase');

    const netCarpetMm2 = rooms.reduce(
      (acc, r) => acc + Math.round(r.areaMm2 > 0 ? r.areaMm2 : polyAreaMm2(r.polygon)),
      0,
    );
    const grossBuiltUpMm2 = floorBuiltUpFootprintMm2(doc);

    floorBreakdown.push({
      floorLevel: doc.floorLevel,
      floorLabel: doc.floorLabel,
      floorHeightMm: doc.floorHeightMm,
      roomCount: rooms.length,
      netCarpetAreaMm2: netCarpetMm2,
      netCarpetAreaSqM: round2(netCarpetMm2 / SQ_MM_PER_SQ_M),
      netCarpetAreaSqFt: round2(netCarpetMm2 / SQ_MM_PER_SQ_FT),
      grossBuiltUpAreaMm2: grossBuiltUpMm2,
      grossBuiltUpAreaSqM: round2(grossBuiltUpMm2 / SQ_MM_PER_SQ_M),
      grossBuiltUpAreaSqFt: round2(grossBuiltUpMm2 / SQ_MM_PER_SQ_FT),
    });

    for (const r of rooms) {
      const areaMm2 = Math.round(r.areaMm2 > 0 ? r.areaMm2 : polyAreaMm2(r.polygon));
      roomSchedule.push({
        id: r.id,
        floorLevel: doc.floorLevel,
        floorLabel: doc.floorLabel,
        name: r.name,
        roomType: r.roomType,
        widthMm: Math.round(r.widthMm),
        depthMm: Math.round(r.depthMm),
        areaMm2,
        areaSqM: round2(areaMm2 / SQ_MM_PER_SQ_M),
        areaSqFt: round2(areaMm2 / SQ_MM_PER_SQ_FT),
      });
    }

    for (const w of walls) {
      const lenMm = segLenMm(w.start, w.end);
      if (w.isExternal) extWallLenMm += lenMm;
      else intWallLenMm += lenMm;
      grossWallSurfaceMm2 += lenMm * doc.floorHeightMm;
    }

    for (const d of doors) {
      totalDoorsCount += 1;
      const heightMm = 2100;
      openingsAreaMm2 += d.widthMm * heightMm;
      const key = `${doc.floorLevel}|${Math.round(d.widthMm)}|${d.swingDirection}`;
      const existing = doorGroups.get(key);
      if (existing) {
        existing.count += 1;
      } else {
        doorGroups.set(key, {
          tag: `D${doorSeq++}`,
          floorLevel: doc.floorLevel,
          floorLabel: doc.floorLabel,
          widthMm: Math.round(d.widthMm),
          heightMm,
          swingDirection: d.swingDirection,
          count: 1,
        });
      }
    }

    for (const win of windows) {
      totalWindowsCount += 1;
      const heightMm = Math.max(300, Math.round(win.lintelHeightMm - win.sillHeightMm));
      openingsAreaMm2 += win.widthMm * heightMm;
      const key = `${doc.floorLevel}|${Math.round(win.widthMm)}|${Math.round(win.sillHeightMm)}|${Math.round(win.lintelHeightMm)}`;
      const existing = windowGroups.get(key);
      if (existing) {
        existing.count += 1;
      } else {
        windowGroups.set(key, {
          tag: `W${winSeq++}`,
          floorLevel: doc.floorLevel,
          floorLabel: doc.floorLabel,
          widthMm: Math.round(win.widthMm),
          sillHeightMm: Math.round(win.sillHeightMm),
          lintelHeightMm: Math.round(win.lintelHeightMm),
          heightMm,
          count: 1,
        });
      }
    }

    staircaseCount += stairs.length;
  }

  const groundFloor = floorBreakdown.find((f) => f.floorLevel === 0) ?? floorBreakdown[0];
  const footprintAreaMm2 = groundFloor ? groundFloor.grossBuiltUpAreaMm2 : 0;
  const footprintAreaSqM = round2(footprintAreaMm2 / SQ_MM_PER_SQ_M);
  const footprintAreaSqFt = round2(footprintAreaMm2 / SQ_MM_PER_SQ_FT);
  const groundCoveragePercent =
    plotAreaMm2 > 0 ? round2((footprintAreaMm2 / plotAreaMm2) * 100) : 0;

  const totalNetCarpetMm2 = floorBreakdown.reduce((a, f) => a + f.netCarpetAreaMm2, 0);
  const totalBuiltUpAreaMm2 = floorBreakdown.reduce((a, f) => a + f.grossBuiltUpAreaMm2, 0);
  const totalNetCarpetAreaSqM = round2(totalNetCarpetMm2 / SQ_MM_PER_SQ_M);
  const totalNetCarpetAreaSqFt = round2(totalNetCarpetMm2 / SQ_MM_PER_SQ_FT);
  const totalBuiltUpAreaSqM = round2(totalBuiltUpAreaMm2 / SQ_MM_PER_SQ_M);
  const totalBuiltUpAreaSqFt = round2(totalBuiltUpAreaMm2 / SQ_MM_PER_SQ_FT);

  const achievedFsi = plotAreaMm2 > 0 ? round2(totalBuiltUpAreaMm2 / plotAreaMm2) : 0;
  const openToSkyMm2 = Math.max(0, plotAreaMm2 - footprintAreaMm2);
  const openToSkyAreaSqM = round2(openToSkyMm2 / SQ_MM_PER_SQ_M);
  const openToSkyAreaSqFt = round2(openToSkyMm2 / SQ_MM_PER_SQ_FT);

  const externalWallLengthM = round2(extWallLenMm / 1000);
  const internalWallLengthM = round2(intWallLenMm / 1000);
  const netWallSurfaceAreaSqM = round2(
    Math.max(0, grossWallSurfaceMm2 - openingsAreaMm2) / SQ_MM_PER_SQ_M,
  );
  // Roof + floor slabs (~1 extra roof slab over built-up)
  const totalSlabAreaSqM = round2(totalBuiltUpAreaSqM + (floorBreakdown.length > 0 ? footprintAreaSqM : 0));

  const lineItems: QuantityCostLineItem[] = [
    {
      item: 'Masonry Walls (External 230mm & Internal Partitions, net of openings)',
      quantity: netWallSurfaceAreaSqM,
      unit: 'sq.m',
      unitRate: rates.masonryRatePerSqM,
      estimatedCost: Math.round(netWallSurfaceAreaSqM * rates.masonryRatePerSqM),
      basis: 'Sum(wall length × floor height) − door/window opening area',
    },
    {
      item: 'RCC Floor & Roof Slabs (Structural Shell Allowance)',
      quantity: totalSlabAreaSqM,
      unit: 'sq.m',
      unitRate: rates.rccSlabRatePerSqM,
      estimatedCost: Math.round(totalSlabAreaSqM * rates.rccSlabRatePerSqM),
      basis: 'Floor built-up areas + top terrace roof slab',
    },
    {
      item: 'Door Frames & Shutters',
      quantity: totalDoorsCount,
      unit: 'nos',
      unitRate: rates.doorUnitRate,
      estimatedCost: Math.round(totalDoorsCount * rates.doorUnitRate),
      basis: 'Count of door objects in CAD floor plans',
    },
    {
      item: 'Window Frames & Glazing',
      quantity: totalWindowsCount,
      unit: 'nos',
      unitRate: rates.windowUnitRate,
      estimatedCost: Math.round(totalWindowsCount * rates.windowUnitRate),
      basis: 'Count of window objects in CAD floor plans',
    },
    {
      item: 'RCC Staircase Flights',
      quantity: staircaseCount,
      unit: 'flights',
      unitRate: rates.staircasePerFloorRate,
      estimatedCost: Math.round(staircaseCount * rates.staircasePerFloorRate),
      basis: 'Count of staircase blocks across floors',
    },
  ];

  const subtotalCivilCost = lineItems.reduce((acc, item) => acc + item.estimatedCost, 0);
  const estimatedTotalCost = Math.round(subtotalCivilCost * rates.finishingAndServicesMultiplier);

  return {
    generatedAt: new Date().toISOString(),
    methodologyDisclaimer:
      'Preliminary software estimate computed deterministically from CAD geometry and configurable baseline unit rates. Carpet/Room net areas are reported separately from Gross Built-up areas. This is NOT a certified structural BOQ or quantity surveyor valuation.',
    plotAreaMm2,
    plotAreaSqM,
    plotAreaSqFt,
    footprintAreaMm2,
    footprintAreaSqM,
    footprintAreaSqFt,
    groundCoveragePercent,
    totalNetCarpetAreaSqM,
    totalNetCarpetAreaSqFt,
    totalBuiltUpAreaMm2,
    totalBuiltUpAreaSqM,
    totalBuiltUpAreaSqFt,
    achievedFsi,
    openToSkyAreaSqM,
    openToSkyAreaSqFt,
    floorBreakdown,
    roomSchedule,
    doorSchedule: Array.from(doorGroups.values()),
    windowSchedule: Array.from(windowGroups.values()),
    quantities: {
      externalWallLengthM,
      internalWallLengthM,
      netWallSurfaceAreaSqM,
      totalSlabAreaSqM,
      totalDoorsCount,
      totalWindowsCount,
      staircaseCount,
      currency: rates.currency,
      ratesUsed: rates,
      lineItems,
      subtotalCivilCost,
      estimatedTotalCost,
    },
  };
}

function csvEsc(val: string | number): string {
  const s = String(val);
  if (s.includes(',') || s.includes('"') || s.includes('\n')) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export function serializeSchedulesToCsv(result: ModelSchedulesResult, projectCode: string): string {
  const rows: string[] = [];
  const push = (cols: Array<string | number>) => rows.push(cols.map(csvEsc).join(','));

  push(['ORVEXA ARCHITECT - MODEL SCHEDULES & AREA STATEMENT', projectCode]);
  push(['Generated At', result.generatedAt]);
  push(['Disclaimer', result.methodologyDisclaimer]);
  rows.push('');

  push(['SUMMARY METRICS']);
  push(['Plot Area (sq.ft)', result.plotAreaSqFt, 'Plot Area (sq.m)', result.plotAreaSqM]);
  push(['Ground Footprint (sq.ft)', result.footprintAreaSqFt, 'Ground Coverage (%)', result.groundCoveragePercent]);
  push(['Total Net Carpet Area (sq.ft)', result.totalNetCarpetAreaSqFt, 'Total Net Carpet Area (sq.m)', result.totalNetCarpetAreaSqM]);
  push(['Total Built-up Area (sq.ft)', result.totalBuiltUpAreaSqFt, 'Total Built-up Area (sq.m)', result.totalBuiltUpAreaSqM]);
  push(['Achieved FSI', result.achievedFsi, 'Open-to-Sky Residual Area (sq.ft)', result.openToSkyAreaSqFt]);
  rows.push('');

  push(['FLOOR AREA STATEMENT']);
  push(['Floor', 'Rooms', 'Floor Height (mm)', 'Net Carpet (sq.ft)', 'Net Carpet (sq.m)', 'Gross Built-up (sq.ft)', 'Gross Built-up (sq.m)']);
  for (const f of result.floorBreakdown) {
    push([f.floorLabel, f.roomCount, f.floorHeightMm, f.netCarpetAreaSqFt, f.netCarpetAreaSqM, f.grossBuiltUpAreaSqFt, f.grossBuiltUpAreaSqM]);
  }
  rows.push('');

  push(['ROOM SCHEDULE']);
  push(['Floor', 'Room Name', 'Type', 'Width (mm)', 'Depth (mm)', 'Area (sq.ft)', 'Area (sq.m)']);
  for (const r of result.roomSchedule) {
    push([r.floorLabel, r.name, r.roomType, r.widthMm, r.depthMm, r.areaSqFt, r.areaSqM]);
  }
  rows.push('');

  push(['DOOR SCHEDULE']);
  push(['Tag', 'Floor', 'Width (mm)', 'Height (mm)', 'Swing', 'Count']);
  for (const d of result.doorSchedule) {
    push([d.tag, d.floorLabel, d.widthMm, d.heightMm, d.swingDirection, d.count]);
  }
  rows.push('');

  push(['WINDOW SCHEDULE']);
  push(['Tag', 'Floor', 'Width (mm)', 'Sill (mm)', 'Lintel (mm)', 'Height (mm)', 'Count']);
  for (const w of result.windowSchedule) {
    push([w.tag, w.floorLabel, w.widthMm, w.sillHeightMm, w.lintelHeightMm, w.heightMm, w.count]);
  }
  rows.push('');

  push(['PRELIMINARY QUANTITIES & COST ESTIMATE']);
  push(['Item', 'Quantity', 'Unit', `Unit Rate (${result.quantities.currency})`, `Estimated Cost (${result.quantities.currency})`, 'Basis']);
  for (const item of result.quantities.lineItems) {
    push([item.item, item.quantity, item.unit, item.unitRate, item.estimatedCost, item.basis]);
  }
  push(['Subtotal Civil Structural & Openings', '', '', '', result.quantities.subtotalCivilCost, '']);
  push([`Estimated Total (incl. ${result.quantities.ratesUsed.finishingAndServicesMultiplier}x finishing/MEP allowance)`, '', '', '', result.quantities.estimatedTotalCost, '']);

  return rows.join('\n') + '\n';
}
