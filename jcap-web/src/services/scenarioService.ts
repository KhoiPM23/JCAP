import type { ApiResponse } from '../types/auth';
import type { ScenarioDetails, ScenarioListItem, GeneratedLevelContent, ScenarioTopic, AiGeneratedScenario, KnowledgeSearchItem } from '../types/scenarioDetails';
import { resolveApiUrl } from '../utils/apiBase';

const API_BASE_URL = resolveApiUrl('/api/scenarios');

export const scenarioService = {
  async getScenarios(query?: string, topic?: string): Promise<ApiResponse<ScenarioListItem[]>> {
    const token = localStorage.getItem('jcap_token');

    if (!token) {
      return {
        success: false,
        message: 'Chưa đăng nhập. Vui lòng đăng nhập để xem danh sách scenario.',
      };
    }

    try {
      const params = new URLSearchParams();
      if (query && query.trim() !== '') params.set('query', query.trim());
      if (topic && topic.trim() !== '' && topic !== 'ALL') params.set('topic', topic.trim());

      const url = params.toString() ? `${API_BASE_URL}?${params.toString()}` : API_BASE_URL;

      const response = await fetch(url, {
        method: 'GET',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
      });

      const result = (await response.json().catch(() => null)) as ApiResponse<ScenarioListItem[]> | null;

      if (result) {
        return result;
      }

      return {
        success: false,
        message: `Không thể tải danh sách scenario (HTTP ${response.status}).`,
      };
    } catch {
      return {
        success: false,
        message: 'Không thể kết nối đến máy chủ backend để tải danh sách scenario.',
      };
    }
  },

  async getTopics(): Promise<ApiResponse<ScenarioTopic[]>> {
    const token = localStorage.getItem('jcap_token');
    try {
      const response = await fetch(`${API_BASE_URL}/topics`, {
        method: 'GET',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
      });
      const result = (await response.json().catch(() => null)) as ApiResponse<ScenarioTopic[]> | null;
      if (result) return result;
      return { success: false, message: 'Không thể tải danh sách chủ đề kịch bản.' };
    } catch {
      return { success: false, message: 'Lỗi kết nối khi tải chủ đề kịch bản.' };
    }
  },

  async getDetails(scenarioId: number): Promise<ApiResponse<ScenarioDetails>> {
    const token = localStorage.getItem('jcap_token');

    if (!token) {
      return {
        success: false,
        message: 'Chưa đăng nhập. Vui lòng đăng nhập để xem scenario.',
      };
    }

    try {
      const response = await fetch(`${API_BASE_URL}/${scenarioId}`, {
        method: 'GET',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
      });

      const result = (await response.json().catch(() => null)) as ApiResponse<ScenarioDetails> | null;

      if (result) {
        return result;
      }

      return {
        success: false,
        message: `Không thể tải scenario (HTTP ${response.status}).`,
      };
    } catch {
      return {
        success: false,
        message: 'Không thể kết nối đến máy chủ backend để tải scenario.',
      };
    }
  },

  async getAdminScenarios(): Promise<ApiResponse<ScenarioListItem[]>> {
    const token = localStorage.getItem('jcap_token');
    try {
      const response = await fetch(`${API_BASE_URL}/admin/all`, {
        method: 'GET',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
      });
      const result = (await response.json().catch(() => null)) as ApiResponse<ScenarioListItem[]> | null;
      return result || { success: false, message: 'Không thể tải danh sách kịch bản quản trị.' };
    } catch {
      return { success: false, message: 'Lỗi kết nối máy chủ khi lấy danh sách quản trị kịch bản.' };
    }
  },

  async getAiStatus(): Promise<ApiResponse<{ modelId: string; displayName: string; isReady: boolean; mode: string }>> {
    const token = localStorage.getItem('jcap_token');
    try {
      const response = await fetch(resolveApiUrl('/api/admin/scenarios/ai-status'), {
        method: 'GET',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
      });
      const result = (await response.json().catch(() => null)) as ApiResponse<{ modelId: string; displayName: string; isReady: boolean; mode: string }> | null;
      return result || { success: false, message: 'Không thể tải trạng thái AI.' };
    } catch {
      return { success: false, message: 'Lỗi kết nối máy chủ khi lấy trạng thái AI.' };
    }
  },

  async createScenario(payload: any): Promise<ApiResponse<ScenarioDetails>> {
    const token = localStorage.getItem('jcap_token');
    try {
      const response = await fetch(API_BASE_URL, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(payload),
      });
      const result = (await response.json().catch(() => null)) as ApiResponse<ScenarioDetails> | null;
      return result || { success: false, message: 'Không thể tạo kịch bản mới.' };
    } catch {
      return { success: false, message: 'Lỗi kết nối máy chủ khi tạo kịch bản.' };
    }
  },

  async updateScenario(scenarioId: number, payload: any): Promise<ApiResponse<ScenarioDetails>> {
    const token = localStorage.getItem('jcap_token');
    try {
      const response = await fetch(`${API_BASE_URL}/${scenarioId}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(payload),
      });
      const result = (await response.json().catch(() => null)) as ApiResponse<ScenarioDetails> | null;
      return result || { success: false, message: 'Không thể cập nhật kịch bản.' };
    } catch {
      return { success: false, message: 'Lỗi kết nối máy chủ khi cập nhật kịch bản.' };
    }
  },

  async getAdminScenarioDetails(scenarioId: number): Promise<ApiResponse<ScenarioDetails>> {
    const token = localStorage.getItem('jcap_token');
    try {
      const response = await fetch(resolveApiUrl(`/api/admin/scenarios/${scenarioId}`), {
        method: 'GET',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
      });
      const result = (await response.json().catch(() => null)) as ApiResponse<ScenarioDetails> | null;
      return result || { success: false, message: 'Không thể tải chi tiết kịch bản.' };
    } catch {
      return { success: false, message: 'Lỗi kết nối máy chủ khi lấy chi tiết kịch bản.' };
    }
  },

  async generateLevelContent(
    scenarioTitle: string,
    scenarioDescription: string,
    jlptLevel: string,
    missionCount: number = 3,
    vocabularyCount: number = 3,
    grammarCount: number = 3,
    existing?: {
      missions?: { id?: number; content: string; target?: string; intent?: string; conditions?: string[] }[];
      vocabularies?: { id?: number; vocabularyId?: number; word: string; reading?: string; meaning: string }[];
      grammars?: { id?: number; grammarId?: number; pattern: string; meaning: string; exampleSentence?: string }[];
    }
  ): Promise<ApiResponse<GeneratedLevelContent>> {
    const token = localStorage.getItem('jcap_token');
    try {
      const response = await fetch(resolveApiUrl('/api/admin/scenarios/generate-level-content'), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          scenarioTitle,
          scenarioDescription,
          jlptLevel,
          missionCount,
          vocabularyCount,
          grammarCount,
          existingMissions: existing?.missions ?? [],
          existingVocabularies: existing?.vocabularies ?? [],
          existingGrammars: existing?.grammars ?? [],
        }),
      });
      const result = (await response.json().catch(() => null)) as ApiResponse<GeneratedLevelContent> | null;
      return result || { success: false, message: 'Không thể tạo gợi ý nội dung AI.' };
    } catch {
      return { success: false, message: 'Lỗi kết nối khi gọi AI gợi ý nội dung.' };
    }
  },

  async uploadThumbnail(file: File): Promise<ApiResponse<string>> {
    const token = localStorage.getItem('jcap_token');
    try {
      const formData = new FormData();
      formData.append('file', file);

      const response = await fetch(resolveApiUrl('/api/admin/scenarios/upload-thumbnail'), {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
        },
        body: formData,
      });
      const result = (await response.json().catch(() => null)) as ApiResponse<string> | null;
      return result || { success: false, message: 'Không thể tải ảnh lên máy chủ.' };
    } catch {
      return { success: false, message: 'Lỗi kết nối khi tải ảnh.' };
    }
  },

  async aiGenerateScenario(
    prompt: string,
    jlptLevel: string = 'N5',
    topicCode?: string
  ): Promise<ApiResponse<AiGeneratedScenario>> {
    const token = localStorage.getItem('jcap_token');
    try {
      const response = await fetch(resolveApiUrl('/api/admin/scenarios/ai-generate'), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          prompt: prompt.trim(),
          jlptLevel,
          topicCode,
        }),
      });
      const result = (await response.json().catch(() => null)) as ApiResponse<AiGeneratedScenario> | null;
      return result || { success: false, message: 'Không thể sinh kịch bản từ AI.' };
    } catch {
      return { success: false, message: 'Lỗi kết nối khi gọi AI Co-pilot Studio.' };
    }
  },

  async searchKnowledge(
    type: 'vocab' | 'grammar',
    q: string = '',
    level: string = 'ALL',
    limit: number = 15
  ): Promise<ApiResponse<KnowledgeSearchItem[]>> {
    const token = localStorage.getItem('jcap_token');
    try {
      const params = new URLSearchParams({ type, limit: String(limit) });
      if (q.trim()) params.set('q', q.trim());
      if (level && level !== 'ALL') params.set('level', level);

      const response = await fetch(resolveApiUrl(`/api/admin/scenarios/knowledge-search?${params.toString()}`), {
        method: 'GET',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
      });
      const result = (await response.json().catch(() => null)) as ApiResponse<KnowledgeSearchItem[]> | null;
      return result || { success: false, message: 'Không thể tìm kiếm trong Kho học liệu.' };
    } catch {
      return { success: false, message: 'Lỗi kết nối khi tìm kiếm trong Kho học liệu.' };
    }
  },

  async suggestKnowledge(
    payload: {
      scenarioTitle: string;
      scenarioDescription?: string;
      aiPersona?: string;
      missions?: string[];
      jlptLevel: string;
      type: 'vocab' | 'grammar';
      query?: string;
      limit?: number;
      excludeIds?: number[];
      excludeTexts?: string[];
    },
    signal?: AbortSignal
  ): Promise<
    ApiResponse<{
      items: KnowledgeSearchItem[];
      usedAi: boolean;
      fromRepositoryCount?: number;
      fromAiExternalCount?: number;
      cancelled?: boolean;
    }>
  > {
    const token = localStorage.getItem('jcap_token');
    try {
      const response = await fetch(resolveApiUrl('/api/admin/scenarios/suggest-knowledge'), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(payload),
        signal,
      });
      const result = (await response.json().catch(() => null)) as ApiResponse<{
        items: KnowledgeSearchItem[];
        usedAi: boolean;
        fromRepositoryCount?: number;
        fromAiExternalCount?: number;
      }> | null;
      return result || { success: false, message: 'Không thể gợi ý học liệu từ kho và AI.' };
    } catch (err: any) {
      if (err?.name === 'AbortError') {
        return {
          success: false,
          data: { items: [], usedAi: false, cancelled: true },
          message: 'Đã hủy thao tác gợi ý thông minh.',
        };
      }
      return { success: false, message: 'Lỗi kết nối khi gợi ý học liệu.' };
    }
  },

  async deleteScenario(scenarioId: number): Promise<ApiResponse<boolean>> {
    const token = localStorage.getItem('jcap_token');
    try {
      const response = await fetch(`${API_BASE_URL}/${scenarioId}`, {
        method: 'DELETE',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
      });
      const result = (await response.json().catch(() => null)) as ApiResponse<boolean> | null;
      return result || { success: false, message: 'Không thể xóa kịch bản.' };
    } catch {
      return { success: false, message: 'Lỗi kết nối máy chủ khi xóa kịch bản.' };
    }
  },
};
