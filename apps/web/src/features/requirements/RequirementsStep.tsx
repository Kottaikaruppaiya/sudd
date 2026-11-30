import { useEffect, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Plus, Trash2 } from 'lucide-react';
import { fromMm, toMm } from '@orvexa/geometry-engine';
import type {
  BuildingRequirementsData,
  BuildingType,
  CompassDirection,
  DimensionUnit,
  FloorCapMode,
  FloorConfig,
  RoomRequirement,
  RoomType,
} from '@orvexa/shared-types';
import { api, ApiRequestError } from '../../lib/api';
import { Button, Card, Input, Label, Select } from '../../components/ui/primitives';

const ALL_ROOM_TYPES: RoomType[] = [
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

function createDefaultRequirements(buildingType: BuildingType): Omit<
  BuildingRequirementsData,
  'id' | 'projectId' | 'floorCapMode' | 'updatedAt'
> {
  return {
    buildingType,
    displayUnit: 'ft',
    totalFloors: 2,
    floors: [
      { level: 0, label: 'Ground Floor', floorHeightMm: 3000, isTerrace: false, hasLift: false, hasBalcony: false },
      { level: 1, label: 'First Floor', floorHeightMm: 3000, isTerrace: false, hasLift: false, hasBalcony: true },
    ],
    rooms: [
      {
        id: 'r-living',
        type: 'LIVING',
        name: 'Living Room',
        floorLevel: 0,
        quantity: 1,
        preferredWidthMm: 4200,
        preferredDepthMm: 4500,
        minWidthMm: 3300,
        minDepthMm: 3600,
        preferredOrientation: 'N',
        adjacentTo: ['DINING'],
        mandatory: true,
      },
      {
        id: 'r-kitchen',
        type: 'KITCHEN',
        name: 'Kitchen',
        floorLevel: 0,
        quantity: 1,
        preferredWidthMm: 3000,
        preferredDepthMm: 3300,
        minWidthMm: 2400,
        minDepthMm: 2700,
        preferredOrientation: 'SE',
        adjacentTo: ['DINING'],
        mandatory: true,
      },
      {
        id: 'r-dining',
        type: 'DINING',
        name: 'Dining',
        floorLevel: 0,
        quantity: 1,
        preferredWidthMm: 3300,
        preferredDepthMm: 3300,
        minWidthMm: 2700,
        minDepthMm: 2700,
        preferredOrientation: 'E',
        adjacentTo: ['KITCHEN', 'LIVING'],
        mandatory: true,
      },
      {
        id: 'r-mbed',
        type: 'MASTER_BEDROOM',
        name: 'Master Bedroom',
        floorLevel: 1,
        quantity: 1,
        preferredWidthMm: 3900,
        preferredDepthMm: 4200,
        minWidthMm: 3300,
        minDepthMm: 3600,
        preferredOrientation: 'SW',
        adjacentTo: ['BATHROOM'],
        mandatory: true,
      },
      {
        id: 'r-bed2',
        type: 'BEDROOM',
        name: 'Bedroom 2',
        floorLevel: 1,
        quantity: 1,
        preferredWidthMm: 3300,
        preferredDepthMm: 3600,
        minWidthMm: 3000,
        minDepthMm: 3000,
        preferredOrientation: 'NW',
        adjacentTo: ['BATHROOM'],
        mandatory: true,
      },
    ],
    includeStaircase: true,
    includeLift: false,
    includeCourtyard: false,
    includeLightWell: false,
    includeParking: true,
    naturalLanguageNotes: '',
  };
}

export function RequirementsStep({
  projectId,
  buildingType,
  requirements,
  floorCapMode,
  onSaved,
}: {
  projectId: string;
  buildingType: BuildingType;
  requirements: BuildingRequirementsData | null;
  floorCapMode: FloorCapMode;
  onSaved?: () => void;
}) {
  const queryClient = useQueryClient();
  const maxFloors = floorCapMode === 'FIVE_TOTAL_STOREYS' ? 5 : 6;

  const [state, setState] = useState(() =>
    requirements
      ? {
          buildingType: requirements.buildingType,
          displayUnit: requirements.displayUnit,
          totalFloors: requirements.totalFloors,
          floors: requirements.floors,
          rooms: requirements.rooms,
          includeStaircase: requirements.includeStaircase,
          includeLift: requirements.includeLift,
          includeCourtyard: requirements.includeCourtyard,
          includeLightWell: requirements.includeLightWell,
          includeParking: requirements.includeParking,
          naturalLanguageNotes: requirements.naturalLanguageNotes,
        }
      : createDefaultRequirements(buildingType),
  );

  const [msg, setMsg] = useState<string | null>(null);
  const [errMsg, setErrMsg] = useState<string | null>(null);

  useEffect(() => {
    if (requirements) {
      setState({
        buildingType: requirements.buildingType,
        displayUnit: requirements.displayUnit,
        totalFloors: requirements.totalFloors,
        floors: requirements.floors,
        rooms: requirements.rooms,
        includeStaircase: requirements.includeStaircase,
        includeLift: requirements.includeLift,
        includeCourtyard: requirements.includeCourtyard,
        includeLightWell: requirements.includeLightWell,
        includeParking: requirements.includeParking,
        naturalLanguageNotes: requirements.naturalLanguageNotes,
      });
    }
  }, [requirements]);

  const handleFloorCountChange = (count: number) => {
    const clamped = Math.max(1, Math.min(maxFloors, count));
    const nextFloors: FloorConfig[] = Array.from({ length: clamped }).map((_, i) => {
      const existing = state.floors[i];
      if (existing) return existing;
      return {
        level: i,
        label: i === 0 ? 'Ground Floor' : `Floor ${i}`,
        floorHeightMm: 3000,
        isTerrace: false,
        hasLift: state.includeLift,
        hasBalcony: i > 0,
      };
    });
    setState((s) => ({ ...s, totalFloors: clamped, floors: nextFloors }));
  };

  const addRoom = () => {
    const idx = state.rooms.length + 1;
    const newRoom: RoomRequirement = {
      id: `r-${Date.now()}-${idx}`,
      type: 'BEDROOM',
      name: `Room ${idx}`,
      floorLevel: 0,
      quantity: 1,
      preferredWidthMm: 3048,
      preferredDepthMm: 3658,
      minWidthMm: 2438,
      minDepthMm: 3048,
      preferredOrientation: 'ANY',
      adjacentTo: [],
      mandatory: false,
    };
    setState((s) => ({ ...s, rooms: [...s.rooms, newRoom] }));
  };

  const mutation = useMutation({
    mutationFn: () => api.post<BuildingRequirementsData>(`/projects/${projectId}/requirements`, state),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['project-requirements', projectId] });
      void queryClient.invalidateQueries({ queryKey: ['project', projectId] });
      setMsg('Building requirements and room schedule saved.');
      setErrMsg(null);
      onSaved?.();
    },
    onError: (err) => {
      setErrMsg(err instanceof ApiRequestError ? err.message : 'Failed to save requirements.');
    },
  });

  return (
    <div className="space-y-5">
      <Card className="p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              Step 4 · Floor Schedule & Spatial Program
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Configured platform cap: {floorCapMode === 'GROUND_PLUS_FIVE' ? 'Ground + 5 Floors (max 6 levels)' : '5 Total Storeys'}.
            </p>
          </div>
          <div className="flex items-center gap-3">
            <div>
              <Label htmlFor="req-floors">Total Floor Levels</Label>
              <Select
                id="req-floors"
                value={state.totalFloors}
                onChange={(e) => handleFloorCountChange(Number(e.target.value))}
              >
                {Array.from({ length: maxFloors }).map((_, i) => (
                  <option key={i + 1} value={i + 1}>
                    {i + 1} {i === 0 ? 'Level (Ground Only)' : `Levels (G + ${i})`}
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <Label htmlFor="req-unit">Room Input Unit</Label>
              <Select
                id="req-unit"
                value={state.displayUnit}
                onChange={(e) =>
                  setState((s) => ({ ...s, displayUnit: e.target.value as DimensionUnit }))
                }
              >
                <option value="ft">ft</option>
                <option value="m">m</option>
                <option value="mm">mm</option>
              </Select>
            </div>
          </div>
        </div>

        {/* Floor Heights */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {state.floors.map((fl, idx) => (
            <div key={fl.level} className="border border-slate-200 rounded p-3 space-y-2 text-xs">
              <div className="font-semibold text-slate-800">{fl.label}</div>
              <div>
                <Label htmlFor={`fl-h-${idx}`}>Floor-to-Floor Height (mm)</Label>
                <Input
                  id={`fl-h-${idx}`}
                  type="number"
                  value={fl.floorHeightMm}
                  onChange={(e) => {
                    const next = [...state.floors];
                    next[idx] = { ...fl, floorHeightMm: Number(e.target.value) };
                    setState((s) => ({ ...s, floors: next }));
                  }}
                />
              </div>
              <label className="flex items-center gap-2 text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={fl.hasBalcony}
                  onChange={(e) => {
                    const next = [...state.floors];
                    next[idx] = { ...fl, hasBalcony: e.target.checked };
                    setState((s) => ({ ...s, floors: next }));
                  }}
                />
                <span>Include balcony / sit-out</span>
              </label>
            </div>
          ))}
        </div>

        {/* Core Circulation & Environmental Toggles */}
        <div className="flex flex-wrap gap-5 pt-2 border-t border-slate-200 text-xs">
          {[
            ['includeStaircase', 'Internal / External Staircase'],
            ['includeLift', 'Passenger Lift Shaft'],
            ['includeParking', 'Covered Stilt / Surface Parking'],
            ['includeCourtyard', 'Central Courtyard'],
            ['includeLightWell', 'Ventilation Light Well'],
          ].map(([key, label]) => (
            <label key={key} className="flex items-center gap-2 text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={Boolean(state[key as keyof typeof state])}
                onChange={(e) => setState((s) => ({ ...s, [key]: e.target.checked }))}
              />
              <span>{label}</span>
            </label>
          ))}
        </div>
      </Card>

      {/* Room Schedule */}
      <Card className="p-5 space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold text-slate-900">
            Room Schedule ({state.rooms.length} specifications)
          </h3>
          <Button size="sm" variant="outline" onClick={addRoom}>
            <Plus className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Add Room</span>
          </Button>
        </div>

        <div className="overflow-x-auto border border-slate-200 rounded">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
              <tr>
                <th className="px-3 py-2 font-medium">Room Type</th>
                <th className="px-3 py-2 font-medium">Label</th>
                <th className="px-2 py-2 font-medium">Floor</th>
                <th className="px-2 py-2 font-medium">Pref W ({state.displayUnit})</th>
                <th className="px-2 py-2 font-medium">Pref D ({state.displayUnit})</th>
                <th className="px-2 py-2 font-medium">Direction</th>
                <th className="px-2 py-2 font-medium">Required</th>
                <th className="px-2 py-2 font-medium text-right">Remove</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {state.rooms.map((rm, idx) => (
                <tr key={rm.id}>
                  <td className="px-3 py-2">
                    <select
                      aria-label={`Room ${idx + 1} type`}
                      value={rm.type}
                      onChange={(e) => {
                        const next = [...state.rooms];
                        next[idx] = { ...rm, type: e.target.value as RoomType };
                        setState((s) => ({ ...s, rooms: next }));
                      }}
                      className="border border-slate-300 rounded px-2 py-1 bg-white"
                    >
                      {ALL_ROOM_TYPES.map((rt) => (
                        <option key={rt} value={rt}>
                          {rt.replace(/_/g, ' ')}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td className="px-3 py-2">
                    <input
                      aria-label={`Room ${idx + 1} name`}
                      value={rm.name}
                      onChange={(e) => {
                        const next = [...state.rooms];
                        next[idx] = { ...rm, name: e.target.value };
                        setState((s) => ({ ...s, rooms: next }));
                      }}
                      className="w-32 border border-slate-300 rounded px-2 py-1"
                    />
                  </td>
                  <td className="px-2 py-2">
                    <select
                      aria-label={`Room ${idx + 1} floor`}
                      value={Math.min(rm.floorLevel, state.totalFloors - 1)}
                      onChange={(e) => {
                        const next = [...state.rooms];
                        next[idx] = { ...rm, floorLevel: Number(e.target.value) };
                        setState((s) => ({ ...s, rooms: next }));
                      }}
                      className="border border-slate-300 rounded px-2 py-1 bg-white"
                    >
                      {state.floors.map((fl) => (
                        <option key={fl.level} value={fl.level}>
                          {fl.label}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td className="px-2 py-2">
                    <input
                      aria-label={`Room ${idx + 1} preferred width`}
                      type="number"
                      step="0.5"
                      value={fromMm(rm.preferredWidthMm, state.displayUnit)}
                      onChange={(e) => {
                        const valMm = toMm(Number(e.target.value), state.displayUnit);
                        const next = [...state.rooms];
                        next[idx] = {
                          ...rm,
                          preferredWidthMm: valMm,
                          minWidthMm: Math.round(valMm * 0.8),
                        };
                        setState((s) => ({ ...s, rooms: next }));
                      }}
                      className="w-20 border border-slate-300 rounded px-2 py-1 font-mono tabular-nums"
                    />
                  </td>
                  <td className="px-2 py-2">
                    <input
                      aria-label={`Room ${idx + 1} preferred depth`}
                      type="number"
                      step="0.5"
                      value={fromMm(rm.preferredDepthMm, state.displayUnit)}
                      onChange={(e) => {
                        const valMm = toMm(Number(e.target.value), state.displayUnit);
                        const next = [...state.rooms];
                        next[idx] = {
                          ...rm,
                          preferredDepthMm: valMm,
                          minDepthMm: Math.round(valMm * 0.8),
                        };
                        setState((s) => ({ ...s, rooms: next }));
                      }}
                      className="w-20 border border-slate-300 rounded px-2 py-1 font-mono tabular-nums"
                    />
                  </td>
                  <td className="px-2 py-2">
                    <select
                      aria-label={`Room ${idx + 1} orientation`}
                      value={rm.preferredOrientation}
                      onChange={(e) => {
                        const next = [...state.rooms];
                        next[idx] = {
                          ...rm,
                          preferredOrientation: e.target.value as CompassDirection | 'ANY',
                        };
                        setState((s) => ({ ...s, rooms: next }));
                      }}
                      className="border border-slate-300 rounded px-2 py-1 bg-white"
                    >
                      <option value="ANY">Any</option>
                      {(['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'] as CompassDirection[]).map(
                        (d) => (
                          <option key={d} value={d}>
                            {d}
                          </option>
                        ),
                      )}
                    </select>
                  </td>
                  <td className="px-2 py-2">
                    <input
                      aria-label={`Room ${idx + 1} mandatory`}
                      type="checkbox"
                      checked={rm.mandatory}
                      onChange={(e) => {
                        const next = [...state.rooms];
                        next[idx] = { ...rm, mandatory: e.target.checked };
                        setState((s) => ({ ...s, rooms: next }));
                      }}
                    />
                  </td>
                  <td className="px-2 py-2 text-right">
                    {state.rooms.length > 1 && (
                      <button
                        type="button"
                        aria-label={`Remove ${rm.name}`}
                        onClick={() =>
                          setState((s) => ({
                            ...s,
                            rooms: s.rooms.filter((_, j) => j !== idx),
                          }))
                        }
                        className="p-1 text-slate-400 hover:text-red-600 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div>
          <Label htmlFor="nl-notes">Natural-Language Planning Notes (passed to design generator)</Label>
          <textarea
            id="nl-notes"
            rows={2}
            value={state.naturalLanguageNotes}
            onChange={(e) => setState((s) => ({ ...s, naturalLanguageNotes: e.target.value }))}
            placeholder="e.g., Elder-friendly ground floor bedroom, cross-ventilated dining opening to side setback..."
            className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-900 focus-visible:outline-2 focus-visible:outline-blue-600"
          />
        </div>

        {msg && <div className="text-xs text-emerald-700">{msg}</div>}
        {errMsg && <div className="text-xs text-red-700">{errMsg}</div>}

        <Button onClick={() => mutation.mutate()} disabled={mutation.isPending}>
          {mutation.isPending ? 'Saving...' : 'Save Requirements & Continue'}
        </Button>
      </Card>
    </div>
  );
}
