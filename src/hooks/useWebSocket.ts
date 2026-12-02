import { useEffect, useRef, useState, useCallback } from 'react';

export function useWebSocket(enabled: boolean, token: string | null, onEvent: (event: any) => void) {
  const wsRef = useRef<WebSocket | null>(null);
  const onEventRef = useRef(onEvent);
  onEventRef.current = onEvent;

  const [connected, setConnected] = useState(false);
  const activeScopesRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    if (!enabled) {
      wsRef.current?.close();
      wsRef.current = null;
      setConnected(false);
      return;
    }

    let closedByUnmount = false;
    let reconnectTimer: number | null = null;

    const connect = () => {
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(`${proto}//${window.location.host}/ws`);
      wsRef.current = ws;

      ws.onopen = () => {
        if (token) {
          ws.send(JSON.stringify({ type: 'auth', token }));
        }
      };

      ws.onmessage = (ev) => {
        try {
          const data = JSON.parse(ev.data);
          if (data.type === 'auth:ok') {
            setConnected(true);
            for (const scope of activeScopesRef.current) {
              ws.send(JSON.stringify({ type: 'subscribe', scope }));
            }
          }
          onEventRef.current(data);
        } catch {
          // ignore invalid frames
        }
      };

      ws.onclose = () => {
        setConnected(false);
        if (!closedByUnmount) {
          reconnectTimer = window.setTimeout(connect, 2500);
        }
      };
    };

    connect();

    return () => {
      closedByUnmount = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      wsRef.current?.close();
    };
  }, [enabled, token]);

  const send = useCallback((payload: unknown) => {
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify(payload));
    }
  }, []);

  const subscribe = useCallback((scope: string) => {
    if (!scope) return;
    activeScopesRef.current.add(scope);
    send({ type: 'subscribe', scope });
  }, [send]);

  const unsubscribe = useCallback((scope: string) => {
    activeScopesRef.current.delete(scope);
    send({ type: 'unsubscribe', scope });
  }, [send]);

  return { connected, send, subscribe, unsubscribe };
}
