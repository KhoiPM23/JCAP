import React from 'react';
import { Icon } from '../../jcap';

export type RoomToastTone = 'success' | 'info' | 'warning' | 'danger';

export interface RoomToastData {
  id: number;
  tone: RoomToastTone;
  title: string;
  sub?: string;
  actionLabel?: string;
  onAction?: () => void;
}

const TONE_ICON: Record<RoomToastTone, string> = {
  success: 'check_circle',
  info: 'info',
  warning: 'warning',
  danger: 'error',
};

interface RoomToastProps {
  toast: RoomToastData | null;
  onClose: () => void;
}

/** Thông báo nổi góc phải trên (điện thoại: trên hàng nhập). Lỗi giữ đến khi đóng. */
export const RoomToast: React.FC<RoomToastProps> = ({ toast, onClose }) => {
  if (!toast) return null;
  return (
    <div className="so-toast">
      <div
        key={toast.id}
        className={`jc-toast jc-toast--${toast.tone}`}
        role={toast.tone === 'danger' ? 'alert' : 'status'}
        aria-live={toast.tone === 'danger' ? 'assertive' : 'polite'}
      >
        <Icon name={TONE_ICON[toast.tone]} size={22} fill className="jc-toast__icon" />
        <div className="jc-toast__body">
          <p className="jc-toast__title">{toast.title}</p>
          {toast.sub && <p className="jc-toast__text">{toast.sub}</p>}
        </div>
        {toast.actionLabel && toast.onAction && (
          <button type="button" className="so-btn sm" onClick={toast.onAction}>
            {toast.actionLabel}
          </button>
        )}
        <button type="button" className="so-icb sm" aria-label="Đóng thông báo" onClick={onClose}>
          <Icon name="close" size={18} />
        </button>
      </div>
    </div>
  );
};
