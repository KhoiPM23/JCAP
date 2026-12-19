import { resolveApiUrl } from '../utils/apiBase';

export class LearnerLearningError extends Error {
  constructor(message: string, public status: number) { super(message); }
}
export function getLearning<T>(path: string, signal?: AbortSignal): Promise<T> {
  return requestLearning<T>('GET', path, signal);
}

export function completeContentStudy(kind: 'vocabulary' | 'grammar', id: number, taskId?: string | null) {
  return requestLearning<boolean>('POST', `recommendations/study/${kind}/${id}${taskId ? '?taskId=' + encodeURIComponent(taskId) : ''}`);
}

async function requestLearning<T>(method: 'GET' | 'POST', path: string, signal?: AbortSignal): Promise<T> {
  const token = localStorage.getItem('jcap_token');
  const response = await fetch(resolveApiUrl(`/api/learning/${path}`), { method, signal, headers: token ? { Authorization: `Bearer ${token}` } : {} });
  const json = await response.json().catch(() => null);
  if (!response.ok || !json?.success) {
    const validation = json?.errors && typeof json.errors === 'object' && !Array.isArray(json.errors) ? Object.values(json.errors).flat().join(' ') : '';
    throw new LearnerLearningError(json?.message || validation || (response.status === 401 ? 'Phiên đăng nhập đã hết hạn. Hãy đăng nhập lại.' : response.status === 404 ? 'Học liệu không còn hiển thị hoặc không tồn tại.' : 'Không tải được học liệu. Vui lòng thử lại.'), response.status);
  }
  return json.data as T;
}
