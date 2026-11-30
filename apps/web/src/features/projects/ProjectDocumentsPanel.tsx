import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Download, FileUp, Trash2 } from 'lucide-react';
import type { ProjectDocumentRecord } from '@orvexa/shared-types';
import { api, ApiRequestError, getAuthHeaders } from '../../lib/api';
import { Card, Label, Select } from '../../components/ui/primitives';

export function ProjectDocumentsPanel({ projectId }: { projectId: string }) {
  const queryClient = useQueryClient();
  const [category, setCategory] = useState<ProjectDocumentRecord['category']>('SURVEY_SKETCH');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const docsQuery = useQuery({
    queryKey: ['project-documents', projectId],
    queryFn: () => api.get<ProjectDocumentRecord[]>(`/projects/${projectId}/documents`),
  });

  const uploadMutation = useMutation({
    mutationFn: (payload: {
      fileName: string;
      mimeType: string;
      category: ProjectDocumentRecord['category'];
      base64Data: string;
    }) => api.post<ProjectDocumentRecord>(`/projects/${projectId}/documents`, payload),
    onSuccess: () => {
      setErrorMsg(null);
      void queryClient.invalidateQueries({ queryKey: ['project-documents', projectId] });
    },
    onError: (err) => {
      setErrorMsg(err instanceof ApiRequestError ? err.message : 'Failed to upload document.');
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (docId: string) =>
      api.delete<{ deletedId: string }>(`/projects/${projectId}/documents/${docId}`),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['project-documents', projectId] });
    },
  });

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 4 * 1024 * 1024) {
      setErrorMsg('Maximum reference file size is 4 MB.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      uploadMutation.mutate({
        fileName: file.name,
        mimeType: file.type || 'application/octet-stream',
        category,
        base64Data: result,
      });
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleDownload = async (doc: ProjectDocumentRecord) => {
    setErrorMsg(null);
    try {
      const res = await fetch(`/api/v1/projects/${projectId}/documents/${doc.id}/download`, {
        credentials: 'include',
        headers: getAuthHeaders(),
      });
      if (!res.ok) throw new Error(`Download failed (${res.status})`);
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = doc.fileName;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Download failed.');
    }
  };

  const docs = docsQuery.data ?? [];

  return (
    <Card className="p-6 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold text-slate-900">
            Reference Documents & Site Survey Files
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Attach survey sketches, patta/FMB extracts, site photos, or soil reports inside authenticated private storage.
          </p>
        </div>
      </div>

      <div className="flex flex-wrap items-end gap-3">
        <div className="w-52">
          <Label htmlFor="ref-doc-cat">Document Category</Label>
          <Select
            id="ref-doc-cat"
            value={category}
            onChange={(e) => setCategory(e.target.value as ProjectDocumentRecord['category'])}
          >
            <option value="SURVEY_SKETCH">Survey Sketch / FMB</option>
            <option value="SITE_PHOTO">Site Photo</option>
            <option value="SOIL_REPORT">Soil / Geotech Report</option>
            <option value="REFERENCE_DRAWING">Reference Drawing (DXF/PDF)</option>
            <option value="OTHER">Other Reference</option>
          </Select>
        </div>

        <label className="inline-flex items-center gap-2 px-4 py-2 rounded-md border border-slate-300 bg-white text-xs font-medium text-slate-800 hover:bg-slate-50 cursor-pointer h-9">
          <FileUp className="w-4 h-4 text-blue-700" aria-hidden="true" />
          <span>{uploadMutation.isPending ? 'Uploading...' : 'Upload Reference File'}</span>
          <input
            type="file"
            accept=".pdf,.png,.jpg,.jpeg,.webp,.dxf,.txt,.csv"
            onChange={handleFileChange}
            className="hidden"
          />
        </label>
      </div>

      {errorMsg && (
        <div className="text-xs text-red-700 bg-red-50 border border-red-200 rounded p-2.5">
          {errorMsg}
        </div>
      )}

      {docs.length === 0 ? (
        <div className="text-xs text-slate-500 py-2">
          No reference documents uploaded to this project yet.
        </div>
      ) : (
        <div className="overflow-x-auto border border-slate-200 rounded">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
              <tr>
                <th className="px-4 py-2 font-medium">File Name</th>
                <th className="px-4 py-2 font-medium">Category</th>
                <th className="px-4 py-2 font-medium text-right">Size</th>
                <th className="px-4 py-2 font-medium">Uploaded By</th>
                <th className="px-4 py-2 font-medium text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {docs.map((d) => (
                <tr key={d.id}>
                  <td className="px-4 py-2.5 font-mono text-slate-900">{d.fileName}</td>
                  <td className="px-4 py-2.5 text-slate-600">{d.category.replace(/_/g, ' ')}</td>
                  <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                    {(d.sizeBytes / 1024).toFixed(1)} KB
                  </td>
                  <td className="px-4 py-2.5 text-slate-600">{d.uploadedByName}</td>
                  <td className="px-4 py-2.5 text-right space-x-2">
                    <button
                      type="button"
                      onClick={() => void handleDownload(d)}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-300 bg-white text-slate-800 hover:bg-slate-50 cursor-pointer"
                    >
                      <Download className="w-3 h-3" aria-hidden="true" />
                      <span>Download</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => deleteMutation.mutate(d.id)}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded border border-red-200 bg-white text-red-700 hover:bg-red-50 cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" aria-hidden="true" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}
