import type { Game } from './game';
import type { Lobby } from './lobby';

export interface Env {
  ASSETS: Fetcher;
  LOBBY: DurableObjectNamespace<Lobby>;
  GAME: DurableObjectNamespace<Game>;
}
export const GAME_TTL_MS = 24 * 60 * 60 * 1000;
