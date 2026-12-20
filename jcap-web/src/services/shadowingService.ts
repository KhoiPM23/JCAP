import type { ApiResponse } from '../types/auth';
import type {
  ShadowingDialogueItem,
  ShadowingDialogueDetail,
  ShadowingFilterParams,
  ShadowingSessionCompletePayload,
  ShadowingSessionCompleteResult,
  ShadowingPracticeSessionRecord,
  ShadowingAudioEvaluationResult,
  ShadowingServerProgress,
  ShadowingSessionSummary,
  StartShadowingProgressPayload,
  FuriganaSegment,
  ShadowingRecommendation,
  ShadowingSessionAiReview,
} from '../types/shadowing';

import type { ClientRecognitionSnapshot } from '../utils/speechTranscriptCollector';
import { fileExtensionForMime } from '../utils/recordingMime';
import { resolveApiUrl } from '../utils/apiBase';

const BASE_URL = resolveApiUrl('/api/shadowing');

export interface ShadowingEvaluateAudioEvidence {
  /** Câu đang luyện: backend lấy câu mẫu từ CSDL và lưu kết quả chấm để đưa vào lịch sử. */
  sentenceId?: number;
  clientRecognition?: ClientRecognitionSnapshot;
  audioGateStatus?: 'good' | 'acceptable' | 'needs_retry' | 'unmeasured';
  audioGateDetail?: string;
  durationMs?: number;
  /** Bản ghi đã xuất WAV PCM 16-bit mono 16 kHz để backend đo nhịp nói (tùy chọn). */
  analysisWav?: Blob | null;
  /** Giọng VOICEVOX người học đã nghe làm mẫu, để backend so nhịp nói với đúng giọng đó. */
  referenceSpeakerId?: number | null;
  /** Tốc độ phát giọng mẫu người học đã chọn khi nghe (vd. 0.75), để backend so nhịp nói với đúng tốc độ đó. */
  referencePlaybackRate?: number | null;
  /** Phiên luyện ở server mà lần chấm này thuộc về. */
  progressId?: string | null;
  /** Mã của MỘT lần bấm "Gửi chấm"; gửi lại cùng mã thì backend trả kết quả đã lưu, không chấm/lưu thêm. */
  clientSubmissionId?: string | null;
  /** Hủy request (giới hạn thời gian chờ chấm). */
  signal?: AbortSignal;
}

class ShadowingService {
  private getHeaders(): HeadersInit {
    const token = localStorage.getItem('jcap_token');
    const headers: HeadersInit = {
      'Content-Type': 'application/json',
    };
    if (token) {
      headers['Authorization'] = `Bearer ${token}`;
    }
    return headers;
  }

  /**
   * UC-25 & UC-26: Lấy danh mục bài học Shadowing thực tế từ Backend Database
   * Đồng bộ 100% với các bài do Admin tạo từ trang quản trị.
   */
  public async getCatalog(params?: ShadowingFilterParams): Promise<ApiResponse<ShadowingDialogueItem[]>> {
    try {
      const searchParams = new URLSearchParams();
      if (params?.keyword) searchParams.append('keyword', params.keyword);
      if (params?.jlptLevel && params.jlptLevel !== 'ALL') searchParams.append('jlptLevel', params.jlptLevel);
      if (params?.scenarioId) searchParams.append('scenarioId', params.scenarioId.toString());

      const url = `${BASE_URL}${searchParams.toString() ? `?${searchParams.toString()}` : ''}`;
      const response = await fetch(url, {
        method: 'GET',
        headers: this.getHeaders(),
      });

      if (!response.ok) {
        const err = await response.json().catch(() => null);
        return {
          success: false,
          message: err?.message || `Lỗi tải danh mục bài học (${response.status}).`,
          data: [],
        };
      }

      return await response.json();
    } catch {
      return {
        success: false,
        message: 'Không thể kết nối đến máy chủ backend.',
        data: [],
      };
    }
  }

  /**
   * UC-27: Lấy chi tiết bài học Shadowing kèm danh sách câu thoại thực tế từ Database
   */
  public async getDetail(id: number): Promise<ApiResponse<ShadowingDialogueDetail>> {
    try {
      const response = await fetch(`${BASE_URL}/${id}`, {
        method: 'GET',
        headers: this.getHeaders(),
      });

      if (!response.ok) {
        const err = await response.json().catch(() => null);
        return {
          success: false,
          message: err?.message || `Không tìm thấy bài học Shadowing với Id = ${id}.`,
        };
      }

      return await response.json();
    } catch {
      return {
        success: false,
        message: 'Không thể kết nối đến máy chủ backend để lấy bài học.',
      };
    }
  }

  /**
   * Lưu lại tiến trình hoàn thành buổi luyện tập
   */
  public async completeSession(payload: ShadowingSessionCompletePayload): Promise<ApiResponse<ShadowingSessionCompleteResult>> {
    try {
      const response = await fetch(`${BASE_URL}/session/complete`, {
        method: 'POST',
        headers: this.getHeaders(),
        body: JSON.stringify(payload),
      });

      if (response.ok) {
        return await response.json();
      }
      const err = await response.json().catch(() => null);
      return {
        success: false,
        message: err?.message || 'Không thể lưu kết quả buổi luyện tập.',
      };
    } catch {
      return {
        success: false,
        message: 'Không thể kết nối máy chủ để lưu kết quả buổi luyện tập.',
      };
    }
  }

  /** Lịch sử các buổi luyện đã hoàn thành của người dùng (lưu ở backend, mới nhất trước). */
  public async getHistory(): Promise<ApiResponse<ShadowingPracticeSessionRecord[]>> {
    try {
      const response = await fetch(`${BASE_URL}/history`, { headers: this.getHeaders() });
      if (response.ok) {
        return await response.json();
      }
      const err = await response.json().catch(() => null);
      return { success: false, message: err?.message || 'Không thể tải lịch sử luyện tập.' };
    } catch {
      return { success: false, message: 'Không thể kết nối máy chủ để tải lịch sử luyện tập.' };
    }
  }

  public async evaluateAudio(
    audioBlob: Blob,
    targetText: string,
    evidence: ShadowingEvaluateAudioEvidence = {},
  ): Promise<ApiResponse<ShadowingAudioEvaluationResult>> {
    try {
      const formData = new FormData();
      formData.append('audio', audioBlob, `recording.${fileExtensionForMime(audioBlob.type)}`);
      formData.append('targetText', targetText);
      if (evidence.sentenceId != null) formData.append('sentenceId', String(evidence.sentenceId));

      const rec = evidence.clientRecognition;
      if (rec) {
        formData.append('clientRecognitionStatus', rec.status);
        // Chỉ gửi transcript khi đã chốt; không bao giờ gửi interim.
        if (rec.status === 'final' && rec.transcript) formData.append('clientTranscript', rec.transcript);
        if (rec.error) formData.append('clientRecognitionError', rec.error);
      }
      if (evidence.audioGateStatus) formData.append('audioGateStatus', evidence.audioGateStatus);
      if (evidence.audioGateDetail) formData.append('audioGateDetail', evidence.audioGateDetail);
      if (evidence.durationMs != null) formData.append('durationMs', String(Math.round(evidence.durationMs)));
      if (evidence.analysisWav) formData.append('analysisWav', evidence.analysisWav, 'analysis.wav');
      if (evidence.referenceSpeakerId != null) formData.append('referenceSpeakerId', String(evidence.referenceSpeakerId));
      if (evidence.referencePlaybackRate != null) formData.append('referencePlaybackRate', String(evidence.referencePlaybackRate));
      if (evidence.progressId) formData.append('progressId', evidence.progressId);
      if (evidence.clientSubmissionId) formData.append('clientSubmissionId', evidence.clientSubmissionId);

      const token = localStorage.getItem('jcap_token');
      const headers: HeadersInit = {};
      if (token) {
        headers['Authorization'] = `Bearer ${token}`;
      }

      const response = await fetch(`${BASE_URL}/evaluate-audio`, {
        method: 'POST',
        headers,
        body: formData,
        signal: evidence.signal,
      });

      if (response.status === 401) {
        return { success: false, message: 'Phiên đăng nhập đã hết hạn. Hãy đăng nhập lại để tiếp tục chấm điểm.' };
      }
      if (response.status === 429) {
        return { success: false, message: 'Bạn thao tác quá nhanh. Hãy chờ vài giây rồi thử lại.' };
      }
      if (!response.ok) {
        return { success: false, message: 'Lỗi máy chủ khi đánh giá âm thanh. Điểm chưa được ghi nhận.' };
      }

      return await response.json();
    } catch (err) {
      const aborted = (err as { name?: string } | null)?.name === 'AbortError';
      return {
        success: false,
        message: aborted
          ? 'Chấm điểm quá lâu chưa có kết quả. Hãy bấm "Gửi lại" (bản ghi vẫn được giữ).'
          : 'Không thể kết nối tới máy chủ. Điểm chưa được ghi nhận.',
      };
    }
  }

  // ---- Phiên luyện ở server (nguồn chính thức của tiến độ) ----

  private async progressRequest<T>(url: string, init: RequestInit, failMessage: string): Promise<ApiResponse<T>> {
    try {
      const response = await fetch(resolveApiUrl(url), { ...init, headers: this.getHeaders() });
      const body = await response.json().catch(() => null);
      if (response.ok && body) return body as ApiResponse<T>;
      return { success: false, message: body?.message || failMessage };
    } catch {
      return { success: false, message: 'Không thể kết nối máy chủ để đồng bộ tiến độ luyện tập.' };
    }
  }

  /** Bắt đầu hoặc tiếp tục phiên luyện (server trả phiên đang luyện nếu đã có; restart = làm lại từ đầu). */
  public startProgress(payload: StartShadowingProgressPayload): Promise<ApiResponse<ShadowingServerProgress>> {
    return this.progressRequest('/api/shadowing/progress', { method: 'POST', body: JSON.stringify(payload) },
      'Không bắt đầu được phiên luyện.');
  }

  /** Gợi ý luyện tập theo quy tắc từ các lỗi lặp lại gần đây (bỏ qua bài vừa luyện). */
  public getRecommendations(excludeDialogueId?: number): Promise<ApiResponse<ShadowingRecommendation>> {
    const query = excludeDialogueId != null ? `?excludeDialogueId=${excludeDialogueId}` : '';
    return this.progressRequest(`/api/shadowing/recommendations${query}`, { method: 'GET' }, 'Không tải được gợi ý luyện tập.');
  }

  /** Nhận xét tổng hợp buổi luyện do AI viết từ số liệu đã đo (chỉ tạo khi người học bấm; không lưu, miễn phí). */
  public createSessionAiReview(sessionId: string): Promise<ApiResponse<ShadowingSessionAiReview>> {
    return this.progressRequest(`/api/shadowing/history/${sessionId}/ai-review`, { method: 'POST' },
      'Chưa tạo được nhận xét lúc này. Hãy thử lại sau ít phút.');
  }

  /** Furigana các câu của bài (theo Id câu); câu chưa có dữ liệu thì không có trong kết quả. */
  public async getFurigana(dialogueId: number): Promise<Map<number, FuriganaSegment[]>> {
    const res = await this.progressRequest<Record<string, FuriganaSegment[]>>(
      `/api/shadowing/${dialogueId}/furigana`, { method: 'GET' }, 'Không tải được furigana.');
    const map = new Map<number, FuriganaSegment[]>();
    if (res.success && res.data) for (const [id, segments] of Object.entries(res.data)) map.set(Number(id), segments);
    return map;
  }

  /** Phiên đang luyện gần nhất (cho "Tiếp tục"); data = null nếu không có. */
  public getLatestProgress(): Promise<ApiResponse<ShadowingServerProgress | null>> {
    return this.progressRequest('/api/shadowing/progress/latest', { method: 'GET' }, 'Không tải được phiên đang luyện.');
  }

  public async waitForProgress(id: string, after: number, signal: AbortSignal) {
    const response = await fetch(resolveApiUrl(`/api/shadowing/progress/${encodeURIComponent(id)}/updates?after=${after}`), {
      headers: this.getHeaders(), signal, cache: 'no-store',
    });
    if (response.status === 204) return null;
    if ([401, 403, 404].includes(response.status)) return 'closed' as const;
    if (!response.ok) throw new Error('Không tải được tiến độ.');
    return await response.json() as { version: number; progress: ShadowingServerProgress };
  }

  public getSavedSession(id: string, signal: AbortSignal) {
    return this.progressRequest<{ summary: ShadowingSessionSummary; session: ShadowingPracticeSessionRecord }>(
      `/api/shadowing/history/${encodeURIComponent(id)}`, { method: 'GET', signal }, 'Không tải được buổi luyện.');
  }

  /** Cập nhật vị trí câu đang luyện. */
  public updateProgress(progressId: string, currentSentenceIndex: number): Promise<ApiResponse<ShadowingServerProgress>> {
    return this.progressRequest(`/api/shadowing/progress/${encodeURIComponent(progressId)}`,
      { method: 'PUT', body: JSON.stringify({ currentSentenceIndex }) }, 'Không lưu được vị trí luyện.');
  }
}

export const shadowingService = new ShadowingService();

