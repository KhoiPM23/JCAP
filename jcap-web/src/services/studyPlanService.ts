import { resolveApiUrl } from '../utils/apiBase';
import { LearnerLearningError, getLearning } from './learnerLearningService';
import type { AddStudyTask, ChangeStudyTask, SaveStudyPreferences, StudyPlanAdjustment, StudyPlanDashboard, PrepareStudyWeekRequest, StudyWeekOutlook } from '../types/studyPlan';

async function writeStudyPlan<T = StudyPlanDashboard>(path: string, method: 'PUT' | 'POST', body?: unknown, signal?: AbortSignal) {
  const token = localStorage.getItem('jcap_token');
  const response = await fetch(resolveApiUrl(`/api/learning/plan${path}`), {
    method,
    signal,
    headers: {
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(body ? { 'Content-Type': 'application/json' } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const result = await response.json().catch(() => null);
  if (!response.ok || !result?.success) {
    const validation = result?.errors && !Array.isArray(result.errors) && typeof result.errors === 'object'
      ? Object.values(result.errors).flat().join(' ') : '';
    throw new LearnerLearningError(result?.message || validation || 'Không cập nhật được kế hoạch học.', response.status);
  }
  return result.data as T;
}

export const studyPlanService = {
  get(week: string, signal: AbortSignal) {
    return getLearning<StudyPlanDashboard>(`plan?${new URLSearchParams({ week })}`, signal);
  },
  sync(signal: AbortSignal) {
    return writeStudyPlan('/sync', 'POST', undefined, signal);
  },
  pause(revision: string, through: string | null) {
    return writeStudyPlan('/pause', 'PUT', { revision, through });
  },
  save(data: SaveStudyPreferences) {
    return writeStudyPlan('/preferences', 'PUT', data);
  },
  prepareUpcoming(data: PrepareStudyWeekRequest, preview: boolean) {
    return writeStudyPlan<StudyWeekOutlook>(preview ? '/next-week/preview' : '/next-week', 'POST', data);
  },
  applyAdjustment(adjustment: StudyPlanAdjustment, revision: string) {
    return writeStudyPlan('/adjustments', 'POST', {
      revision, code: adjustment.code, basedOnTaskId: adjustment.basedOnTaskId, date: adjustment.scheduledOn,
    });
  },
  add(data: AddStudyTask) {
    return writeStudyPlan('/tasks', 'POST', data);
  },
  change(id: string, data: ChangeStudyTask) {
    return writeStudyPlan(`/tasks/${encodeURIComponent(id)}`, 'POST', data);
  },
};
