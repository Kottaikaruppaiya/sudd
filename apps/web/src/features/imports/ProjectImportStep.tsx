import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileCheck2,
  Lock,
  Plus,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import { parseDimensionPairToMm, sqMmToSqFt } from '@orvexa/geometry-engine';
import type {
  ExtractedFloorProposal,
  ExtractedOpeningScheduleItem,
  ExtractedProjectProposal,
  ExtractedRoomProposal,
  FloorKind,
  ImportedSourceFileRecord,
  ProjectImportRecord,
  RoomType,
} from '@orvexa/shared-types';
import { api, ApiRequestError, getAuthHeaders } from '../../lib/api';
import { Button, Card, Input, Label, Select } from '../../components/ui/primitives';

const ROOM_TYPES: RoomType[] = [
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
];

const FLOOR_KINDS: FloorKind[] = [
  'STILT',
  'GROUND',
  'TYPICAL',
  'UPPER',
  'TERRACE',
  'HEAD_ROOM',
  'MACHINE_ROOM',
];

export function ProjectImportStep({
  projectId,
  onConvertedToCad,
}: {
  projectId: string;
  onConvertedToCad: () => void;
}) {
  const queryClient = useQueryClient();
  const [selectedImportId, setSelectedImportId] = useState<string | null>(null);
  const [draftProposal, setDraftProposal] = useState<ExtractedProjectProposal | null>(null);
  const [confirmAccuracy, setConfirmAccuracy] = useState(false);
  const [verificationNotes, setVerificationNotes] = useState('');
  const [actionError, setActionError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const importsQuery = useQuery({
    queryKey: ['project-imports', projectId],
    queryFn: () =>
      api.get<{ sourceFiles: ImportedSourceFileRecord[]; imports: ProjectImportRecord[] }>(
        `/projects/${projectId}/imports`,
      ),
  });

  const imports = importsQuery.data?.imports ?? [];
  const sourceFiles = importsQuery.data?.sourceFiles ?? [];
  const activeImport =
    imports.find((i) => i.id === selectedImportId) ?? imports[0] ?? null;

  useEffect(() => {
    if (activeImport) {
      setDraftProposal(structuredClone(activeImport.verifiedData ?? activeImport.extractedData));
      setConfirmAccuracy(activeImport.dimensionalAccuracyStatus === 'DESIGNER_VERIFIED');
      setVerificationNotes(activeImport.verificationNotes || '');
    } else {
      setDraftProposal(null);
    }
  }, [activeImport?.id, activeImport?.updatedAt]);

  const uploadMutation = useMutation({
    mutationFn: (file: File) => {
      const fd = new FormData();
      fd.append('file', file);
      return api.upload<{ sourceFile: ImportedSourceFileRecord; importRecord: ProjectImportRecord }>(
        `/projects/${projectId}/imports/upload`,
        fd,
      );
    },
    onSuccess: (res) => {
      setActionError(null);
      setStatusMessage(`Stored "${res.sourceFile.originalFileName}" in immutable vault.`);
      setSelectedImportId(res.importRecord.id);
      void queryClient.invalidateQueries({ queryKey: ['project-imports', projectId] });
      void queryClient.invalidateQueries({ queryKey: ['project', projectId] });
    },
    onError: (err) => {
      setActionError(err instanceof ApiRequestError ? err.message : 'Upload failed.');
    },
  });

  const aiExtractMutation = useMutation({
    mutationFn: (importId: string) =>
      api.post<ProjectImportRecord>(`/projects/${projectId}/imports/${importId}/ai-extract`),
    onSuccess: (res) => {
      setActionError(null);
      setStatusMessage('AI multimodal extraction updated. Review & verify all values carefully.');
      setDraftProposal(structuredClone(res.extractedData));
      setConfirmAccuracy(false);
      void queryClient.invalidateQueries({ queryKey: ['project-imports', projectId] });
    },
    onError: (err) => {
      setActionError(err instanceof ApiRequestError ? err.message : 'AI extraction failed.');
    },
  });

  const verifyMutation = useMutation({
    mutationFn: () =>
      api.post<ProjectImportRecord>(`/projects/${projectId}/imports/${activeImport!.id}/verify`, {
        confirmDimensionalAccuracy: true,
        verificationNotes,
        verifiedData: draftProposal,
      }),
    onSuccess: () => {
      setActionError(null);
      setStatusMessage('Designer verification recorded. Ready to convert into CAD geometry.');
      void queryClient.invalidateQueries({ queryKey: ['project-imports', projectId] });
      void queryClient.invalidateQueries({ queryKey: ['project', projectId] });
    },
    onError: (err) => {
      setActionError(err instanceof ApiRequestError ? err.message : 'Verification failed.');
    },
  });

  const convertMutation = useMutation({
    mutationFn: () =>
      api.post(`/projects/${projectId}/imports/${activeImport!.id}/convert`),
    onSuccess: () => {
      setActionError(null);
      setStatusMessage('Converted verified import to multi-floor CAD workspace.');
      void queryClient.invalidateQueries({ queryKey: ['project', projectId] });
      void queryClient.invalidateQueries({ queryKey: ['project-plot', projectId] });
      void queryClient.invalidateQueries({ queryKey: ['project-requirements', projectId] });
      void queryClient.invalidateQueries({ queryKey: ['project-drawings', projectId] });
      void queryClient.invalidateQueries({ queryKey: ['project-sheets', projectId] });
      onConvertedToCad();
    },
    onError: (err) => {
      setActionError(err instanceof ApiRequestError ? err.message : 'Conversion failed.');
    },
  });

  const downloadOriginal = async (imp: ProjectImportRecord) => {
    const res = await fetch(`/api/v1/projects/${projectId}/imports/${imp.id}/source`, {
      credentials: 'include',
      headers: getAuthHeaders(),
    });
    if (!res.ok) return;
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = imp.sourceFileName;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const addFloor = () => {
    if (!draftProposal) return;
    const nextLevel = draftProposal.floors.length;
    const next: ExtractedFloorProposal = {
      level: nextLevel,
      label: nextLevel === 0 ? 'Ground Floor' : `Floor ${nextLevel}`,
      floorKind: nextLevel === 0 ? 'GROUND' : 'UPPER',
      floorHeightMm: 3000,
      statedBuiltUpSqFt: null,
      hasLift: Boolean(draftProposal.liftWidthMm),
      hasStaircase: true,
    };
    setDraftProposal({ ...draftProposal, floors: [...draftProposal.floors, next] });
  };

  const addRoom = () => {
    if (!draftProposal) return;
    const floor = draftProposal.floors[0] ?? { level: 0, label: 'Ground Floor' };
    const newRoom: ExtractedRoomProposal = {
      id: `room-${Date.now()}`,
      name: 'Room',
      roomType: 'BEDROOM',
      floorLevel: floor.level,
      floorLabel: floor.label,
      rawDimensionText: `10' x 10'`,
      widthMm: 3048,
      depthMm: 3048,
      statedAreaSqFt: null,
      computedAreaSqFt: 100,
    };
    setDraftProposal({ ...draftProposal, rooms: [...draftProposal.rooms, newRoom] });
  };

  const addOpening = () => {
    if (!draftProposal) return;
    const item: ExtractedOpeningScheduleItem = {
      id: `op-${Date.now()}`,
      mark: `W${draftProposal.openingSchedule.length + 1}`,
      kind: 'WINDOW',
      rawSizeText: `4'x4'`,
      widthMm: 1219,
      heightMm: 1219,
      sillHeightMm: 900,
      count: 1,
    };
    setDraftProposal({
      ...draftProposal,
      openingSchedule: [...draftProposal.openingSchedule, item],
    });
  };

  return (
    <div className="space-y-5">
      {/* Upload & Immutable Source Vault */}
      <Card className="p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              Step 0 · Existing Architectural Project Import & Immutable Source Vault
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Upload client DWG, DXF, PDF floor plans, or scanned images. Original files are stored immutably with SHA-256 verification and require designer verification before CAD conversion.
            </p>
          </div>
          <label className="inline-flex items-center gap-2 px-3.5 py-2 rounded-md bg-blue-700 text-white text-xs font-medium hover:bg-blue-800 cursor-pointer">
            <Upload className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{uploadMutation.isPending ? 'Uploading...' : 'Upload Drawing (PDF/DXF/DWG/Image)'}</span>
            <input
              type="file"
              accept=".pdf,.dxf,.dwg,.png,.jpg,.jpeg,.webp"
              className="hidden"
              disabled={uploadMutation.isPending}
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) uploadMutation.mutate(file);
                e.target.value = '';
              }}
            />
          </label>
        </div>

        {actionError && (
          <div className="text-xs text-red-700 bg-red-50 border border-red-200 rounded p-2.5">
            {actionError}
          </div>
        )}
        {statusMessage && (
          <div className="text-xs text-blue-800 bg-blue-50 border border-blue-200 rounded p-2.5">
            {statusMessage}
          </div>
        )}

        {imports.length === 0 ? (
          <div className="p-6 text-center border border-dashed border-slate-300 rounded text-xs text-slate-500">
            No source drawings uploaded yet. Upload a PDF/DXF/DWG architectural drawing above, or proceed to Step 1 for a fresh greenfield project.
          </div>
        ) : (
          <div className="overflow-x-auto border border-slate-200 rounded">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="px-4 py-2 font-medium">Original Source File</th>
                  <th className="px-3 py-2 font-medium">Format / Method</th>
                  <th className="px-3 py-2 font-medium">Verification Status</th>
                  <th className="px-3 py-2 font-medium">Immutable SHA-256</th>
                  <th className="px-4 py-2 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {imports.map((imp) => {
                  const src = sourceFiles.find((s) => s.id === imp.sourceFileId);
                  const selected = activeImport?.id === imp.id;
                  return (
                    <tr key={imp.id} className={selected ? 'bg-blue-50/50' : ''}>
                      <td className="px-4 py-2.5">
                        <button
                          type="button"
                          onClick={() => setSelectedImportId(imp.id)}
                          className="font-medium text-slate-900 hover:text-blue-700 text-left cursor-pointer"
                        >
                          {imp.sourceFileName}
                        </button>
                        <div className="text-[11px] text-slate-500">
                          {src ? `${(src.sizeBytes / 1024).toFixed(1)} KB · Uploaded ${src.uploadedAt.slice(0, 10)}` : ''}
                        </div>
                      </td>
                      <td className="px-3 py-2.5 font-mono text-[11px]">
                        {imp.fileFormat} · {imp.extractionMethod.replace(/_/g, ' ')}
                      </td>
                      <td className="px-3 py-2.5">
                        {imp.dimensionalAccuracyStatus === 'DESIGNER_VERIFIED' ? (
                          <span className="inline-flex items-center gap-1 text-emerald-700 font-medium">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            {imp.status === 'CONVERTED_TO_MODEL' ? 'Converted (Verified)' : 'Designer Verified'}
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-amber-700 font-medium">
                            <AlertTriangle className="w-3.5 h-3.5" />
                            {imp.status === 'DWG_AWAITING_CONVERTER' ? 'DWG Preserved (Unverified)' : 'Pending Verification'}
                          </span>
                        )}
                      </td>
                      <td className="px-3 py-2.5 font-mono text-[11px] text-slate-500">
                        <span className="inline-flex items-center gap-1">
                          <Lock className="w-3 h-3 text-slate-400" />
                          {src?.sha256.slice(0, 12)}…
                        </span>
                      </td>
                      <td className="px-4 py-2.5 text-right space-x-2">
                        <button
                          type="button"
                          onClick={() => setSelectedImportId(imp.id)}
                          className="px-2 py-1 rounded border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 cursor-pointer"
                        >
                          Inspect
                        </button>
                        <button
                          type="button"
                          onClick={() => void downloadOriginal(imp)}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 cursor-pointer"
                        >
                          <Download className="w-3 h-3" />
                          <span>Original</span>
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {/* Designer Verification Workbench */}
      {activeImport && draftProposal && (
        <Card className="p-5 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                Designer Verification Workbench · {activeImport.sourceFileName}
              </h3>
              <p className="text-xs text-slate-500">
                Inspect extracted data, resolve flagged dimension/area discrepancies, and verify measurements before converting to CAD.
              </p>
            </div>
            {(activeImport.fileFormat === 'PDF' || activeImport.fileFormat === 'IMAGE') && (
              <Button
                size="sm"
                variant="outline"
                disabled={aiExtractMutation.isPending}
                onClick={() => aiExtractMutation.mutate(activeImport.id)}
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>{aiExtractMutation.isPending ? 'Extracting with AI...' : 'Run AI Multimodal Assist'}</span>
              </Button>
            )}
          </div>

          {activeImport.inconsistencies.length > 0 && (
            <div className="space-y-2">
              {activeImport.inconsistencies.map((inc) => (
                <div
                  key={inc.id}
                  className={`p-3 rounded border text-xs flex items-start gap-2 ${
                    inc.severity === 'ERROR'
                      ? 'bg-red-50 border-red-200 text-red-900'
                      : inc.severity === 'WARNING'
                        ? 'bg-amber-50 border-amber-200 text-amber-900'
                        : 'bg-slate-50 border-slate-200 text-slate-800'
                  }`}
                >
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  <div>
                    <div className="font-semibold">
                      [{inc.code}] {inc.message}
                    </div>
                    <div className="opacity-85 mt-0.5">{inc.details}</div>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Metadata Grid */}
          <div className="grid grid-cols-1 md:grid-cols-4 gap-3 text-xs">
            <div>
              <Label htmlFor="imp-client">Client Name</Label>
              <Input
                id="imp-client"
                value={draftProposal.metadata.clientName}
                onChange={(e) =>
                  setDraftProposal({
                    ...draftProposal,
                    metadata: { ...draftProposal.metadata, clientName: e.target.value },
                  })
                }
              />
            </div>
            <div>
              <Label htmlFor="imp-code">Project Code (e.g., GKC-1121)</Label>
              <Input
                id="imp-code"
                value={draftProposal.metadata.projectCode}
                onChange={(e) =>
                  setDraftProposal({
                    ...draftProposal,
                    metadata: { ...draftProposal.metadata, projectCode: e.target.value },
                  })
                }
              />
            </div>
            <div>
              <Label htmlFor="imp-dwgno">Drawing Number</Label>
              <Input
                id="imp-dwgno"
                value={draftProposal.metadata.drawingNumber}
                onChange={(e) =>
                  setDraftProposal({
                    ...draftProposal,
                    metadata: { ...draftProposal.metadata, drawingNumber: e.target.value },
                  })
                }
              />
            </div>
            <div>
              <Label htmlFor="imp-rev">Revision / Date / Drawn By</Label>
              <div className="flex gap-1.5">
                <Input
                  aria-label="Revision code"
                  value={draftProposal.metadata.revisionCode}
                  onChange={(e) =>
                    setDraftProposal({
                      ...draftProposal,
                      metadata: { ...draftProposal.metadata, revisionCode: e.target.value },
                    })
                  }
                  className="w-16"
                />
                <Input
                  aria-label="Drawn by"
                  placeholder="Drawn By"
                  value={draftProposal.metadata.drawnBy}
                  onChange={(e) =>
                    setDraftProposal({
                      ...draftProposal,
                      metadata: { ...draftProposal.metadata, drawnBy: e.target.value },
                    })
                  }
                />
              </div>
            </div>
            <div>
              <Label htmlFor="imp-sitearea">Stated Site Area (sq.ft)</Label>
              <Input
                id="imp-sitearea"
                type="number"
                value={draftProposal.metadata.statedSiteAreaSqFt ?? ''}
                onChange={(e) =>
                  setDraftProposal({
                    ...draftProposal,
                    metadata: {
                      ...draftProposal.metadata,
                      statedSiteAreaSqFt: e.target.value ? Number(e.target.value) : null,
                    },
                  })
                }
              />
            </div>
            <div>
              <Label htmlFor="imp-bua">Stated Total Built-up (sq.ft)</Label>
              <Input
                id="imp-bua"
                type="number"
                value={draftProposal.metadata.statedTotalBuiltUpSqFt ?? ''}
                onChange={(e) =>
                  setDraftProposal({
                    ...draftProposal,
                    metadata: {
                      ...draftProposal.metadata,
                      statedTotalBuiltUpSqFt: e.target.value ? Number(e.target.value) : null,
                    },
                  })
                }
              />
            </div>
            <div>
              <Label htmlFor="imp-plotw">Plot Width (mm)</Label>
              <Input
                id="imp-plotw"
                type="number"
                value={draftProposal.metadata.plotWidthMm ?? ''}
                onChange={(e) =>
                  setDraftProposal({
                    ...draftProposal,
                    metadata: {
                      ...draftProposal.metadata,
                      plotWidthMm: e.target.value ? Number(e.target.value) : null,
                    },
                  })
                }
              />
            </div>
            <div>
              <Label htmlFor="imp-plotd">Plot Depth (mm)</Label>
              <Input
                id="imp-plotd"
                type="number"
                value={draftProposal.metadata.plotDepthMm ?? ''}
                onChange={(e) =>
                  setDraftProposal({
                    ...draftProposal,
                    metadata: {
                      ...draftProposal.metadata,
                      plotDepthMm: e.target.value ? Number(e.target.value) : null,
                    },
                  })
                }
              />
            </div>
          </div>

          {/* Extracted Floors */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-900">
                Verified Floors ({draftProposal.floors.length})
              </span>
              <Button size="sm" variant="outline" onClick={addFloor}>
                <Plus className="w-3.5 h-3.5" />
                <span>Add Floor</span>
              </Button>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
              {draftProposal.floors.map((fl, idx) => (
                <div key={idx} className="p-2.5 border border-slate-200 rounded flex flex-wrap items-center gap-2 text-xs">
                  <Input
                    aria-label={`Floor ${idx + 1} label`}
                    value={fl.label}
                    onChange={(e) => {
                      const floors = [...draftProposal.floors];
                      floors[idx] = { ...fl, label: e.target.value };
                      setDraftProposal({ ...draftProposal, floors });
                    }}
                    className="w-36"
                  />
                  <Select
                    aria-label={`Floor ${idx + 1} kind`}
                    value={fl.floorKind}
                    onChange={(e) => {
                      const floors = [...draftProposal.floors];
                      floors[idx] = { ...fl, floorKind: e.target.value as FloorKind };
                      setDraftProposal({ ...draftProposal, floors });
                    }}
                    className="w-32"
                  >
                    {FLOOR_KINDS.map((fk) => (
                      <option key={fk} value={fk}>
                        {fk}
                      </option>
                    ))}
                  </Select>
                  <label className="flex items-center gap-1 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={fl.hasLift}
                      onChange={(e) => {
                        const floors = [...draftProposal.floors];
                        floors[idx] = { ...fl, hasLift: e.target.checked };
                        setDraftProposal({ ...draftProposal, floors });
                      }}
                    />
                    <span>Lift</span>
                  </label>
                  <Input
                    type="number"
                    placeholder="Area sq.ft"
                    value={fl.statedBuiltUpSqFt ?? ''}
                    onChange={(e) => {
                      const floors = [...draftProposal.floors];
                      floors[idx] = {
                        ...fl,
                        statedBuiltUpSqFt: e.target.value ? Number(e.target.value) : null,
                      };
                      setDraftProposal({ ...draftProposal, floors });
                    }}
                    className="w-24"
                  />
                </div>
              ))}
            </div>
          </div>

          {/* Extracted Rooms Table */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-900">
                Extracted Rooms & Dimensions ({draftProposal.rooms.length})
              </span>
              <Button size="sm" variant="outline" onClick={addRoom}>
                <Plus className="w-3.5 h-3.5" />
                <span>Add Room</span>
              </Button>
            </div>
            <div className="overflow-x-auto border border-slate-200 rounded max-h-72 overflow-y-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-slate-500 border-b border-slate-200 sticky top-0">
                  <tr>
                    <th className="px-3 py-2">Room Label</th>
                    <th className="px-2 py-2">Type</th>
                    <th className="px-2 py-2">Floor</th>
                    <th className="px-2 py-2">Raw Size (ft/in)</th>
                    <th className="px-2 py-2">W × D (mm)</th>
                    <th className="px-2 py-2 text-right">Sq.ft</th>
                    <th className="px-2 py-2"></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {draftProposal.rooms.map((rm, rIdx) => (
                    <tr key={rm.id}>
                      <td className="px-2 py-1.5">
                        <Input
                          value={rm.name}
                          onChange={(e) => {
                            const rooms = [...draftProposal.rooms];
                            rooms[rIdx] = { ...rm, name: e.target.value };
                            setDraftProposal({ ...draftProposal, rooms });
                          }}
                          className="h-7 text-xs"
                        />
                      </td>
                      <td className="px-2 py-1.5">
                        <Select
                          value={rm.roomType}
                          onChange={(e) => {
                            const rooms = [...draftProposal.rooms];
                            rooms[rIdx] = { ...rm, roomType: e.target.value as RoomType };
                            setDraftProposal({ ...draftProposal, rooms });
                          }}
                          className="h-7 text-xs w-28"
                        >
                          {ROOM_TYPES.map((rt) => (
                            <option key={rt} value={rt}>
                              {rt}
                            </option>
                          ))}
                        </Select>
                      </td>
                      <td className="px-2 py-1.5">
                        <Select
                          value={rm.floorLevel}
                          onChange={(e) => {
                            const lvl = Number(e.target.value);
                            const fl = draftProposal.floors.find((f) => f.level === lvl);
                            const rooms = [...draftProposal.rooms];
                            rooms[rIdx] = {
                              ...rm,
                              floorLevel: lvl,
                              floorLabel: fl?.label || `Floor ${lvl}`,
                            };
                            setDraftProposal({ ...draftProposal, rooms });
                          }}
                          className="h-7 text-xs w-28"
                        >
                          {draftProposal.floors.map((fl) => (
                            <option key={fl.level} value={fl.level}>
                              {fl.label}
                            </option>
                          ))}
                        </Select>
                      </td>
                      <td className="px-2 py-1.5">
                        <Input
                          value={rm.rawDimensionText}
                          onChange={(e) => {
                            const raw = e.target.value;
                            const parsed = parseDimensionPairToMm(raw);
                            const rooms = [...draftProposal.rooms];
                            rooms[rIdx] = parsed
                              ? {
                                  ...rm,
                                  rawDimensionText: raw,
                                  widthMm: parsed.widthMm,
                                  depthMm: parsed.depthMm,
                                  computedAreaSqFt: sqMmToSqFt(parsed.widthMm * parsed.depthMm),
                                }
                              : { ...rm, rawDimensionText: raw };
                            setDraftProposal({ ...draftProposal, rooms });
                          }}
                          className="h-7 text-xs font-mono w-28"
                        />
                      </td>
                      <td className="px-2 py-1.5 font-mono text-[11px] whitespace-nowrap">
                        {Math.round(rm.widthMm)} × {Math.round(rm.depthMm)}
                      </td>
                      <td className="px-2 py-1.5 text-right font-mono">{rm.computedAreaSqFt}</td>
                      <td className="px-2 py-1.5 text-right">
                        <button
                          type="button"
                          onClick={() =>
                            setDraftProposal({
                              ...draftProposal,
                              rooms: draftProposal.rooms.filter((_, i) => i !== rIdx),
                            })
                          }
                          className="p-1 text-slate-400 hover:text-red-600 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Door & Window Marking Schedule */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-900">
                Extracted Window & Door Marks ({draftProposal.openingSchedule.length})
              </span>
              <Button size="sm" variant="outline" onClick={addOpening}>
                <Plus className="w-3.5 h-3.5" />
                <span>Add Opening Mark</span>
              </Button>
            </div>
            {draftProposal.openingSchedule.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {draftProposal.openingSchedule.map((op, idx) => (
                  <div key={op.id} className="px-2.5 py-1.5 rounded border border-slate-200 bg-slate-50 text-xs font-mono flex items-center gap-2">
                    <span className="font-semibold text-blue-800">{op.mark}</span>
                    <span>({op.kind})</span>
                    <span>{op.rawSizeText || `${op.widthMm}x${op.heightMm}mm`}</span>
                    <button
                      type="button"
                      onClick={() =>
                        setDraftProposal({
                          ...draftProposal,
                          openingSchedule: draftProposal.openingSchedule.filter((_, i) => i !== idx),
                        })
                      }
                      className="text-slate-400 hover:text-red-600 cursor-pointer"
                    >
                      ×
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Mandatory Verification Gate & Convert Action */}
          <div className="p-4 rounded border border-slate-200 bg-slate-50 space-y-3">
            <div>
              <Label htmlFor="verify-notes">Designer Verification Notes</Label>
              <Input
                id="verify-notes"
                placeholder="Note any irregular plot boundaries, wall thickness assumptions, or client revisions..."
                value={verificationNotes}
                onChange={(e) => setVerificationNotes(e.target.value)}
              />
            </div>

            <label className="flex items-center gap-2 text-xs font-medium text-slate-900 cursor-pointer">
              <input
                type="checkbox"
                checked={confirmAccuracy}
                onChange={(e) => setConfirmAccuracy(e.target.checked)}
              />
              <span>
                I confirm that extracted dimensions, floors, and room labels have been manually verified against the original client source drawing.
              </span>
            </label>

            <div className="flex flex-wrap items-center gap-3">
              <Button
                disabled={!confirmAccuracy || verifyMutation.isPending}
                onClick={() => verifyMutation.mutate()}
              >
                <FileCheck2 className="w-4 h-4" />
                <span>{verifyMutation.isPending ? 'Verifying...' : 'Confirm Designer Verification'}</span>
              </Button>

              <Button
                variant="secondary"
                disabled={
                  activeImport.dimensionalAccuracyStatus !== 'DESIGNER_VERIFIED' ||
                  convertMutation.isPending
                }
                onClick={() => convertMutation.mutate()}
              >
                <span>
                  {convertMutation.isPending
                    ? 'Converting...'
                    : 'Convert Verified Model to Editable CAD'}
                </span>
              </Button>
            </div>
          </div>
        </Card>
      )}
    </div>
  );
}
