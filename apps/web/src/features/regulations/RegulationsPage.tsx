import { Fragment, useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, CheckCircle2, ChevronDown, ChevronRight, History, Plus, ShieldCheck } from 'lucide-react';
import type { BuildingType, RegulatoryRuleCategory, RegulatoryRuleRecord } from '@orvexa/shared-types';
import { api, ApiRequestError } from '../../lib/api';
import { useAuth } from '../../app/providers/AuthProvider';
import { AppShell } from '../../app/layouts/AppShell';
import { Button, Card, Input, Label, Select } from '../../components/ui/primitives';

export function RegulationsPage() {
  const { hasPermission } = useAuth();
  const queryClient = useQueryClient();
  const canManage = hasPermission('regulations:manage');
  const canVerify = hasPermission('regulations:verify');

  const [showCreate, setShowCreate] = useState(false);
  const [editingRuleId, setEditingRuleId] = useState<string | null>(null);
  const [expandedRuleId, setExpandedRuleId] = useState<string | null>(null);
  const [authorityFilter, setAuthorityFilter] = useState<string>('ALL');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [newVersionVal, setNewVersionVal] = useState('');
  const [newVersionSource, setNewVersionSource] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [createForm, setCreateForm] = useState({
    code: '',
    title: '',
    state: 'Tamil Nadu',
    district: '',
    localAuthority: 'CMDA (Chennai Metropolitan Development Authority)',
    jurisdiction: 'Chennai Metropolitan Area',
    category: 'FRONT_SETBACK' as RegulatoryRuleCategory,
    buildingCategory: 'ALL' as BuildingType | 'ALL',
    plotCategory: 'Residential',
    effectiveDate: '2019-02-04',
    sourceDocument: 'TNCDBR 2019',
    formulaType: 'FIXED_MM' as 'FIXED_MM' | 'PERCENTAGE' | 'RATIO' | 'INTEGER',
    numericValue: 3000,
    unit: 'mm',
    notes: '',
  });

  const { data, isLoading } = useQuery({
    queryKey: ['regulations'],
    queryFn: () =>
      api.get<{
        rules: RegulatoryRuleRecord[];
        jurisdictions: Array<{ id: string; state: string; localAuthority: string; jurisdiction: string; notes: string }>;
      }>('/regulations'),
  });

  const createMutation = useMutation({
    mutationFn: (payload: Record<string, unknown>) => api.post('/regulations', payload),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['regulations'] });
      setShowCreate(false);
      setErrorMsg(null);
    },
    onError: (err) => setErrorMsg(err instanceof ApiRequestError ? err.message : 'Failed to create rule'),
  });

  const addVersionMutation = useMutation({
    mutationFn: ({ ruleId, numericValue, sourceDocument }: { ruleId: string; numericValue: number; sourceDocument: string }) =>
      api.post(`/regulations/${ruleId}/versions`, { numericValue, sourceDocument }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['regulations'] });
      setEditingRuleId(null);
      setErrorMsg(null);
    },
    onError: (err) => setErrorMsg(err instanceof ApiRequestError ? err.message : 'Failed to create version'),
  });

  const verifyMutation = useMutation({
    mutationFn: ({ ruleId, verificationStatus }: { ruleId: string; verificationStatus: 'VERIFIED' | 'UNVERIFIED' }) =>
      api.patch(`/regulations/${ruleId}/verify`, { verificationStatus }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['regulations'] });
      setErrorMsg(null);
    },
    onError: (err) => setErrorMsg(err instanceof ApiRequestError ? err.message : 'Verification failed'),
  });

  const activateVersionMutation = useMutation({
    mutationFn: ({ ruleId, versionId }: { ruleId: string; versionId: string }) =>
      api.patch(`/regulations/${ruleId}/versions/${versionId}/activate`),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['regulations'] });
      setErrorMsg(null);
    },
    onError: (err) => setErrorMsg(err instanceof ApiRequestError ? err.message : 'Version activation failed'),
  });

  const filteredRules = (data?.rules ?? []).filter((rule) => {
    if (authorityFilter !== 'ALL' && rule.localAuthority !== authorityFilter) return false;
    if (statusFilter !== 'ALL') {
      const activeVer = rule.versions.find((v) => v.id === rule.activeVersionId) ?? rule.versions[0];
      if (activeVer?.verificationStatus !== statusFilter) return false;
    }
    return true;
  });

  const handleCreateSubmit = (e: FormEvent) => {
    e.preventDefault();
    createMutation.mutate({
      ...createForm,
      district: createForm.district || null,
      applicabilityConditions: {},
    });
  };

  return (
    <AppShell
      title="Regulatory Rules Engine (Versioned)"
      primaryAction={
        canManage ? (
          <Button size="sm" onClick={() => setShowCreate(true)}>
            <Plus className="w-4 h-4" aria-hidden="true" />
            <span>Add Regulatory Rule</span>
          </Button>
        ) : null
      }
    >
      <div className="space-y-6">
        <Card className="p-4 bg-amber-50 border-amber-200 text-xs text-amber-900">
          <strong>Regulatory Integrity Policy:</strong> Seeded Tamil Nadu rule templates start as{' '}
          <span className="font-mono">UNVERIFIED</span> with value <span className="font-mono">0</span> so unverified figures are never fabricated. Projects without verified rules explicitly display:{' '}
          <em>"Regulatory rule not configured or not verified for this project."</em> Super Admin must enter source-backed values and mark rules <span className="font-mono">VERIFIED</span> before deterministic setback validation passes.
        </Card>

        {errorMsg && (
          <div role="alert" className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-md p-3">
            {errorMsg}
          </div>
        )}

        <Card className="overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">Configured Rules & Versions</h2>
              <span className="text-xs text-slate-500">
                Showing {filteredRules.length} of {data?.rules.length ?? 0} rule definitions
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Select
                aria-label="Filter by authority"
                value={authorityFilter}
                onChange={(e) => setAuthorityFilter(e.target.value)}
                className="w-60 h-8 text-xs"
              >
                <option value="ALL">All Authorities</option>
                {(data?.jurisdictions ?? []).map((j) => (
                  <option key={j.id} value={j.localAuthority}>
                    {j.localAuthority}
                  </option>
                ))}
              </Select>
              <Select
                aria-label="Filter by verification status"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="w-40 h-8 text-xs"
              >
                <option value="ALL">All Statuses</option>
                <option value="UNVERIFIED">UNVERIFIED</option>
                <option value="VERIFIED">VERIFIED</option>
              </Select>
            </div>
          </div>

          {isLoading ? (
            <div className="p-6 text-sm text-slate-500">Loading rules...</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
                  <tr>
                    <th className="px-5 py-3 font-medium">Code & Title</th>
                    <th className="px-4 py-3 font-medium">Authority / Jurisdiction</th>
                    <th className="px-4 py-3 font-medium">Category</th>
                    <th className="px-4 py-3 font-medium text-right">Value</th>
                    <th className="px-4 py-3 font-medium">Source & Version</th>
                    <th className="px-4 py-3 font-medium">Verification</th>
                    <th className="px-5 py-3 font-medium text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredRules.map((rule) => {
                    const activeVer = rule.versions.find((v) => v.id === rule.activeVersionId) ?? rule.versions[0];
                    const isVerified = activeVer?.verificationStatus === 'VERIFIED';
                    const isExpanded = expandedRuleId === rule.id;
                    return (
                      <Fragment key={rule.id}>
                        <tr className="hover:bg-slate-50">
                          <td className="px-5 py-3">
                            <div className="font-medium text-slate-900">{rule.title}</div>
                            <div className="font-mono text-slate-500">{rule.code}</div>
                          </td>
                          <td className="px-4 py-3 text-slate-700">
                            <div>{rule.localAuthority}</div>
                            <div className="text-slate-400">{rule.state} · {rule.jurisdiction}</div>
                          </td>
                          <td className="px-4 py-3 font-mono text-slate-700">
                            {rule.category.replace(/_/g, ' ')}
                          </td>
                          <td className="px-4 py-3 text-right font-mono tabular-nums font-semibold text-slate-900">
                            {activeVer?.numericValue} {activeVer?.unit}
                          </td>
                          <td className="px-4 py-3 text-slate-600">
                            <div>v{activeVer?.versionNumber} · {activeVer?.effectiveDate}</div>
                            <div className="text-slate-400 truncate max-w-[200px]">
                              {activeVer?.sourceDocument}
                            </div>
                          </td>
                          <td className="px-4 py-3">
                            {isVerified ? (
                              <span className="inline-flex items-center gap-1 text-emerald-700 font-medium">
                                <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                                <span>VERIFIED</span>
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 text-amber-700 font-medium">
                                <AlertTriangle className="w-3.5 h-3.5" aria-hidden="true" />
                                <span>{activeVer?.verificationStatus}</span>
                              </span>
                            )}
                          </td>
                          <td className="px-5 py-3 text-right whitespace-nowrap space-x-2">
                            <button
                              type="button"
                              aria-expanded={isExpanded}
                              onClick={() => setExpandedRuleId(isExpanded ? null : rule.id)}
                              className="inline-flex items-center gap-1 text-slate-600 hover:text-slate-900 font-medium cursor-pointer"
                            >
                              {isExpanded ? (
                                <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
                              ) : (
                                <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
                              )}
                              <History className="w-3 h-3" aria-hidden="true" />
                              <span>v ({rule.versions.length})</span>
                            </button>
                            {canManage && (
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingRuleId(rule.id);
                                  setNewVersionVal(String(activeVer?.numericValue || 1500));
                                  setNewVersionSource(activeVer?.sourceDocument || 'TNCDBR 2019 Verified Gazette');
                                }}
                                className="text-blue-700 hover:underline font-medium cursor-pointer"
                              >
                                New Version
                              </button>
                            )}
                            {canVerify && (
                              <button
                                type="button"
                                onClick={() =>
                                  verifyMutation.mutate({
                                    ruleId: rule.id,
                                    verificationStatus: isVerified ? 'UNVERIFIED' : 'VERIFIED',
                                  })
                                }
                                className="inline-flex items-center gap-1 text-slate-700 hover:text-emerald-700 font-medium cursor-pointer"
                              >
                                <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
                                <span>{isVerified ? 'Unverify' : 'Verify'}</span>
                              </button>
                            )}
                          </td>
                        </tr>
                        {isExpanded && (
                          <tr className="bg-slate-50/80">
                            <td colSpan={7} className="px-5 py-3">
                              <div className="text-[11px] font-semibold text-slate-700 mb-2">
                                Version History — {rule.code}
                              </div>
                              <div className="space-y-1.5">
                                {[...rule.versions]
                                  .sort((a, b) => b.versionNumber - a.versionNumber)
                                  .map((ver) => {
                                    const isActive = ver.id === rule.activeVersionId;
                                    return (
                                      <div
                                        key={ver.id}
                                        className="flex flex-wrap items-center justify-between gap-3 rounded border border-slate-200 bg-white px-3 py-2 text-[11px]"
                                      >
                                        <div className="flex flex-wrap items-center gap-3">
                                          <span className="font-mono font-semibold text-slate-900">
                                            v{ver.versionNumber}
                                          </span>
                                          <span className="font-mono tabular-nums text-slate-800">
                                            {ver.numericValue} {ver.unit}
                                          </span>
                                          <span className="text-slate-600">{ver.sourceDocument}</span>
                                          <span
                                            className={
                                              ver.verificationStatus === 'VERIFIED'
                                                ? 'text-emerald-700 font-medium'
                                                : 'text-amber-700 font-medium'
                                            }
                                          >
                                            {ver.verificationStatus}
                                          </span>
                                          {ver.reviewerName && (
                                            <span className="text-slate-400">
                                              Reviewed by {ver.reviewerName}
                                            </span>
                                          )}
                                        </div>
                                        <div>
                                          {isActive ? (
                                            <span className="font-mono text-blue-700 font-semibold">
                                              ACTIVE
                                            </span>
                                          ) : (
                                            canManage && (
                                              <Button
                                                size="sm"
                                                variant="outline"
                                                disabled={activateVersionMutation.isPending}
                                                onClick={() =>
                                                  activateVersionMutation.mutate({
                                                    ruleId: rule.id,
                                                    versionId: ver.id,
                                                  })
                                                }
                                              >
                                                Set Active
                                              </Button>
                                            )
                                          )}
                                        </div>
                                      </div>
                                    );
                                  })}
                              </div>
                            </td>
                          </tr>
                        )}
                      </Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </Card>

        {editingRuleId && (
          <Card className="p-5 space-y-3 border-blue-200 bg-blue-50/40">
            <h3 className="text-sm font-semibold text-slate-900">Publish New Rule Version</h3>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 items-end">
              <div>
                <Label htmlFor="ver-val">Numeric Value (mm / % / ratio)</Label>
                <Input
                  id="ver-val"
                  type="number"
                  step="any"
                  value={newVersionVal}
                  onChange={(e) => setNewVersionVal(e.target.value)}
                />
              </div>
              <div>
                <Label htmlFor="ver-src">Authoritative Source Document</Label>
                <Input
                  id="ver-src"
                  value={newVersionSource}
                  onChange={(e) => setNewVersionSource(e.target.value)}
                />
              </div>
              <div className="flex gap-2">
                <Button
                  size="sm"
                  onClick={() =>
                    addVersionMutation.mutate({
                      ruleId: editingRuleId,
                      numericValue: Number(newVersionVal),
                      sourceDocument: newVersionSource,
                    })
                  }
                >
                  Save Version
                </Button>
                <Button size="sm" variant="outline" onClick={() => setEditingRuleId(null)}>
                  Cancel
                </Button>
              </div>
            </div>
          </Card>
        )}

        {showCreate && (
          <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
            <Card className="w-full max-w-lg p-6 space-y-4">
              <div className="flex items-center justify-between border-b border-slate-200 pb-3">
                <h2 className="text-base font-semibold text-slate-900">Add Regulatory Rule</h2>
                <button type="button" onClick={() => setShowCreate(false)} className="text-xs text-slate-500 cursor-pointer">
                  Close
                </button>
              </div>
              <form onSubmit={handleCreateSubmit} className="space-y-3">
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <Label htmlFor="rule-code">Rule Code</Label>
                    <Input id="rule-code" required value={createForm.code} onChange={(e) => setCreateForm((s) => ({ ...s, code: e.target.value }))} placeholder="TN-DTCP-FSB-01" />
                  </div>
                  <div>
                    <Label htmlFor="rule-cat">Category</Label>
                    <Select id="rule-cat" value={createForm.category} onChange={(e) => setCreateForm((s) => ({ ...s, category: e.target.value as RegulatoryRuleCategory }))}>
                      <option value="FRONT_SETBACK">Front Setback</option>
                      <option value="REAR_SETBACK">Rear Setback</option>
                      <option value="SIDE_SETBACK">Side Setback</option>
                      <option value="GROUND_COVERAGE">Ground Coverage (%)</option>
                      <option value="FSI_FAR">FSI / FAR</option>
                      <option value="BUILDING_HEIGHT">Building Height (mm)</option>
                      <option value="PERMITTED_FLOORS">Permitted Floors</option>
                    </Select>
                  </div>
                </div>
                <div>
                  <Label htmlFor="rule-title">Rule Title</Label>
                  <Input id="rule-title" required value={createForm.title} onChange={(e) => setCreateForm((s) => ({ ...s, title: e.target.value }))} />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <Label htmlFor="rule-state">State</Label>
                    <Input id="rule-state" required value={createForm.state} onChange={(e) => setCreateForm((s) => ({ ...s, state: e.target.value }))} />
                  </div>
                  <div>
                    <Label htmlFor="rule-auth">Local Authority</Label>
                    <Select
                      id="rule-auth"
                      value={createForm.localAuthority}
                      onChange={(e) => {
                        const chosen = (data?.jurisdictions ?? []).find((j) => j.localAuthority === e.target.value);
                        setCreateForm((s) => ({
                          ...s,
                          localAuthority: e.target.value,
                          jurisdiction: chosen?.jurisdiction ?? s.jurisdiction,
                        }));
                      }}
                    >
                      {(data?.jurisdictions ?? []).map((j) => (
                        <option key={j.id} value={j.localAuthority}>
                          {j.localAuthority}
                        </option>
                      ))}
                    </Select>
                  </div>
                </div>
                <div className="grid grid-cols-3 gap-3">
                  <div>
                    <Label htmlFor="rule-val">Value</Label>
                    <Input id="rule-val" type="number" step="any" required value={createForm.numericValue} onChange={(e) => setCreateForm((s) => ({ ...s, numericValue: Number(e.target.value) }))} />
                  </div>
                  <div>
                    <Label htmlFor="rule-unit">Unit</Label>
                    <Input id="rule-unit" required value={createForm.unit} onChange={(e) => setCreateForm((s) => ({ ...s, unit: e.target.value }))} />
                  </div>
                  <div>
                    <Label htmlFor="rule-date">Effective Date</Label>
                    <Input id="rule-date" type="date" required value={createForm.effectiveDate} onChange={(e) => setCreateForm((s) => ({ ...s, effectiveDate: e.target.value }))} />
                  </div>
                </div>
                <div>
                  <Label htmlFor="rule-src">Source Document</Label>
                  <Input id="rule-src" required value={createForm.sourceDocument} onChange={(e) => setCreateForm((s) => ({ ...s, sourceDocument: e.target.value }))} />
                </div>
                <div className="flex justify-end gap-2 pt-2">
                  <Button variant="outline" onClick={() => setShowCreate(false)}>Cancel</Button>
                  <Button type="submit">Create Rule</Button>
                </div>
              </form>
            </Card>
          </div>
        )}
      </div>
    </AppShell>
  );
}
