import type { ApiResponse } from '../types/auth';
import { resolveApiUrl } from '../utils/apiBase';

export interface SystemRuntimeSettingsDto {
  placementSandboxEnabled: boolean;
  flashcardSrsTestEnabled: boolean;
  creditSandboxEnabled: boolean;
}

export interface AdminSystemSettingsDto {
  placementSandboxEnabled: boolean;
  flashcardSrsTestEnabled: boolean;
  payOsMockPaymentEnabled: boolean;
  creditSandboxEnabled: boolean;
  placementSandboxUpdatedAtUtc?: string | null;
  placementSandboxUpdatedByUserId?: string | null;
  flashcardSrsTestUpdatedAtUtc?: string | null;
  flashcardSrsTestUpdatedByUserId?: string | null;
  payOsMockPaymentUpdatedAtUtc?: string | null;
  payOsMockPaymentUpdatedByUserId?: string | null;
  creditSandboxUpdatedAtUtc?: string | null;
  creditSandboxUpdatedByUserId?: string | null;
  isPayOsConfigured?: boolean;
}

export interface UpdateAdminSystemSettingsRequestDto {
  placementSandboxEnabled: boolean;
  flashcardSrsTestEnabled: boolean;
  payOsMockPaymentEnabled: boolean;
  creditSandboxEnabled: boolean;
}

class SystemSettingsService {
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

  public async getRuntimeSettings(): Promise<ApiResponse<SystemRuntimeSettingsDto>> {
    try {
      const response = await fetch(resolveApiUrl('/api/system-settings/runtime'), {
        method: 'GET',
        headers: this.getHeaders(),
      });
      return await response.json();
    } catch (err: any) {
      return {
        success: false,
        message: err?.message || 'Không thể tải cấu hình hệ thống.',
        data: { placementSandboxEnabled: false, flashcardSrsTestEnabled: false, creditSandboxEnabled: false },
      };
    }
  }

  public async getAdminSettings(): Promise<ApiResponse<AdminSystemSettingsDto>> {
    try {
      const response = await fetch(resolveApiUrl('/api/admin/system-settings'), {
        method: 'GET',
        headers: this.getHeaders(),
      });
      return await response.json();
    } catch (err: any) {
      return {
        success: false,
        message: err?.message || 'Không thể tải cài đặt hệ thống.',
        data: null as any,
      };
    }
  }

  public async updateAdminSettings(
    payload: UpdateAdminSystemSettingsRequestDto
  ): Promise<ApiResponse<AdminSystemSettingsDto>> {
    try {
      const response = await fetch(resolveApiUrl('/api/admin/system-settings'), {
        method: 'PUT',
        headers: this.getHeaders(),
        body: JSON.stringify(payload),
      });
      return await response.json();
    } catch (err: any) {
      return {
        success: false,
        message: err?.message || 'Không thể lưu cài đặt hệ thống.',
        data: null as any,
      };
    }
  }
}

export const systemSettingsService = new SystemSettingsService();
