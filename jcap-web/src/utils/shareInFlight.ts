/**
 * Gộp các lời gọi giống nhau đang chạy dở thành một: lời gọi thứ hai dùng chung kết quả của lời gọi đầu.
 * Dùng cho việc mở phiên ôn: React.StrictMode (bản dev) chạy effect hai lần, và người học có thể bấm đúp,
 * nếu không gộp thì hai yêu cầu mở phiên chạy song song và tạo hai phiên.
 */
const inFlight = new Map<string, Promise<unknown>>();

export function shareInFlight<T>(key: string, run: () => Promise<T>): Promise<T> {
  const running = inFlight.get(key);
  if (running) return running as Promise<T>;
  const p = run().finally(() => inFlight.delete(key));
  inFlight.set(key, p);
  return p;
}
