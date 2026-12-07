import type { ApiResponse } from '../types/auth';
import type {
  PlacementAssessmentMode,
  PlacementTestStatusDto,
  PlacementTestStartResponseDto,
  PlacementTestMessageRequestDto,
  PlacementTestMessageResponseDto,
  PlacementTestCompleteResponseDto,
  PlacementTestHistoryItemDto,
  PlacementTestHistoryDetailDto,
} from '../types/placementTest';
import { resolveApiUrl } from '../utils/apiBase';

const BASE_URL = resolveApiUrl('/api/placement-test');

class PlacementTestService {
  private inFlightStart: {
    key: string;
    promise: Promise<ApiResponse<PlacementTestStartResponseDto>>;
  } | null = null;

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

  private async parseJsonSafe<T>(response: Response, fallbackData: T): Promise<ApiResponse<T>> {
    const raw = await response.text();
    if (!raw) {
      return {
        success: response.ok,
        message: response.ok ? '' : `Máy chủ phản hồi lỗi (${response.status}).`,
        data: fallbackData,
      };
    }
    try {
      return JSON.parse(raw) as ApiResponse<T>;
    } catch {
      return {
        success: false,
        message: `Máy chủ gặp sự cố khi xử lý yêu cầu (HTTP ${response.status}). Vui lòng thử lại.`,
        data: fallbackData,
      };
    }
  }

  /**
   * Lấy trạng thái Placement Test của người dùng
   */
  public async getStatus(): Promise<ApiResponse<PlacementTestStatusDto>> {
    try {
      const response = await fetch(`${BASE_URL}/status`, {
        method: 'GET',
        headers: this.getHeaders(),
      });
      return await this.parseJsonSafe<PlacementTestStatusDto>(response, null as any);
    } catch (err: any) {
      return {
        success: false,
        message: err.message || 'Không thể kết nối đến máy chủ.',
        data: null as any,
      };
    }
  }

  /**
   * Khởi tạo hoặc tiếp tục phiên Placement Test (0 Credit).
   * Gộp các lời gọi trùng thời điểm (VD: React StrictMode hoặc bấm đúp) để tránh race condition.
   * @param reset Nếu true, hủy bỏ phiên cũ để bắt đầu bài mới
   */
  public async startOrResume(
    reset: boolean = false,
    mode?: PlacementAssessmentMode
  ): Promise<ApiResponse<PlacementTestStartResponseDto>> {
    const dedupKey = `${reset}:${mode ?? ''}`;
    if (this.inFlightStart && this.inFlightStart.key === dedupKey) {
      return this.inFlightStart.promise;
    }

    const params = new URLSearchParams({ reset: String(reset) });
    if (mode) {
      params.set('mode', mode);
    }

    const reqPromise = (async (): Promise<ApiResponse<PlacementTestStartResponseDto>> => {
      try {
        const response = await fetch(`${BASE_URL}/start?${params.toString()}`, {
          method: 'POST',
          headers: this.getHeaders(),
        });
        return await this.parseJsonSafe<PlacementTestStartResponseDto>(response, null as any);
      } catch (err: any) {
        return {
          success: false,
          message: err.message || 'Không thể bắt đầu phiên kiểm tra xếp lớp.',
          data: null as any,
        };
      }
    })();

    this.inFlightStart = { key: dedupKey, promise: reqPromise };
    try {
      return await reqPromise;
    } finally {
      if (this.inFlightStart?.promise === reqPromise) {
        this.inFlightStart = null;
      }
    }
  }

  /**
   * Bỏ qua bài kiểm tra xếp lớp
   */
  public async skip(): Promise<ApiResponse<boolean>> {
    try {
      const response = await fetch(`${BASE_URL}/skip`, {
        method: 'POST',
        headers: this.getHeaders(),
      });
      return await response.json();
    } catch (err: any) {
      return {
        success: false,
        message: err.message || 'Không thể bỏ qua bài kiểm tra.',
        data: false,
      };
    }
  }

  /**
   * Gửi câu trả lời của học viên trong một lượt hội thoại
   */
  public async sendMessage(
    sessionId: number,
    request: PlacementTestMessageRequestDto
  ): Promise<ApiResponse<PlacementTestMessageResponseDto>> {
    try {
      const response = await fetch(`${BASE_URL}/sessions/${sessionId}/messages`, {
        method: 'POST',
        headers: this.getHeaders(),
        body: JSON.stringify(request),
      });
      return await response.json();
    } catch (err: any) {
      return {
        success: false,
        message: err.message || 'Lỗi gửi tin nhắn đến máy chủ.',
        data: null as any,
      };
    }
  }

  /**
   * Hoàn tất phiên kiểm tra và nhận kết quả đánh giá năng lực
   */
  public async complete(sessionId: number): Promise<ApiResponse<PlacementTestCompleteResponseDto>> {
    try {
      const response = await fetch(`${BASE_URL}/sessions/${sessionId}/complete`, {
        method: 'POST',
        headers: this.getHeaders(),
      });
      return await response.json();
    } catch (err: any) {
      return {
        success: false,
        message: err.message || 'Lỗi hoàn tất bài kiểm tra.',
        data: null as any,
      };
    }
  }

  /**
   * Lấy danh sách lịch sử các phiên kiểm tra xếp lớp
   */
  public async getHistoryList(): Promise<ApiResponse<PlacementTestHistoryItemDto[]>> {
    try {
      const response = await fetch(`${BASE_URL}/history`, {
        method: 'GET',
        headers: this.getHeaders(),
      });
      return await response.json();
    } catch (err: any) {
      return {
        success: false,
        message: err.message || 'Không thể tải lịch sử kiểm tra xếp lớp.',
        data: [],
      };
    }
  }

  /**
   * Lấy chi tiết bằng chứng và nhận xét của một phiên cụ thể
   */
  public async getHistoryDetail(sessionId: number): Promise<ApiResponse<PlacementTestHistoryDetailDto>> {
    try {
      const response = await fetch(`${BASE_URL}/history/${sessionId}`, {
        method: 'GET',
        headers: this.getHeaders(),
      });
      return await response.json();
    } catch (err: any) {
      return {
        success: false,
        message: err.message || 'Không thể tải chi tiết phiên kiểm tra.',
        data: null as any,
      };
    }
  }

  private async postSandbox(endpoint: string): Promise<ApiResponse<PlacementTestStatusDto>> {
    try {
      const response = await fetch(`${BASE_URL}/sandbox/${endpoint}`, {
        method: 'POST',
        headers: this.getHeaders(),
      });
      return await this.parseJsonSafe<PlacementTestStatusDto>(response, null as any);
    } catch (err: any) {
      return {
        success: false,
        message: err.message || 'Không thể thực hiện thao tác Sandbox.',
        data: null as any,
      };
    }
  }

  public sandboxUnlockReassessment(): Promise<ApiResponse<PlacementTestStatusDto>> {
    return this.postSandbox('unlock-reassessment');
  }

  public sandboxLockReassessment(): Promise<ApiResponse<PlacementTestStatusDto>> {
    return this.postSandbox('lock-reassessment');
  }

  public sandboxResetDailyPractice(): Promise<ApiResponse<PlacementTestStatusDto>> {
    return this.postSandbox('reset-daily-practice');
  }

  public sandboxResetToNotStarted(): Promise<ApiResponse<PlacementTestStatusDto>> {
    return this.postSandbox('reset-to-not-started');
  }
}

export const placementTestService = new PlacementTestService();
