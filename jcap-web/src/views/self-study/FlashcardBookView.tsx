import React from 'react';
import { useLocation } from 'react-router-dom';
import { LibraryBook } from '../../components/flashcards/LibraryBook';
import { parseFlashcardPath } from '../../components/flashcards/paths';
import { useFlashcardBook } from '../../hooks/useFlashcardBook';

/** Flashcard là một cuốn sổ: đường dẫn chỉ quyết định tab và trang đang mở (HANDOFF 9l) */
export const FlashcardBookView: React.FC = () => {
  const { pathname } = useLocation();
  const data = useFlashcardBook();
  const route = parseFlashcardPath(pathname);
  return <LibraryBook route={route.kind === 'cards' ? route : { kind: 'book' }} data={data} />;
};
