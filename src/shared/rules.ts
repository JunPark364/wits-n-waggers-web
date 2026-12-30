import { MAX_TEAMS, ONE_CARD, type Bet, type Gain, type PieceKind, type Team } from './types';

type Answered = Pick<Team, 'id' | 'answer'>;

/** 화면에 놓이는 순서. 맨 위는 항상 "1" 카드, 그 아래로 작은 수부터. 같은 답은 한 줄에 모인다. */
export function boardRows(teams: Answered[]): { value: number; boards: string[] }[] {
  const byValue = new Map<number, string[]>([[ONE_CARD, ['one']]]);
  for (const team of teams) {
    if (team.answer === null) continue;
    const row = byValue.get(team.answer);
    if (row) row.push(team.id);
    else byValue.set(team.answer, [team.id]);
  }
  return [...byValue]
    .map(([value, boards]) => ({ value, boards }))
    .sort((a, b) => (a.value === ONE_CARD ? -1 : b.value === ONE_CARD ? 1 : a.value - b.value));
}

/** 정답을 넘지 않으면서 가장 가까운 답. 모두 정답보다 크면 "1" 카드. */
export function winningValue(teams: Answered[], correct: number): number {
  const fits = teams.flatMap((t) => (t.answer !== null && t.answer <= correct ? [t.answer] : []));
  return fits.length ? Math.max(...fits) : ONE_CARD;
}

export function gainFor(team: Pick<Team, 'answer' | 'bets'>, winner: number): Gain {
  return {
    // 답이 하나도 맞지 않아 "1" 카드가 이겨도, 1을 쓴 팀은 같은 값이므로 점수를 받는다.
    answer: team.answer === winner ? 1 : 0,
    big: team.bets.big?.value === winner ? 2 : 0,
    small: team.bets.small?.value === winner ? 1 : 0,
  };
}

export const gainTotal = (gain: Gain | null) => (gain ? gain.answer + gain.big + gain.small : 0);

/** 같은 답이 여러 장이면 자기 정답판에, 아니면 말이 가장 적은 정답판에 놓는다. */
export function placeBet(teams: Team[], teamId: string, piece: PieceKind, value: number): Bet | null {
  const row = boardRows(teams).find((r) => r.value === value);
  if (!row) return null;
  if (row.boards.includes(teamId)) return { value, board: teamId };
  const count = (board: string) =>
    teams.reduce((n, t) => {
      const kinds: PieceKind[] = ['big', 'small'];
      return n + kinds.filter((k) => t.bets[k]?.board === board && !(t.id === teamId && k === piece)).length;
    }, 0);
  const board = row.boards.reduce((best, b) => (count(b) < count(best) ? b : best));
  return { value, board };
}

export function nextColor(teams: Pick<Team, 'color'>[]): number | null {
  for (let color = 0; color < MAX_TEAMS; color++) if (!teams.some((t) => t.color === color)) return color;
  return null;
}

/** 점수가 같으면 같은 등수 (1, 1, 3) */
export function ranking<T extends { score: number }>(teams: T[]): (T & { rank: number })[] {
  return teams
    .map((t) => ({ ...t, rank: 1 + teams.filter((o) => o.score > t.score).length }))
    .sort((a, b) => a.rank - b.rank);
}

/** 증빙 글은 "/"와 줄바꿈에서 줄을 나눈다 */
export const evidenceLines = (text: string) =>
  text
    .split(/[/\n]/)
    .map((line) => line.trim())
    .filter(Boolean);

/** "1,234.5" 같은 입력을 숫자로. 숫자가 아니면 null */
export function parseNumber(input: string): number | null {
  const text = input.replace(/[,\s]/g, '');
  if (!/^-?(\d+(\.\d+)?|\.\d+)$/.test(text)) return null;
  const value = Number(text);
  return Math.abs(value) <= 1e12 ? value + 0 : null;
}

export const formatNumber = (n: number) => n.toLocaleString('ko-KR', { maximumFractionDigits: 6 });

/** 숫자를 한국어로 읽었을 때 받침이 있는지에 따라 조사를 고른다 */
export function withParticle(n: number, withFinal: string, without: string): string {
  const text = formatNumber(n);
  return text + (/[013678]$/.test(text) ? withFinal : without);
}
