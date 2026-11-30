import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, CheckCircle2 } from 'lucide-react';
import type {
  BuildingRequirementsData,
  DesignAlternativeRecord,
  FloorCapMode,
  PlotData,
  ProjectRecord,
  ProjectRevisionRecord,
  SiteAnalysisResultData,
  ValidationResultData,
  VastuProfileData,
} from '@orvexa/shared-types';
import { api } from '../../lib/api';
import { AppShell } from '../../app/layouts/AppShell';
import { Card } from '../../components/ui/primitives';
import { PlotEditorStep } from '../plot-editor/PlotEditorStep';
import { RoadsNeighborsStep } from '../plot-editor/RoadsNeighborsStep';
import { RequirementsStep } from '../requirements/RequirementsStep';
import { VastuStep } from '../vastu/VastuStep';
import { SiteAnalysisStep } from '../site-analysis/SiteAnalysisStep';
import { DesignGenerationStep } from '../design-generation/DesignGenerationStep';
import { DesignComparisonStep } from '../design-comparison/DesignComparisonStep';
import { CadEditorStep } from '../cad-editor/CadEditorStep';
import { Model3DViewer } from '../viewer-3d/Model3DViewer';
import { ValidationElevationsStep } from '../validation/ValidationElevationsStep';
import { SchedulesEstimationStep } from '../estimation/SchedulesEstimationStep';
import { ExportsStep } from '../exports/ExportsStep';

interface ProjectDetailPayload {
  project: ProjectRecord;
  hasPlot: boolean;
  hasRequirements: boolean;
  hasVastu: boolean;
  hasSiteAnalysis: boolean;
  designCount: number;
  drawingCount: number;
  latestValidation: ValidationResultData | null;
  revisions: ProjectRevisionRecord[];
}

const WORKFLOW_STEPS = [
  { id: 1, label: '1. Project Info & Docs' },
  { id: 2, label: '2. Plot Geometry' },
  { id: 3, label: '3. Roads & Neighbors' },
  { id: 4, label: '4. Requirements' },
  { id: 5, label: '5. Vastu (Advisory)' },
  { id: 6, label: '6. Site Analysis' },
  { id: 7, label: '7. Generate Designs' },
  { id: 8, label: '8. Compare & Select' },
  { id: 9, label: '9. CAD Editor' },
  { id: 10, label: '10. 3D BIM View' },
  { id: 11, label: '11. Validation & Views' },
  { id: 12, label: '12. Schedules & Estimate' },
  { id: 13, label: '13. PDF / DXF / IFC' },
] as const;

export function ProjectWorkflowPage() {
  const { id } = useParams<{ id: string }>();
  const projectId = id!;
  const [step, setStep] = useState<number>(2);

  const detailQuery = useQuery({
    queryKey: ['project', projectId],
    queryFn: () => api.get<ProjectDetailPayload>(`/projects/${projectId}`),
  });

  const plotQuery = useQuery({
    queryKey: ['project-plot', projectId],
    queryFn: () => api.get<PlotData | null>(`/projects/${projectId}/plot`),
  });

  const reqQuery = useQuery({
    queryKey: ['project-requirements', projectId],
    queryFn: () =>
      api.get<{
        requirements: BuildingRequirementsData | null;
        vastu: VastuProfileData;
        floorCapMode: FloorCapMode;
      }>(`/projects/${projectId}/requirements`),
  });

  const siteQuery = useQuery({
    queryKey: ['project-site-analysis', projectId],
    queryFn: () => api.get<SiteAnalysisResultData | null>(`/projects/${projectId}/site-analysis`),
  });

  const designsQuery = useQuery({
    queryKey: ['project-designs', projectId],
    queryFn: () => api.get<DesignAlternativeRecord[]>(`/projects/${projectId}/designs`),
  });

  if (detailQuery.isLoading) {
    return (
      <AppShell title="Loading Project...">
        <Card className="p-6 text-sm text-slate-500">Loading project workspace...</Card>
      </AppShell>
    );
  }

  if (detailQuery.error || !detailQuery.data) {
    return (
      <AppShell title="Project Not Found">
        <Card className="p-6 space-y-3 text-sm text-red-700">
          <div>Unable to load project or insufficient permissions.</div>
          <Link to="/projects" className="text-blue-700 underline text-xs">
            Back to Projects Directory
          </Link>
        </Card>
      </AppShell>
    );
  }

  const { project, hasPlot, hasRequirements, hasSiteAnalysis, latestValidation } = detailQuery.data;
  const plot = plotQuery.data ?? null;
  const requirements = reqQuery.data?.requirements ?? null;
  const vastu = reqQuery.data?.vastu ?? null;
  const floorCapMode = reqQuery.data?.floorCapMode ?? 'GROUND_PLUS_FIVE';
  const siteAnalysis = siteQuery.data ?? null;
  const alternatives = designsQuery.data ?? [];

  const isStepDone = (s: number) => {
    if (s === 1) return true;
    if (s === 2) return hasPlot;
    if (s === 3) return hasPlot;
    if (s === 4) return hasRequirements;
    if (s === 5) return detailQuery.data.hasVastu;
    if (s === 6) return hasSiteAnalysis;
    if (s === 7) return alternatives.length > 0;
    if (s === 8) return Boolean(project.selectedDesignId);
    if (s === 9) return detailQuery.data.drawingCount > 0;
    if (s === 10) return detailQuery.data.drawingCount > 0;
    if (s === 11) return Boolean(latestValidation);
    if (s === 12) return detailQuery.data.drawingCount > 0;
    return false;
  };

  return (
    <AppShell
      title={`${project.code} · ${project.name}`}
      primaryAction={
        <Link
          to="/projects"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 hover:text-slate-900 border border-slate-300 rounded-md px-3 py-1.5 bg-white"
        >
          <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
          <span>All Projects</span>
        </Link>
      }
    >
      <div className="space-y-5">
        {/* Project Context Strip */}
        <Card className="px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="text-slate-700">
            <span className="font-semibold text-slate-900">{project.location}</span> · {project.district},{' '}
            {project.state} · {project.localAuthority}
          </div>
          <div className="font-mono text-slate-600">
            Status: {project.status.replace(/_/g, ' ')} · Admin: {project.assignedAdminName || 'Unassigned'}
          </div>
        </Card>

        {/* 11-Step Workflow Navigation */}
        <nav aria-label="Project engineering workflow steps">
          <div className="flex flex-wrap items-center gap-1.5">
            {WORKFLOW_STEPS.map((ws) => {
              const active = step === ws.id;
              const done = isStepDone(ws.id);
              return (
                <button
                  key={ws.id}
                  type="button"
                  onClick={() => setStep(ws.id)}
                  className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                    active
                      ? 'bg-blue-700 text-white'
                      : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  {done && !active && (
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" aria-hidden="true" />
                  )}
                  <span>{ws.label}</span>
                </button>
              );
            })}
          </div>
        </nav>

        {/* Active Step View */}
        {step === 1 && (
          <PlotEditorStep
            project={project}
            plot={plot}
            activeStep={1}
            onSavedStep1={() => setStep(2)}
          />
        )}
        {step === 2 && (
          <PlotEditorStep
            project={project}
            plot={plot}
            activeStep={2}
            onSavedStep2={() => setStep(3)}
          />
        )}
        {step === 3 && (
          <RoadsNeighborsStep projectId={projectId} plot={plot} onSaved={() => setStep(4)} />
        )}
        {step === 4 && (
          <RequirementsStep
            projectId={projectId}
            buildingType={project.buildingType}
            requirements={requirements}
            floorCapMode={floorCapMode}
            onSaved={() => setStep(5)}
          />
        )}
        {step === 5 && (
          <VastuStep projectId={projectId} vastu={vastu} onSaved={() => setStep(6)} />
        )}
        {step === 6 && (
          <SiteAnalysisStep
            projectId={projectId}
            analysis={siteAnalysis}
            hasPlot={hasPlot}
            onContinue={() => setStep(7)}
          />
        )}
        {step === 7 && (
          <DesignGenerationStep
            projectId={projectId}
            hasPlot={hasPlot}
            hasRequirements={hasRequirements}
            alternatives={alternatives}
            onGenerated={() => setStep(8)}
            onGoToComparison={() => setStep(8)}
          />
        )}
        {step === 8 && (
          <DesignComparisonStep
            projectId={projectId}
            plot={plot}
            alternatives={alternatives}
            onSelectedForCad={() => setStep(9)}
          />
        )}
        {step === 9 && (
          <CadEditorStep
            projectId={projectId}
            plot={plot}
            onContinueToValidation={() => setStep(10)}
          />
        )}
        {step === 10 && <Model3DViewer projectId={projectId} plot={plot} />}
        {step === 11 && (
          <ValidationElevationsStep
            projectId={projectId}
            plot={plot}
            latestValidation={latestValidation}
            onContinueToExport={() => setStep(13)}
          />
        )}
        {step === 12 && (
          <SchedulesEstimationStep projectId={projectId} projectCode={project.code} />
        )}
        {step === 13 && <ExportsStep projectId={projectId} />}
      </div>
    </AppShell>
  );
}
