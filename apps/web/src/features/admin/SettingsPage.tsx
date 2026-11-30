import { useEffect, useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2 } from 'lucide-react';
import type { FloorCapMode, SystemConfigRecord } from '@orvexa/shared-types';
import { api, ApiRequestError } from '../../lib/api';
import { useAuth } from '../../app/providers/AuthProvider';
import { AppShell } from '../../app/layouts/AppShell';
import { Button, Card, Input, Label, Select } from '../../components/ui/primitives';

export function SettingsPage() {
  const { hasPermission } = useAuth();
  const queryClient = useQueryClient();
  const canConfigure = hasPermission('system:configure');

  const { data: config, isLoading } = useQuery({
    queryKey: ['system-settings'],
    queryFn: () => api.get<SystemConfigRecord>('/admin/settings'),
  });

  const [floorCapMode, setFloorCapMode] = useState<FloorCapMode>('GROUND_PLUS_FIVE');
  const [aiModel, setAiModel] = useState('gemini-4-hydrogen');
  const [defaultState, setDefaultState] = useState('Tamil Nadu');
  const [savedMsg, setSavedMsg] = useState<string | null>(null);
  const [errMsg, setErrMsg] = useState<string | null>(null);

  useEffect(() => {
    if (config) {
      setFloorCapMode(config.floorCapMode);
      setAiModel(config.aiModel);
      setDefaultState(config.defaultState);
    }
  }, [config]);

  const mutation = useMutation({
    mutationFn: (payload: { floorCapMode: FloorCapMode; aiModel: string; defaultState: string }) =>
      api.patch<SystemConfigRecord>('/admin/settings', payload),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['system-settings'] });
      setSavedMsg('Platform configuration saved.');
      setErrMsg(null);
    },
    onError: (err) => {
      setErrMsg(err instanceof ApiRequestError ? err.message : 'Failed to update settings.');
    },
  });

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    setSavedMsg(null);
    setErrMsg(null);
    mutation.mutate({ floorCapMode, aiModel, defaultState });
  };

  return (
    <AppShell title="Platform & Engineering Settings">
      {isLoading || !config ? (
        <Card className="p-6 text-sm text-slate-500">Loading settings...</Card>
      ) : (
        <div className="max-w-2xl space-y-6">
          <Card className="p-6 space-y-5">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                Architectural Policy & AI Provider Configuration
              </h2>
              <p className="text-xs text-slate-500 mt-1">
                Floor cap policies apply to all residential building requirements across projects.
              </p>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <Label htmlFor="floor-cap-mode">Residential Floor Cap Mode</Label>
                <Select
                  id="floor-cap-mode"
                  disabled={!canConfigure}
                  value={floorCapMode}
                  onChange={(e) => setFloorCapMode(e.target.value as FloorCapMode)}
                >
                  <option value="GROUND_PLUS_FIVE">
                    Ground + 5 Floors (up to 6 total storeys including Ground)
                  </option>
                  <option value="FIVE_TOTAL_STOREYS">
                    5 Total Storeys Maximum (Ground + 4 Upper Floors)
                  </option>
                </Select>
              </div>

              <div>
                <Label htmlFor="ai-model-id">Server-Side Gemini Model ID</Label>
                <Input
                  id="ai-model-id"
                  disabled={!canConfigure}
                  value={aiModel}
                  onChange={(e) => setAiModel(e.target.value)}
                />
                <p className="text-xs text-slate-500 mt-1">
                  API credentials are read exclusively on the backend via process.env.GEMINI_API_KEY.
                </p>
              </div>

              <div>
                <Label htmlFor="default-state">Default Initial Jurisdiction State</Label>
                <Input
                  id="default-state"
                  disabled={!canConfigure}
                  value={defaultState}
                  onChange={(e) => setDefaultState(e.target.value)}
                />
              </div>

              {savedMsg && (
                <div className="flex items-center gap-2 text-xs text-emerald-700 bg-emerald-50 border border-emerald-200 rounded p-2.5">
                  <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>{savedMsg}</span>
                </div>
              )}

              {errMsg && (
                <div className="text-xs text-red-700 bg-red-50 border border-red-200 rounded p-2.5">
                  {errMsg}
                </div>
              )}

              {canConfigure ? (
                <Button type="submit" disabled={mutation.isPending}>
                  {mutation.isPending ? 'Saving...' : 'Save Configuration'}
                </Button>
              ) : (
                <div className="text-xs text-slate-500">
                  Only the Super Admin can modify global system configuration.
                </div>
              )}
            </form>
          </Card>

          <Card className="p-6 space-y-3">
            <h2 className="text-sm font-semibold text-slate-900">Active Storage & Interop Adapters</h2>
            <dl className="grid grid-cols-2 gap-3 text-xs">
              <div>
                <dt className="text-slate-500">Storage Driver</dt>
                <dd className="font-mono text-slate-900 mt-0.5">{config.storageDriver}</dd>
              </div>
              <div>
                <dt className="text-slate-500">Queue Driver</dt>
                <dd className="font-mono text-slate-900 mt-0.5">{config.queueDriver}</dd>
              </div>
              <div>
                <dt className="text-slate-500">Database Adapter</dt>
                <dd className="font-mono text-slate-900 mt-0.5">{config.databaseDriver}</dd>
              </div>
              <div>
                <dt className="text-slate-500">Native DWG Adapter</dt>
                <dd className="font-mono text-amber-700 mt-0.5">{config.dwgAdapterStatus}</dd>
              </div>
            </dl>
          </Card>
        </div>
      )}
    </AppShell>
  );
}
