import { useLayoutEffect, useRef } from 'react';
import type { ChangeEvent, CompositionEvent } from 'react';
import { useLocation } from 'react-router-dom';

export function useLearningSearchInput(keyword: string, onSearch: (keyword: string) => void) {
  const { pathname, search } = useLocation();
  const ref = useRef<HTMLInputElement>(null);
  const initialKeyword = useRef(keyword);
  const composing = useRef(false);
  const lastSearch = useRef(keyword);

  useLayoutEffect(() => {
    const input = ref.current;
    if (!input || composing.current) return;
    // A deferred router render may still reflect an older keystroke.
    if (pathname !== window.location.pathname || search !== window.location.search) return;
    lastSearch.current = keyword;
    if (input.value !== keyword) input.value = keyword;
  }, [keyword, pathname, search]);

  function publishSearch(value: string) {
    if (value === lastSearch.current) return;
    lastSearch.current = value;
    onSearch(value);
  }

  // Let the browser keep its composition range until the selected text is committed.
  return {
    ref,
    defaultValue: initialKeyword.current,
    onCompositionStart() {
      composing.current = true;
    },
    onCompositionEnd(event: CompositionEvent<HTMLInputElement>) {
      composing.current = false;
      publishSearch(event.currentTarget.value);
    },
    onChange(event: ChangeEvent<HTMLInputElement>) {
      if (!composing.current) publishSearch(event.currentTarget.value);
    },
  };
}
