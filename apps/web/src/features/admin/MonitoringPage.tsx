import { useQuery } from '@tanstack/react-query';
import { RefreshCw } from 'lucide-react';
import type {
  AuditLogRecord,
  BackgroundJobRecord,
  MonitoringMetricsSnapshot,
} from '@orvexa/shared-types';
import { api } from '../../lib/api';
import { useAuth } from '../../app/providers/AuthProvider';
import { AppShell } from '../../app/layouts/AppShell';
import { Button, Card } from '../../components/ui/primitives';

export function MonitoringPage() {
  const { hasPermission } = useAuth();

  const metricsQuery = useQuery({
    queryKey: ['admin-monitoring'],
    queryFn: () => api.get<MonitoringMetricsSnapshot>('/admin/monitoring'),
    enabled: hasPermission('monitoring:read'),
  });

  const jobsQuery = useQuery({
    queryKey: ['admin-jobs'],
    queryFn: () => api.get<BackgroundJobRecord[]>('/admin/jobs'),
  });

  const auditQuery = useQuery({
    queryKey: ['admin-audit-logs'],
    queryFn: () => api.get<AuditLogRecord[]>('/admin/audit-logs'),
    enabled: hasPermission('monitoring:read'),
  });

  const refreshAll = () => {
    void metricsQuery.refetch();
    void jobsQuery.refetch();
    void auditQuery.refetch();
  };

  const metrics = metricsQuery.data;
  const jobs = jobsQuery.data ?? [];
  const auditLogs = auditQuery.data ?? [];

  return (
    <AppShell
      title="System Monitoring & Module Verification"
      primaryAction={
        <Button size="sm" variant="outline" onClick={refreshAll}>
          <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Refresh Metrics</span>
        </Button>
      }
    >
      {!hasPermission('monitoring:read') ? (
        <Card className="p-6 text-sm text-amber-800 bg-amber-50 border-amber-200">
          Super Admin privileges are required to view system-wide telemetry and error counters.
        </Card>
      ) : metricsQuery.isLoading ? (
        <Card className="p-6 text-sm text-slate-500">Loading live metrics...</Card>
      ) : !metrics ? (
        <Card className="p-6 text-sm text-red-700 bg-red-50 border-red-200">
          Unable to load monitoring snapshot.
        </Card>
      ) : (
        <div className="space-y-6">
          {/* Primary Metric Grid */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <Card className="p-4">
              <div className="text-xs text-slate-500">Active Projects / Monthly</div>
              <div className="mt-1 text-xl font-semibold text-slate-900 font-mono tabular-nums">
                {metrics.projectCount} / {metrics.projectsCreatedThisMonth}
              </div>
              <div className="mt-1 text-xs text-slate-500">
                {metrics.designGenerationRequests} design generations
              </div>
            </Card>
            <Card className="p-4">
              <div className="text-xs text-slate-500">Avg Engine Latency</div>
              <div className="mt-1 text-xl font-semibold text-slate-900 font-mono tabular-nums">
                {metrics.avgGeometryProcessingMs} ms
              </div>
              <div className="mt-1 text-xs text-slate-500 font-mono tabular-nums">
                AI: {metrics.avgAiProcessingMs} ms · Export: {metrics.avgExportProcessingMs} ms
              </div>
            </Card>
            <Card className="p-4">
              <div className="text-xs text-slate-500">Storage & DB Footprint</div>
              <div className="mt-1 text-xl font-semibold text-slate-900 font-mono tabular-nums">
                {((metrics.databaseFileBytes + metrics.privateStorageBytes) / 1024).toFixed(1)} KB
              </div>
              <div className="mt-1 text-xs text-slate-500 font-mono tabular-nums">
                DB: {(metrics.databaseFileBytes / 1024).toFixed(1)} KB · Files:{' '}
                {(metrics.privateStorageBytes / 1024).toFixed(1)} KB
              </div>
            </Card>
            <Card className="p-4">
              <div className="text-xs text-slate-500">Process & Failures</div>
              <div className="mt-1 text-xl font-semibold text-slate-900 font-mono tabular-nums">
                {metrics.memoryRssMb} MB RSS
              </div>
              <div className="mt-1 text-xs text-slate-500 font-mono tabular-nums">
                Job fails: {metrics.backgroundJobFailures} · API errors: {metrics.apiErrorsCount}
              </div>
            </Card>
          </div>

          {/* Honest Module Status Audit */}
          <Card className="overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-900">
                Engineering Module Implementation & Integration Status
              </h2>
              <span className="text-xs text-slate-500">
                CPU Load (1m): <span className="font-mono">{metrics.cpuLoadAvg1m}</span>
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50 text-xs text-slate-500 border-b border-slate-200">
                  <tr>
                    <th className="px-5 py-2.5 font-medium">Subsystem</th>
                    <th className="px-4 py-2.5 font-medium">Status</th>
                    <th className="px-5 py-2.5 font-medium">Implementation Details</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {metrics.moduleStatuses.map((m) => (
                    <tr key={m.module}>
                      <td className="px-5 py-3 font-medium text-slate-900 text-xs">{m.module}</td>
                      <td className="px-4 py-3 text-xs font-mono">
                        <span
                          className={
                            m.status === 'FULLY_IMPLEMENTED'
                              ? 'text-emerald-700 font-semibold'
                              : m.status === 'AWAITING_REGULATORY_VERIFICATION'
                                ? 'text-amber-700 font-semibold'
                                : 'text-blue-700 font-semibold'
                          }
                        >
                          {m.status.replace(/_/g, ' ')}
                        </span>
                      </td>
                      <td className="px-5 py-3 text-xs text-slate-600">{m.notes}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>

          {/* Background Jobs Table */}
          <Card className="overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200">
              <h2 className="text-sm font-semibold text-slate-900">Background Job Queue Log</h2>
            </div>
            {jobs.length === 0 ? (
              <div className="p-6 text-xs text-slate-500">No background jobs recorded yet.</div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
                    <tr>
                      <th className="px-5 py-2.5 font-medium">Job Type</th>
                      <th className="px-4 py-2.5 font-medium">Status</th>
                      <th className="px-4 py-2.5 font-medium">Progress</th>
                      <th className="px-4 py-2.5 font-medium">Attempts</th>
                      <th className="px-4 py-2.5 font-medium">Timestamp</th>
                      <th className="px-5 py-2.5 font-medium">Error</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {jobs.slice(0, 25).map((j) => (
                      <tr key={j.id}>
                        <td className="px-5 py-2.5 font-mono text-slate-800">{j.jobType}</td>
                        <td className="px-4 py-2.5 font-medium text-slate-700">{j.status}</td>
                        <td className="px-4 py-2.5 font-mono tabular-nums">{j.progress}%</td>
                        <td className="px-4 py-2.5 font-mono tabular-nums">
                          {j.attempts}/{j.maxAttempts}
                        </td>
                        <td className="px-4 py-2.5 font-mono tabular-nums text-slate-500">
                          {j.createdAt.slice(0, 19).replace('T', ' ')}
                        </td>
                        <td className="px-5 py-2.5 text-red-700">{j.errorDetails || '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>

          {/* Super Admin Audit Log */}
          <Card className="overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-900">
                Security & Activity Audit Trail ({auditLogs.length})
              </h2>
              <span className="text-xs text-slate-500">Latest 50 events</span>
            </div>
            {auditLogs.length === 0 ? (
              <div className="p-6 text-xs text-slate-500">No audit trail events recorded yet.</div>
            ) : (
              <div className="overflow-x-auto max-h-80 overflow-y-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 text-slate-500 border-b border-slate-200 sticky top-0">
                    <tr>
                      <th className="px-5 py-2.5 font-medium">Timestamp</th>
                      <th className="px-4 py-2.5 font-medium">Actor</th>
                      <th className="px-4 py-2.5 font-medium">Action</th>
                      <th className="px-5 py-2.5 font-medium">Details</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {auditLogs.slice(0, 50).map((log) => (
                      <tr key={log.id}>
                        <td className="px-5 py-2 font-mono tabular-nums text-slate-500 whitespace-nowrap">
                          {log.createdAt.slice(0, 19).replace('T', ' ')}
                        </td>
                        <td className="px-4 py-2 text-slate-800 whitespace-nowrap">
                          {log.actorEmail}
                        </td>
                        <td className="px-4 py-2 font-mono text-blue-800 whitespace-nowrap">
                          {log.action}
                        </td>
                        <td className="px-5 py-2 text-slate-600">{log.details}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </div>
      )}
    </AppShell>
  );
}
