import { useEffect, useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Archive, Copy, Plus, RotateCcw, Search, Upload } from 'lucide-react';
import type { BuildingType, ProjectRecord } from '@orvexa/shared-types';
import { api, ApiRequestError } from '../../lib/api';
import { useAuth } from '../../app/providers/AuthProvider';
import { AppShell } from '../../app/layouts/AppShell';
import { Button, Card, Input, Label, Select } from '../../components/ui/primitives';

export function ProjectsPage() {
  const { hasPermission } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [sortBy, setSortBy] = useState('updatedAt_desc');
  const [includeArchived, setIncludeArchived] = useState(false);
  const [showCreateModal, setShowCreateModal] = useState(searchParams.get('new') === '1');
  const [createMode, setCreateMode] = useState<'new' | 'import'>('new');

  const [formState, setFormState] = useState({
    name: '',
    location: '',
    state: 'Tamil Nadu',
    district: 'Chennai',
    localAuthority: 'CMDA (Chennai Metropolitan Development Authority)',
    buildingType: 'DETACHED_RESIDENTIAL' as BuildingType,
    assignedAdminId: '',
  });
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    if (searchParams.get('new') === '1') setShowCreateModal(true);
  }, [searchParams]);

  const { data: projects = [], isLoading } = useQuery({
    queryKey: ['projects', search, statusFilter, sortBy, includeArchived],
    queryFn: () =>
      api.get<ProjectRecord[]>(
        `/projects?search=${encodeURIComponent(search)}&status=${encodeURIComponent(statusFilter)}&sort=${encodeURIComponent(sortBy)}&includeArchived=${includeArchived}`,
      ),
  });

  const { data: assignableAdmins = [] } = useQuery({
    queryKey: ['assignable-admins'],
    queryFn: () =>
      api.get<Array<{ id: string; fullName: string; email: string; role: string }>>(
        '/users/assignable-admins',
      ),
  });

  const createMutation = useMutation({
    mutationFn: (payload: Record<string, unknown>) => api.post<ProjectRecord>('/projects', payload),
    onSuccess: (created) => {
      void queryClient.invalidateQueries({ queryKey: ['projects'] });
      void queryClient.invalidateQueries({ queryKey: ['admin-dashboard'] });
      setShowCreateModal(false);
      setSearchParams({});
      setFormState({
        name: '',
        location: '',
        state: 'Tamil Nadu',
        district: 'Chennai',
        localAuthority: 'CMDA (Chennai Metropolitan Development Authority)',
        buildingType: 'DETACHED_RESIDENTIAL',
        assignedAdminId: '',
      });
      if (createMode === 'import') {
        navigate(`/projects/${created.id}?step=0`);
      }
    },
    onError: (err) => {
      setFormError(err instanceof ApiRequestError ? err.message : 'Failed to create project.');
    },
  });

  const assignMutation = useMutation({
    mutationFn: ({ id, assignedAdminId }: { id: string; assignedAdminId: string | null }) =>
      api.post(`/projects/${id}/assign`, { assignedAdminId }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['projects'] });
    },
  });

  const duplicateMutation = useMutation({
    mutationFn: (id: string) => api.post(`/projects/${id}/duplicate`),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['projects'] });
    },
  });

  const archiveMutation = useMutation({
    mutationFn: ({ id, restore }: { id: string; restore: boolean }) =>
      restore ? api.patch(`/projects/${id}`, { isArchived: false }) : api.delete(`/projects/${id}`),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['projects'] });
      void queryClient.invalidateQueries({ queryKey: ['admin-dashboard'] });
    },
  });

  const handleCreate = (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);
    createMutation.mutate({
      ...formState,
      assignedAdminId: formState.assignedAdminId || null,
    });
  };

  return (
    <AppShell
      title="Projects Directory"
      primaryAction={
        <div className="flex items-center gap-2">
          <Button
            size="sm"
            variant="outline"
            onClick={() => {
              setCreateMode('import');
              setShowCreateModal(true);
            }}
          >
            <Upload className="w-4 h-4" aria-hidden="true" />
            <span>Import Historical Project</span>
          </Button>
          <Button
            size="sm"
            onClick={() => {
              setCreateMode('new');
              setShowCreateModal(true);
            }}
          >
            <Plus className="w-4 h-4" aria-hidden="true" />
            <span>Create Project</span>
          </Button>
        </div>
      }
    >
      <div className="space-y-4">
        {/* Filter Toolbar */}
        <Card className="p-4 flex flex-wrap items-center gap-3">
          <div className="relative flex-1 min-w-[220px]">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" aria-hidden="true" />
            <Input
              aria-label="Search projects"
              placeholder="Search by project name, code, location, or district..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-9"
            />
          </div>
          <div className="w-44">
            <Select
              aria-label="Filter by status"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
            >
              <option value="ALL">All Statuses</option>
              <option value="DRAFT">Draft</option>
              <option value="PLOT_CONFIGURED">Plot Configured</option>
              <option value="REQUIREMENTS_SET">Requirements Set</option>
              <option value="DESIGN_GENERATED">Design Generated</option>
              <option value="CAD_IN_PROGRESS">CAD In Progress</option>
              <option value="VALIDATED">Validated</option>
              <option value="COMPLETED">Completed</option>
            </Select>
          </div>
          <div className="w-44">
            <Select
              aria-label="Sort projects"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value)}
            >
              <option value="updatedAt_desc">Recently Updated</option>
              <option value="createdAt_desc">Newest Created</option>
              <option value="name_asc">Name (A–Z)</option>
            </Select>
          </div>
          <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={includeArchived}
              onChange={(e) => setIncludeArchived(e.target.checked)}
              className="rounded border-slate-300"
            />
            <span>Show Archived</span>
          </label>
        </Card>

        {/* Projects Table */}
        <Card className="overflow-hidden">
          {isLoading ? (
            <div className="p-8 text-sm text-slate-500">Loading projects...</div>
          ) : projects.length === 0 ? (
            <div className="p-10 text-center space-y-3">
              <p className="text-sm text-slate-600">No projects match the current filters.</p>
              <Button size="sm" onClick={() => setShowCreateModal(true)}>
                Create Project
              </Button>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50 text-xs text-slate-500 border-b border-slate-200">
                  <tr>
                    <th className="px-5 py-3 font-medium">Project</th>
                    <th className="px-4 py-3 font-medium">Location & Authority</th>
                    <th className="px-4 py-3 font-medium">Assigned Admin</th>
                    <th className="px-4 py-3 font-medium">Status</th>
                    <th className="px-4 py-3 font-medium">Updated</th>
                    <th className="px-5 py-3 font-medium text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {projects.map((proj) => (
                    <tr key={proj.id} className="hover:bg-slate-50">
                      <td className="px-5 py-3.5">
                        <Link
                          to={`/projects/${proj.id}`}
                          className="font-semibold text-slate-900 hover:text-blue-700"
                        >
                          {proj.name}
                        </Link>
                        <div className="text-xs text-slate-500 font-mono">
                          {proj.code} · {proj.buildingType.replace(/_/g, ' ')}
                        </div>
                      </td>
                      <td className="px-4 py-3.5 text-xs text-slate-600">
                        <div>{proj.location}</div>
                        <div className="text-slate-400">
                          {proj.district}, {proj.state}
                          {proj.localAuthority ? ` · ${proj.localAuthority}` : ''}
                        </div>
                      </td>
                      <td className="px-4 py-3.5 text-xs">
                        {hasPermission('projects:assign') ? (
                          <Select
                            aria-label={`Assign admin for ${proj.name}`}
                            value={proj.assignedAdminId || ''}
                            onChange={(e) =>
                              assignMutation.mutate({
                                id: proj.id,
                                assignedAdminId: e.target.value || null,
                              })
                            }
                            className="h-8 text-xs max-w-[180px]"
                          >
                            <option value="">Unassigned</option>
                            {assignableAdmins.map((a) => (
                              <option key={a.id} value={a.id}>
                                {a.fullName}
                              </option>
                            ))}
                          </Select>
                        ) : (
                          <span className="text-slate-700">{proj.assignedAdminName || 'Unassigned'}</span>
                        )}
                      </td>
                      <td className="px-4 py-3.5 text-xs font-medium text-slate-700">
                        {proj.status.replace(/_/g, ' ')}
                      </td>
                      <td className="px-4 py-3.5 text-xs font-mono tabular-nums text-slate-500">
                        {proj.updatedAt.slice(0, 10)}
                      </td>
                      <td className="px-5 py-3.5 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <Link
                            to={`/projects/${proj.id}`}
                            className="px-2.5 py-1 text-xs font-medium text-blue-700 hover:bg-blue-50 rounded"
                          >
                            Open
                          </Link>
                          <button
                            type="button"
                            title="Duplicate project"
                            aria-label={`Duplicate ${proj.name}`}
                            onClick={() => duplicateMutation.mutate(proj.id)}
                            className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded cursor-pointer"
                          >
                            <Copy className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            title={proj.isArchived ? 'Restore project' : 'Archive project'}
                            aria-label={proj.isArchived ? `Restore ${proj.name}` : `Archive ${proj.name}`}
                            onClick={() =>
                              archiveMutation.mutate({ id: proj.id, restore: proj.isArchived })
                            }
                            className="p-1.5 text-slate-500 hover:text-red-700 hover:bg-red-50 rounded cursor-pointer"
                          >
                            {proj.isArchived ? (
                              <RotateCcw className="w-3.5 h-3.5" />
                            ) : (
                              <Archive className="w-3.5 h-3.5" />
                            )}
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      </div>

      {/* Create Project Modal */}
      {showCreateModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="create-project-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4"
        >
          <Card className="w-full max-w-lg p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <h2 id="create-project-title" className="text-base font-semibold text-slate-900">
                {createMode === 'import'
                  ? 'Import Existing Architectural Project'
                  : 'Create Residential Planning Project'}
              </h2>
              <button
                type="button"
                aria-label="Close modal"
                onClick={() => {
                  setShowCreateModal(false);
                  setSearchParams({});
                }}
                className="text-slate-400 hover:text-slate-700 text-sm cursor-pointer"
              >
                Close
              </button>
            </div>

            <form onSubmit={handleCreate} className="space-y-3.5">
              <div>
                <Label htmlFor="proj-name">Project Name</Label>
                <Input
                  id="proj-name"
                  required
                  value={formState.name}
                  onChange={(e) => setFormState((s) => ({ ...s, name: e.target.value }))}
                  placeholder="e.g., Adyar Courtyard Residence"
                />
              </div>
              <div>
                <Label htmlFor="proj-location">Site Location / Street</Label>
                <Input
                  id="proj-location"
                  required
                  value={formState.location}
                  onChange={(e) => setFormState((s) => ({ ...s, location: e.target.value }))}
                  placeholder="e.g., 2nd Main Road, Gandhi Nagar"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <Label htmlFor="proj-state">State</Label>
                  <Input
                    id="proj-state"
                    required
                    value={formState.state}
                    onChange={(e) => setFormState((s) => ({ ...s, state: e.target.value }))}
                  />
                </div>
                <div>
                  <Label htmlFor="proj-district">District</Label>
                  <Input
                    id="proj-district"
                    required
                    value={formState.district}
                    onChange={(e) => setFormState((s) => ({ ...s, district: e.target.value }))}
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <Label htmlFor="proj-authority">Local Authority</Label>
                  <Input
                    id="proj-authority"
                    value={formState.localAuthority}
                    onChange={(e) => setFormState((s) => ({ ...s, localAuthority: e.target.value }))}
                    placeholder="CMDA / DTCP / Panchayat"
                  />
                </div>
                <div>
                  <Label htmlFor="proj-type">Building Type</Label>
                  <Select
                    id="proj-type"
                    value={formState.buildingType}
                    onChange={(e) =>
                      setFormState((s) => ({ ...s, buildingType: e.target.value as BuildingType }))
                    }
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

              {hasPermission('projects:assign') && (
                <div>
                  <Label htmlFor="proj-admin">Assign Admin</Label>
                  <Select
                    id="proj-admin"
                    value={formState.assignedAdminId}
                    onChange={(e) =>
                      setFormState((s) => ({ ...s, assignedAdminId: e.target.value }))
                    }
                  >
                    <option value="">Assign to myself</option>
                    {assignableAdmins.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.fullName} ({a.email})
                      </option>
                    ))}
                  </Select>
                </div>
              )}

              {formError && (
                <div className="text-xs text-red-700 bg-red-50 border border-red-200 rounded p-2">
                  {formError}
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <Button
                  variant="outline"
                  onClick={() => {
                    setShowCreateModal(false);
                    setSearchParams({});
                  }}
                >
                  Cancel
                </Button>
                <Button type="submit" disabled={createMutation.isPending}>
                  {createMutation.isPending
                    ? 'Creating...'
                    : createMode === 'import'
                      ? 'Create & Open Import Vault'
                      : 'Create Project'}
                </Button>
              </div>
            </form>
          </Card>
        </div>
      )}
    </AppShell>
  );
}
