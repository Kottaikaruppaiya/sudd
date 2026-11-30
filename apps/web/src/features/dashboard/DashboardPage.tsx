import { useQuery } from '@tanstack/react-query';
import { Link, useNavigate } from 'react-router-dom';
import { AlertTriangle, CheckCircle2, Clock, FolderKanban, Plus } from 'lucide-react';
import type { AdminDashboardStats } from '@orvexa/shared-types';
import { api } from '../../lib/api';
import { AppShell } from '../../app/layouts/AppShell';
import { Button, Card } from '../../components/ui/primitives';

export function DashboardPage() {
  const navigate = useNavigate();
  const { data, isLoading, error } = useQuery({
    queryKey: ['admin-dashboard'],
    queryFn: () => api.get<AdminDashboardStats>('/admin/dashboard'),
  });

  return (
    <AppShell
      title="Architectural Operations Dashboard"
      primaryAction={
        <Button size="sm" onClick={() => navigate('/projects?new=1')}>
          <Plus className="w-4 h-4" aria-hidden="true" />
          <span>New Project</span>
        </Button>
      }
    >
      {isLoading ? (
        <div className="grid grid-cols-1 md:grid-cols-5 gap-4">
          {Array.from({ length: 5 }).map((_, i) => (
            <Card key={i} className="p-4 h-24 animate-pulse bg-slate-100" ><div /></Card>
          ))}
        </div>
      ) : error || !data ? (
        <Card className="p-6 text-sm text-red-700 border-red-200 bg-red-50">
          Failed to load dashboard metrics. Please refresh.
        </Card>
      ) : (
        <div className="space-y-6">
          {/* 5 Primary KPIs */}
          <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
            <Card className="p-4">
              <div className="text-xs text-slate-500">Total Projects</div>
              <div className="mt-1 text-2xl font-semibold text-slate-900 tabular-nums">
                {data.totalProjects}
              </div>
              <div className="mt-1 text-xs text-slate-500">Unlimited capacity</div>
            </Card>
            <Card className="p-4">
              <div className="text-xs text-slate-500">Created This Month</div>
              <div className="mt-1 text-2xl font-semibold text-slate-900 tabular-nums">
                {data.projectsThisMonth}
              </div>
              <div className="mt-1 text-xs text-slate-500">Current billing cycle</div>
            </Card>
            <Card className="p-4">
              <div className="text-xs text-slate-500">In Progress</div>
              <div className="mt-1 text-2xl font-semibold text-blue-700 tabular-nums">
                {data.inProgressProjects}
              </div>
              <div className="mt-1 text-xs text-slate-500">Active drafting & plots</div>
            </Card>
            <Card className="p-4">
              <div className="text-xs text-slate-500">Awaiting Validation</div>
              <div className="mt-1 text-2xl font-semibold text-amber-700 tabular-nums">
                {data.awaitingValidationProjects}
              </div>
              <div className="mt-1 text-xs text-slate-500">Pending setback / rule check</div>
            </Card>
            <Card className="p-4">
              <div className="text-xs text-slate-500">Validated / Completed</div>
              <div className="mt-1 text-2xl font-semibold text-emerald-700 tabular-nums">
                {data.completedProjects}
              </div>
              <div className="mt-1 text-xs text-slate-500">Ready for export</div>
            </Card>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {/* Recent Projects */}
            <Card className="lg:col-span-2 overflow-hidden">
              <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
                <h2 className="text-sm font-semibold text-slate-900">Recent Projects</h2>
                <Link to="/projects" className="text-xs font-medium text-blue-700 hover:underline">
                  View all projects
                </Link>
              </div>
              {data.recentProjects.length === 0 ? (
                <div className="p-8 text-center space-y-3">
                  <FolderKanban className="w-8 h-8 text-slate-300 mx-auto" aria-hidden="true" />
                  <p className="text-sm text-slate-600">No active projects found.</p>
                  <Button size="sm" onClick={() => navigate('/projects?new=1')}>
                    Create First Project
                  </Button>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead className="bg-slate-50 text-xs text-slate-500 border-b border-slate-200">
                      <tr>
                        <th className="px-5 py-2.5 font-medium">Project</th>
                        <th className="px-4 py-2.5 font-medium">District / Authority</th>
                        <th className="px-4 py-2.5 font-medium">Assigned Admin</th>
                        <th className="px-4 py-2.5 font-medium">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {data.recentProjects.map((p) => (
                        <tr key={p.id} className="hover:bg-slate-50">
                          <td className="px-5 py-3">
                            <Link
                              to={`/projects/${p.id}`}
                              className="font-medium text-slate-900 hover:text-blue-700"
                            >
                              {p.name}
                            </Link>
                            <div className="text-xs text-slate-500 font-mono">
                              {p.code} · {p.buildingType.replace(/_/g, ' ')}
                            </div>
                          </td>
                          <td className="px-4 py-3 text-xs text-slate-600">
                            <div>{p.district}, {p.state}</div>
                            <div className="text-slate-400 truncate max-w-[180px]">
                              {p.localAuthority || 'Authority unspecified'}
                            </div>
                          </td>
                          <td className="px-4 py-3 text-xs text-slate-700">
                            {p.assignedAdminName || 'Unassigned'}
                          </td>
                          <td className="px-4 py-3 text-xs font-medium text-slate-700">
                            {p.status.replace(/_/g, ' ')}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </Card>

            {/* System & Storage Health */}
            <Card className="p-5 space-y-4">
              <h2 className="text-sm font-semibold text-slate-900">Runtime & Infrastructure</h2>
              <dl className="space-y-2.5 text-xs">
                <div className="flex items-center justify-between py-1 border-b border-slate-100">
                  <dt className="text-slate-500">Runtime Status</dt>
                  <dd className="flex items-center gap-1.5 font-medium text-emerald-700">
                    <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>{data.systemHealth.status}</span>
                  </dd>
                </div>
                <div className="flex items-center justify-between py-1 border-b border-slate-100">
                  <dt className="text-slate-500">Database Adapter</dt>
                  <dd className="font-mono text-slate-800">{data.systemHealth.databaseMode}</dd>
                </div>
                <div className="flex items-center justify-between py-1 border-b border-slate-100">
                  <dt className="text-slate-500">Background Queue</dt>
                  <dd className="font-mono text-slate-800">{data.systemHealth.queueMode}</dd>
                </div>
                <div className="flex items-center justify-between py-1 border-b border-slate-100">
                  <dt className="text-slate-500">Gemini AI Key</dt>
                  <dd className="flex items-center gap-1 font-medium text-slate-800">
                    {data.systemHealth.aiConfigured ? (
                      <>
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" aria-hidden="true" />
                        <span>Configured</span>
                      </>
                    ) : (
                      <>
                        <AlertTriangle className="w-3.5 h-3.5 text-amber-600" aria-hidden="true" />
                        <span>Not set (Deterministic mode ready)</span>
                      </>
                    )}
                  </dd>
                </div>
                <div className="flex items-center justify-between py-1 border-b border-slate-100">
                  <dt className="text-slate-500">Private Storage Used</dt>
                  <dd className="font-mono tabular-nums text-slate-800">
                    {(data.storageUsedBytes / 1024).toFixed(1)} KB
                  </dd>
                </div>
                <div className="flex items-center justify-between py-1">
                  <dt className="text-slate-500">Server Memory RSS</dt>
                  <dd className="font-mono tabular-nums text-slate-800">
                    {data.systemHealth.memoryRssMb} MB
                  </dd>
                </div>
              </dl>
            </Card>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Admin Workload */}
            <Card className="overflow-hidden">
              <div className="px-5 py-4 border-b border-slate-200">
                <h2 className="text-sm font-semibold text-slate-900">Admin Team Workload</h2>
              </div>
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
                  <tr>
                    <th className="px-5 py-2.5 font-medium">Architect / Admin</th>
                    <th className="px-4 py-2.5 font-medium text-right">Active</th>
                    <th className="px-5 py-2.5 font-medium text-right">Completed</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.adminWorkload.map((w) => (
                    <tr key={w.userId}>
                      <td className="px-5 py-2.5">
                        <div className="font-medium text-slate-900">{w.fullName}</div>
                        <div className="text-slate-500">{w.email}</div>
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-800">
                        {w.activeProjects}
                      </td>
                      <td className="px-5 py-2.5 text-right font-mono tabular-nums text-slate-800">
                        {w.completedProjects}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Card>

            {/* Recent Background Jobs */}
            <Card className="overflow-hidden">
              <div className="px-5 py-4 border-b border-slate-200">
                <h2 className="text-sm font-semibold text-slate-900">Recent Background Jobs</h2>
              </div>
              {data.recentJobs.length === 0 ? (
                <div className="p-6 text-xs text-slate-500 flex items-center gap-2">
                  <Clock className="w-4 h-4 text-slate-400" aria-hidden="true" />
                  <span>No background design, validation, or export jobs executed yet.</span>
                </div>
              ) : (
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
                    <tr>
                      <th className="px-5 py-2.5 font-medium">Job Type</th>
                      <th className="px-4 py-2.5 font-medium">Status</th>
                      <th className="px-5 py-2.5 font-medium text-right">Progress</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {data.recentJobs.map((j) => (
                      <tr key={j.id}>
                        <td className="px-5 py-2.5 font-mono text-slate-800">
                          {j.jobType.replace(/_/g, ' ')}
                        </td>
                        <td className="px-4 py-2.5 font-medium text-slate-700">{j.status}</td>
                        <td className="px-5 py-2.5 text-right font-mono tabular-nums">
                          {j.progress}%
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </Card>
          </div>
        </div>
      )}
    </AppShell>
  );
}
