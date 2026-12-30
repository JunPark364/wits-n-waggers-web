import { DurableObject } from 'cloudflare:workers';
import { gainFor, gainTotal, nextColor, placeBet, winningValue } from '../shared/rules';
import {
  MAX_QUESTIONS, MAX_SCORE,
  type ClientMessage, type EvidenceKind, type GameView, type Phase, type PieceKind, type Question, type ServerMessage, type Team,
} from '../shared/types';
import { GAME_TTL_MS, type Env } from './env';

interface State {
  id: string;
  name: string;
  phase: Phase;
  hostToken: string;
  questions: Question[];
  questionIndex: number;
  pending: { id: string; name: string }[];
  teams: Team[];
  /** 참가 토큰 → 팀 id. 거절된 팀의 토큰도 남겨서 거절 화면을 보여준다. */
  tokens: Record<string, string>;
}
type Session = { role: 'host' } | { role: 'player'; id: string };

const PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const MAX_PHOTO_BYTES = 1_900_000;
const MAX_PENDING = 20;

const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { 'cache-control': 'no-store' } });
const text = (value: unknown, max: number) => (typeof value === 'string' ? value.trim().slice(0, max) : '');

export class Game extends DurableObject<Env> {
  private state: State | null = null;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    ctx.blockConcurrencyWhile(async () => {
      this.state = (await ctx.storage.get<State>('state')) ?? null;
    });
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
  }

  // ---------- 만들기 ----------

  async create(id: string, body: unknown): Promise<{ id: string; hostToken: string } | { error: string }> {
    if (this.state) return { error: '이미 있는 게임이에요.' };
    const input = (body ?? {}) as { name?: unknown; questions?: unknown };
    const name = text(input.name, 40);
    if (!name) return { error: '게임 이름을 적어주세요.' };
    if (!Array.isArray(input.questions) || !input.questions.length || input.questions.length > MAX_QUESTIONS)
      return { error: '문제 수가 올바르지 않아요.' };

    const questions: Question[] = [];
    for (const [i, raw] of input.questions.entries()) {
      const q = (raw ?? {}) as { text?: unknown; answer?: unknown; unit?: unknown; evidence?: { kind?: unknown; text?: unknown } };
      const questionText = text(q.text, 300);
      if (!questionText) return { error: `Q${i + 1}의 문제가 비어 있어요.` };
      if (typeof q.answer !== 'number' || !Number.isFinite(q.answer)) return { error: `Q${i + 1}의 정답은 숫자여야 해요.` };
      const kind: EvidenceKind = q.evidence?.kind === 'photo' || q.evidence?.kind === 'text' ? q.evidence.kind : 'none';
      questions.push({
        text: questionText,
        answer: q.answer,
        unit: text(q.unit, 10),
        evidence: { kind, text: kind === 'text' ? text(q.evidence?.text, 2000) : '' },
      });
    }
    const hostToken = crypto.randomUUID();
    this.state = { id, name, phase: 'draft', hostToken, questions, questionIndex: 0, pending: [], teams: [], tokens: {} };
    await this.save();
    return { id, hostToken };
  }

  // ---------- HTTP ----------

  async fetch(request: Request): Promise<Response> {
    const state = this.state;
    if (!state) return json({ error: '없거나 끝난 게임이에요.' }, 404);
    const [, , , action, arg] = new URL(request.url).pathname.split('/').filter(Boolean);
    const route = `${request.method} ${action ?? ''}`;

    if (route === 'GET ws') {
      if (request.headers.get('Upgrade') !== 'websocket') return json({ error: 'WebSocket 요청이 아니에요.' }, 426);
      const [client, server] = Object.values(new WebSocketPair());
      this.ctx.acceptWebSocket(server);
      return new Response(null, { status: 101, webSocket: client });
    }
    if (route === 'POST join') return this.join(state, await request.json().catch(() => null));
    if (route === 'GET photo') return this.photo(state, Number(arg));

    if (request.headers.get('authorization') !== `Bearer ${state.hostToken}`) return json({ error: '권한이 없어요.' }, 403);
    if (state.phase !== 'draft') return json({ error: '이미 열린 게임이에요.' }, 409);
    if (route === 'PUT photo') return this.putPhoto(state, Number(arg), request);
    if (route === 'POST open') {
      for (const [i, q] of state.questions.entries())
        if (q.evidence.kind === 'photo' && !(await this.ctx.storage.get(`photo:${i}`)))
          return json({ error: `Q${i + 1}의 사진이 올라가지 않았어요.` }, 400);
      state.phase = 'lobby';
      await this.changed();
      return json({ ok: true });
    }
    return json({ error: '없는 주소예요.' }, 404);
  }

  private async join(state: State, body: unknown) {
    const name = text((body as { name?: unknown } | null)?.name, 12);
    if (!name) return json({ error: '이름을 적어주세요.' }, 400);
    if (state.phase !== 'lobby') return json({ error: '이미 시작한 게임이에요.' }, 409);
    if ([...state.teams, ...state.pending].some((t) => t.name === name)) return json({ error: '이미 있는 이름이에요.' }, 409);
    if (state.pending.length >= MAX_PENDING) return json({ error: '신청이 너무 많아요. 잠시 뒤에 다시 해주세요.' }, 429);
    const id = crypto.randomUUID().slice(0, 8);
    const token = crypto.randomUUID();
    state.tokens[token] = id;
    state.pending.push({ id, name });
    await this.changed();
    return json({ token });
  }

  private async putPhoto(state: State, index: number, request: Request) {
    if (state.questions[index]?.evidence.kind !== 'photo') return json({ error: '사진을 넣을 문제가 아니에요.' }, 400);
    const type = request.headers.get('content-type') ?? '';
    if (!PHOTO_TYPES.includes(type)) return json({ error: '사진 파일만 올릴 수 있어요.' }, 415);
    const data = await request.arrayBuffer();
    if (!data.byteLength || data.byteLength > MAX_PHOTO_BYTES) return json({ error: '사진이 너무 커요.' }, 413);
    await this.ctx.storage.put(`photo:${index}`, { type, data });
    return json({ ok: true });
  }

  /** 정답이 공개된 문제의 사진만 내준다. */
  private async photo(state: State, index: number) {
    const revealed = index < state.questionIndex || (index === state.questionIndex && ['result', 'finished'].includes(state.phase));
    const photo = revealed ? await this.ctx.storage.get<{ type: string; data: ArrayBuffer }>(`photo:${index}`) : undefined;
    if (!photo) return json({ error: '없는 사진이에요.' }, 404);
    return new Response(photo.data, {
      headers: { 'content-type': photo.type, 'x-content-type-options': 'nosniff', 'cache-control': 'private, max-age=3600' },
    });
  }

  // ---------- WebSocket ----------

  async webSocketMessage(ws: WebSocket, raw: string | ArrayBuffer) {
    const state = this.state;
    if (!state) return this.send(ws, { t: 'gone' });
    let msg: ClientMessage;
    try {
      msg = JSON.parse(raw as string);
    } catch {
      return;
    }
    if (typeof msg !== 'object' || msg === null) return;

    if (msg.t === 'hello') {
      const id = typeof msg.token === 'string' && Object.hasOwn(state.tokens, msg.token) ? state.tokens[msg.token] : null;
      const session: Session | null = msg.token === state.hostToken ? { role: 'host' } : id ? { role: 'player', id } : null;
      if (!session) return this.send(ws, { t: 'gone' });
      ws.serializeAttachment(session);
      return this.broadcast();
    }
    const session = ws.deserializeAttachment() as Session | null;
    if (!session) return;
    const error = session.role === 'host' ? await this.onHost(state, msg) : this.onTeam(state, session.id, msg);
    if (error) return this.send(ws, { t: 'error', message: error });
    if (this.state) await this.changed();
  }

  async webSocketClose(ws: WebSocket) {
    this.broadcast(ws);
  }
  async webSocketError(ws: WebSocket) {
    this.broadcast(ws);
  }

  private async onHost(state: State, msg: ClientMessage): Promise<string | void> {
    const waiting = (done: (t: Team) => boolean) => {
      const online = this.onlineIds();
      return state.teams.some((t) => !done(t) && online.has(t.id));
    };
    switch (msg.t) {
      case 'approve': {
        if (state.phase !== 'lobby') return '이미 시작한 게임이에요.';
        const applicant = state.pending.find((p) => p.id === msg.id);
        if (!applicant) return;
        const color = nextColor(state.teams);
        if (color === null) return '자리가 다 찼어요.';
        state.pending = state.pending.filter((p) => p !== applicant);
        state.teams.push({
          ...applicant, color, score: 0, answer: null, bets: { big: null, small: null }, locked: false, gain: null,
        });
        return;
      }
      case 'reject':
        state.pending = state.pending.filter((p) => p.id !== msg.id);
        return;
      case 'start':
        if (state.phase !== 'lobby') return;
        if (!state.teams.length) return '참가 팀을 먼저 승인해주세요.';
        state.pending = [];
        state.phase = 'answering';
        return;
      case 'reveal':
        if (state.phase !== 'answering') return;
        if (waiting((t) => t.answer !== null) || !state.teams.some((t) => t.answer !== null)) return '아직 제출하지 않은 팀이 있어요.';
        state.phase = 'betting';
        return;
      case 'check': {
        if (state.phase !== 'betting') return;
        if (waiting((t) => t.locked)) return '아직 말을 걸고 있는 팀이 있어요.';
        const winner = winningValue(state.teams, state.questions[state.questionIndex].answer);
        for (const team of state.teams) {
          team.gain = gainFor(team, winner);
          team.score = Math.min(MAX_SCORE, team.score + gainTotal(team.gain));
        }
        state.phase = 'result';
        return;
      }
      case 'next':
        if (state.phase !== 'result') return;
        if (state.questionIndex + 1 >= state.questions.length) {
          state.phase = 'finished';
          return;
        }
        state.questionIndex++;
        for (const team of state.teams) Object.assign(team, { answer: null, bets: { big: null, small: null }, locked: false, gain: null });
        state.phase = 'answering';
        return;
      case 'score': {
        const team = state.teams.find((t) => t.id === msg.id);
        if (!team || !Number.isInteger(msg.score) || msg.score < 0 || msg.score > MAX_SCORE) return '점수는 0부터 999까지 넣을 수 있어요.';
        team.score = msg.score;
        return;
      }
      case 'close':
        await this.destroy();
        return;
    }
  }

  private onTeam(state: State, id: string, msg: ClientMessage): string | void {
    if (msg.t === 'cancel') {
      state.pending = state.pending.filter((p) => p.id !== id);
      return;
    }
    const team = state.teams.find((t) => t.id === id);
    if (!team) return;
    switch (msg.t) {
      case 'submit':
        if (state.phase !== 'answering') return '정답판이 이미 공개됐어요.';
        if (typeof msg.answer !== 'number' || !Number.isFinite(msg.answer) || Math.abs(msg.answer) > 1e12) return '숫자만 적을 수 있어요.';
        team.answer = msg.answer;
        return;
      case 'edit':
        if (state.phase === 'answering') team.answer = null;
        return;
      case 'bet': {
        if (state.phase !== 'betting' || team.locked) return;
        const piece: PieceKind | null = msg.piece === 'big' || msg.piece === 'small' ? msg.piece : null;
        const bet = piece && placeBet(state.teams, id, piece, msg.value);
        if (bet) team.bets[piece] = bet;
        return;
      }
      case 'lock':
        if (state.phase !== 'betting') return;
        if (!team.bets.big || !team.bets.small) return '말 두 개를 모두 걸어주세요.';
        team.locked = true;
        return;
      case 'unlock':
        if (state.phase === 'betting') team.locked = false;
        return;
    }
  }

  // ---------- 상태 보내기 ----------

  private sockets(except?: WebSocket) {
    return this.ctx.getWebSockets().filter((ws) => ws !== except && ws.readyState === WebSocket.OPEN);
  }

  private onlineIds(except?: WebSocket) {
    const ids = new Set<string>();
    for (const ws of this.sockets(except)) {
      const session = ws.deserializeAttachment() as Session | null;
      if (session?.role === 'player') ids.add(session.id);
    }
    return ids;
  }

  private view(state: State, session: Session, online: Set<string>): GameView {
    const host = session.role === 'host';
    const me = host ? null : session.id;
    const team = state.teams.find((t) => t.id === me);
    const applicant = state.pending.find((p) => p.id === me);
    const question = state.questions[state.questionIndex];
    const revealed = ['betting', 'result', 'finished'].includes(state.phase);
    const playing = !['draft', 'lobby', 'finished'].includes(state.phase) && (host || !!team);
    return {
      id: state.id,
      name: state.name,
      phase: state.phase,
      role: host ? 'host' : team ? 'team' : applicant ? 'pending' : 'rejected',
      me,
      myName: team?.name ?? applicant?.name ?? null,
      questionIndex: state.questionIndex,
      questionCount: state.questions.length,
      questionText: playing ? question.text : null,
      teams: state.teams.map((t) => ({
        id: t.id, name: t.name, color: t.color, score: t.score, bets: t.bets, locked: t.locked, gain: t.gain,
        connected: online.has(t.id),
        submitted: t.answer !== null,
        answer: revealed || t.id === me ? t.answer : null,
      })),
      pending: host ? state.pending : [],
      result:
        state.phase === 'result' && playing
          ? { answer: question.answer, unit: question.unit, winner: winningValue(state.teams, question.answer), evidence: question.evidence }
          : null,
    };
  }

  private send(ws: WebSocket, message: ServerMessage) {
    try {
      ws.send(JSON.stringify(message));
    } catch {
      // 이미 끊긴 연결
    }
  }

  private broadcast(except?: WebSocket) {
    if (!this.state) return;
    const online = this.onlineIds(except);
    for (const ws of this.sockets(except)) {
      const session = ws.deserializeAttachment() as Session | null;
      if (session) this.send(ws, { t: 'state', view: this.view(this.state, session, online) });
    }
  }

  private async save() {
    await this.ctx.storage.put('state', this.state);
    await this.ctx.storage.setAlarm(Date.now() + GAME_TTL_MS);
  }

  private async changed() {
    const state = this.state!;
    await this.save();
    this.broadcast();
    const lobby = this.env.LOBBY.getByName('main');
    if (state.phase === 'finished') await lobby.remove(state.id);
    else if (state.phase !== 'draft')
      await lobby.upsert({
        id: state.id, name: state.name, phase: state.phase, questionCount: state.questions.length, colors: state.teams.map((t) => t.color),
      });
  }

  private async destroy() {
    const id = this.state?.id;
    for (const ws of this.sockets()) this.send(ws, { t: 'gone' });
    this.state = null;
    await this.ctx.storage.deleteAlarm();
    await this.ctx.storage.deleteAll();
    if (id) await this.env.LOBBY.getByName('main').remove(id);
  }

  async alarm() {
    await this.destroy();
  }
}
