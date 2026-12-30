import { Game } from './game';
import { Lobby } from './lobby';
import type { Env } from './env';

export { Game, Lobby };

const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { 'cache-control': 'no-store' } });

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const parts = url.pathname.split('/').filter(Boolean); // api, games, :id, action, arg
    if (parts[0] !== 'api') return env.ASSETS.fetch(request);
    if (parts[1] !== 'games') return json({ error: '없는 주소예요.' }, 404);

    if (parts.length === 2) {
      if (request.method === 'GET') return json(await env.LOBBY.getByName('main').list());
      if (request.method === 'POST') {
        const id = crypto.randomUUID().replaceAll('-', '').slice(0, 12);
        const body = await request.json().catch(() => null);
        const result = await env.GAME.getByName(id).create(id, body);
        return 'error' in result ? json(result, 400) : json(result);
      }
      return json({ error: '지원하지 않는 요청이에요.' }, 405);
    }
    if (!/^[0-9a-f]{12}$/.test(parts[2])) return json({ error: '없는 게임이에요.' }, 404);
    return env.GAME.getByName(parts[2]).fetch(request);
  },
} satisfies ExportedHandler<Env>;
