/** Đọc tiếng Nhật bằng giọng của trình duyệt. Không có giọng thì không làm gì */
export function speakJa(text: string | null | undefined): void {
  if (!text || typeof window === 'undefined' || !('speechSynthesis' in window)) return;
  window.speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = 'ja-JP';
  utterance.rate = 0.9;
  window.speechSynthesis.speak(utterance);
}
