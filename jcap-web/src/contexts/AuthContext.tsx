import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import type { User, RegisterPayload, RegisterResponseDto } from '../types/auth';
import { authService } from '../services/authService';
import { forgetRoleplaySession } from '../components/jcap/shell/recentRoleplay';
import {
  clearStoredAuthSession,
  isValidStoredUser,
  readStoredAuthSession,
  shouldClearSessionOnAuthError,
} from '../utils/authSession';

export interface AuthContextType {
  user: User | null;
  token: string | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  userLevel: string;
  loginError: string | null;
  registerError: string | null;
  googleError: string | null;
  clearLoginError: () => void;
  clearRegisterError: () => void;
  clearGoogleError: () => void;
  setUserLevel: (level: string) => void;
  refreshUser: () => Promise<void>;
  login: (email: string, password: string, level?: string) => Promise<void>;
  register: (payload: RegisterPayload) => Promise<RegisterResponseDto>;
  logout: () => Promise<void>;
  loginWithGoogle: () => void;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  // 1. Khôi phục phiên hợp lệ (bắt buộc đủ cả token và user có id/email); tự dọn phiên "ma" nếu thiếu
  const [initialSession] = useState(() => readStoredAuthSession());
  const [user, setUser] = useState<User | null>(initialSession.user);
  const [token, setToken] = useState<string | null>(initialSession.token);
  const [userLevel, setUserLevelState] = useState<string>(() => localStorage.getItem('jcap_level') || 'N5');

  // Nếu đã có sẵn cả user hợp lệ và token từ localStorage thì không cần hiện màn hình loading xoay vòng
  const [isLoading, setIsLoading] = useState<boolean>(() => {
    const urlParams = new URLSearchParams(window.location.search);
    const isGoogleCallback =
      (window.location.pathname === '/' || window.location.pathname === '/scenarios') && urlParams.has('token');
    const hasGoogleError =
      window.location.pathname === '/login' && urlParams.has('error') && !urlParams.has('confirmed');
    if (isGoogleCallback || hasGoogleError) return true;
    if (initialSession.user && initialSession.token) return false;
    return !!initialSession.token;
  });

  const [loginError, setLoginError] = useState<string | null>(null);
  const [registerError, setRegisterError] = useState<string | null>(null);
  const [googleError, setGoogleError] = useState<string | null>(null);

  const clearLoginError = useCallback(() => {
    setLoginError(null);
  }, []);

  const clearRegisterError = useCallback(() => {
    setRegisterError(null);
  }, []);

  const clearGoogleError = useCallback(() => {
    setGoogleError(null);
  }, []);

  // Hàm tiện ích lưu phiên đăng nhập đồng bộ vào cả React State và localStorage
  const saveSession = useCallback((userData: User, tokenStr?: string, levelStr?: string) => {
    setUser(userData);
    localStorage.setItem('jcap_user', JSON.stringify(userData));

    if (tokenStr) {
      setToken(tokenStr);
      localStorage.setItem('jcap_token', tokenStr);
    }
    if (levelStr) {
      setUserLevelState(levelStr);
      localStorage.setItem('jcap_level', levelStr);
    }
  }, []);

  const setUserLevel = useCallback((level: string) => {
    setUserLevelState(level);
    localStorage.setItem('jcap_level', level);
    setUser((prev) => {
      if (!prev) return null;
      const updated = { ...prev, level };
      localStorage.setItem('jcap_user', JSON.stringify(updated));
      return updated;
    });
  }, []);

  // Hàm làm mới thông tin người dùng và số dư credit từ máy chủ
  const refreshUser = useCallback(async () => {
    const activeToken = token || localStorage.getItem('jcap_token');
    if (!activeToken) return;
    try {
      const res = await authService.getCurrentUser(activeToken);
      if (res.success && res.data) {
        const savedLevel = res.data.jlptLevel || localStorage.getItem('jcap_level') || 'N5';
        setUser((prev) => {
          const refreshed: User = {
            id: res.data.userId,
            email: res.data.email,
            fullName: res.data.fullName,
            role: res.data.role,
            level: savedLevel,
            avatarUrl: prev?.avatarUrl,
            creditBalance: res.data.creditBalance,
            placementTestStatus: res.data.placementTestStatus ?? prev?.placementTestStatus ?? 'NotStarted',
            hasSeenPlacementPrompt: res.data.hasSeenPlacementPrompt ?? prev?.hasSeenPlacementPrompt ?? false,
            initialEstimatedLevel: res.data.initialEstimatedLevel ?? prev?.initialEstimatedLevel ?? null,
            initialConfidenceTier: res.data.initialConfidenceTier ?? prev?.initialConfidenceTier ?? null,
          };
          localStorage.setItem('jcap_user', JSON.stringify(refreshed));
          return refreshed;
        });
      } else if (shouldClearSessionOnAuthError(res)) {
        clearStoredAuthSession();
        setToken(null);
        setUser(null);
      }
    } catch (err) {
      console.error('Lỗi làm mới thông tin phiên đăng nhập:', err);
    }
  }, [token]);

  // Sync profile & credit updates from across the app into AuthContext user state
  useEffect(() => {
    const handleProfileUpdated = (e: Event) => {
      const customEvent = e as CustomEvent<any>;
      const detail = customEvent.detail;
      if (detail) {
        setUser((prev) => {
          if (!prev) return null;
          const updated: User = {
            ...prev,
            fullName: detail.fullName !== undefined ? detail.fullName : prev.fullName,
            level: detail.jlptLevel || detail.level || prev.level,
            avatarUrl: detail.profilePictureUrl || detail.avatarUrl || prev.avatarUrl,
            creditBalance: detail.creditBalance !== undefined ? detail.creditBalance : prev.creditBalance,
            placementTestStatus: detail.placementTestStatus !== undefined ? detail.placementTestStatus : prev.placementTestStatus,
            hasSeenPlacementPrompt: detail.hasSeenPlacementPrompt !== undefined ? detail.hasSeenPlacementPrompt : prev.hasSeenPlacementPrompt,
            initialEstimatedLevel: detail.initialEstimatedLevel !== undefined ? detail.initialEstimatedLevel : prev.initialEstimatedLevel,
            initialConfidenceTier: detail.initialConfidenceTier !== undefined ? detail.initialConfidenceTier : prev.initialConfidenceTier,
          };
          localStorage.setItem('jcap_user', JSON.stringify(updated));
          return updated;
        });
      }
    };

    window.addEventListener('jcap_profile_updated', handleProfileUpdated);
    return () => window.removeEventListener('jcap_profile_updated', handleProfileUpdated);
  }, []);

  // 2. Tự động khôi phục phiên đăng nhập hoặc xử lý callback từ Google OAuth
  useEffect(() => {
    const initAuth = async () => {
      try {
        const urlParams = new URLSearchParams(window.location.search);
        const isGoogleCallback =
          (window.location.pathname === '/' || window.location.pathname === '/scenarios') && urlParams.has('token');
        const googleToken = isGoogleCallback ? urlParams.get('token') : null;
        const googleError =
          window.location.pathname === '/login' && !urlParams.has('confirmed')
            ? urlParams.get('error')
            : null;
        const googleUserId = urlParams.get('userId');
        const googleEmail = urlParams.get('email');
        const googleFullName = urlParams.get('fullName');
        const googleRole = urlParams.get('role');
        const googleCreditBalance = urlParams.get('creditBalance');

        let activeToken = localStorage.getItem('jcap_token') || token;

        if (googleError) {
          setGoogleError(decodeURIComponent(googleError));
          window.history.replaceState({}, document.title, window.location.pathname);
        }

        if (googleToken) {
          activeToken = googleToken;
          setGoogleError(null);
          setToken(googleToken);
          localStorage.setItem('jcap_token', googleToken);

          if (googleUserId && googleEmail) {
            const savedLevel = localStorage.getItem('jcap_level') || 'N5';
            const parsedCredit = googleCreditBalance ? parseInt(googleCreditBalance, 10) : undefined;
            const googleUser: User = {
              id: decodeURIComponent(googleUserId),
              email: decodeURIComponent(googleEmail),
              fullName: decodeURIComponent(googleFullName || ''),
              role: decodeURIComponent(googleRole || 'Learner'),
              level: savedLevel,
              creditBalance: parsedCredit !== undefined && !isNaN(parsedCredit) ? parsedCredit : undefined,
            };
            saveSession(googleUser, googleToken, savedLevel);
          }

          window.history.replaceState({}, document.title, window.location.pathname);
        }

        // Xác thực ngầm (Silent Revalidation) với server
        if (activeToken) {
          const res = await authService.getCurrentUser(activeToken);
          if (res.success && res.data) {
            const savedLevel = res.data.jlptLevel || localStorage.getItem('jcap_level') || 'N5';
            const refreshedUser: User = {
              id: res.data.userId,
              email: res.data.email,
              fullName: res.data.fullName,
              role: res.data.role,
              level: savedLevel,
              creditBalance: res.data.creditBalance,
              placementTestStatus: res.data.placementTestStatus ?? 'NotStarted',
              hasSeenPlacementPrompt: res.data.hasSeenPlacementPrompt ?? false,
              initialEstimatedLevel: res.data.initialEstimatedLevel ?? null,
              initialConfidenceTier: res.data.initialConfidenceTier ?? null,
            };
            saveSession(refreshedUser, activeToken, savedLevel);
          } else if (shouldClearSessionOnAuthError(res)) {
            // Xóa phiên khi server từ chối token hoặc user không còn tồn tại (401/403/404)
            clearStoredAuthSession();
            setToken(null);
            setUser(null);
          }
        }
      } catch (err) {
        console.error('Lỗi kiểm tra phiên xác thực:', err);
      } finally {
        setIsLoading(false);
      }
    };

    initAuth();
  }, [saveSession]);

  // 3. Hàm Đăng nhập bằng Email & Password
  const login = async (email: string, password: string, level?: string) => {
    setLoginError(null);
    const res = await authService.login({ email, password });

    if (!res.success || !res.data) {
      const errorMsg = res.message || (res.errors && res.errors.length > 0 ? res.errors.join(', ') : 'Đăng nhập thất bại.');
      setLoginError(errorMsg);
      throw new Error(errorMsg);
    }

    const {
      token: jwtToken,
      userId,
      fullName,
      role,
      jlptLevel,
      creditBalance,
      placementTestStatus,
      hasSeenPlacementPrompt,
      initialEstimatedLevel,
      initialConfidenceTier,
    } = res.data;
    const finalLevel = level || jlptLevel || userLevel || 'N5';

    const userData: User = {
      id: userId,
      email,
      fullName,
      role,
      level: finalLevel,
      creditBalance: creditBalance ?? 0,
      placementTestStatus: placementTestStatus ?? 'NotStarted',
      hasSeenPlacementPrompt: hasSeenPlacementPrompt ?? false,
      initialEstimatedLevel: initialEstimatedLevel ?? null,
      initialConfidenceTier: initialConfidenceTier ?? null,
    };

    saveSession(userData, jwtToken, finalLevel);
  };

  // 4. Hàm Đăng ký tài khoản
  const register = async (payload: RegisterPayload): Promise<RegisterResponseDto> => {
    setRegisterError(null);
    const res = await authService.register(payload);

    if (!res.success || !res.data) {
      const errorMsg = res.message || (res.errors && res.errors.length > 0 ? res.errors.join(', ') : 'Đăng ký thất bại.');
      setRegisterError(errorMsg);
      throw new Error(errorMsg);
    }

    return res.data;
  };

  // 5. Ham Dang xuat
  const logout = async () => {
    try {
      if (token) {
        await authService.logout(token);
      }
    } catch (err) {
      console.error('Loi khi goi API logout:', err);
    } finally {
      clearStoredAuthSession();
      forgetRoleplaySession();
      setToken(null);
      setUser(null);
      setLoginError(null);
      setRegisterError(null);
      setGoogleError(null);
    }
  };

  // 6. Hàm Đăng nhập bằng Google
  const loginWithGoogle = () => {
    window.location.href = authService.getGoogleLoginUrl();
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        token,
        isAuthenticated: Boolean(isValidStoredUser(user) && token),
        isLoading,
        userLevel,
        loginError,
        registerError,
        googleError,
        clearLoginError,
        clearRegisterError,
        clearGoogleError,
        setUserLevel,
        refreshUser,
        login,
        register,
        logout,
        loginWithGoogle,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = (): AuthContextType => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth phải được sử dụng bên trong AuthProvider!');
  }
  return context;
};
