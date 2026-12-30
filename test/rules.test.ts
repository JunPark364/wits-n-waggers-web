import { describe, expect, it } from 'vitest';
import { boardRows, evidenceLines, gainFor, gainTotal, nextColor, parseNumber, placeBet, ranking, winningValue, withParticle } from '../src/shared/rules';
import type { Bet, Team } from '../src/shared/types';

const team = (id: string, answer: number | null, big?: Bet, small?: Bet): Team => ({
  id, name: id, color: 0, score: 0, answer, bets: { big: big ?? null, small: small ?? null }, locked: false, gain: null,
});
const on = (value: number, board = 'x'): Bet => ({ value, board });

describe('정답판', () => {
  it('1 카드가 맨 위, 나머지는 작은 수부터, 같은 답은 한 줄', () => {
    expect(boardRows([team('a', 30), team('b', 17), team('c', 0), team('d', 17), team('e', null)])).toEqual([
      { value: 1, boards: ['one'] },
      { value: 0, boards: ['c'] },
      { value: 17, boards: ['b', 'd'] },
      { value: 30, boards: ['a'] },
    ]);
  });
  it('1을 쓴 팀은 1 카드와 같은 줄', () => {
    expect(boardRows([team('a', 1)])).toEqual([{ value: 1, boards: ['one', 'a'] }]);
  });
});

describe('점수', () => {
  it('정답을 넘지 않는 가장 가까운 답이 이긴다', () => {
    const teams = [team('a', 12), team('b', 17), team('c', 21)];
    expect(winningValue(teams, 19)).toBe(17);
    expect(winningValue(teams, 21)).toBe(21);
  });
  it('모두 정답보다 크면 1 카드가 이긴다', () => {
    expect(winningValue([team('a', 12), team('b', 17)], 5)).toBe(1);
  });
  it('맞힌 답 1점, 큰 말 2점, 작은 말 1점', () => {
    expect(gainTotal(gainFor(team('a', 17, on(17), on(17)), 17))).toBe(4);
    expect(gainFor(team('a', 30, on(17), on(12)), 17)).toEqual({ answer: 0, big: 2, small: 0 });
    expect(gainTotal(gainFor(team('a', null), 17))).toBe(0);
  });
  it('점수가 같으면 같은 등수', () => {
    expect(ranking([{ score: 3 }, { score: 9 }, { score: 9 }]).map((t) => t.rank)).toEqual([1, 1, 3]);
  });
});

describe('말 놓기', () => {
  const teams = [team('a', 17), team('b', 17, on(17, 'b')), team('c', 30)];
  it('자기 답이면 자기 정답판', () => expect(placeBet(teams, 'b', 'small', 17)?.board).toBe('b'));
  it('아니면 말이 적은 정답판', () => expect(placeBet(teams, 'c', 'big', 17)?.board).toBe('a'));
  it('없는 숫자에는 못 건다', () => expect(placeBet(teams, 'c', 'big', 99)).toBeNull());
});

it('빈 색을 순서대로 준다', () => {
  expect(nextColor([{ color: 0 }, { color: 2 }])).toBe(1);
  expect(nextColor([0, 1, 2, 3, 4].map((color) => ({ color })))).toBeNull();
});
it('증빙 글은 / 와 줄바꿈으로 나눈다', () => {
  expect(evidenceLines('중국 / 일본/ 태국\n베트남 / ')).toEqual(['중국', '일본', '태국', '베트남']);
});
it('숫자만 받는다', () => {
  expect(['1,234', '-3.5', '0', '', '12개', '1.2.3', '1e5'].map(parseNumber)).toEqual([1234, -3.5, 0, null, null, null, null]);
});
it('조사를 고른다', () => {
  expect([17, 12, 30, 1000].map((n) => withParticle(n, '이', '가'))).toEqual(['17이', '12가', '30이', '1,000이']);
});
