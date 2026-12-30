export type Phase = 'draft' | 'lobby' | 'answering' | 'betting' | 'result' | 'finished';
export type PieceKind = 'big' | 'small';
export type EvidenceKind = 'none' | 'photo' | 'text';

export const MAX_TEAMS = 5;
export const MAX_QUESTIONS = 30;
export const MAX_SCORE = 999;
/** 모든 답이 정답보다 클 때 이기는 "1" 카드의 값 */
export const ONE_CARD = 1;

export const TEAM_COLORS = ['#E8406B', '#5CB88C', '#4DA3F5', '#E9BF5F', '#A77BF3'];
export const COLOR_NAMES = ['분홍', '초록', '파랑', '노랑', '보라'];

export interface Question {
  text: string;
  answer: number;
  unit: string;
  evidence: { kind: EvidenceKind; text: string };
}

/** 말이 놓인 곳. board는 큰 화면에서 말이 올라가는 정답판(팀 id 또는 'one'). */
export interface Bet {
  value: number;
  board: string;
}

export interface Gain {
  answer: number;
  big: number;
  small: number;
}

export interface Team {
  id: string;
  name: string;
  color: number;
  score: number;
  answer: number | null;
  bets: Record<PieceKind, Bet | null>;
  locked: boolean;
  gain: Gain | null;
}

export interface GameSummary {
  id: string;
  name: string;
  questionCount: number;
  colors: number[];
  phase: Phase;
}

export interface TeamView {
  id: string;
  name: string;
  color: number;
  score: number;
  connected: boolean;
  submitted: boolean;
  /** 정답판 공개 전에는 본인에게만 보인다 */
  answer: number | null;
  bets: Record<PieceKind, Bet | null>;
  locked: boolean;
  gain: Gain | null;
}

export interface ResultView {
  answer: number;
  unit: string;
  winner: number;
  evidence: { kind: EvidenceKind; text: string };
}

/** 서버가 각 화면에 보내는 상태. 정답은 결과 단계 전까지 아무에게도 보내지 않는다. */
export interface GameView {
  id: string;
  name: string;
  phase: Phase;
  role: 'host' | 'team' | 'pending' | 'rejected';
  me: string | null;
  myName: string | null;
  questionIndex: number;
  questionCount: number;
  questionText: string | null;
  teams: TeamView[];
  pending: { id: string; name: string }[];
  result: ResultView | null;
}

export type HostMessage =
  | { t: 'approve'; id: string }
  | { t: 'reject'; id: string }
  | { t: 'start' }
  | { t: 'reveal' }
  | { t: 'check' }
  | { t: 'next' }
  | { t: 'close' }
  | { t: 'score'; id: string; score: number };

export type TeamMessage =
  | { t: 'submit'; answer: number }
  | { t: 'edit' }
  | { t: 'bet'; piece: PieceKind; value: number }
  | { t: 'lock' }
  | { t: 'unlock' }
  | { t: 'cancel' };

export type ClientMessage = { t: 'hello'; token: string } | HostMessage | TeamMessage;
export type ServerMessage = { t: 'state'; view: GameView } | { t: 'error'; message: string } | { t: 'gone' };
