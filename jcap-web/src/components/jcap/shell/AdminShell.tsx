import React, { useEffect, useState } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import { useTheme } from '../../../contexts/ThemeContext';
import { cx } from '../utils';
import { AdminSidebar } from './AdminSidebar';

const COLLAPSE_KEY = 'jcap.admin.sidebar.collapsed';

function readCollapsed(): boolean {
  try {
    const v = localStorage.getItem(COLLAPSE_KEY);
    if (v !== null) return v === '1';
  } catch {
    /* bỏ qua */
  }
  return typeof window !== 'undefined' && window.innerWidth < 1024;
}

/** Trang Admin dùng nền giấy ấm (giống Diễn đàn / Hỗ trợ của học viên) */
const isPaperPath = (p: string) => p.startsWith('/admin/community') || p.startsWith('/admin/feedback') || p.startsWith('/community');

/**
 * Khung của Admin theo cùng ngôn ngữ thiết kế với LearnerShell: thanh bên ẩn/hiện (240px ↔ 72px, nhớ trạng thái),
 * nền trang jx-pgbg + họa tiết sóng Seigaiha, không còn Header/Footer cũ.
 */
export const AdminShell: React.FC = () => {
  const { pathname } = useLocation();
  const { isDark, themeFor } = useTheme();
  const [collapsed, setCollapsed] = useState(readCollapsed);

  useEffect(() => {
    if (!isDark) return;
    document.body.dataset.theme = themeFor('learn');
    return () => {
      delete document.body.dataset.theme;
    };
  }, [isDark, themeFor]);

  const toggle = () =>
    setCollapsed((c) => {
      try {
        localStorage.setItem(COLLAPSE_KEY, c ? '0' : '1');
      } catch {
        /* bỏ qua */
      }
      return !c;
    });

  const paper = isPaperPath(pathname);

  return (
    <div className={cx('jx-app', 'is-page', collapsed && 'is-collapsed')} data-theme={paper && !isDark ? themeFor('map') : themeFor('learn')}>
      <AdminSidebar collapsed={collapsed} onToggleCollapsed={toggle} />
      <div className="jx-pgbg" aria-hidden="true" />
      <main className={cx('jx-page', !paper && 'jx-waves')}>
        <div key={pathname} className="jx-page-inner px-4 py-5 md:p-8">
          <Outlet />
        </div>
      </main>
    </div>
  );
};
