import React from 'react';
import { SupportDesk } from '../../components/support/SupportDesk';
import { useTheme } from '../../contexts/ThemeContext';

/** Quản trị hỗ trợ (/admin/feedback): người gửi chỉ hiện bằng mã ẩn danh. Theme đi theo chế độ sáng/tối chung như học viên */
export const AdminFeedbackView: React.FC = () => {
  const { isDark } = useTheme();
  return <SupportDesk viewer="admin" theme={isDark ? 'hoc-tap-dem' : 'kham-pha'} />;
};
