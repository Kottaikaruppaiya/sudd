import crypto from 'node:crypto';
import type { BackgroundJobRecord, JobType } from '@orvexa/shared-types';
import { db } from '../database/local-store.ts';

export async function runTrackedJob<T>(
  projectId: string | null,
  jobType: JobType,
  worker: (updateProgress: (pct: number) => void) => Promise<{ resultRefId?: string; output: T }>,
): Promise<{ job: BackgroundJobRecord; output: T }> {
  const jobId = crypto.randomUUID();
  const now = new Date().toISOString();

  const initialJob: BackgroundJobRecord = {
    id: jobId,
    projectId,
    jobType,
    status: 'RUNNING',
    progress: 10,
    attempts: 1,
    maxAttempts: 3,
    startedAt: now,
    completedAt: null,
    errorDetails: null,
    resultRefId: null,
    createdAt: now,
  };

  db.mutate((draft) => {
    draft.backgroundJobs.unshift(initialJob);
    if (draft.backgroundJobs.length > 200) {
      draft.backgroundJobs = draft.backgroundJobs.slice(0, 200);
    }
  });

  try {
    const res = await worker((pct) => {
      db.mutate((draft) => {
        const j = draft.backgroundJobs.find((x) => x.id === jobId);
        if (j) j.progress = Math.min(99, Math.max(0, Math.round(pct)));
      });
    });

    const completedAt = new Date().toISOString();
    const finalJob = db.mutate((draft) => {
      const j = draft.backgroundJobs.find((x) => x.id === jobId)!;
      j.status = 'COMPLETED';
      j.progress = 100;
      j.completedAt = completedAt;
      j.resultRefId = res.resultRefId ?? null;
      return { ...j };
    });

    return { job: finalJob, output: res.output };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Unknown background job failure';
    db.mutate((draft) => {
      const j = draft.backgroundJobs.find((x) => x.id === jobId);
      if (j) {
        j.status = 'FAILED';
        j.completedAt = new Date().toISOString();
        j.errorDetails = msg;
      }
    });
    throw err;
  }
}
