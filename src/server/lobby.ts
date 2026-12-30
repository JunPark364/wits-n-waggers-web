import { DurableObject } from 'cloudflare:workers';
import type { GameSummary } from '../shared/types';
import { GAME_TTL_MS, type Env } from './env';

type Entry = GameSummary & { createdAt: number; updatedAt: number };

/** 열려 있는 게임 목록. 하나만 존재한다. */
export class Lobby extends DurableObject<Env> {
  async list(): Promise<GameSummary[]> {
    const entries = [...(await this.ctx.storage.list<Entry>({ prefix: 'g:' })).values()];
    return entries
      .filter((e) => Date.now() - e.updatedAt < GAME_TTL_MS)
      .sort((a, b) => Number(b.phase === 'lobby') - Number(a.phase === 'lobby') || b.createdAt - a.createdAt)
      .map(({ createdAt: _c, updatedAt: _u, ...summary }) => summary);
  }

  async upsert(summary: GameSummary) {
    const key = `g:${summary.id}`;
    const now = Date.now();
    const before = await this.ctx.storage.get<Entry>(key);
    await this.ctx.storage.put<Entry>(key, { ...summary, createdAt: before?.createdAt ?? now, updatedAt: now });
  }

  async remove(id: string) {
    await this.ctx.storage.delete(`g:${id}`);
  }
}
