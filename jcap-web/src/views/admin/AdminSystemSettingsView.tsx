import React, { useEffect, useState } from 'react';
import { Badge, Button, Icon } from '../../components/jcap';
import { systemSettingsService, type AdminSystemSettingsDto } from '../../services/systemSettingsService';
import { formatDateTime } from '../../utils/dateUtils';

export const AdminSystemSettingsView: React.FC = () => {
  const [settings, setSettings] = useState<AdminSystemSettingsDto | null>(null);
  const [placementSandboxEnabled, setPlacementSandboxEnabled] = useState<boolean>(false);
  const [flashcardSrsTestEnabled, setFlashcardSrsTestEnabled] = useState<boolean>(false);
  const [payOsMockPaymentEnabled, setPayOsMockPaymentEnabled] = useState<boolean>(false);
  const [creditSandboxEnabled, setCreditSandboxEnabled] = useState<boolean>(false);
  const [loading, setLoading] = useState<boolean>(true);
  const [saving, setSaving] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const loadSettings = async () => {
    setLoading(true);
    setError(null);
    const res = await systemSettingsService.getAdminSettings();
    if (res.success && res.data) {
      setSettings(res.data);
      setPlacementSandboxEnabled(res.data.placementSandboxEnabled);
      setFlashcardSrsTestEnabled(res.data.flashcardSrsTestEnabled);
      setPayOsMockPaymentEnabled(res.data.payOsMockPaymentEnabled);
      setCreditSandboxEnabled(Boolean(res.data.creditSandboxEnabled));
    } else {
      setError(res.message || 'Không thể tải cấu hình hệ thống.');
    }
    setLoading(false);
  };

  useEffect(() => {
    void loadSettings();
  }, []);

  const hasChanges =
    settings !== null &&
    (placementSandboxEnabled !== settings.placementSandboxEnabled ||
      flashcardSrsTestEnabled !== settings.flashcardSrsTestEnabled ||
      payOsMockPaymentEnabled !== settings.payOsMockPaymentEnabled ||
      creditSandboxEnabled !== Boolean(settings.creditSandboxEnabled));

  const handleSave = async () => {
    if (saving) return;
    setSaving(true);
    setError(null);
    setNotice(null);
    const res = await systemSettingsService.updateAdminSettings({
      placementSandboxEnabled,
      flashcardSrsTestEnabled,
      payOsMockPaymentEnabled,
      creditSandboxEnabled,
    });
    setSaving(false);
    if (res.success && res.data) {
      setSettings(res.data);
      setPlacementSandboxEnabled(res.data.placementSandboxEnabled);
      setFlashcardSrsTestEnabled(res.data.flashcardSrsTestEnabled);
      setPayOsMockPaymentEnabled(res.data.payOsMockPaymentEnabled);
      setCreditSandboxEnabled(Boolean(res.data.creditSandboxEnabled));
      setNotice(res.message || 'Đã lưu cài đặt hệ thống.');
    } else {
      setError(res.message || 'Không thể lưu cài đặt hệ thống.');
    }
  };

  return (
    <div className="mx-auto flex max-w-[960px] flex-col gap-6 p-6 pb-14">
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[var(--line)] pb-5">
        <div>
          <h1 className="m-0 text-2xl font-bold text-[var(--sumi)]">Cài đặt hệ thống</h1>
          <p className="mt-1 text-sm text-[var(--sumi-muted)]">
            Quản lý các công tắc Sandbox &amp; Kiểm thử (QA / Demo) tập trung cho quản trị viên.
          </p>
        </div>
        <Button
          variant="primary"
          size="sm"
          icon="save"
          disabled={loading || saving || !hasChanges}
          onClick={() => void handleSave()}
        >
          {saving ? 'Đang lưu…' : 'Lưu cấu hình'}
        </Button>
      </div>

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-700">
          {error}
        </div>
      )}

      {notice && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800">
          {notice}
        </div>
      )}

      {loading ? (
        <div className="rounded-2xl border border-[var(--line)] bg-[var(--paper-50)] py-16 text-center text-sm text-[var(--sumi-muted)]">
          <Icon name="progress_activity" spin size={26} className="mx-auto mb-2 text-[var(--ai)]" />
          Đang tải cấu hình hệ thống…
        </div>
      ) : (
        <section
          aria-labelledby="sandbox-settings-heading"
          className="flex flex-col gap-4 rounded-2xl border border-[var(--line)] bg-[var(--paper-50)] p-6 shadow-xs"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--line)] pb-3">
            <div>
              <h2 id="sandbox-settings-heading" className="m-0 text-lg font-bold text-[var(--sumi)]">
                Công cụ Sandbox &amp; Kiểm thử (QA / Demo)
              </h2>
              <p className="mt-0.5 text-xs text-[var(--sumi-muted)]">
                Các thay đổi được lưu vào cơ sở dữ liệu và áp dụng ngay lập tức cho cả API lẫn giao diện.
              </p>
            </div>
            <Badge tone="info">Chỉ Admin</Badge>
          </div>

          {/* Toggle 1: Placement Test Sandbox */}
          <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-[var(--line)] bg-white p-4">
            <div className="min-w-0 flex-1 space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-sm font-bold text-[var(--sumi)]">Placement Test Sandbox</span>
                <Badge tone={placementSandboxEnabled ? 'success' : 'neutral'}>
                  {placementSandboxEnabled ? 'Đang bật' : 'Đang tắt'}
                </Badge>
              </div>
              <p className="text-xs leading-relaxed text-[var(--sumi-muted)]">
                Hiển thị panel 4 nút kiểm thử nhanh trên trang Hồ sơ học viên (mở khóa nâng trình -15 ngày, đặt lại trạng thái khóa, reset lượt luyện lại trong ngày, đặt lại về NotStarted) và mở các API{' '}
                <code className="rounded bg-slate-100 px-1 py-0.5 font-mono text-[11px]">/api/placement-test/sandbox/*</code>.
              </p>
              <p className="text-[11px] text-[var(--sumi-faint)]">
                Cập nhật gần nhất:{' '}
                {settings?.placementSandboxUpdatedAtUtc ? formatDateTime(settings.placementSandboxUpdatedAtUtc) : 'Chưa từng thay đổi (dùng mặc định cấu hình)'}
              </p>
            </div>

            <button
              type="button"
              role="switch"
              aria-checked={placementSandboxEnabled}
              aria-label="Bật hoặc tắt Placement Test Sandbox"
              onClick={() => {
                setPlacementSandboxEnabled((prev) => !prev);
                setNotice(null);
              }}
              className={`relative inline-flex h-7 w-12 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--focus)] ${
                placementSandboxEnabled ? 'bg-[var(--ai)]' : 'bg-slate-300'
              }`}
            >
              <span
                className={`pointer-events-none inline-block h-6 w-6 transform rounded-full bg-white shadow transition duration-200 ${
                  placementSandboxEnabled ? 'translate-x-5' : 'translate-x-0'
                }`}
              />
            </button>
          </div>

          {/* Toggle 2: Flashcard SRS Test */}
          <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-[var(--line)] bg-white p-4">
            <div className="min-w-0 flex-1 space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-sm font-bold text-[var(--sumi)]">Bộ Test SRS Flashcard</span>
                <Badge tone={flashcardSrsTestEnabled ? 'success' : 'neutral'}>
                  {flashcardSrsTestEnabled ? 'Đang bật' : 'Đang tắt'}
                </Badge>
              </div>
              <p className="text-xs leading-relaxed text-[var(--sumi-muted)]">
                Cho phép hoặc khóa 2 API giả lập thời gian &amp; reset tiến độ SRS{' '}
                <code className="rounded bg-slate-100 px-1 py-0.5 font-mono text-[11px]">/api/flashcards/debug/simulate-days</code> và{' '}
                <code className="rounded bg-slate-100 px-1 py-0.5 font-mono text-[11px]">/api/flashcards/debug/reset-progress</code>{' '}
                (khi tắt sẽ trả HTTP 403). Cờ runtime sẵn sàng để đồng bộ lên giao diện Sổ từ vựng mới sau khi merge.
              </p>
              <p className="text-[11px] text-[var(--sumi-faint)]">
                Cập nhật gần nhất:{' '}
                {settings?.flashcardSrsTestUpdatedAtUtc ? formatDateTime(settings.flashcardSrsTestUpdatedAtUtc) : 'Chưa từng thay đổi (dùng mặc định cấu hình)'}
              </p>
            </div>

            <button
              type="button"
              role="switch"
              aria-checked={flashcardSrsTestEnabled}
              aria-label="Bật hoặc tắt Bộ Test SRS Flashcard"
              onClick={() => {
                setFlashcardSrsTestEnabled((prev) => !prev);
                setNotice(null);
              }}
              className={`relative inline-flex h-7 w-12 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--focus)] ${
                flashcardSrsTestEnabled ? 'bg-[var(--ai)]' : 'bg-slate-300'
              }`}
            >
              <span
                className={`pointer-events-none inline-block h-6 w-6 transform rounded-full bg-white shadow transition duration-200 ${
                  flashcardSrsTestEnabled ? 'translate-x-5' : 'translate-x-0'
                }`}
              />
            </button>
          </div>

          {/* Toggle 3: Mock PayOS Payment */}
          <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-[var(--line)] bg-white p-4">
            <div className="min-w-0 flex-1 space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-sm font-bold text-[var(--sumi)]">Thanh toán thử nghiệm (Mock PayOS)</span>
                <Badge tone={payOsMockPaymentEnabled ? 'warning' : 'neutral'}>
                  {payOsMockPaymentEnabled ? 'Đang bật (Nạp thẳng)' : 'Đang tắt (PayOS Thật)'}
                </Badge>
                {settings?.isPayOsConfigured === false && (
                  <Badge tone="info">Chưa cấu hình khóa PayOS</Badge>
                )}
              </div>
              <p className="text-xs leading-relaxed text-[var(--sumi-muted)]">
                Khi bật, mọi giao dịch mua Gói Credit lẻ và Gói Tháng Hội Viên sẽ được cộng thẳng ngay lập tức mà không cần quét mã VietQR PayOS (ghi nhận nhãn{' '}
                <code className="rounded bg-slate-100 px-1 py-0.5 font-mono text-[11px]">[Mock]</code>). Khi tắt, hệ thống sử dụng cổng thanh toán PayOS thật.
              </p>
              <p className="text-[11px] text-[var(--sumi-faint)]">
                Cập nhật gần nhất:{' '}
                {settings?.payOsMockPaymentUpdatedAtUtc ? formatDateTime(settings.payOsMockPaymentUpdatedAtUtc) : 'Chưa từng thay đổi (dùng mặc định cấu hình)'}
              </p>
            </div>

            <button
              type="button"
              role="switch"
              aria-checked={payOsMockPaymentEnabled}
              aria-label="Bật hoặc tắt Thanh toán thử nghiệm (Mock PayOS)"
              onClick={() => {
                setPayOsMockPaymentEnabled((prev) => !prev);
                setNotice(null);
              }}
              className={`relative inline-flex h-7 w-12 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--focus)] ${
                payOsMockPaymentEnabled ? 'bg-[var(--ai)]' : 'bg-slate-300'
              }`}
            >
              <span
                className={`pointer-events-none inline-block h-6 w-6 transform rounded-full bg-white shadow transition duration-200 ${
                  payOsMockPaymentEnabled ? 'translate-x-5' : 'translate-x-0'
                }`}
              />
            </button>
          </div>

          {/* Toggle 4: Test token và credit (Sandbox) */}
          <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-[var(--line)] bg-white p-4">
            <div className="min-w-0 flex-1 space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-sm font-bold text-[var(--sumi)]">Test token và credit</span>
                <Badge tone={creditSandboxEnabled ? 'success' : 'neutral'}>
                  {creditSandboxEnabled ? 'Đang bật' : 'Đang tắt'}
                </Badge>
              </div>
              <p className="text-xs leading-relaxed text-[var(--sumi-muted)]">
                Hiển thị bộ công cụ Chế độ Test (Sandbox) trên trang Gói &amp; Hạn mức của học viên (về 0 xu, gán nhanh gói Pro/Pro Max, đặt số dư, giả lập hết hạn mức 5h/tuần và tua thời gian) và mở các API{' '}
                <code className="rounded bg-slate-100 px-1 py-0.5 font-mono text-[11px]">/api/credits/debug/*</code>.
                Chỉ hoạt động trong trang Gói &amp; Hạn mức; khi học viên chuyển tab hoặc đăng xuất sẽ cảnh báo và tự động tắt Sandbox để khôi phục số dư thật.
              </p>
              <p className="text-[11px] text-[var(--sumi-faint)]">
                Cập nhật gần nhất:{' '}
                {settings?.creditSandboxUpdatedAtUtc ? formatDateTime(settings.creditSandboxUpdatedAtUtc) : 'Chưa từng thay đổi (dùng mặc định cấu hình)'}
              </p>
            </div>

            <button
              type="button"
              role="switch"
              aria-checked={creditSandboxEnabled}
              aria-label="Bật hoặc tắt Test token và credit"
              onClick={() => {
                setCreditSandboxEnabled((prev) => !prev);
                setNotice(null);
              }}
              className={`relative inline-flex h-7 w-12 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--focus)] ${
                creditSandboxEnabled ? 'bg-[var(--ai)]' : 'bg-slate-300'
              }`}
            >
              <span
                className={`pointer-events-none inline-block h-6 w-6 transform rounded-full bg-white shadow transition duration-200 ${
                  creditSandboxEnabled ? 'translate-x-5' : 'translate-x-0'
                }`}
              />
            </button>
          </div>
        </section>
      )}
    </div>
  );
};
