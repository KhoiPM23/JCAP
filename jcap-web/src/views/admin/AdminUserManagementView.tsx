import React, { useState, useEffect, useCallback } from 'react';
import {
  adminUserService,
  type AdminUserItem,
  type AdminUserSearchParams,
} from '../../services/adminUserService';
import { resolveMediaUrl } from '../../utils/apiBase';
import { Button, EmptyState, Icon } from '../../components/jcap';
import { fmt } from '../../components/jcap/utils';
import './AdminUserManagementView.css';

export const AdminUserManagementView: React.FC = () => {
  const [users, setUsers] = useState<AdminUserItem[]>([]);
  const [totalCount, setTotalCount] = useState<number>(0);
  const [activeCount, setActiveCount] = useState<number>(0);
  const [bannedCount, setBannedCount] = useState<number>(0);
  const [learnerCount, setLearnerCount] = useState<number>(0);
  const [totalPages, setTotalPages] = useState<number>(1);

  const [searchTerm, setSearchTerm] = useState<string>('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'banned'>('all');
  const [roleFilter, setRoleFilter] = useState<'all' | 'Learner' | 'Admin'>('all');
  const [page, setPage] = useState<number>(1);
  const [pageSize] = useState<number>(100);

  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const [confirmTargetUser, setConfirmTargetUser] = useState<AdminUserItem | null>(null);
  const [statusReason, setStatusReason] = useState<string>('');
  const [isUpdatingStatus, setIsUpdatingStatus] = useState<boolean>(false);
  const [deleteTargetUser, setDeleteTargetUser] = useState<AdminUserItem | null>(null);
  const [deleteReason, setDeleteReason] = useState<string>('');
  const [isDeleting, setIsDeleting] = useState<boolean>(false);
  const [detailUser, setDetailUser] = useState<AdminUserItem | null>(null);

  const fetchUsers = useCallback(async () => {
    setIsLoading(true);
    setErrorMsg(null);
    const params: AdminUserSearchParams = { page, pageSize };
    const res = await adminUserService.searchAndFilterUsers(params);
    if (res.success && res.data) {
      setUsers(res.data.items || []);
      setTotalCount(res.data.totalCount ?? 0);
      setActiveCount(res.data.activeCount ?? 0);
      setBannedCount(res.data.bannedCount ?? 0);
      setLearnerCount(res.data.learnerCount ?? 0);
      setTotalPages(res.data.totalPages || 1);
    } else {
      setErrorMsg(res.message || 'Không thể tải danh sách học viên.');
    }
    setIsLoading(false);
  }, [page, pageSize]);

  useEffect(() => {
    fetchUsers();
  }, [fetchUsers]);

  const handleOpenBanUnbanModal = (user: AdminUserItem) => {
    setConfirmTargetUser(user);
    setStatusReason('');
  };

  const handleConfirmChangeStatus = async () => {
    if (!confirmTargetUser || isUpdatingStatus) return;
    setIsUpdatingStatus(true);
    setErrorMsg(null);

    const nextActiveState = !confirmTargetUser.isActive;
    const res = await adminUserService.changeUserAccountStatus(
      confirmTargetUser.id,
      nextActiveState,
      statusReason.trim() || undefined,
    );

    if (res.success && res.data) {
      setSuccessMsg(
        res.message ||
          (nextActiveState
            ? `Đã mở khóa tài khoản "${confirmTargetUser.fullName}" thành công.`
            : `Đã khóa tài khoản "${confirmTargetUser.fullName}" thành công.`),
      );
      setConfirmTargetUser(null);
      setStatusReason('');
      if (detailUser && detailUser.id === confirmTargetUser.id) {
        setDetailUser(res.data);
      }
      await fetchUsers();
      setTimeout(() => setSuccessMsg(null), 4000);
    } else {
      setErrorMsg(res.message || 'Không thể thay đổi trạng thái tài khoản.');
      setConfirmTargetUser(null);
    }

    setIsUpdatingStatus(false);
  };

  const handleOpenDeleteModal = (user: AdminUserItem) => {
    setDeleteTargetUser(user);
    setDeleteReason('');
  };

  const handleConfirmDeleteUser = async () => {
    if (!deleteTargetUser || isDeleting) return;
    setIsDeleting(true);
    setErrorMsg(null);

    const res = await adminUserService.deleteUser(deleteTargetUser.id, deleteReason.trim() || undefined);
    if (res.success) {
      setSuccessMsg(
        res.message || `Đã xóa vĩnh viễn tài khoản "${deleteTargetUser.fullName}" và gửi email thông báo.`,
      );
      if (detailUser && detailUser.id === deleteTargetUser.id) {
        setDetailUser(null);
      }
      setDeleteTargetUser(null);
      setDeleteReason('');
      await fetchUsers();
      setTimeout(() => setSuccessMsg(null), 4000);
    } else {
      setErrorMsg(res.message || 'Không thể xóa tài khoản.');
      setDeleteTargetUser(null);
    }

    setIsDeleting(false);
  };

  const formatDate = (isoString: string) => {
    if (!isoString) return '—';
    const d = new Date(isoString);
    if (Number.isNaN(d.getTime())) return '—';
    return d.toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric' });
  };

  const filteredUsers = users.filter((item) => {
    if (statusFilter === 'active' && !item.isActive) return false;
    if (statusFilter === 'banned' && item.isActive) return false;
    if (roleFilter !== 'all' && item.role.toLowerCase() !== roleFilter.toLowerCase()) return false;

    const term = searchTerm.trim().toLowerCase();
    if (!term) return true;
    return (
      (item.fullName && item.fullName.toLowerCase().includes(term)) ||
      (item.email && item.email.toLowerCase().includes(term)) ||
      (item.id && item.id.toLowerCase().includes(term))
    );
  });

  const resetFilters = () => {
    setSearchTerm('');
    setStatusFilter('all');
    setRoleFilter('all');
    setPage(1);
  };

  const hasFilters = searchTerm.trim() !== '' || statusFilter !== 'all' || roleFilter !== 'all';

  return (
    <div className="adm-users">
      {/* Header gọn gàng trên nền sóng */}
      <header className="adm-users-head">
        <div>
          <h1>Quản lý Học viên</h1>
          <p>Tìm kiếm, lọc tài khoản và kiểm soát trạng thái truy cập hệ thống.</p>
        </div>
        <Button variant="secondary" icon="refresh" onClick={fetchUsers} disabled={isLoading}>
          Làm mới
        </Button>
      </header>

      {/* 4 thẻ thống kê kiêm bộ lọc nhanh */}
      <section className="adm-users-stats" aria-label="Thống kê tài khoản">
        <button
          type="button"
          className={`adm-stat-card ${statusFilter === 'all' && roleFilter === 'all' ? 'is-on' : ''}`}
          onClick={() => {
            setStatusFilter('all');
            setRoleFilter('all');
            setPage(1);
          }}
        >
          <div>
            <div className="adm-stat-label">Tổng tài khoản</div>
            <div className="adm-stat-val">{fmt(activeCount + bannedCount)}</div>
          </div>
          <span className="adm-stat-ic">
            <Icon name="group" size={22} />
          </span>
        </button>

        <button
          type="button"
          className={`adm-stat-card tone-ok ${statusFilter === 'active' ? 'is-on' : ''}`}
          onClick={() => {
            setStatusFilter((prev) => (prev === 'active' ? 'all' : 'active'));
            setPage(1);
          }}
        >
          <div>
            <div className="adm-stat-label">Đang hoạt động</div>
            <div className="adm-stat-val">{fmt(activeCount)}</div>
          </div>
          <span className="adm-stat-ic">
            <Icon name="check_circle" size={22} />
          </span>
        </button>

        <button
          type="button"
          className={`adm-stat-card tone-danger ${statusFilter === 'banned' ? 'is-on' : ''}`}
          onClick={() => {
            setStatusFilter((prev) => (prev === 'banned' ? 'all' : 'banned'));
            setPage(1);
          }}
        >
          <div>
            <div className="adm-stat-label">Đã khóa</div>
            <div className="adm-stat-val">{fmt(bannedCount)}</div>
          </div>
          <span className="adm-stat-ic">
            <Icon name="block" size={22} />
          </span>
        </button>

        <button
          type="button"
          className={`adm-stat-card tone-shu ${roleFilter === 'Learner' ? 'is-on' : ''}`}
          onClick={() => {
            setRoleFilter((prev) => (prev === 'Learner' ? 'all' : 'Learner'));
            setPage(1);
          }}
        >
          <div>
            <div className="adm-stat-label">Học viên (Learner)</div>
            <div className="adm-stat-val">{fmt(learnerCount)}</div>
          </div>
          <span className="adm-stat-ic">
            <Icon name="school" size={22} />
          </span>
        </button>
      </section>

      {/* Thông báo thao tác */}
      {successMsg && (
        <div className="adm-banner adm-banner--success" role="status">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 13.5, fontWeight: 600 }}>
            <span className="adm-banner-ic">
              <Icon name="check" size={17} />
            </span>
            <span>{successMsg}</span>
          </div>
          <button type="button" className="jc-iconbtn" onClick={() => setSuccessMsg(null)} aria-label="Đóng thông báo">
            <Icon name="close" size={16} />
          </button>
        </div>
      )}

      {errorMsg && (
        <div className="adm-banner adm-banner--danger" role="alert">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 13.5, fontWeight: 600 }}>
            <span className="adm-banner-ic">
              <Icon name="priority_high" size={17} />
            </span>
            <span>{errorMsg}</span>
          </div>
          <button type="button" className="jc-iconbtn" onClick={() => setErrorMsg(null)} aria-label="Đóng thông báo">
            <Icon name="close" size={16} />
          </button>
        </div>
      )}

      {/* Khối bảng + thanh công cụ */}
      <section className="adm-users-panel">
        <div className="adm-users-toolbar">
          <label className="jc-input adm-users-search">
            <Icon name="search" size={18} className="jc-input__icon" />
            <input
              type="search"
              className="jc-input__el"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Tìm theo tên, email hoặc mã tài khoản..."
              aria-label="Tìm kiếm học viên"
            />
          </label>

          <div className="adm-users-filters">
            <div className="adm-seg" role="group" aria-label="Lọc vai trò">
              {(['all', 'Learner', 'Admin'] as const).map((r) => (
                <button
                  key={r}
                  type="button"
                  className={roleFilter === r ? 'on' : ''}
                  onClick={() => {
                    setRoleFilter(r);
                    setPage(1);
                  }}
                >
                  {r === 'all' ? 'Mọi vai trò' : r}
                </button>
              ))}
            </div>

            <span className="adm-users-count">
              {filteredUsers.length} tài khoản
            </span>
          </div>
        </div>

        {isLoading ? (
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 10, padding: '64px 20px', color: 'var(--sumi-muted)' }}>
            <div className="h-6 w-6 animate-spin rounded-full border-2 border-[var(--line-strong)] border-t-[var(--ai)]" />
            <span style={{ fontSize: 14, fontWeight: 500 }}>Đang tải danh sách học viên...</span>
          </div>
        ) : filteredUsers.length === 0 ? (
          <div style={{ padding: '48px 20px' }}>
            <EmptyState
              icon="person_search"
              title="Không tìm thấy tài khoản phù hợp"
              action={
                hasFilters ? (
                  <Button variant="secondary" size="sm" onClick={resetFilters}>
                    Xóa bộ lọc
                  </Button>
                ) : undefined
              }
            >
              Thử đổi từ khóa tìm kiếm hoặc chọn lại trạng thái lọc ở phía trên.
            </EmptyState>
          </div>
        ) : (
          <div className="adm-table-wrap">
            <table className="adm-table">
              <thead>
                <tr>
                  <th>Học viên</th>
                  <th>Vai trò</th>
                  <th>Credit</th>
                  <th>Luyện tập</th>
                  <th>Ngày tham gia</th>
                  <th>Trạng thái</th>
                  <th>Thao tác</th>
                </tr>
              </thead>
              <tbody>
                {filteredUsers.map((item) => {
                  const isAdminUser = item.role.toLowerCase() === 'admin';
                  const initial = (item.fullName || item.email || 'U').charAt(0).toUpperCase();
                  return (
                    <tr key={item.id}>
                      <td>
                        <div className="adm-user-cell">
                          <span className={`adm-avatar ${!item.isActive ? 'is-banned' : ''}`}>
                            {item.profilePictureUrl ? (
                              <img src={resolveMediaUrl(item.profilePictureUrl)} alt={item.fullName} />
                            ) : (
                              initial
                            )}
                          </span>
                          <div style={{ minWidth: 0 }}>
                            <div className="adm-user-name">
                              <span className="truncate">{item.fullName}</span>
                              {item.emailConfirmed && (
                                <span title="Email đã xác minh" style={{ color: 'var(--success)', display: 'inline-flex' }}>
                                  <Icon name="verified" size={15} fill />
                                </span>
                              )}
                            </div>
                            <div className="adm-user-email truncate">{item.email}</div>
                          </div>
                        </div>
                      </td>

                      <td>
                        <span className={`adm-pill ${isAdminUser ? 'adm-pill--admin' : 'adm-pill--role'}`}>
                          {item.role}
                        </span>
                      </td>

                      <td>
                        {isAdminUser ? (
                          <span style={{ color: 'var(--sumi-muted)' }}>—</span>
                        ) : (
                          <span className="adm-credit-pill">
                            <Icon name="toll" size={14} />
                            {fmt(item.creditBalance)}
                          </span>
                        )}
                      </td>

                      <td style={{ color: 'var(--sumi-muted)', fontWeight: 600 }}>
                        {item.totalRoleplaySessions} phiên
                      </td>

                      <td style={{ color: 'var(--sumi-muted)' }}>
                        {formatDate(item.createdAt)}
                      </td>

                      <td>
                        <span className={`adm-pill ${item.isActive ? 'adm-pill--ok' : 'adm-pill--danger'}`}>
                          <span className="adm-pill-dot" />
                          {item.isActive ? 'Hoạt động' : 'Đã khóa'}
                        </span>
                      </td>

                      <td>
                        <div className="adm-actions">
                          <button type="button" className="adm-act-btn" onClick={() => setDetailUser(item)}>
                            <Icon name="visibility" size={15} />
                            Chi tiết
                          </button>
                          {!isAdminUser && (
                            <>
                              <button
                                type="button"
                                className={`adm-act-btn ${item.isActive ? 'tone-warn' : 'tone-ok'}`}
                                onClick={() => handleOpenBanUnbanModal(item)}
                              >
                                <Icon name={item.isActive ? 'lock' : 'lock_open'} size={15} />
                                {item.isActive ? 'Khóa' : 'Mở khóa'}
                              </button>
                              <button
                                type="button"
                                className="adm-act-btn tone-danger"
                                title="Xóa vĩnh viễn tài khoản"
                                onClick={() => handleOpenDeleteModal(item)}
                              >
                                <Icon name="delete" size={15} />
                                Xóa
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {!isLoading && totalPages > 1 && (
          <div className="adm-pager">
            <span>
              Trang <strong style={{ color: 'var(--sumi)' }}>{page}</strong> / {totalPages} · Tổng{' '}
              <strong style={{ color: 'var(--sumi)' }}>{fmt(totalCount)}</strong> tài khoản
            </span>
            <div style={{ display: 'flex', gap: 8 }}>
              <Button variant="secondary" size="sm" disabled={page <= 1} onClick={() => setPage((p) => Math.max(1, p - 1))}>
                Trước
              </Button>
              <Button variant="secondary" size="sm" disabled={page >= totalPages} onClick={() => setPage((p) => Math.min(totalPages, p + 1))}>
                Sau
              </Button>
            </div>
          </div>
        )}
      </section>

      {/* Modal Chi tiết người dùng */}
      {detailUser && (
        <div className="adm-modal-overlay" onClick={() => setDetailUser(null)}>
          <div className="adm-modal" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
            <div className="adm-modal-head">
              <h3>Hồ sơ người dùng</h3>
              <button type="button" className="jc-iconbtn" onClick={() => setDetailUser(null)} aria-label="Đóng">
                <Icon name="close" size={20} />
              </button>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
              <span className={`adm-avatar ${!detailUser.isActive ? 'is-banned' : ''}`} style={{ width: 52, height: 52, fontSize: 20 }}>
                {detailUser.profilePictureUrl ? (
                  <img src={resolveMediaUrl(detailUser.profilePictureUrl)} alt={detailUser.fullName} />
                ) : (
                  (detailUser.fullName || detailUser.email || 'U').charAt(0).toUpperCase()
                )}
              </span>
              <div style={{ minWidth: 0, flex: 1 }}>
                <div style={{ fontSize: 16, fontWeight: 700 }} className="truncate">
                  {detailUser.fullName}
                </div>
                <div style={{ fontSize: 13, color: 'var(--sumi-muted)' }} className="truncate">
                  {detailUser.email}
                </div>
                <div style={{ marginTop: 6 }}>
                  <span className={`adm-pill ${detailUser.isActive ? 'adm-pill--ok' : 'adm-pill--danger'}`}>
                    <span className="adm-pill-dot" />
                    {detailUser.isActive ? 'Đang hoạt động' : 'Đã khóa'}
                  </span>
                </div>
              </div>
            </div>

            <div className="adm-kv">
              <div className="adm-kv-row">
                <span>Mã tài khoản</span>
                <strong style={{ fontFamily: 'monospace', fontSize: 12 }}>{detailUser.id}</strong>
              </div>
              <div className="adm-kv-row">
                <span>Vai trò</span>
                <strong>{detailUser.role}</strong>
              </div>
              <div className="adm-kv-row">
                <span>Xác thực Email</span>
                <strong style={{ color: detailUser.emailConfirmed ? 'var(--success)' : 'var(--warning)' }}>
                  {detailUser.emailConfirmed ? 'Đã xác minh' : 'Chưa xác minh'}
                </strong>
              </div>
              {detailUser.role.toLowerCase() !== 'admin' && (
                <div className="adm-kv-row">
                  <span>Số dư Credit</span>
                  <strong style={{ color: 'var(--credit)' }}>{fmt(detailUser.creditBalance)} Credits</strong>
                </div>
              )}
              <div className="adm-kv-row">
                <span>Phiên hội thoại AI</span>
                <strong>{detailUser.totalRoleplaySessions} phiên</strong>
              </div>
              <div className="adm-kv-row">
                <span>Ngày tham gia</span>
                <strong>{formatDate(detailUser.createdAt)}</strong>
              </div>
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
              {detailUser.role.toLowerCase() !== 'admin' && (
                <>
                  <Button
                    variant="danger"
                    size="sm"
                    icon="delete"
                    onClick={() => {
                      const target = detailUser;
                      setDetailUser(null);
                      handleOpenDeleteModal(target);
                    }}
                  >
                    Xóa tài khoản
                  </Button>
                  <Button
                    variant={detailUser.isActive ? 'danger' : 'primary'}
                    size="sm"
                    icon={detailUser.isActive ? 'lock' : 'lock_open'}
                    onClick={() => {
                      const target = detailUser;
                      setDetailUser(null);
                      handleOpenBanUnbanModal(target);
                    }}
                  >
                    {detailUser.isActive ? 'Khóa tài khoản' : 'Mở khóa tài khoản'}
                  </Button>
                </>
              )}
              <Button variant="secondary" size="sm" onClick={() => setDetailUser(null)}>
                Đóng
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Xác nhận Khóa / Mở khóa */}
      {confirmTargetUser && (
        <div className="adm-modal-overlay" onClick={() => !isUpdatingStatus && setConfirmTargetUser(null)}>
          <div className="adm-modal" role="dialog" aria-modal="true" style={{ maxWidth: 440 }} onClick={(e) => e.stopPropagation()}>
            <div className="adm-modal-head">
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <span
                  className="adm-stat-ic"
                  style={{
                    width: 38,
                    height: 38,
                    background: confirmTargetUser.isActive ? 'var(--warning-soft)' : 'var(--success-soft)',
                    color: confirmTargetUser.isActive ? 'var(--warning)' : 'var(--success)',
                  }}
                >
                  <Icon name={confirmTargetUser.isActive ? 'lock' : 'lock_open'} size={20} />
                </span>
                <h3>{confirmTargetUser.isActive ? 'Khóa tài khoản' : 'Mở khóa tài khoản'}</h3>
              </div>
              <button
                type="button"
                className="jc-iconbtn"
                disabled={isUpdatingStatus}
                onClick={() => setConfirmTargetUser(null)}
                aria-label="Đóng"
              >
                <Icon name="close" size={20} />
              </button>
            </div>

            <div className={`adm-notice-box ${confirmTargetUser.isActive ? 'tone-warn' : 'tone-ok'}`}>
              <div>
                <div style={{ fontWeight: 700, fontSize: 14 }}>{confirmTargetUser.fullName}</div>
                <div style={{ fontSize: 12.5, color: 'var(--sumi-muted)' }}>{confirmTargetUser.email}</div>
              </div>
              <p style={{ margin: 0, fontSize: 13, lineHeight: '20px', color: 'var(--sumi)' }}>
                {confirmTargetUser.isActive
                  ? 'Khi bị khóa, học viên sẽ không thể đăng nhập hoặc luyện tập cho đến khi được mở khóa lại. Hệ thống sẽ gửi email thông báo tới học viên.'
                  : 'Khi được mở khóa, học viên có thể đăng nhập và sử dụng toàn bộ tính năng bình thường. Hệ thống sẽ gửi email thông báo tới học viên.'}
              </p>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              <label style={{ fontSize: 12.5, fontWeight: 700 }}>
                Lý do {confirmTargetUser.isActive ? 'khóa' : 'mở khóa'} (tùy chọn)
              </label>
              <textarea
                rows={2}
                className="adm-textarea"
                value={statusReason}
                onChange={(e) => setStatusReason(e.target.value)}
                placeholder={
                  confirmTargetUser.isActive
                    ? 'VD: Vi phạm quy chuẩn cộng đồng, spam...'
                    : 'Nhập ghi chú mở khóa tài khoản...'
                }
              />
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
              <Button variant="secondary" size="sm" disabled={isUpdatingStatus} onClick={() => setConfirmTargetUser(null)}>
                Hủy
              </Button>
              <Button
                variant={confirmTargetUser.isActive ? 'danger' : 'primary'}
                size="sm"
                icon={confirmTargetUser.isActive ? 'lock' : 'lock_open'}
                disabled={isUpdatingStatus}
                onClick={handleConfirmChangeStatus}
              >
                {isUpdatingStatus ? 'Đang xử lý...' : confirmTargetUser.isActive ? 'Xác nhận khóa' : 'Xác nhận mở khóa'}
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Xác nhận Xóa vĩnh viễn tài khoản */}
      {deleteTargetUser && (
        <div className="adm-modal-overlay" onClick={() => !isDeleting && setDeleteTargetUser(null)}>
          <div className="adm-modal" role="dialog" aria-modal="true" style={{ maxWidth: 440 }} onClick={(e) => e.stopPropagation()}>
            <div className="adm-modal-head">
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <span
                  className="adm-stat-ic"
                  style={{ width: 38, height: 38, background: 'var(--danger-soft)', color: 'var(--danger)' }}
                >
                  <Icon name="delete_forever" size={20} />
                </span>
                <h3>Xóa vĩnh viễn tài khoản</h3>
              </div>
              <button
                type="button"
                className="jc-iconbtn"
                disabled={isDeleting}
                onClick={() => setDeleteTargetUser(null)}
                aria-label="Đóng"
              >
                <Icon name="close" size={20} />
              </button>
            </div>

            <div className="adm-notice-box tone-danger">
              <div>
                <div style={{ fontWeight: 700, fontSize: 14 }}>{deleteTargetUser.fullName}</div>
                <div style={{ fontSize: 12.5, color: 'var(--sumi-muted)' }}>{deleteTargetUser.email}</div>
              </div>
              <p style={{ margin: 0, fontSize: 13, lineHeight: '20px', color: 'var(--danger)', fontWeight: 500 }}>
                Hành động này sẽ xóa hoàn toàn tài khoản và toàn bộ dữ liệu học tập, giao dịch, bài viết liên quan. Người dùng sẽ nhận được email thông báo và có thể đăng ký lại từ đầu bằng email này.
              </p>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              <label style={{ fontSize: 12.5, fontWeight: 700 }}>Lý do xóa tài khoản (tùy chọn)</label>
              <textarea
                rows={2}
                className="adm-textarea"
                value={deleteReason}
                onChange={(e) => setDeleteReason(e.target.value)}
                placeholder="VD: Theo yêu cầu người dùng hoặc vi phạm nghiêm trọng..."
              />
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
              <Button variant="secondary" size="sm" disabled={isDeleting} onClick={() => setDeleteTargetUser(null)}>
                Hủy
              </Button>
              <Button
                variant="danger"
                size="sm"
                icon="delete_forever"
                disabled={isDeleting}
                onClick={handleConfirmDeleteUser}
              >
                {isDeleting ? 'Đang xóa...' : 'Xác nhận xóa vĩnh viễn'}
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default AdminUserManagementView;
