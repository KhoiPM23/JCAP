import type { ApiResponse } from '../types/auth';
import type {
  CreditPackage,
  PurchaseCreditResponse,
  CreditHistoryResponse,
  CreditTransaction,
  UserQuota,
  AutoUseExtraCreditsResponse,
} from '../types/credit';
import { resolveApiUrl } from '../utils/apiBase';

const BASE_URL = resolveApiUrl('/api/credits');

class CreditService {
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
   * UC11: Lấy danh sách các gói nạp credit đang hoạt động
   */
  public async getPackages(): Promise<ApiResponse<CreditPackage[]>> {
    try {
      const response = await fetch(`${BASE_URL}/packages`, {
        method: 'GET',
        headers: this.getHeaders(),
      });

      if (response.ok) {
        return await response.json();
      }

      const errData = await response.json().catch(() => null);
      return {
        success: false,
        message: errData?.message || `Lỗi tải danh sách gói credit (${response.status})`,
      };
    } catch {
      return {
        success: false,
        message: 'Không thể kết nối đến máy chủ. Vui lòng kiểm tra lại dịch vụ.',
      };
    }
  }

  /**
   * Lấy thống kê số lượt mua thành công của các gói hội viên tháng
   */
  public async getSubscriptionPopularity(): Promise<ApiResponse<Record<string, number>>> {
    try {
      const response = await fetch(`${BASE_URL}/subscription-popularity`, {
        method: 'GET',
        headers: this.getHeaders(),
      });

      if (response.ok) {
        return await response.json();
      }

      return {
        success: false,
        message: `Lỗi tải thống kê gói hội viên (${response.status})`,
      };
    } catch {
      return {
        success: false,
        message: 'Không thể kết nối đến máy chủ.',
      };
    }
  }

  /**
   * UC12: Mua gói credit (Hỗ trợ cả Mock và Link PayOS thật)
   */
  public async purchasePackage(packageId: number): Promise<ApiResponse<PurchaseCreditResponse>> {
    const token = localStorage.getItem('jcap_token');
    if (!token) {
      return {
        success: false,
        message: 'Vui lòng đăng nhập để thực hiện nạp credit.',
      };
    }

    try {
      const response = await fetch(`${BASE_URL}/purchase`, {
        method: 'POST',
        headers: this.getHeaders(),
        body: JSON.stringify({ packageId }),
      });

      if (response.ok) {
        const result: ApiResponse<PurchaseCreditResponse> = await response.json();
        // Nếu nạp thành công ở chế độ Mock và có số dư mới, tự động đồng bộ session user
        if (result.success && result.data?.newCreditBalance !== undefined) {
          this.updateLocalCreditBalance(result.data.newCreditBalance);
        }
        return result;
      }

      if (response.status === 401) {
        return {
          success: false,
          message: 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.',
        };
      }

      const errData = await response.json().catch(() => null);
      return {
        success: false,
        message: errData?.message || `Yêu cầu nạp credit thất bại (${response.status})`,
        errors: errData?.errors,
      };
    } catch {
      return {
        success: false,
        message: 'Không thể kết nối đến máy chủ thanh toán.',
      };
    }
  }

  /**
   * Mua gói hội viên tháng (Subscription Plan) qua PayOS
   */
  public async purchaseSubscriptionPlan(plan: {
    id: string;
    name: string;
    creditsAmount: number;
    fiveHourQuota: number;
    price: number;
  }): Promise<ApiResponse<PurchaseCreditResponse>> {
    const token = localStorage.getItem('jcap_token');
    if (!token) {
      return {
        success: false,
        message: 'Vui lòng đăng nhập để nâng cấp gói dịch vụ.',
      };
    }

    try {
      const response = await fetch(`${BASE_URL}/purchase-subscription`, {
        method: 'POST',
        headers: this.getHeaders(),
        body: JSON.stringify({
          planId: plan.id,
          planName: plan.name,
          creditsAmount: plan.creditsAmount,
          fiveHourQuota: plan.fiveHourQuota,
          price: plan.price,
        }),
      });

      if (response.ok) {
        return await response.json();
      }

      if (response.status === 401) {
        return {
          success: false,
          message: 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.',
        };
      }

      const errData = await response.json().catch(() => null);
      return {
        success: false,
        message: errData?.message || `Yêu cầu đăng ký gói tháng thất bại (${response.status})`,
        errors: errData?.errors,
      };
    } catch {
      return {
        success: false,
        message: 'Không thể kết nối đến máy chủ thanh toán.',
      };
    }
  }

  /**
   * UC13: Lấy lịch sử biến động số dư / giao dịch nạp credit
   */
  public async getHistory(page: number = 1, pageSize: number = 10): Promise<ApiResponse<CreditHistoryResponse>> {
    const token = localStorage.getItem('jcap_token');
    if (!token) {
      return {
        success: false,
        message: 'Vui lòng đăng nhập để xem lịch sử giao dịch.',
      };
    }

    try {
      const response = await fetch(`${BASE_URL}/history?page=${page}&pageSize=${pageSize}`, {
        method: 'GET',
        headers: this.getHeaders(),
      });

      if (response.ok) {
        const result: ApiResponse<CreditHistoryResponse> = await response.json();
        if (result.success && result.data?.currentCreditBalance !== undefined) {
          this.updateLocalCreditBalance(result.data.currentCreditBalance);
        }
        return result;
      }

      const errData = await response.json().catch(() => null);
      return {
        success: false,
        message: errData?.message || `Lỗi tải lịch sử giao dịch (${response.status})`,
      };
    } catch {
      return {
        success: false,
        message: 'Không thể kết nối đến máy chủ.',
      };
    }
  }

  /**
   * Lấy thông tin hạn ngạch AI Rolling Quota (5 giờ và tuần) được tính toán động từ backend DB
   */
  public async getQuota(): Promise<ApiResponse<UserQuota>> {
    const token = localStorage.getItem('jcap_token');
    if (!token) {
      return {
        success: false,
        message: 'Vui lòng đăng nhập để xem hạn ngạch AI.',
      };
    }

    try {
      const response = await fetch(`${BASE_URL}/quota`, {
        method: 'GET',
        headers: this.getHeaders(),
      });

      if (response.ok) {
        const result: ApiResponse<UserQuota> = await response.json();
        if (result.success && result.data?.extraCreditBalance !== undefined) {
          this.updateLocalCreditBalance(result.data.extraCreditBalance);
        }
        return result;
      }

      const errData = await response.json().catch(() => null);
      return {
        success: false,
        message: errData?.message || `Lỗi tải hạn ngạch (${response.status})`,
      };
    } catch {
      return {
        success: false,
        message: 'Không thể kết nối đến máy chủ để lấy hạn ngạch.',
      };
    }
  }

  /**
   * Xác thực và kiểm tra trạng thái giao dịch theo mã đơn hàng sau khi PayOS callback về
   */
  public async verifyOrder(orderCode: number | string): Promise<ApiResponse<CreditTransaction>> {
    try {
      const response = await fetch(`${BASE_URL}/verify-order/${orderCode}`, {
        method: 'GET',
        headers: this.getHeaders(),
      });

      if (response.ok) {
        const result: ApiResponse<CreditTransaction> = await response.json();
        if (result.success && result.data && result.data.currentCreditBalance !== undefined) {
          this.updateLocalCreditBalance(result.data.currentCreditBalance);
        }
        return result;
      }

      const errData = await response.json().catch(() => null);
      return {
        success: false,
        message: errData?.message || `Không thể xác minh đơn hàng (${response.status})`,
      };
    } catch {
      return {
        success: false,
        message: 'Không thể kết nối để xác minh đơn hàng.',
      };
    }
  }

  /**
   * Tiếp tục thanh toán cho giao dịch đang ở trạng thái Pending
   */
  public async continuePayment(orderCode: number | string): Promise<ApiResponse<PurchaseCreditResponse>> {
    try {
      const response = await fetch(`${BASE_URL}/continue-payment/${orderCode}`, {
        method: 'POST',
        headers: this.getHeaders(),
      });

      if (response.ok) {
        const result: ApiResponse<PurchaseCreditResponse> = await response.json();
        if (result.success && result.data?.newCreditBalance !== undefined) {
          this.updateLocalCreditBalance(result.data.newCreditBalance);
        }
        return result;
      }

      const errData = await response.json().catch(() => null);
      return {
        success: false,
        message: errData?.message || `Không thể tiếp tục thanh toán (${response.status})`,
      };
    } catch {
      return {
        success: false,
        message: 'Không thể kết nối đến máy chủ.',
      };
    }
  }

  /**
   * Hủy đơn hàng giao dịch đang ở trạng thái Pending
   */
  public async cancelOrder(orderCode: number | string): Promise<ApiResponse<boolean>> {
    try {
      const response = await fetch(`${BASE_URL}/cancel-order/${orderCode}`, {
        method: 'POST',
        headers: this.getHeaders(),
      });

      if (response.ok) {
        return await response.json();
      }

      const errData = await response.json().catch(() => null);
      return {
        success: false,
        message: errData?.message || `Không thể hủy đơn hàng (${response.status})`,
      };
    } catch {
      return {
        success: false,
        message: 'Không thể kết nối đến máy chủ.',
      };
    }
  }

  /**
   * Bật/tắt công tắc tự động dùng Credit nạp thêm khi hết hạn mức gói tháng (lưu trực tiếp xuống DB)
   */
  public async updateAutoUseExtraCredits(enabled: boolean): Promise<ApiResponse<AutoUseExtraCreditsResponse>> {
    const token = localStorage.getItem('jcap_token');
    if (!token) {
      return {
        success: false,
        message: 'Vui lòng đăng nhập để thay đổi cài đặt.',
      };
    }

    try {
      const response = await fetch(`${BASE_URL}/auto-use-credit`, {
        method: 'PUT',
        headers: this.getHeaders(),
        body: JSON.stringify({ enabled }),
      });

      const data = await response.json().catch(() => null);
      if (response.ok && data) {
        return data;
      }

      return {
        success: false,
        message: data?.message || `Không thể cập nhật cài đặt (${response.status})`,
      };
    } catch {
      return {
        success: false,
        message: 'Không thể kết nối đến máy chủ.',
      };
    }
  }

  /**
   * DEBUG / TEST (chỉ Development): Bật/tắt chế độ Test (Sandbox).
   * Bật: chụp số dư & gói thật rồi về 0 xu. Tắt: khôi phục nguyên trạng dữ liệu thật.
   */
  public async toggleSandboxMode(enabled: boolean): Promise<ApiResponse<UserQuota>> {
    try {
      const response = await fetch(`${BASE_URL}/debug/sandbox?enabled=${enabled}`, {
        method: 'POST',
        headers: this.getHeaders(),
      });
      const data = await response.json().catch(() => null);
      if (response.ok && data) return data;
      return { success: false, message: data?.message || `Lỗi chuyển chế độ Test (${response.status})` };
    } catch {
      return { success: false, message: 'Không thể kết nối đến máy chủ.' };
    }
  }

  /**
   * DEBUG / TEST (chỉ Development): Gán nhanh gói tháng (plan-pro / plan-promax) trong chế độ Test
   */
  public async simulateGrantSubscription(planId: 'plan-pro' | 'plan-promax' = 'plan-pro'): Promise<ApiResponse<UserQuota>> {
    try {
      const response = await fetch(`${BASE_URL}/debug/grant-subscription?planId=${encodeURIComponent(planId)}`, {
        method: 'POST',
        headers: this.getHeaders(),
      });
      const data = await response.json().catch(() => null);
      if (response.ok && data) return data;
      return { success: false, message: data?.message || `Lỗi gán gói hội viên (${response.status})` };
    } catch {
      return { success: false, message: 'Không thể kết nối đến máy chủ.' };
    }
  }

  /**
   * DEBUG / TEST: Giả lập tua nhanh thời gian (giờ / ngày) để test hồi phục 5h, tuần và hết hạn gói tháng (30 ngày)
   */
  public async simulateTimeAdvance(hours: number = 0, days: number = 0): Promise<ApiResponse<UserQuota>> {
    try {
      const response = await fetch(`${BASE_URL}/debug/simulate-time?hours=${hours}&days=${days}`, {
        method: 'POST',
        headers: this.getHeaders(),
      });
      const data = await response.json().catch(() => null);
      if (response.ok && data) return data;
      return { success: false, message: data?.message || `Lỗi giả lập thời gian (${response.status})` };
    } catch {
      return { success: false, message: 'Không thể kết nối đến máy chủ.' };
    }
  }

  /**
   * DEBUG / TEST: Giả lập dùng hết hạn mức 5h hoặc tuần của gói tháng
   */
  public async simulateExhaustQuota(scope: '5h' | 'week' = '5h'): Promise<ApiResponse<UserQuota>> {
    try {
      const response = await fetch(`${BASE_URL}/debug/exhaust-quota?scope=${scope}`, {
        method: 'POST',
        headers: this.getHeaders(),
      });
      const data = await response.json().catch(() => null);
      if (response.ok && data) return data;
      return { success: false, message: data?.message || `Lỗi giả lập hết hạn mức (${response.status})` };
    } catch {
      return { success: false, message: 'Không thể kết nối đến máy chủ.' };
    }
  }

  /**
   * DEBUG / TEST: Đặt nhanh số dư CreditBalance của người dùng hiện tại
   */
  public async simulateSetCredits(amount: number): Promise<ApiResponse<UserQuota>> {
    try {
      const response = await fetch(`${BASE_URL}/debug/set-credits?amount=${amount}`, {
        method: 'POST',
        headers: this.getHeaders(),
      });
      const data = await response.json().catch(() => null);
      if (response.ok && data) return data;
      return { success: false, message: data?.message || `Lỗi đặt số dư Credit (${response.status})` };
    } catch {
      return { success: false, message: 'Không thể kết nối đến máy chủ.' };
    }
  }

  /**
   * Cập nhật số dư credit trong localStorage và thông báo sự kiện cập nhật để Header đồng bộ
   */
  public updateLocalCreditBalance(newBalance: number) {
    const token = localStorage.getItem('jcap_token');
    const userStr = localStorage.getItem('jcap_user');
    if (!token || !userStr) {
      return;
    }

    let user: any;
    try {
      user = JSON.parse(userStr);
    } catch {
      return;
    }

    if (!user || typeof user !== 'object' || !user.id || !user.email) {
      return;
    }

    if (user.creditBalance === newBalance) {
      return;
    }

    user.creditBalance = newBalance;
    localStorage.setItem('jcap_user', JSON.stringify(user));
    // Phát event cho Header và các component khác
    window.dispatchEvent(new CustomEvent('jcap_profile_updated', {
      detail: {
        ...user,
        creditBalance: newBalance,
      }
    }));
  }
}

export const creditService = new CreditService();
