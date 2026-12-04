import React from 'react';
import { Outlet } from 'react-router-dom';
import { Header } from '../components/layout/Header';
import { Navbar } from '../components/layout/Navbar';
import { Footer } from '../components/layout/Footer';
import { LearnerShell } from '../components/jcap/shell/LearnerShell';
import { useAuth } from '../contexts/AuthContext';
import { AdminShell } from '../components/jcap/shell/AdminShell';

export const MainLayout: React.FC = () => {
  const { user } = useAuth();

  // Học viên: khung mới theo design-handoff (một thanh bên, không Header/Footer). Admin chưa có thiết kế mới: giữ khung cũ.
  if (user?.role !== 'Admin') return <LearnerShell />;

  // Admin: khung mới đồng bộ với học viên (thanh bên ẩn/hiện, nền giấy). Đặt VITE_LEGACY_ADMIN_SHELL=1 để quay về khung cũ.
  if (import.meta.env.VITE_LEGACY_ADMIN_SHELL !== '1') return <AdminShell />;

  return (
    <div className="min-h-screen flex flex-col bg-[#F4F9FE] font-sans text-[#071A44]">
      {/* Fixed Header */}
      <Header />

      {/* Main Content Area */}
      <div className="flex flex-1">
        {/* Sidebar Navigation */}
        <Navbar />

        {/* Dynamic Content Outlet */}
        <div className="flex flex-1 flex-col overflow-hidden">
          <main className="flex-1 p-8 overflow-y-auto">
            <Outlet />
          </main>

          {/* Footer (Included as requested for shared foundation) */}
          <Footer />
        </div>
      </div>
    </div>
  );
};
