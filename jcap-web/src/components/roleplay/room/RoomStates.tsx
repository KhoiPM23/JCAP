import React, { Component, type ErrorInfo, type ReactNode } from 'react';
import { Icon } from '../../jcap';
import '../../../styles/ket-qua-theme.css';

/**
 * Thuộc tính phần tử gốc của phòng. Chế độ sáng dùng bảng giấy ấm của ket-qua-theme.css
 * (cùng cách với khu Kết quả: class kq-theme + data-theme hoc-tap); chế độ tối giữ phong-luyen-dem.
 */
export const roomRootProps = (theme: string, extra = '') => {
  const dark = theme.endsWith('-dem');
  return {
    className: `so${dark ? '' : ' kq-theme'}${extra ? ` ${extra}` : ''}`,
    'data-theme': dark ? theme : 'hoc-tap',
  };
};

export const RoomLoading: React.FC<{ theme: string }> = ({ theme }) => (
  <div {...roomRootProps(theme)}>
    <div className="so-state" role="status" aria-live="polite">
      <div className="so-book sk" aria-hidden="true">
        <div className="so-page notes">
          <span />
          <span />
        </div>
        <div className="so-page chat">
          <span />
          <span />
          <span />
        </div>
      </div>
      <div className="so-state-c">
        <p className="t">Chuẩn bị phòng hội thoại…</p>
        <p className="s">Đang chuẩn bị bối cảnh và nhân vật AI</p>
        <span className="so-bar" aria-hidden="true">
          <i />
        </span>
      </div>
    </div>
  </div>
);

interface LoadErrorProps {
  theme: string;
  notFound: boolean;
  backLabel: string;
  onBack: () => void;
  onRetry: () => void;
}

export const RoomLoadError: React.FC<LoadErrorProps> = ({ theme, notFound, backLabel, onBack, onRetry }) => (
  <div {...roomRootProps(theme)}>
    <div className="so-state">
      {notFound ? (
        <div className="so-err" role="alert">
          <span className="jc-modal__icon jc-tone-bg-warning">
            <Icon name="link_off" size={24} />
          </span>
          <h2>Không tìm thấy phiên luyện tập</h2>
          <p>Phiên này không tồn tại, đã hết hạn hoặc đường dẫn không đúng. Hãy bắt đầu một phiên mới từ trang kịch bản.</p>
          <div className="acts">
            <button type="button" className="so-btn pri" onClick={onBack}>
              {backLabel}
            </button>
          </div>
        </div>
      ) : (
        <div className="so-err" role="alert">
          <span className="jc-modal__icon jc-tone-bg-danger">
            <Icon name="wifi_off" size={24} />
          </span>
          <h2>Không thể vào phòng luyện tập</h2>
          <p>Phòng chưa tải được do lỗi kết nối. Kiểm tra mạng rồi thử lại, hoặc quay lại trang kịch bản.</p>
          <div className="acts">
            <button type="button" className="so-btn" onClick={onBack}>
              {backLabel}
            </button>
            <button type="button" className="so-btn pri" onClick={onRetry}>
              Thử lại
            </button>
          </div>
        </div>
      )}
    </div>
  </div>
);

interface BoundaryProps {
  theme: string;
  onBack: () => void;
  children: ReactNode;
}

interface BoundaryState {
  error: Error | null;
  resetKey: number;
}

/** Bắt lỗi giao diện của phòng; "Khôi phục phòng" dựng lại phòng và tải lại phiên từ máy chủ */
export class RoomErrorBoundary extends Component<BoundaryProps, BoundaryState> {
  public state: BoundaryState = { error: null, resetKey: 0 };

  public static getDerivedStateFromError(error: Error): Partial<BoundaryState> {
    return { error };
  }

  public componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('[RoleplayPracticeView] Lỗi giao diện phòng hội thoại:', error, info);
  }

  private restore = () => this.setState((s) => ({ error: null, resetKey: s.resetKey + 1 }));

  public render() {
    const { error, resetKey } = this.state;
    if (error) {
      return (
        <div {...roomRootProps(this.props.theme)}>
          <div className="so-state">
            <div className="so-err" role="alert">
              <span className="jc-modal__icon jc-tone-bg-warning">
                <Icon name="restart_alt" size={24} />
              </span>
              <h2>Khôi phục phòng luyện tập</h2>
              <p>Phòng vừa gặp lỗi ngoài dự kiến. Hội thoại đến lượt gần nhất đã được lưu, khôi phục để nói tiếp từ chỗ dừng.</p>
              <div className="acts">
                <button type="button" className="so-btn" onClick={this.props.onBack}>
                  Về trang kịch bản
                </button>
                <button type="button" className="so-btn pri" onClick={this.restore}>
                  <Icon name="restart_alt" size={18} />
                  Khôi phục phòng
                </button>
              </div>
              <details className="so-det">
                <summary>Chi tiết lỗi</summary>
                <code>
                  RoleplayPracticeView · {error.name}: {error.message}
                </code>
              </details>
            </div>
          </div>
        </div>
      );
    }
    return <React.Fragment key={resetKey}>{this.props.children}</React.Fragment>;
  }
}
