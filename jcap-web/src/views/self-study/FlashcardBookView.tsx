import React, { useEffect, useRef, useState } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { isFirstOpenThisLogin, lastPlace } from '../../components/flashcards/bookMemory';
import { LibraryBook } from '../../components/flashcards/LibraryBook';
import { parseFlashcardPath } from '../../components/flashcards/paths';
import { StudyBook } from '../../components/flashcards/study/StudyBook';
import { TestBook } from '../../components/flashcards/test/TestBook';
import { useAuth } from '../../contexts/AuthContext';
import { useFlashcardBook } from '../../hooks/useFlashcardBook';

/** Flashcard là một cuốn sổ: đường dẫn chỉ quyết định tab, trang đang mở, phòng ôn và kiểm tra (HANDOFF 9l) */
export const FlashcardBookView: React.FC = () => {
  const location = useLocation();
  const data = useFlashcardBook();
  const route = parseFlashcardPath(location.pathname);
  const { token } = useAuth();

  // Từ mục khác quay về /flashcards: mở lại trang xem gần nhất (lần đầu sau đăng nhập thì để Mục lục)
  const [restore] = useState(() => {
    const bare = route.kind === 'book' && !location.search;
    if (!bare || isFirstOpenThisLogin(token)) return null;
    const place = lastPlace(token);
    return place ? { key: location.key, place } : null;
  });

  // Rời phòng ôn hoặc kiểm tra thì số liệu đã đổi: tải lại ngầm
  const wasBusy = useRef(false);
  const busy = route.kind === 'study' || route.kind === 'test';
  const { refresh } = data;
  useEffect(() => {
    if (wasBusy.current && !busy) refresh();
    wasBusy.current = busy;
  }, [busy, refresh]);

  if (restore && restore.key === location.key) {
    return <Navigate replace to={restore.place.url} state={{ toc: restore.place.toc }} />;
  }

  // Mỗi lần điều hướng tới một phiên hay một đề là bắt đầu mới
  if ((route.kind === 'test' || route.kind === 'study') && route.topicId === 'recommendations'
    && !(route.kind === 'study' && (location.state?.from || new URLSearchParams(location.search).has('resume')))) {
    return <Navigate replace to="/flashcards" state={{ toc: true }} />;
  }

  if (route.kind === 'study') {
    return <StudyBook key={location.key} topicId={route.topicId} contentType={route.contentType} savedCount={data.saved.length} />;
  }
  if (route.kind === 'test') {
    return <TestBook key={location.key} topicId={route.topicId} contentType={route.contentType} savedCount={data.saved.length} />;
  }
  return <LibraryBook route={route} data={data} />;
};
