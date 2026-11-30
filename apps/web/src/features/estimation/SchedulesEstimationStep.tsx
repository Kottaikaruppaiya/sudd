import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { AlertTriangle, Calculator, Download, Table2 } from 'lucide-react';
import type { EstimationRatesConfig, ModelSchedulesResult } from '@orvexa/shared-types';
import { api, getAuthHeaders } from '../../lib/api';
import { Button, Card, Input, Label } from '../../components/ui/primitives';

export function SchedulesEstimationStep({
  projectId,
  projectCode,
}: {
  projectId: string;
  projectCode: string;
}) {
  const [rates, setRates] = useState<EstimationRatesConfig>({
    currency: 'INR',
    masonryRatePerSqM: 1850,
    rccSlabRatePerSqM: 3200,
    doorUnitRate: 18500,
    windowUnitRate: 14000,
    staircasePerFloorRate: 85000,
    finishingAndServicesMultiplier: 1.35,
  });
  const [ratesInitialized, setRatesInitialized] = useState(false);
  const [csvError, setCsvError] = useState<string | null>(null);

  const queryParams = ratesInitialized
    ? `?masonryRatePerSqM=${rates.masonryRatePerSqM}&rccSlabRatePerSqM=${rates.rccSlabRatePerSqM}&doorUnitRate=${rates.doorUnitRate}&windowUnitRate=${rates.windowUnitRate}&staircasePerFloorRate=${rates.staircasePerFloorRate}&finishingAndServicesMultiplier=${rates.finishingAndServicesMultiplier}`
    : '';

  const schedulesQuery = useQuery({
    queryKey: ['project-schedules', projectId, queryParams],
    queryFn: () => api.get<ModelSchedulesResult>(`/projects/${projectId}/schedules${queryParams}`),
  });

  useEffect(() => {
    if (schedulesQuery.data && !ratesInitialized) {
      setRates(schedulesQuery.data.quantities.ratesUsed);
      setRatesInitialized(true);
    }
  }, [schedulesQuery.data, ratesInitialized]);

  const handleDownloadCsv = async () => {
    setCsvError(null);
    try {
      const res = await fetch(`/api/v1/projects/${projectId}/schedules/export.csv${queryParams}`, {
        credentials: 'include',
        headers: getAuthHeaders(),
      });
      if (!res.ok) throw new Error(`CSV download failed (${res.status})`);
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `${projectCode}-schedules.csv`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      setCsvError(err instanceof Error ? err.message : 'Unable to export CSV.');
    }
  };

  if (schedulesQuery.isLoading) {
    return <Card className="p-6 text-sm text-slate-500">Computing model schedules & quantities...</Card>;
  }

  const data = schedulesQuery.data;
  if (!data) {
    return (
      <Card className="p-6 text-sm text-red-700 bg-red-50 border-red-200">
        Unable to compute schedules for this project.
      </Card>
    );
  }

  const formatInr = (val: number) => `₹${val.toLocaleString('en-IN')}`;

  return (
    <div className="space-y-6">
      <Card className="p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-sm font-semibold text-slate-900">
            Step 12 · Area Statements, Model Schedules & Preliminary Quantity Estimate
          </h2>
          <p className="text-xs text-slate-500 mt-1">
            Derived directly from the active CAD building model. Carpet (net room) area and gross built-up area are computed and reported separately.
          </p>
        </div>
        <Button onClick={() => void handleDownloadCsv()}>
          <Download className="w-4 h-4" aria-hidden="true" />
          <span>Download Schedules CSV</span>
        </Button>
      </Card>

      {csvError && (
        <Card className="p-3 text-xs text-red-700 bg-red-50 border-red-200">{csvError}</Card>
      )}

      {/* Mandatory Disclaimer */}
      <Card className="p-4 border-amber-200 bg-amber-50 text-amber-950 text-xs flex items-start gap-2.5">
        <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" aria-hidden="true" />
        <div>
          <span className="font-semibold">Preliminary Software Estimate Only:</span>{' '}
          {data.methodologyDisclaimer}
        </div>
      </Card>

      {/* Top Key Area & Cost Metrics Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
        <Card className="p-4">
          <div className="text-xs text-slate-500">Plot Area</div>
          <div className="mt-1 text-lg font-semibold text-slate-900 font-mono tabular-nums">
            {data.plotAreaSqFt.toLocaleString()} sq.ft
          </div>
          <div className="text-xs text-slate-500 font-mono tabular-nums">
            {data.plotAreaSqM} sq.m
          </div>
        </Card>
        <Card className="p-4">
          <div className="text-xs text-slate-500">Ground Coverage</div>
          <div className="mt-1 text-lg font-semibold text-slate-900 font-mono tabular-nums">
            {data.groundCoveragePercent}%
          </div>
          <div className="text-xs text-slate-500 font-mono tabular-nums">
            Footprint: {data.footprintAreaSqFt.toLocaleString()} sq.ft
          </div>
        </Card>
        <Card className="p-4">
          <div className="text-xs text-slate-500">Net Carpet Area</div>
          <div className="mt-1 text-lg font-semibold text-slate-900 font-mono tabular-nums">
            {data.totalNetCarpetAreaSqFt.toLocaleString()} sq.ft
          </div>
          <div className="text-xs text-slate-500 font-mono tabular-nums">
            {data.totalNetCarpetAreaSqM} sq.m (rooms)
          </div>
        </Card>
        <Card className="p-4">
          <div className="text-xs text-slate-500">Gross Built-Up / FSI</div>
          <div className="mt-1 text-lg font-semibold text-slate-900 font-mono tabular-nums">
            {data.totalBuiltUpAreaSqFt.toLocaleString()} sq.ft
          </div>
          <div className="text-xs text-slate-500 font-mono tabular-nums">
            FSI {data.achievedFsi} · Open {data.openToSkyAreaSqFt.toLocaleString()} sq.ft
          </div>
        </Card>
        <Card className="p-4">
          <div className="text-xs text-slate-500">Prelim. Estimate (INR)</div>
          <div className="mt-1 text-lg font-semibold text-blue-800 font-mono tabular-nums">
            {formatInr(data.quantities.estimatedTotalCost)}
          </div>
          <div className="text-xs text-slate-500 font-mono tabular-nums">
            Civil: {formatInr(data.quantities.subtotalCivilCost)}
          </div>
        </Card>
      </div>

      {/* Floor-wise Area Statement */}
      <Card className="overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center gap-2">
          <Table2 className="w-4 h-4 text-slate-700" aria-hidden="true" />
          <h3 className="text-xs font-semibold text-slate-900">Floor-Wise Area Statement</h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
              <tr>
                <th className="px-5 py-2.5 font-medium">Floor</th>
                <th className="px-4 py-2.5 font-medium text-right">Height (mm)</th>
                <th className="px-4 py-2.5 font-medium text-right">Rooms</th>
                <th className="px-4 py-2.5 font-medium text-right">Net Carpet (sq.ft)</th>
                <th className="px-4 py-2.5 font-medium text-right">Net Carpet (sq.m)</th>
                <th className="px-4 py-2.5 font-medium text-right">Gross Built-Up (sq.ft)</th>
                <th className="px-5 py-2.5 font-medium text-right">Gross Built-Up (sq.m)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {data.floorBreakdown.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-5 py-5 text-slate-500">
                    No floor drawings populated yet.
                  </td>
                </tr>
              ) : (
                data.floorBreakdown.map((f) => (
                  <tr key={f.floorLevel}>
                    <td className="px-5 py-2.5 font-medium text-slate-900">{f.floorLabel}</td>
                    <td className="px-4 py-2.5 text-right font-mono tabular-nums">{f.floorHeightMm}</td>
                    <td className="px-4 py-2.5 text-right font-mono tabular-nums">{f.roomCount}</td>
                    <td className="px-4 py-2.5 text-right font-mono tabular-nums">{f.netCarpetAreaSqFt.toLocaleString()}</td>
                    <td className="px-4 py-2.5 text-right font-mono tabular-nums">{f.netCarpetAreaSqM}</td>
                    <td className="px-4 py-2.5 text-right font-mono tabular-nums font-medium">{f.grossBuiltUpAreaSqFt.toLocaleString()}</td>
                    <td className="px-5 py-2.5 text-right font-mono tabular-nums">{f.grossBuiltUpAreaSqM}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </Card>

      {/* Door & Window Schedules + Room Schedule */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <Card className="overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 text-xs font-semibold text-slate-900">
            Door Schedule ({data.quantities.totalDoorsCount} total)
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="px-4 py-2 font-medium">Tag</th>
                  <th className="px-4 py-2 font-medium">Floor</th>
                  <th className="px-4 py-2 font-medium text-right">W × H (mm)</th>
                  <th className="px-4 py-2 font-medium">Swing</th>
                  <th className="px-4 py-2 font-medium text-right">Qty</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.doorSchedule.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-4 text-slate-500">
                      No door objects placed in CAD model.
                    </td>
                  </tr>
                ) : (
                  data.doorSchedule.map((d) => (
                    <tr key={`${d.tag}-${d.floorLevel}`}>
                      <td className="px-4 py-2 font-mono font-semibold text-slate-900">{d.tag}</td>
                      <td className="px-4 py-2 text-slate-700">{d.floorLabel}</td>
                      <td className="px-4 py-2 text-right font-mono tabular-nums">
                        {d.widthMm} × {d.heightMm}
                      </td>
                      <td className="px-4 py-2 text-slate-600">{d.swingDirection}</td>
                      <td className="px-4 py-2 text-right font-mono tabular-nums font-medium">{d.count}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </Card>

        <Card className="overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 text-xs font-semibold text-slate-900">
            Window Schedule ({data.quantities.totalWindowsCount} total)
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="px-4 py-2 font-medium">Tag</th>
                  <th className="px-4 py-2 font-medium">Floor</th>
                  <th className="px-4 py-2 font-medium text-right">W × H (mm)</th>
                  <th className="px-4 py-2 font-medium text-right">Sill / Lintel</th>
                  <th className="px-4 py-2 font-medium text-right">Qty</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.windowSchedule.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-4 text-slate-500">
                      No window objects placed in CAD model.
                    </td>
                  </tr>
                ) : (
                  data.windowSchedule.map((w) => (
                    <tr key={`${w.tag}-${w.floorLevel}`}>
                      <td className="px-4 py-2 font-mono font-semibold text-slate-900">{w.tag}</td>
                      <td className="px-4 py-2 text-slate-700">{w.floorLabel}</td>
                      <td className="px-4 py-2 text-right font-mono tabular-nums">
                        {w.widthMm} × {w.heightMm}
                      </td>
                      <td className="px-4 py-2 text-right font-mono tabular-nums text-slate-600">
                        {w.sillHeightMm} / {w.lintelHeightMm}
                      </td>
                      <td className="px-4 py-2 text-right font-mono tabular-nums font-medium">{w.count}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </Card>
      </div>

      {/* Room Schedule */}
      <Card className="overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 text-xs font-semibold text-slate-900">
          Room Schedule ({data.roomSchedule.length} spaces)
        </div>
        <div className="overflow-x-auto max-h-72 overflow-y-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-slate-500 border-b border-slate-200 sticky top-0">
              <tr>
                <th className="px-5 py-2 font-medium">Floor</th>
                <th className="px-4 py-2 font-medium">Room Name</th>
                <th className="px-4 py-2 font-medium">Category</th>
                <th className="px-4 py-2 font-medium text-right">Width × Depth (mm)</th>
                <th className="px-4 py-2 font-medium text-right">Area (sq.ft)</th>
                <th className="px-5 py-2 font-medium text-right">Area (sq.m)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {data.roomSchedule.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-5 py-4 text-slate-500">
                    No room boundaries in CAD model.
                  </td>
                </tr>
              ) : (
                data.roomSchedule.map((r) => (
                  <tr key={r.id}>
                    <td className="px-5 py-2 text-slate-700">{r.floorLabel}</td>
                    <td className="px-4 py-2 font-medium text-slate-900">{r.name}</td>
                    <td className="px-4 py-2 text-slate-500">{r.roomType.replace(/_/g, ' ')}</td>
                    <td className="px-4 py-2 text-right font-mono tabular-nums">
                      {r.widthMm} × {r.depthMm}
                    </td>
                    <td className="px-4 py-2 text-right font-mono tabular-nums">{r.areaSqFt}</td>
                    <td className="px-5 py-2 text-right font-mono tabular-nums">{r.areaSqM}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </Card>

      {/* Preliminary Quantities & Editable Unit Rate Assumptions */}
      <Card className="p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Calculator className="w-4 h-4 text-blue-700" aria-hidden="true" />
            <h3 className="text-xs font-semibold text-slate-900">
              Preliminary Quantities & Cost Assumptions (Configurable Baseline Rates)
            </h3>
          </div>
          <div className="text-xs font-mono text-slate-500">
            Ext Wall: {data.quantities.externalWallLengthM} m · Int Wall: {data.quantities.internalWallLengthM} m
          </div>
        </div>

        <div className="grid grid-cols-2 md:grid-cols-6 gap-3 text-xs">
          <div>
            <Label htmlFor="rate-masonry">Masonry (₹/sq.m)</Label>
            <Input
              id="rate-masonry"
              type="number"
              value={rates.masonryRatePerSqM}
              onChange={(e) =>
                setRates((r) => ({ ...r, masonryRatePerSqM: Math.max(100, Number(e.target.value) || 0) }))
              }
            />
          </div>
          <div>
            <Label htmlFor="rate-slab">RCC Slab (₹/sq.m)</Label>
            <Input
              id="rate-slab"
              type="number"
              value={rates.rccSlabRatePerSqM}
              onChange={(e) =>
                setRates((r) => ({ ...r, rccSlabRatePerSqM: Math.max(100, Number(e.target.value) || 0) }))
              }
            />
          </div>
          <div>
            <Label htmlFor="rate-door">Door Unit (₹)</Label>
            <Input
              id="rate-door"
              type="number"
              value={rates.doorUnitRate}
              onChange={(e) =>
                setRates((r) => ({ ...r, doorUnitRate: Math.max(500, Number(e.target.value) || 0) }))
              }
            />
          </div>
          <div>
            <Label htmlFor="rate-window">Window Unit (₹)</Label>
            <Input
              id="rate-window"
              type="number"
              value={rates.windowUnitRate}
              onChange={(e) =>
                setRates((r) => ({ ...r, windowUnitRate: Math.max(500, Number(e.target.value) || 0) }))
              }
            />
          </div>
          <div>
            <Label htmlFor="rate-stair">Stair / Flight (₹)</Label>
            <Input
              id="rate-stair"
              type="number"
              value={rates.staircasePerFloorRate}
              onChange={(e) =>
                setRates((r) => ({ ...r, staircasePerFloorRate: Math.max(1000, Number(e.target.value) || 0) }))
              }
            />
          </div>
          <div>
            <Label htmlFor="rate-mult">Finish/MEP Factor</Label>
            <Input
              id="rate-mult"
              type="number"
              step="0.05"
              min="1"
              max="4"
              value={rates.finishingAndServicesMultiplier}
              onChange={(e) =>
                setRates((r) => ({
                  ...r,
                  finishingAndServicesMultiplier: Math.max(1, Number(e.target.value) || 1),
                }))
              }
            />
          </div>
        </div>

        <div className="overflow-x-auto border border-slate-200 rounded">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
              <tr>
                <th className="px-4 py-2 font-medium">Component</th>
                <th className="px-4 py-2 font-medium text-right">Quantity</th>
                <th className="px-4 py-2 font-medium">Unit</th>
                <th className="px-4 py-2 font-medium text-right">Rate (₹)</th>
                <th className="px-4 py-2 font-medium text-right">Amount (₹)</th>
                <th className="px-4 py-2 font-medium">Calculation Basis</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {data.quantities.lineItems.map((li) => (
                <tr key={li.item}>
                  <td className="px-4 py-2.5 font-medium text-slate-900">{li.item}</td>
                  <td className="px-4 py-2.5 text-right font-mono tabular-nums">{li.quantity}</td>
                  <td className="px-4 py-2.5 text-slate-600">{li.unit}</td>
                  <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                    {formatInr(li.unitRate)}
                  </td>
                  <td className="px-4 py-2.5 text-right font-mono tabular-nums font-medium text-slate-900">
                    {formatInr(li.estimatedCost)}
                  </td>
                  <td className="px-4 py-2.5 text-slate-500">{li.basis}</td>
                </tr>
              ))}
              <tr className="bg-slate-50 font-semibold">
                <td colSpan={4} className="px-4 py-2.5 text-slate-800">
                  Estimated Total (incl. {rates.finishingAndServicesMultiplier}× finishing, flooring, electrical & plumbing factor)
                </td>
                <td className="px-4 py-2.5 text-right font-mono tabular-nums text-blue-800">
                  {formatInr(data.quantities.estimatedTotalCost)}
                </td>
                <td className="px-4 py-2.5 text-slate-500 font-normal">Non-binding estimate</td>
              </tr>
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
