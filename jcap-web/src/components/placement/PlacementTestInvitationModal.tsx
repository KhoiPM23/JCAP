import React, { useEffect, useState } from 'react';

export interface PlacementTestInvitationModalProps {
  open: boolean;
  onStart: () => void;
  onSkip: () => Promise<void> | void;
}

/**
 * Hộp thoại mời học viên làm bài Kiểm tra năng lực tiếng Nhật (Placement Test)
 * khi đăng nhập lần đầu (NotStarted & hasSeenPlacementPrompt === false).
 * Không bắt buộc: người học có thể bỏ qua và làm lại bất kỳ lúc nào từ trang Hồ sơ (/profile).
 */
export const PlacementTestInvitationModal: React.FC<PlacementTestInvitationModalProps> = ({
  open,
  onStart,
  onSkip,
}) => {
  const [isSkipping, setIsSkipping] = useState(false);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isSkipping) {
        void handleSkipClick();
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [open, isSkipping]);

  if (!open) return null;

  const handleSkipClick = async () => {
    if (isSkipping) return;
    setIsSkipping(true);
    try {
      await onSkip();
    } finally {
      setIsSkipping(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[120] flex items-center justify-center bg-black/50 backdrop-blur-xs p-4 animate-fade-in"
      role="dialog"
      aria-modal="true"
      aria-labelledby="placement-invite-title"
    >
      <div className="w-full max-w-[460px] overflow-hidden rounded-2xl border border-line bg-paper-50 shadow-2xl">
        {/* Dải màu nhấn mực đậm */}
        <div className="h-1.5 w-full bg-[var(--sumi)]" />

        <div className="p-6 sm:p-7 space-y-5">
          <div className="space-y-2.5">
            <h2
              id="placement-invite-title"
              className="m-0 text-xl sm:text-[22px] font-bold leading-snug text-sumi font-serif"
            >
              Kiểm tra năng lực tiếng Nhật
            </h2>
            <p className="m-0 text-sm leading-relaxed text-sumi-muted">
              Tham gia một cuộc trò chuyện ngắn khoảng 3–5 phút tại quầy lễ tân{' '}
              <strong className="text-sumi">Khách sạn Sakura</strong> để xác định trình độ giao
              tiếp hiện tại của bạn và nhận gợi ý bài học phù hợp.
            </p>
          </div>

          <p className="m-0 border-t border-line pt-3 text-xs leading-relaxed text-sumi-faint">
            Hoàn toàn miễn phí. Nếu chưa sẵn sàng, bạn có thể bỏ qua và thực hiện bất kỳ lúc nào
            trong mục <strong className="text-sumi-muted">Hồ sơ</strong>.
          </p>

          <div className="flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-end gap-2.5">
            <button
              type="button"
              onClick={handleSkipClick}
              disabled={isSkipping}
              className="rounded-lg border border-line bg-transparent px-4 py-2 text-sm font-semibold text-sumi transition hover:bg-paper-200 cursor-pointer disabled:opacity-50"
            >
              {isSkipping ? 'Đang lưu...' : 'Để sau'}
            </button>
            <button
              type="button"
              onClick={onStart}
              disabled={isSkipping}
              className="rounded-lg bg-[var(--sumi)] px-5 py-2 text-sm font-semibold text-[var(--paper-50)] transition hover:opacity-90 cursor-pointer disabled:opacity-50"
            >
              Bắt đầu kiểm tra
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
