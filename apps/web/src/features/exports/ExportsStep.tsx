import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Box, Download, FileCode2, FileText, Info } from 'lucide-react';
import type { GeneratedFileRecord } from '@orvexa/shared-types';
import { api, ApiRequestError, getAuthHeaders } from '../../lib/api';
import { Button, Card, Label, Select } from '../../components/ui/primitives';

export function ExportsStep({ projectId }: { projectId: string }) {
  const queryClient = useQueryClient();
  const [packageScope, setPackageScope] = useState<
    'COMPLETE_PACKAGE' | 'FLOOR_PLAN_ONLY' | 'SITE_PLAN' | 'ELEVATIONS_SECTIONS' | 'VALIDATION_REPORT'
  >('COMPLETE_PACKAGE');
  const [dwgStatusMsg, setDwgStatusMsg] = useState<string | null>(null);
  const [downloadErr, setDownloadErr] = useState<string | null>(null);

  const handleDownload = async (file: GeneratedFileRecord) => {
    setDownloadErr(null);
    try {
      const res = await fetch(`/api/v1/exports/files/${file.id}/download`, {
        credentials: 'include',
        headers: getAuthHeaders(),
      });
      if (!res.ok) {
        throw new Error(`Download failed (${res.status})`);
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = file.fileName;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      setDownloadErr(err instanceof Error ? err.message : 'Unable to download file.');
    }
  };

  const filesQuery = useQuery({
    queryKey: ['project-files', projectId],
    queryFn: () => api.get<GeneratedFileRecord[]>(`/projects/${projectId}/exports`),
  });

  const pdfMutation = useMutation({
    mutationFn: () =>
      api.post<{ file: GeneratedFileRecord }>(`/projects/${projectId}/exports/pdf`, {
        packageScope,
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['project-files', projectId] });
      void queryClient.invalidateQueries({ queryKey: ['admin-jobs'] });
    },
  });

  const dxfMutation = useMutation({
    mutationFn: () =>
      api.post<{ file: GeneratedFileRecord }>(`/projects/${projectId}/exports/dxf`, {
        packageScope,
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['project-files', projectId] });
      void queryClient.invalidateQueries({ queryKey: ['admin-jobs'] });
    },
  });

  const ifcMutation = useMutation({
    mutationFn: () =>
      api.post<{ file: GeneratedFileRecord }>(`/projects/${projectId}/exports/ifc`, {
        packageScope,
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['project-files', projectId] });
      void queryClient.invalidateQueries({ queryKey: ['admin-jobs'] });
    },
  });

  const dwgMutation = useMutation({
    mutationFn: () =>
      api.get<{ status: string; message: string }>(`/projects/${projectId}/exports/dwg-status`),
    onSuccess: (res) => {
      setDwgStatusMsg(res.message);
    },
    onError: (err) => {
      setDwgStatusMsg(
        err instanceof ApiRequestError
          ? err.message
          : 'Native DWG conversion requires external ODA/LibreDWG integration.',
      );
    },
  });

  const files = filesQuery.data ?? [];

  return (
    <div className="space-y-5">
      <Card className="p-6 space-y-5">
        <div>
          <h2 className="text-sm font-semibold text-slate-900">
            Step 13 · Architectural & BIM Deliverables Export (PDF, AutoCAD DXF & IFC2X3)
          </h2>
          <p className="text-xs text-slate-500 mt-1">
            Generates real multi-page vector PDF drawing packages, AutoCAD AC1015 ASCII DXF files, and ISO-10303-21 IFC2X3 BIM models in millimetres stored inside private authenticated project storage.
          </p>
        </div>

        <div className="max-w-lg">
          <Label htmlFor="export-scope">Drawing Package Scope</Label>
          <Select
            id="export-scope"
            value={packageScope}
            onChange={(e) => setPackageScope(e.target.value as typeof packageScope)}
          >
            <option value="COMPLETE_PACKAGE">Complete Package (Site + Plans + Elevations + Rules)</option>
            <option value="FLOOR_PLAN_ONLY">Floor Plans Only</option>
            <option value="SITE_PLAN">Site Plan & Setbacks</option>
            <option value="ELEVATIONS_SECTIONS">Elevations & Cross-Sections</option>
            <option value="VALIDATION_REPORT">Regulatory Validation Summary</option>
          </Select>
        </div>

        <div className="flex flex-wrap gap-3">
          <Button onClick={() => pdfMutation.mutate()} disabled={pdfMutation.isPending}>
            <FileText className="w-4 h-4" aria-hidden="true" />
            <span>{pdfMutation.isPending ? 'Rendering PDF...' : 'Export PDF Package'}</span>
          </Button>
          <Button variant="secondary" onClick={() => dxfMutation.mutate()} disabled={dxfMutation.isPending}>
            <FileCode2 className="w-4 h-4" aria-hidden="true" />
            <span>{dxfMutation.isPending ? 'Serializing DXF...' : 'Export AutoCAD DXF (AC1015)'}</span>
          </Button>
          <Button variant="outline" onClick={() => ifcMutation.mutate()} disabled={ifcMutation.isPending}>
            <Box className="w-4 h-4" aria-hidden="true" />
            <span>{ifcMutation.isPending ? 'Serializing IFC...' : 'Export BIM IFC (.ifc)'}</span>
          </Button>
          <Button variant="outline" onClick={() => dwgMutation.mutate()} disabled={dwgMutation.isPending}>
            <span>Check Native DWG Adapter</span>
          </Button>
        </div>

        {pdfMutation.isError && (
          <div className="text-xs text-red-700 bg-red-50 border border-red-200 rounded p-2.5">
            {pdfMutation.error instanceof ApiRequestError
              ? pdfMutation.error.message
              : 'PDF export failed.'}
          </div>
        )}
        {dxfMutation.isError && (
          <div className="text-xs text-red-700 bg-red-50 border border-red-200 rounded p-2.5">
            {dxfMutation.error instanceof ApiRequestError
              ? dxfMutation.error.message
              : 'DXF export failed.'}
          </div>
        )}
        {ifcMutation.isError && (
          <div className="text-xs text-red-700 bg-red-50 border border-red-200 rounded p-2.5">
            {ifcMutation.error instanceof ApiRequestError
              ? ifcMutation.error.message
              : 'IFC export failed.'}
          </div>
        )}
        {dwgStatusMsg && (
          <div className="flex items-start gap-2 text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded p-3">
            <Info className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
            <div>
              <strong>DWG Adapter Status (AWAITING_EXTERNAL_INTEGRATION):</strong> {dwgStatusMsg}
            </div>
          </div>
        )}
      </Card>

      <Card className="overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 text-xs font-semibold text-slate-900">
          Generated Private Export Artifacts ({files.length})
        </div>
        {files.length === 0 ? (
          <div className="p-6 text-xs text-slate-500">
            No PDF or DXF packages generated for this project yet.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="px-5 py-2.5 font-medium">File Name</th>
                  <th className="px-4 py-2.5 font-medium">Format</th>
                  <th className="px-4 py-2.5 font-medium">Scope</th>
                  <th className="px-4 py-2.5 font-medium text-right">Size</th>
                  <th className="px-4 py-2.5 font-medium">SHA-256</th>
                  <th className="px-5 py-2.5 font-medium text-right">Download</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {files.map((f) => (
                  <tr key={f.id}>
                    <td className="px-5 py-3 font-mono text-slate-900">{f.fileName}</td>
                    <td className="px-4 py-3 font-medium">{f.format}</td>
                    <td className="px-4 py-3 text-slate-600">{f.packageScope.replace(/_/g, ' ')}</td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums">
                      {(f.sizeBytes / 1024).toFixed(1)} KB
                    </td>
                    <td className="px-4 py-3 font-mono text-slate-400">{f.sha256.slice(0, 12)}…</td>
                    <td className="px-5 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => void handleDownload(f)}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded border border-slate-300 bg-white text-slate-800 hover:bg-slate-50 font-medium cursor-pointer"
                      >
                        <Download className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Download</span>
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {downloadErr && (
          <div className="px-5 py-3 border-t border-red-200 bg-red-50 text-xs text-red-700">
            {downloadErr}
          </div>
        )}
      </Card>
    </div>
  );
}
