import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Cpu, Sparkles } from 'lucide-react';
import type { DesignAlternativeRecord } from '@orvexa/shared-types';
import { api, ApiRequestError } from '../../lib/api';
import { Button, Card, Label, Select } from '../../components/ui/primitives';

export function DesignGenerationStep({
  projectId,
  hasPlot,
  hasRequirements,
  alternatives,
  onGenerated,
  onGoToComparison,
}: {
  projectId: string;
  hasPlot: boolean;
  hasRequirements: boolean;
  alternatives: DesignAlternativeRecord[];
  onGenerated?: () => void;
  onGoToComparison?: () => void;
}) {
  const queryClient = useQueryClient();
  const [mode, setMode] = useState<'DETERMINISTIC_PACKING' | 'AI_WITH_VALIDATION'>(
    'DETERMINISTIC_PACKING',
  );
  const [requestedCount, setRequestedCount] = useState<number>(3);
  const [promptInstructions, setPromptInstructions] = useState<string>('');
  const [rejectionInfo, setRejectionInfo] = useState<{
    rejectedCount: number;
    reasons: string[];
  } | null>(null);

  const generateMutation = useMutation({
    mutationFn: () =>
      api.post<{
        alternatives: DesignAlternativeRecord[];
        rejectedCount: number;
        rejectionReasons: string[];
      }>(`/projects/${projectId}/designs/generate`, {
        mode,
        requestedCount,
        promptInstructions: promptInstructions.trim() || undefined,
      }),
    onSuccess: (res) => {
      setRejectionInfo({
        rejectedCount: res.rejectedCount,
        reasons: res.rejectionReasons,
      });
      void queryClient.invalidateQueries({ queryKey: ['project-designs', projectId] });
      void queryClient.invalidateQueries({ queryKey: ['project', projectId] });
      onGenerated?.();
    },
  });

  if (!hasPlot || !hasRequirements) {
    return (
      <Card className="p-6 text-sm text-amber-800 bg-amber-50 border-amber-200">
        Complete Step 2 (Plot Geometry) and Step 4 (Building Requirements) before generating architectural design alternatives.
      </Card>
    );
  }

  return (
    <div className="space-y-5">
      <Card className="p-6 max-w-3xl space-y-5">
        <div>
          <h2 className="text-sm font-semibold text-slate-900">
            Step 7 · Design Synthesis & Deterministic Validation Pipeline
          </h2>
          <p className="text-xs text-slate-500 mt-1">
            Generates up to 5 ranked floor-plan alternatives within the verified/evaluated buildable setback envelope, checking room overlaps, wall connectivity, coverage, and Vastu alignment.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <button
            type="button"
            onClick={() => setMode('DETERMINISTIC_PACKING')}
            className={`text-left p-4 rounded-lg border transition-colors cursor-pointer ${
              mode === 'DETERMINISTIC_PACKING'
                ? 'border-blue-600 bg-blue-50/70'
                : 'border-slate-200 hover:bg-slate-50'
            }`}
          >
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-900">
              <Cpu className="w-4 h-4 text-blue-700" aria-hidden="true" />
              <span>Deterministic Envelope Packing Solver</span>
            </div>
            <p className="text-xs text-slate-600 mt-1.5">
              Zero external API dependency. Packs all requested rooms across floors strictly inside setback-derived bounds with automatic wall, door, and window generation.
            </p>
          </button>

          <button
            type="button"
            onClick={() => setMode('AI_WITH_VALIDATION')}
            className={`text-left p-4 rounded-lg border transition-colors cursor-pointer ${
              mode === 'AI_WITH_VALIDATION'
                ? 'border-blue-600 bg-blue-50/70'
                : 'border-slate-200 hover:bg-slate-50'
            }`}
          >
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-900">
              <Sparkles className="w-4 h-4 text-blue-700" aria-hidden="true" />
              <span>Gemini AI Spatial Synthesis + Validation</span>
            </div>
            <p className="text-xs text-slate-600 mt-1.5">
              Uses server-side Gemini structured JSON synthesis with strict Zod schema validation and geometric boundary rejection. Requires GEMINI_API_KEY configured on the server.
            </p>
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-end">
          <div className="md:col-span-5">
            <Label htmlFor="gen-count">Alternatives to Generate</Label>
            <Select
              id="gen-count"
              value={requestedCount}
              onChange={(e) => setRequestedCount(Number(e.target.value))}
            >
              <option value={1}>1 Alternative</option>
              <option value={2}>2 Alternatives</option>
              <option value={3}>3 Alternatives (Recommended)</option>
              <option value={4}>4 Alternatives</option>
              <option value={5}>5 Alternatives</option>
            </Select>
          </div>
          <div className="md:col-span-7">
            <Label htmlFor="gen-prompt">Additional Architectural Guidance (Optional)</Label>
            <input
              id="gen-prompt"
              value={promptInstructions}
              onChange={(e) => setPromptInstructions(e.target.value)}
              placeholder="e.g., Prioritize double-height dining and shaded SE kitchen courtyard..."
              className="flex h-9 w-full rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-900"
            />
          </div>
        </div>

        {generateMutation.isError && (
          <div className="text-xs text-red-700 bg-red-50 border border-red-200 rounded p-3">
            {generateMutation.error instanceof ApiRequestError
              ? generateMutation.error.message
              : 'Design generation failed.'}
          </div>
        )}

        {rejectionInfo && rejectionInfo.rejectedCount > 0 && (
          <div className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded p-3 space-y-1">
            <div className="font-semibold">
              {rejectionInfo.rejectedCount} invalid candidate(s) rejected by deterministic geometry guard:
            </div>
            {rejectionInfo.reasons.map((r, i) => (
              <div key={i}>· {r}</div>
            ))}
          </div>
        )}

        <div className="flex flex-wrap items-center gap-3">
          <Button onClick={() => generateMutation.mutate()} disabled={generateMutation.isPending}>
            {generateMutation.isPending
              ? 'Generating & Validating Plans...'
              : `Generate ${requestedCount} Design Alternative${requestedCount > 1 ? 's' : ''}`}
          </Button>
          {alternatives.length > 0 && onGoToComparison && (
            <Button variant="outline" onClick={onGoToComparison}>
              Compare {alternatives.length} Generated Alternatives
            </Button>
          )}
        </div>
      </Card>
    </div>
  );
}
