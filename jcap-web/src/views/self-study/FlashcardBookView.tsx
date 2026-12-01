import React, { useEffect, useRef } from 'react';
import { useLocation } from 'react-router-dom';
import { LibraryBook } from '../../components/flashcards/LibraryBook';
import { parseFlashcardPath } from '../../components/flashcards/paths';
import { StudyBook } from '../../components/flashcards/study/StudyBook';
import { TestBook } from '../../components/flashcards/test/TestBook';
import { useFlashcardBook } from '../../hooks/useFlashcardBook';

/** Flashcard là một cuốn sổ: đường dẫn chỉ quyết định tab, trang đang mở, phòng ôn và kiểm tra (HANDOFF 9l) */
export const FlashcardBookView: React.FC = () => {
  const location = useLocation();
  const data = useFlashcardBook();
  const route = parseFlashcardPath(location.pathname);

  // Rời phòng ôn hoặc kiểm tra thì số liệu đã đổi: tải lại ngầm
  const wasBusy = useRef(false);
  const busy = route.kind === 'study' || route.kind === 'test';
  const { refresh } = data;
  useEffect(() => {
    if (wasBusy.current && !busy) refresh();
    wasBusy.current = busy;
  }, [busy, refresh]);

  // Mỗi lần điều hướng tới một phiên hay một đề là bắt đầu mới
  if (route.kind === 'study') {
    return <StudyBook key={location.key} topicId={route.topicId} contentType={route.contentType} savedCount={data.saved.length} />;
  }
  if (route.kind === 'test') {
    return <TestBook key={location.key} topicId={route.topicId} contentType={route.contentType} savedCount={data.saved.length} />;
  }
  return <LibraryBook route={route} data={data} />;
};
