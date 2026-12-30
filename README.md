# 재치와 눈치 웹버전

출제자가 직접 만든 숫자 문제로 최대 다섯 팀이 핸드폰으로 참가하는 파티 게임이에요.

## 진행

1. 출제자가 게임을 만들고 세션을 열어요. 참가 신청을 승인하고 시작하면 출제자 화면이 다 같이 보는 큰 화면이 돼요.
2. 참가 팀이 핸드폰으로 답을 내면, 출제자가 정답판을 공개해요.
3. 팀마다 말 두 개를 걸고, 출제자가 정답을 확인하면 점수가 자동으로 더해져요.

정답을 넘지 않으면서 가장 가까운 답이 이겨요. 그 답을 쓴 팀은 1점, 그 답에 건 큰 말은 2점, 작은 말은 1점이에요. 모든 답이 정답보다 크면 "1" 카드가 이겨요.

## 구조

- `src/shared` 게임 규칙과 타입
- `src/server` Cloudflare Worker. 게임 하나가 Durable Object 하나이고, 상태를 WebSocket으로 모든 화면에 보내요. 게임은 마지막 활동 24시간 뒤에 지워져요.
- `src/client` React 화면. `Host.tsx`가 출제자, `Play.tsx`가 참가자예요.

## 명령

```sh
npm install
npm run dev        # http://localhost:8787
npm test           # 규칙 테스트
npm run typecheck
npm run e2e        # 서버를 띄운 뒤 다섯 팀으로 한 판 (playwright 필요)
npm run deploy     # Cloudflare에 배포
```
