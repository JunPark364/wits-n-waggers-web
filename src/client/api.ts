import { useCallback, useEffect, useRef, useState } from 'react';
import type { ClientMessage, GameSummary, GameView, ServerMessage } from '../shared/types';

export async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`/api/games${path}`, init);
  } catch {
    throw new Error('인터넷 연결을 확인해주세요.');
  }
  const body = await response.json().catch(() => null);
  if (!response.ok) throw new Error(body?.error ?? '잠시 뒤에 다시 해주세요.');
  return body as T;
}

export const postJson = <T,>(path: string, body: unknown) =>
  api<T>(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });

const key = (role: 'host' | 'play', id: string) => `ww:${role}:${id}`;
export const tokens = {
  get: (role: 'host' | 'play', id: string) => localStorage.getItem(key(role, id)),
  set: (role: 'host' | 'play', id: string, token: string) => localStorage.setItem(key(role, id), token),
  clear: (role: 'host' | 'play', id: string) => localStorage.removeItem(key(role, id)),
};

/** 열려 있는 게임 목록. 3초마다 새로 읽는다. null이면 아직 읽는 중 */
export function useGameList() {
  const [games, setGames] = useState<GameSummary[] | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let alive = true;
    const load = () =>
      api<GameSummary[]>('')
        .then((list) => alive && (setGames(list), setFailed(false)))
        .catch(() => alive && setFailed(true));
    void load();
    const timer = setInterval(load, 3000);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, []);
  return { games, failed };
}

/** 게임 상태를 실시간으로 받는다. 끊기면 알아서 다시 연결한다. */
export function useGame(id: string, token: string) {
  const [view, setView] = useState<GameView | null>(null);
  const [gone, setGone] = useState(false);
  const [online, setOnline] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const socket = useRef<WebSocket | null>(null);

  useEffect(() => {
    let stopped = false;
    let retry = 0;
    let timer: ReturnType<typeof setTimeout>;
    let lastSeen = Date.now();

    const connect = () => {
      clearTimeout(timer);
      const ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/api/games/${id}/ws`);
      socket.current = ws;
      ws.onopen = () => {
        lastSeen = Date.now();
        ws.send(JSON.stringify({ t: 'hello', token }));
      };
      ws.onmessage = (event) => {
        lastSeen = Date.now();
        if (event.data === 'pong') return;
        const message = JSON.parse(event.data) as ServerMessage;
        if (message.t === 'state') {
          retry = 0;
          setOnline(true);
          setView(message.view);
          setError(null);
        } else if (message.t === 'error') setError(message.message);
        else {
          stopped = true;
          setGone(true);
        }
      };
      ws.onclose = async () => {
        if (stopped || socket.current !== ws) return;
        setOnline(false);
        // 게임이 지워졌으면 다시 연결하지 않는다 (사진 주소는 게임이 없을 때와 사진이 없을 때 모두 404라 문구로 구분)
        if (retry === 2) {
          const missing = await fetch(`/api/games/${id}/photo/-1`)
            .then(async (r) => ((await r.json()) as { error?: string }).error?.startsWith('없거나 끝난'))
            .catch(() => false);
          if (missing) return void (stopped || setGone(true));
        }
        if (!stopped) timer = setTimeout(connect, Math.min(5000, 400 * 2 ** retry++));
      };
    };
    connect();

    const ping = setInterval(() => {
      const ws = socket.current;
      if (ws?.readyState !== WebSocket.OPEN) return;
      if (Date.now() - lastSeen > 35000) ws.close();
      else ws.send('ping');
    }, 12000);
    // 핸드폰 화면을 다시 켰을 때 바로 이어 붙인다
    const wake = () => {
      if (document.visibilityState !== 'visible' || stopped) return;
      const state = socket.current?.readyState;
      if (state === WebSocket.CLOSED || state === WebSocket.CLOSING) {
        retry = 0;
        connect();
      }
    };
    document.addEventListener('visibilitychange', wake);
    return () => {
      stopped = true;
      clearTimeout(timer);
      clearInterval(ping);
      document.removeEventListener('visibilitychange', wake);
      socket.current?.close();
    };
  }, [id, token]);

  const send = useCallback((message: ClientMessage) => {
    if (socket.current?.readyState === WebSocket.OPEN) socket.current.send(JSON.stringify(message));
    else setError('연결이 끊겼어요. 다시 연결하고 있어요.');
  }, []);
  return { view, gone, online, error, send };
}
