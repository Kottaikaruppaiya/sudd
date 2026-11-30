import { useEffect, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Compass } from 'lucide-react';
import type { CompassDirection, VastuPreferenceItem, VastuProfileData } from '@orvexa/shared-types';
import { api, ApiRequestError } from '../../lib/api';
import { Button, Card } from '../../components/ui/primitives';

const ALL_ZONES: CompassDirection[] = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];

export function VastuStep({
  projectId,
  vastu,
  onSaved,
}: {
  projectId: string;
  vastu: VastuProfileData | null;
  onSaved?: () => void;
}) {
  const queryClient = useQueryClient();
  const [enabled, setEnabled] = useState(vastu?.enabled ?? true);
  const [preferences, setPreferences] = useState<VastuPreferenceItem[]>(vastu?.preferences ?? []);
  const [msg, setMsg] = useState<string | null>(null);
  const [errMsg, setErrMsg] = useState<string | null>(null);

  useEffect(() => {
    if (vastu) {
      setEnabled(vastu.enabled);
      setPreferences(vastu.preferences);
    }
  }, [vastu]);

  const mutation = useMutation({
    mutationFn: () =>
      api.put<VastuProfileData>(`/projects/${projectId}/requirements/vastu`, {
        enabled,
        preferences,
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['project-requirements', projectId] });
      setMsg('Advisory Vastu preference profile saved.');
      setErrMsg(null);
      onSaved?.();
    },
    onError: (err) => {
      setErrMsg(err instanceof ApiRequestError ? err.message : 'Failed to save Vastu profile.');
    },
  });

  const togglePreferredZone = (idx: number, zone: CompassDirection) => {
    setPreferences((prev) =>
      prev.map((item, i) => {
        if (i !== idx) return item;
        const exists = item.preferredZones.includes(zone);
        return {
          ...item,
          preferredZones: exists
            ? item.preferredZones.filter((z) => z !== zone)
            : [...item.preferredZones, zone],
        };
      }),
    );
  };

  return (
    <div className="space-y-4">
      <Card className="p-4 border-blue-200 bg-blue-50/60 text-xs text-blue-900 flex items-start gap-2.5">
        <Compass className="w-4 h-4 text-blue-700 shrink-0 mt-0.5" aria-hidden="true" />
        <div>
          <strong>Advisory Orientation Engine (Non-Regulatory):</strong> Vastu preferences score and guide room zoning alongside site daylight and ventilation. Regulatory setbacks, coverage, and FSI always override Vastu preferences when conflicts occur.
        </div>
      </Card>

      <Card className="p-5 space-y-4">
        <div className="flex items-center justify-between border-b border-slate-200 pb-3">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              Step 5 · Vastu Shastra Orientation Preferences
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Enable or customize preferred cardinal/intercardinal sectors per functional zone.
            </p>
          </div>
          <label className="flex items-center gap-2 text-xs font-medium text-slate-800 cursor-pointer">
            <input
              type="checkbox"
              checked={enabled}
              onChange={(e) => setEnabled(e.target.checked)}
            />
            <span>Enable Vastu Evaluation</span>
          </label>
        </div>

        <div className="divide-y divide-slate-100">
          {preferences.map((pref, idx) => (
            <div key={pref.key} className="py-3 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-[200px]">
                <input
                  type="checkbox"
                  aria-label={`Enable ${pref.label}`}
                  disabled={!enabled}
                  checked={pref.enabled}
                  onChange={(e) =>
                    setPreferences((prev) =>
                      prev.map((x, i) => (i === idx ? { ...x, enabled: e.target.checked } : x)),
                    )
                  }
                />
                <div>
                  <div className="text-xs font-semibold text-slate-900">{pref.label}</div>
                  <div className="text-[11px] text-slate-500">
                    Avoid: {pref.avoidZones.length > 0 ? pref.avoidZones.join(', ') : 'None'}
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {ALL_ZONES.map((z) => {
                  const selected = pref.preferredZones.includes(z);
                  return (
                    <button
                      key={z}
                      type="button"
                      disabled={!enabled || !pref.enabled}
                      onClick={() => togglePreferredZone(idx, z)}
                      className={`px-2 py-1 text-xs font-mono rounded border cursor-pointer disabled:opacity-40 ${
                        selected
                          ? 'bg-blue-700 text-white border-blue-700'
                          : 'bg-white text-slate-600 border-slate-300 hover:bg-slate-50'
                      }`}
                    >
                      {z}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>

        {msg && <div className="text-xs text-emerald-700">{msg}</div>}
        {errMsg && <div className="text-xs text-red-700">{errMsg}</div>}

        <Button onClick={() => mutation.mutate()} disabled={mutation.isPending}>
          {mutation.isPending ? 'Saving...' : 'Save Vastu Preferences & Continue'}
        </Button>
      </Card>
    </div>
  );
}
