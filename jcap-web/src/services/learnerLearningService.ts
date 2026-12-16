import { resolveApiUrl } from '../utils/apiBase';

export class LearnerLearningError extends Error {
  constructor(message: string, public status: number) { super(message); }
}
export async function getLearning<T>(path: string, signal?: AbortSignal): Promise<T> {
  const token = localStorage.getItem('jcap_token');
  const response = await fetch(resolveApiUrl(`/api/learning/${path}`), { signal, headers: token ? { Authorization: `Bearer ${token}` } : {} });
  const json = await response.json().catch(() => null);
  if (!response.ok || !json?.success) {
    const validation = json?.errors && typeof json.errors === 'object' && !Array.isArray(json.errors) ? Object.values(json.errors).flat().join(' ') : '';
    throw new LearnerLearningError(json?.message || validation || (response.status === 401 ? 'Phiên đăng nhập đã hết hạn. Hãy đăng nhập lại.' : response.status === 404 ? 'Học liệu không còn hiển thị hoặc không tồn tại.' : 'Không tải được học liệu. Vui lòng thử lại.'), response.status);
  }
  return json.data as T;
}

export async function deferRecommendation(key: string) {
  const token = localStorage.getItem('jcap_token');
  const response = await fetch(resolveApiUrl(`/api/learning/recommendations/deferred/${encodeURIComponent(key)}`), {
    method: 'PUT', headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  if (!response.ok) throw new LearnerLearningError('Chưa thể để sau. Hãy thử lại.', response.status);
}
