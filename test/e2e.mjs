// 다섯 팀이 한 판을 끝까지 하는 시나리오. 먼저 `npm run dev`로 서버를 띄우고 실행한다.
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';

const { chromium } = createRequire(import.meta.url)('playwright');
const URL_ = process.env.APP_URL ?? 'http://localhost:8787';
const SHOTS = process.env.SHOTS;
if (SHOTS) mkdirSync(SHOTS, { recursive: true });

const browser = await chromium.launch();
const problems = [];
const open = async (options) => {
  const page = await (await browser.newContext(options)).newPage();
  page.setDefaultTimeout(8000);
  page.on('pageerror', (e) => problems.push(String(e)));
  return page;
};
const shot = async (page, name) => {
  if (!SHOTS) return;
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${SHOTS}/${name}.png` });
};
const button = (page, name) => page.getByRole('button', { name, exact: true });

const host = await open({ viewport: { width: 1440, height: 810 } });
await host.goto(URL_);
await host.getByRole('link', { name: '게임 만들기' }).click();
const gameName = `테스트 ${Date.now() % 100000}`;
await host.getByLabel('게임 이름').fill(gameName);
for (let i = 0; i < 3; i++) await button(host, '문제 하나 줄이기').click();
await host.getByLabel('Q1 문제').fill('한국을 제외하고, 지금까지 영준이가 방문해 본 해외 국가는 몇 곳일까요?');
await host.getByLabel('정답 (숫자만)').fill('열아홉');
await button(host, '세션 열기').click();
await host.getByText('Q1: 정답은 숫자만 적을 수 있어요.').waitFor();
await host.getByLabel('정답 (숫자만)').fill('19');
await host.getByLabel('단위 (선택)').fill('개');
await button(host, '글').click();
await host.getByLabel('보여줄 글').fill('중국 / 일본 / 태국 / 베트남 / 호주 / 뉴질랜드 / 미국 / 캐나다 / 멕시코 / 쿠바 / 페루 / 볼리비아 / 아르헨티나 / 브라질 / 영국 / 이탈리아 / 프랑스 / 스위스 / 스페인');
await shot(host, '01-create');
await host.getByRole('button', { name: /Q2/ }).click();
await host.getByLabel('Q2 문제').fill('사진 속 네모는 몇 개일까요?');
await host.getByLabel('정답 (숫자만)').fill('3');
await button(host, '사진').click();
const picture = await host.screenshot();
await host.locator('input[type=file]').setInputFiles({ name: 'a.png', mimeType: 'image/png', buffer: picture });
await host.getByAltText('고른 사진').waitFor();
await button(host, '세션 열기').click();
await host.getByText('참가 팀 0 / 5').waitFor();
const id = host.url().split('/').pop();

const NAMES = ['민성', '제현', '형섭', '준석', '지은·하늘'];
const phones = {};
for (const name of NAMES) {
  const page = (phones[name] = await open({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }));
  await page.goto(URL_);
  if (name === '민성') await shot(page, '02-phone-list');
  await page.getByRole('link', { name: new RegExp(gameName) }).click();
  await page.getByLabel('이름').fill(name);
  await button(page, '참가 신청').click();
  await page.getByText('기다리고 있어요').waitFor();
  if (name === '민성') {
    await shot(page, '03-phone-wait');
    const dup = await open({});
    await dup.goto(`${URL_}/play/${id}`);
    await dup.getByLabel('이름').fill('민성');
    await button(dup, '참가 신청').click();
    await dup.getByText('이미 있는 이름이에요.').waitFor();
    await dup.close();
  }
}
for (const name of NAMES.slice(0, 3)) await button(host, `${name} 승인`).click();
await host.getByText('참가 팀 3 / 5').waitFor();
await shot(host, '04-lobby');
await button(host, '준석 승인').click();
await button(host, '지은·하늘 승인').click();
await phones['민성'].getByText('분홍 말로 참가해요.').waitFor();
await shot(phones['민성'], '05-phone-ready');
await button(host, '게임 시작하기').click();

const guess = async (name, value) => {
  await phones[name].getByLabel('우리 팀 답').fill(String(value));
  await button(phones[name], '제출').click();
  await button(phones[name], '정답 수정하기').waitFor();
};
await phones['민성'].getByLabel('우리 팀 답').waitFor();
await shot(phones['민성'], '06-phone-guess');
await guess('민성', 99);
await button(phones['민성'], '정답 수정하기').click();
await guess('민성', 17);
await shot(phones['민성'], '07-phone-submitted');
await guess('제현', 12);
await guess('형섭', 30);
await host.getByText('2팀이 아직 생각하고 있어요').waitFor();
assert(await button(host, '정답판 공개').isDisabled());
await shot(host, '08-answering');
// 정답과 남의 답은 공개 전까지 핸드폰으로 새지 않는다
const leaked = await phones['제현'].evaluate(
  ([gameId]) =>
    new Promise((done) => {
      const ws = new WebSocket(`ws://${location.host}/api/games/${gameId}/ws`);
      ws.onopen = () => ws.send(JSON.stringify({ t: 'hello', token: localStorage.getItem(`ww:play:${gameId}`) }));
      ws.onmessage = (e) => (ws.close(), done(JSON.parse(e.data).view));
    }),
  [id],
);
assert.equal(leaked.result, null);
assert.deepEqual(leaked.teams.map((t) => t.answer), [null, 12, null, null, null]);
await guess('준석', 17);
await guess('지은·하늘', 21);
await button(host, '정답판 공개').click();

const bet = async (name, big, small, lock = true) => {
  const page = phones[name];
  const list = page.locator('.bet-list');
  await list.getByRole('button', { name: String(big), exact: true }).click();
  if (small !== null) await list.getByRole('button', { name: String(small), exact: true }).click();
  if (lock) await button(page, '이대로 결정').click();
};
await bet('민성', 17, 17, false);
await bet('제현', 17, 12);
await bet('형섭', 17, 1);
await bet('준석', 21, 17);
await bet('지은·하늘', 21, null, false);
await host.getByText('2팀이 아직 고르고 있어요').waitFor();
await phones['민성'].locator('.bet-on svg').nth(8).waitFor();
await shot(phones['민성'], '09-phone-bet');
await button(phones['민성'], '이대로 결정').click();
await host.getByText('지은·하늘 팀이 아직 고르고 있어요').waitFor();
await shot(host, '10-betting');
await phones['지은·하늘'].locator('.bet-list').getByRole('button', { name: '21', exact: true }).click();
// 새로고침해도 이어진다
await phones['지은·하늘'].reload();
await button(phones['지은·하늘'], '이대로 결정').click();
await button(host, '정답 확인').click();
await host.getByText('19개').waitFor();
const scores = async () => Promise.all(NAMES.map((n) => host.getByLabel(`${n} 점수`).inputValue().then(Number)));
assert.deepEqual(await scores(), [4, 2, 2, 2, 0]);
await shot(host, '11-result');
await phones['민성'].getByText('+4점').waitFor();
await shot(phones['민성'], '12-phone-result');
await shot(phones['지은·하늘'], '13-phone-miss');

// 출제자가 점수를 직접 고친다
await host.getByLabel('제현 점수').fill('10');
await phones['제현'].getByLabel('내 점수 10점').waitFor();
assert.equal((await phones['제현'].request.get(`${URL_}/api/games/${id}/photo/1`)).status(), 404);

await button(host, '다음 문제').click();
await phones['민성'].getByLabel('우리 팀 답').waitFor();
for (const name of NAMES.slice(0, 3)) await guess(name, 1234567);
await guess('준석', 1234567);
// 한 팀이 나가버려도 넘어갈 수 있다
await phones['지은·하늘'].close();
await host.getByText('지은·하늘 팀의 연결이 끊겼어요').waitFor();
await button(host, '정답판 공개').click();
await bet('민성', 1, 1);
for (const name of ['제현', '형섭', '준석']) await bet(name, '1,234,567', '1,234,567');
await shot(host, '14-tie');
await shot(phones['제현'], '15-phone-locked');
await button(host, '정답 확인').click();
await host.getByText('모든 답이 정답보다 커서 1이 이겼어요').waitFor();
await host.getByAltText('정답 증빙 사진').evaluate((img) => img.decode());
assert.deepEqual(await scores(), [7, 10, 2, 2, 0]);
await shot(host, '16-photo');
await button(host, '게임 결과 보기').click();
await host.getByText(`${gameName} 결과`).waitFor();
await shot(host, '17-finished');
await phones['민성'].getByText('7점, 1등과 3점 차이예요').waitFor();
await phones['제현'].getByText('10점으로 우승했어요').waitFor();
await shot(phones['민성'], '18-phone-final');
await host.getByRole('link', { name: '세션 목록으로' }).click();
await host.waitForTimeout(500);
assert.equal(await host.getByText(gameName).count(), 0);

// 게임 닫기
await host.getByRole('link', { name: '게임 만들기' }).click();
await host.getByLabel('게임 이름').fill('닫을 게임');
for (let i = 0; i < 4; i++) await button(host, '문제 하나 줄이기').click();
await host.getByLabel('Q1 문제').fill('질문');
await host.getByLabel('정답 (숫자만)').fill('1');
await button(host, '세션 열기').click();
await host.getByText('참가 팀 0 / 5').waitFor();
host.once('dialog', (d) => d.accept());
await button(host, '게임 닫기').click();
await host.getByRole('heading', { name: '열려 있는 게임' }).waitFor();
await host.waitForTimeout(3500);
assert.equal(await host.getByText('닫을 게임').count(), 0);

assert.deepEqual(problems, []);
await browser.close();
console.log('한 판 완료');
