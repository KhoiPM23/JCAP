import { useCallback, useEffect, useRef, useState } from 'react';
import { scenarioVoiceService } from '../../../services/scenarioVoiceService';
import { resolveMediaUrl } from '../../../utils/apiBase';
import { sanitizeDisplayJapanese } from '../../../utils/japaneseSanitizer';

/**
 * Một nguồn phát duy nhất cho cả trang: bản thu của học viên (URL) hoặc câu mẫu đọc bằng giọng Tokyo (TTS).
 * `playing` là khoá của thứ đang phát. Với bản thu có thêm tiến độ (0–1) và thời lượng (giây) cho AudioPlayer;
 * câu mẫu TTS không báo tiến độ nên chỉ có trạng thái đang phát.
 */
export function usePlayback() {
  const [playing, setPlaying] = useState<string | null>(null);
  const [progress, setProgress] = useState<Record<string, number>>({});
  const [duration, setDuration] = useState<Record<string, number>>({});
  const audioRef = useRef<HTMLAudioElement | null>(null);

  const stop = useCallback(() => {
    audioRef.current?.pause();
    audioRef.current = null;
    scenarioVoiceService.stopAllAudio();
    setPlaying(null);
  }, []);

  useEffect(() => stop, [stop]);

  const playUrl = useCallback(
    (key: string, url: string) => {
      if (playing === key) return stop();
      stop();
      const a = new Audio(resolveMediaUrl(url));
      audioRef.current = a;
      const done = () => {
        setPlaying((k) => (k === key ? null : k));
        setProgress((p) => ({ ...p, [key]: 0 }));
      };
      a.onloadedmetadata = () => {
        if (Number.isFinite(a.duration)) setDuration((d) => ({ ...d, [key]: Math.round(a.duration) }));
      };
      a.ontimeupdate = () => {
        if (a.duration > 0 && Number.isFinite(a.duration)) setProgress((p) => ({ ...p, [key]: a.currentTime / a.duration }));
      };
      a.onended = done;
      a.onerror = done;
      setPlaying(key);
      void a.play().catch(done);
    },
    [playing, stop],
  );

  const playText = useCallback(
    (key: string, text: string) => {
      if (playing === key) return stop();
      stop();
      setPlaying(key);
      void scenarioVoiceService.playAiSpeech(
        sanitizeDisplayJapanese(text),
        2,
        () => setPlaying((k) => (k === key ? null : k)),
        1.0,
        () => setPlaying(key),
      );
    },
    [playing, stop],
  );

  return { playing, progress, duration, playUrl, playText, stop };
}
