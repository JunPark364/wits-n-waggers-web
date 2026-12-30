import { useEffect, useState } from 'react';
import { boardRows, evidenceLines, formatNumber, gainTotal, ranking, withParticle } from '../shared/rules';
import { MAX_SCORE, MAX_TEAMS, TEAM_COLORS, type ClientMessage, type GameView, type PieceKind, type TeamView } from '../shared/types';
import { tokens, useGame } from './api';
import { Fit, Link, Meeple, navigate, Notice, Stage } from './ui';

type Send = (message: ClientMessage) => void;
const PIECES: PieceKind[] = ['big', 'small'];

export function Host({ id }: { id: string }) {
  const [token] = useState(() => tokens.get('host', id));
  if (!token) return <Notice title="출제자만 볼 수 있는 화면이에요" />;
  return <HostGame id={id} token={token} />;
}

function HostGame({ id, token }: { id: string; token: string }) {
  const { view, gone, online, error, send } = useGame(id, token);
  useEffect(() => {
    if (gone) tokens.clear('host', id);
  }, [gone, id]);
  if (gone) return <Notice title="없거나 끝난 게임이에요" />;
  if (!view) return null;
  const banner = online ? error : '연결이 끊겼어요. 다시 연결하고 있어요.';
  return (
    <>
      {view.phase === 'lobby' ? <LobbyScreen view={view} send={send} /> : <Stage>{view.phase === 'finished' ? <Finished view={view} /> : <Board view={view} send={send} />}</Stage>}
      {banner && (
        <div className="banner" role="status">
          {banner}
        </div>
      )}
    </>
  );
}

// ---------- 참가 승인 ----------

function LobbyScreen({ view, send }: { view: GameView; send: Send }) {
  const full = view.teams.length >= MAX_TEAMS;
  return (
    <main className="page lobby">
      <h1 className="title-font">{view.name}</h1>
      <div className="lobby-body">
        <section>
          <h2>참가 신청</h2>
          <div className="stack">
            {view.pending.map((p) => (
              <div className="applicant" key={p.id}>
                <span className="name-font">{p.name}</span>
                <button type="button" className="btn dark" aria-label={`${p.name} 거절`} onClick={() => send({ t: 'reject', id: p.id })}>
                  거절
                </button>
                <button type="button" className="btn" aria-label={`${p.name} 승인`} disabled={full} onClick={() => send({ t: 'approve', id: p.id })}>
                  승인
                </button>
              </div>
            ))}
            {!view.pending.length && <p className="muted">기다리는 신청이 없어요.</p>}
          </div>
        </section>
        <section>
          <h2>
            참가 팀 {view.teams.length} / {MAX_TEAMS}
          </h2>
          <div className="stack">
            {TEAM_COLORS.map((color, i) => {
              const team = view.teams.find((t) => t.color === i);
              if (!team) return <div key={color} className="slot" style={{ border: `2px dashed ${color}` }} />;
              return (
                <div key={color} className="slot filled" style={{ borderColor: color }}>
                  <span className="name-font">{team.name}</span>
                  <span className="pieces">
                    <Meeple color={color} size={36} />
                    <Meeple color={color} size={24} />
                  </span>
                </div>
              );
            })}
          </div>
          <button type="button" className="btn big wide" disabled={!view.teams.length} onClick={() => send({ t: 'start' })}>
            게임 시작하기
          </button>
          <button
            type="button"
            className="quiet"
            onClick={() => {
              if (!confirm('게임을 닫으면 문제와 참가 신청이 모두 지워져요. 닫을까요?')) return;
              send({ t: 'close' });
              tokens.clear('host', view.id);
              navigate('/');
            }}
          >
            게임 닫기
          </button>
        </section>
      </div>
    </main>
  );
}

// ---------- 다 같이 보는 큰 화면 ----------

function ScoreInput({ team, send }: { team: TeamView; send: Send }) {
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <input
      className="score num"
      type="text"
      inputMode="numeric"
      aria-label={`${team.name} 점수`}
      value={draft ?? team.score}
      onFocus={(e) => {
        setDraft(String(team.score));
        e.target.select();
      }}
      onChange={(e) => {
        const text = e.target.value.replace(/\D/g, '').slice(0, String(MAX_SCORE).length);
        setDraft(text);
        if (text) send({ t: 'score', id: team.id, score: Number(text) });
      }}
      onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
      onBlur={() => setDraft(null)}
    />
  );
}

function Header({ view, send }: { view: GameView; send: Send }) {
  return (
    <header className="board-head">
      <div className="teams">
        {view.teams.map((team) => {
          const color = TEAM_COLORS[team.color];
          const gain = gainTotal(team.gain);
          return (
            <div className="team" key={team.id}>
              <div className="team-top">
                <span className="square" style={{ background: color }} />
                <span className="name-font team-name">{team.name}</span>
                <ScoreInput team={team} send={send} />
              </div>
              <div className="team-pieces">
                <Meeple color={color} size={34} ghost={view.phase === 'betting' && !!team.bets.big} />
                <Meeple color={color} size={22} ghost={view.phase === 'betting' && !!team.bets.small} />
                {view.phase === 'result' && gain > 0 && <span className="num gain">+{gain}</span>}
              </div>
            </div>
          );
        })}
      </div>
      <span className="progress">
        {view.questionCount}문제 중 {view.questionIndex + 1}번째
      </span>
    </header>
  );
}

const QUESTION_STEPS = (sizes: number[]) => sizes.map((s) => ({ fontSize: `${s}px` }));

function Board({ view, send }: { view: GameView; send: Send }) {
  const answering = view.phase === 'answering';
  return (
    <main className="board">
      <Header view={view} send={send} />
      <div className="board-body">
        <div className={answering ? 'question wide' : 'question'}>
          <div className="title-font q-number">Q{view.questionIndex + 1}</div>
          <Fit key={`${view.questionIndex}${view.phase}`} className="q-text" style={{ maxHeight: answering ? 420 : view.phase === 'result' ? 132 : 260 }} steps={QUESTION_STEPS(answering ? [44, 38, 32, 28, 24] : [30, 26, 22, 19])}>
            <h1>{view.questionText}</h1>
          </Fit>
          {view.phase === 'betting' && (
            <div className="how-to">
              <p>정답을 넘지 않으면서 가장 가까운 답에 말을 거세요.</p>
              <p className="legend">
                <span>
                  <Meeple color="#fff" size={36} />
                  2점
                </span>
                <span>
                  <Meeple color="#fff" size={24} />
                  1점
                </span>
              </p>
            </div>
          )}
          {view.result && <Answer view={view} />}
          <Footer view={view} send={send} />
        </div>
        {answering ? <Submitted view={view} /> : <Boards view={view} />}
      </div>
    </main>
  );
}

function Submitted({ view }: { view: GameView }) {
  const count = view.teams.filter((t) => t.submitted).length;
  return (
    <div className="submitted">
      <div className="submitted-label">제출한 팀</div>
      <div className="num submitted-count">
        {count}
        <span>/ {view.teams.length}</span>
      </div>
      <div className="submitted-bars">
        {view.teams.map((t) => {
          const color = TEAM_COLORS[t.color];
          return <span key={t.id} title={t.name} style={t.submitted ? { background: color } : { border: `3px solid ${color}` }} />;
        })}
      </div>
    </div>
  );
}

function Answer({ view }: { view: GameView }) {
  const { answer, unit, evidence } = view.result!;
  const [zoom, setZoom] = useState(false);
  const photo = `/api/games/${view.id}/photo/${view.questionIndex}`;
  // 한 줄로 길게 → 안 들어가면 글자를 줄이고 → 그래도 넘치면 옆 칸으로
  const steps = [1, 2, 3, 4].flatMap((columns) => [26, 23, 20, 18].map((size) => ({ columnCount: String(columns), fontSize: `${size}px` })));
  return (
    <>
      <Fit className="title-font reveal" steps={[84, 70, 56, 44, 34].map((s) => ({ fontSize: `${s}px` }))}>
        {formatNumber(answer)}
        {unit}
      </Fit>
      {evidence.kind === 'text' && (
        <div className="evidence-space">
          <Fit className="evidence" steps={[...steps, { columnCount: '4', fontSize: '15px' }]}>
            {evidenceLines(evidence.text).map((line, i) => (
              <div key={i}>{line}</div>
            ))}
          </Fit>
        </div>
      )}
      {evidence.kind === 'photo' && (
        <button type="button" className="evidence-photo" aria-label="사진 크게 보기" onClick={() => setZoom(true)}>
          <img src={photo} alt="정답 증빙 사진" />
        </button>
      )}
      {zoom && (
        <button type="button" className="photo-zoom" aria-label="사진 닫기" autoFocus onClick={() => setZoom(false)} onKeyDown={(e) => e.key === 'Escape' && setZoom(false)}>
          <img src={photo} alt="정답 증빙 사진" />
        </button>
      )}
    </>
  );
}

function Footer({ view, send }: { view: GameView; send: Send }) {
  if (view.result) {
    const { winner, answer } = view.result;
    const last = view.questionIndex + 1 === view.questionCount;
    const hit = view.teams.some((t) => t.answer === winner && winner <= answer);
    const note = !hit
      ? '모든 답이 정답보다 커서 1이 이겼어요'
      : winner === answer
        ? `${withParticle(winner, '으로', '로')} 정확히 맞혔어요`
        : `${withParticle(winner, '이', '가')} 정답에 가장 가까워요`;
    return (
      <div className="foot">
        <button type="button" className="btn" onClick={() => send({ t: 'next' })}>
          {last ? '게임 결과 보기' : '다음 문제'}
        </button>
        <span>{note}</span>
      </div>
    );
  }
  const answering = view.phase === 'answering';
  const waiting = view.teams.filter((t) => (answering ? !t.submitted : !t.locked));
  const active = waiting.filter((t) => t.connected);
  const nobody = answering && !view.teams.some((t) => t.submitted);
  const names = waiting.map((t) => t.name).join(', ');
  const note = active.length
    ? active.length === 1
      ? `${active[0].name} 팀이 아직 ${answering ? '생각하고' : '고르고'} 있어요`
      : `${active.length}팀이 아직 ${answering ? '생각하고' : '고르고'} 있어요`
    : waiting.length
      ? `${names} 팀의 연결이 끊겼어요${nobody ? '' : '. 빼고 넘어갈 수 있어요'}`
      : answering
        ? '모두 제출했어요'
        : '모두 말을 걸었어요';
  return (
    <div className="foot">
      <button type="button" className="btn" disabled={active.length > 0 || nobody} onClick={() => send({ t: answering ? 'reveal' : 'check' })}>
        {answering ? '정답판 공개' : '정답 확인'}
      </button>
      <span>{note}</span>
    </div>
  );
}

const BOARDS_WIDTH = 690;
const GAP = 10;

function Boards({ view }: { view: GameView }) {
  return (
    <div className="boards">
      {boardRows(view.teams).map((row) => {
        const width = Math.min(340, (BOARDS_WIDTH - GAP * (row.boards.length - 1)) / row.boards.length);
        const state = !view.result ? '' : view.result.winner === row.value ? ' won' : ' lost';
        return (
          <div className={`board-row${state}`} key={row.value}>
            {row.boards.map((board) => (
              <AnswerBoard key={board} view={view} board={board} value={row.value} width={width} />
            ))}
          </div>
        );
      })}
    </div>
  );
}

function AnswerBoard({ view, board, value, width }: { view: GameView; board: string; value: number; width: number }) {
  const owner = view.teams.find((t) => t.id === board);
  const color = owner ? TEAM_COLORS[owner.color] : '#7A7088';
  const pieces = view.teams.flatMap((t) => PIECES.filter((k) => t.bets[k]?.board === board).map((k) => ({ key: t.id + k, color: TEAM_COLORS[t.color], big: k === 'big' })));
  const text = formatNumber(value);
  const edge = width > 160 ? 16 : 10;
  const inner = width - edge * 2;
  // 좁은 판이나 긴 숫자는 숫자를 위에, 말을 아래에 둔다
  const stacked = width < 200 || (width < 300 && text.length > 4);
  const small = pieces.length > 3 || width < 300;
  const sizes = width < 160 ? [18, 12] : small ? [27, 18] : [36, 24];
  const total = pieces.reduce((sum, p) => sum + sizes[p.big ? 0 : 1] + 4, 0);
  const pieceWidth = stacked ? inner - 8 : Math.min(total, pieces.length > 5 ? 112 : 130);
  const numberWidth = (size: number) => text.length * size * 0.66;
  const room = stacked ? inner - 12 : inner - 28 - (pieces.length ? pieceWidth + 6 : 0);
  const size = Math.max(12, Math.min(stacked ? 30 : 46, (46 * room) / numberWidth(46)));
  const centered = stacked || inner / 2 - numberWidth(size) / 2 > pieceWidth + 14 || !pieces.length;
  return (
    <div className={`answer-board${stacked ? ' stacked' : ''}`} style={{ width, borderColor: color, borderLeftWidth: edge, borderRightWidth: edge, justifyContent: centered ? 'center' : 'flex-start' }}>
      <span className="num" style={{ fontSize: size, marginLeft: centered ? 0 : 14 }}>
        {text}
      </span>
      <span className="board-pieces" style={{ maxWidth: pieceWidth }}>
        {pieces.map((p) => (
          <Meeple key={p.key} pop color={p.color} size={sizes[p.big ? 0 : 1]} />
        ))}
      </span>
    </div>
  );
}

// ---------- 게임 결과 ----------

function Finished({ view }: { view: GameView }) {
  const teams = ranking(view.teams);
  const top = Math.max(1, ...teams.map((t) => t.score));
  return (
    <main className="finished">
      <h1 className="title-font">{view.name} 결과</h1>
      <div className="podium">
        {teams.map((t) => (
          <div key={t.id} className={t.rank === 1 ? 'first' : ''}>
            <Meeple color={TEAM_COLORS[t.color]} size={t.rank === 1 ? 100 : 72} />
            <div className="num bar" style={{ background: TEAM_COLORS[t.color], height: 84 + (252 * t.score) / top }}>
              {t.score}
            </div>
            <div className="name-font podium-name">{t.name}</div>
          </div>
        ))}
      </div>
      <div className="finished-foot">
        <Link className="btn" href="/">
          세션 목록으로
        </Link>
      </div>
    </main>
  );
}
