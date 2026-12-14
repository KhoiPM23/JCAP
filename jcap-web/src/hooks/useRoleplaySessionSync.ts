import { useEffect, useEffectEvent } from 'react';
import { roleplayService } from '../services/roleplayService';
import type { RoleplaySessionDetailsDto } from '../types/roleplay';

export function useRoleplaySessionSync(
  sessionId: number,
  revision: string | undefined,
  enabled: boolean,
  onUpdate: (session: RoleplaySessionDetailsDto) => void,
) {
  const applyUpdate = useEffectEvent(onUpdate);

  useEffect(() => {
    if (!enabled || !revision) return;
    let disposed = false;
    let request: AbortController | undefined;
    let retry: number | undefined;
    let retryDelay = 500;

    async function listen(after: string) {
      const controller = new AbortController();
      request = controller;
      const timeout = window.setTimeout(() => controller.abort(), 20_000);
      try {
        const result = await roleplayService.waitForSessionUpdate(sessionId, after, controller.signal);
        if (disposed || result.state === 'closed') return;
        retryDelay = 500;
        if (result.state === 'updated') {
          applyUpdate(result.session);
          return;
        }
        retry = window.setTimeout(() => void listen(after), 0);
      } catch {
        if (!disposed) {
          retry = window.setTimeout(() => void listen(after), retryDelay);
          retryDelay = Math.min(retryDelay * 2, 8_000);
        }
      } finally {
        window.clearTimeout(timeout);
      }
    }

    void listen(revision);
    return () => {
      disposed = true;
      request?.abort();
      window.clearTimeout(retry);
    };
  }, [enabled, revision, sessionId]);
}
