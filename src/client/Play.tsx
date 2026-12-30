import { useEffect, useState } from 'react';
import { boardRows, formatNumber, gainTotal, parseNumber, ranking, withParticle } from '../shared/rules';
import { COLOR_NAMES, TEAM_COLORS, type ClientMessage, type GameView, type PieceKind, type TeamView } from '../shared/types';
import { postJson, tokens, useGame, useGameList } from './api';
import { Link, Meeple, navigate, Notice } from './ui';

type Send = (message: ClientMessage) => void;

export function Play({ id }: { id: string }) {
  const [token, setToken] = useState(() => tokens.get('play', id));
  if (!token)
    return (
      <Join
        id={id}
        onJoined={(next) => {
          tokens.set('play', id, next);
          setToken(next);
        }}
      />
    );
  return (
    <PlayGame
      id={id}
      token={token}
      onLeave={() => {
        tokens.clear('play', id);
        setToken(null);
      }}
    />
  );
}

function Join({ id, onJoined }: { id: string; onJoined: (token: string) => void }) {
  const { games } = useGameList();
  const [name, setName] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const game = games?.find((g) => g.id === id);
  if (!games) return null;
  if (!game) return <Notice title="없거나 끝난 게임이에요" />;
  if (game.phase !== 'lobby') return <Notice title="이미 시작한 게임이에요" />;
  return (
    <main className="phone">
      <Link className="back" href="/">
        목록으로
      </Link>
      <h1 className="title-font join-title">{game.name}</h1>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          if (!name.trim()) return setError('이름을 적어주세요.');
          setBusy(true);
          try {
            onJoined((await postJson<{ token: string }>(`/${id}/join`, { name })).token);
          } catch (e) {
            setError((e as Error).message);
            setBusy(false);
          }
        }}
      >
        <label className="field">
          이름
          <input className="join-name" type="text" maxLength={12} autoComplete="off" value={name} onChange={(e) => (setName(e.target.value), setError(''))} />
        </label>
        <p className={error ? 'error join-hint' : 'muted join-hint'}>{error || '여럿이 한 팀이면 팀 이름이나 모두의 이름을 적어주세요.'}</p>
        <button className="btn wide" type="submit" disabled={busy}>
          참가 신청
        </button>
      </form>
    </main>
  );
}

function PlayGame({ id, token, onLeave }: { id: string; token: string; onLeave: () => void }) {
  const { view, gone, online, error, send } = useGame(id, token);
  useEffect(() => {
    if (gone) tokens.clear('play', id);
  }, [gone, id]);
  if (gone) return <Notice title="없거나 끝난 게임이에요" />;
  if (!view) return null;

  if (view.role === 'rejected') {
    if (view.phase !== 'lobby') return <Notice title="이미 시작한 게임이에요" />;
    return (
      <main className="notice">
        <h1 className="title-font">참가 신청이 거절됐어요</h1>
        <button type="button" className="btn" onClick={onLeave}>
          다시 신청하기
        </button>
      </main>
    );
  }
  const me = view.teams.find((t) => t.id === view.me);
  const banner = online ? error : '연결이 끊겼어요. 다시 연결하고 있어요.';
  return (
    <main className="phone">
      <Screen view={view} me={me} send={send} onLeave={onLeave} />
      {banner && (
        <div className="banner" role="status">
          {banner}
        </div>
      )}
    </main>
  );
}

function Screen({ view, me, send, onLeave }: { view: GameView; me: TeamView | undefined; send: Send; onLeave: () => void }) {
  if (!me)
    return (
      <>
        <div className="center">
          <Pair color="#fff" big={84} ghost />
          <h1 className="name-font my-name">{view.myName}</h1>
          <p>
            출제자의 승인을
            <br />
            기다리고 있어요
          </p>
        </div>
        <button
          type="button"
          className="btn dark wide"
          onClick={() => {
            send({ t: 'cancel' });
            onLeave();
            navigate('/');
          }}
        >
          신청 취소
        </button>
      </>
    );
  switch (view.phase) {
    case 'lobby':
      return <Ready view={view} me={me} />;
    case 'answering':
      return <Guess key={view.questionIndex} view={view} me={me} send={send} />;
    case 'betting':
      return <Betting key={view.questionIndex} view={view} me={me} send={send} />;
    case 'result':
      return <RoundResult view={view} me={me} />;
    default:
      return <FinalResult view={view} me={me} />;
  }
}

const Pair = ({ color, big, ghost }: { color: string; big: number; ghost?: boolean }) => (
  <div className="pair">
    <Meeple color={color} size={big} ghost={ghost} />
    <Meeple color={color} size={Math.round(big * 0.65)} ghost={ghost} />
  </div>
);

function Ready({ view, me }: { view: GameView; me: TeamView }) {
  return (
    <>
      <div className="center">
        <Pair color={TEAM_COLORS[me.color]} big={120} />
        <h1 className="name-font my-name large">{me.name}</h1>
        <p>
          {COLOR_NAMES[me.color]} 말로 참가해요.
          <br />곧 게임이 시작돼요.
        </p>
      </div>
      <ul className="roster">
        {view.teams.map((t) => (
          <li key={t.id}>
            <span className="square" style={{ background: TEAM_COLORS[t.color] }} />
            <span className="name-font">{t.name}</span>
          </li>
        ))}
      </ul>
    </>
  );
}

const MyBar = ({ me }: { me: TeamView }) => (
  <div className="my-bar">
    <span className="square" style={{ background: TEAM_COLORS[me.color] }} />
    <span className="name-font">{me.name}</span>
    <span className="num score-box" aria-label={`내 점수 ${me.score}점`}>
      {me.score}
    </span>
  </div>
);

const shrinkTo = (text: string, max: number, width: number) => Math.max(16, Math.min(max, width / (Math.max(1, text.length) * 0.66)));

function Guess({ view, me, send }: { view: GameView; me: TeamView; send: Send }) {
  const [text, setText] = useState(me.answer === null ? '' : String(me.answer));
  const [error, setError] = useState('');
  const border = { borderColor: TEAM_COLORS[me.color] };
  const shown = me.answer === null ? text : formatNumber(me.answer);
  const fontSize = shrinkTo(shown, 64, 270);
  return (
    <>
      <MyBar me={me} />
      <div className="title-font phone-q">Q{view.questionIndex + 1}</div>
      <h1 className="phone-text">{view.questionText}</h1>
      {me.answer === null ? (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const answer = parseNumber(text);
            if (answer === null) return setError('숫자만 적을 수 있어요.');
            (document.activeElement as HTMLElement | null)?.blur();
            send({ t: 'submit', answer });
          }}
        >
          <label className="field guess-label">
            우리 팀 답
            <input
              className="num guess"
              style={{ ...border, fontSize }}
              type="text"
              inputMode="decimal"
              autoComplete="off"
              maxLength={16}
              value={text}
              onChange={(e) => (setText(e.target.value), setError(''))}
            />
          </label>
          {error && <p className="error">{error}</p>}
          <button className="btn wide" type="submit" disabled={!text.trim()}>
            제출
          </button>
        </form>
      ) : (
        <>
          <div className="guess-label field">제출한 답</div>
          <div className="num guess" style={{ ...border, fontSize }}>
            {shown}
          </div>
          <button
            type="button"
            className="btn dark wide"
            onClick={() => {
              setText(String(me.answer));
              send({ t: 'edit' });
            }}
          >
            정답 수정하기
          </button>
        </>
      )}
    </>
  );
}

function Betting({ view, me, send }: { view: GameView; me: TeamView; send: Send }) {
  const [piece, setPiece] = useState<PieceKind>(me.bets.big && !me.bets.small ? 'small' : 'big');
  const color = TEAM_COLORS[me.color];
  const place = (value: number) => {
    send({ t: 'bet', piece, value });
    const other = piece === 'big' ? 'small' : 'big';
    if (!me.bets[other]) setPiece(other);
  };
  const order = [me, ...view.teams.filter((t) => t.id !== me.id)];
  return (
    <>
      <MyBar me={me} />
      <h1 className="bet-title">말을 고르고 숫자를 누르세요</h1>
      <div className="bet-pieces">
        {(['big', 'small'] as const).map((kind) => (
          <button key={kind} type="button" aria-pressed={!me.locked && piece === kind} disabled={me.locked} onClick={() => setPiece(kind)}>
            <Meeple color={color} size={kind === 'big' ? 38 : 25} ghost={!!me.bets[kind]} />
            {kind === 'big' ? '큰 말 2점' : '작은 말 1점'}
          </button>
        ))}
      </div>
      <div className="bet-list">
        {boardRows(view.teams).map(({ value }) => {
          const text = formatNumber(value);
          const pieces = order.flatMap((t) => (['big', 'small'] as const).filter((k) => t.bets[k]?.value === value).map((k) => ({ t, k })));
          return (
            <button key={value} type="button" disabled={me.locked} onClick={() => place(value)}>
              <span className="num" style={{ fontSize: shrinkTo(text, 38, pieces.length ? 150 : 300) }}>
                {text}
              </span>
              <span className="bet-on">
                {pieces.map(({ t, k }) => (
                  <Meeple key={t.id + k} pop color={TEAM_COLORS[t.color]} size={(k === 'big' ? 36 : 24) * (pieces.length > 4 ? 0.75 : 1)} />
                ))}
              </span>
            </button>
          );
        })}
      </div>
      <div className="bottom">
        {me.locked ? (
          <button type="button" className="btn dark wide" onClick={() => send({ t: 'unlock' })}>
            말 다시 고르기
          </button>
        ) : (
          <button type="button" className="btn wide" disabled={!me.bets.big || !me.bets.small} onClick={() => send({ t: 'lock' })}>
            이대로 결정
          </button>
        )}
      </div>
    </>
  );
}

function RoundResult({ view, me }: { view: GameView; me: TeamView }) {
  const color = TEAM_COLORS[me.color];
  const { answer, unit } = view.result!;
  const gain = me.gain ?? { answer: 0, big: 0, small: 0 };
  return (
    <>
      <MyBar me={me} />
      <div className="round-answer">
        정답은 {formatNumber(answer)}
        {unit}
      </div>
      <h1 className={`title-font round-gain${gainTotal(gain) ? ' scored' : ''}`}>+{gainTotal(gain)}점</h1>
      <ul className="round-lines">
        {me.answer !== null && (
          <li>
            <span className="icon">
              <span className="mini-board" style={{ borderColor: color }} />
            </span>
            <span>
              우리 팀 답 {gain.answer ? `${withParticle(me.answer, '이', '가')} 맞았어요` : `${withParticle(me.answer, '은', '는')} 빗나갔어요`}
            </span>
            <span className="num">+{gain.answer}</span>
          </li>
        )}
        {(['big', 'small'] as const).map((k) => {
          const bet = me.bets[k];
          return (
            bet && (
              <li key={k}>
                <span className="icon">
                  <Meeple color={color} size={k === 'big' ? 38 : 25} />
                </span>
                <span>
                  {k === 'big' ? '큰' : '작은'} 말을 {formatNumber(bet.value)}에 걸었어요
                </span>
                <span className="num">+{gain[k]}</span>
              </li>
            )
          );
        })}
      </ul>
    </>
  );
}

function FinalResult({ view, me }: { view: GameView; me: TeamView }) {
  const teams = ranking(view.teams);
  const mine = teams.find((t) => t.id === me.id)!;
  const winners = teams.filter((t) => t.rank === 1).length;
  return (
    <>
      <div className="center">
        <Pair color={TEAM_COLORS[me.color]} big={92} />
        <div className="name-font final-name">{me.name}</div>
        <h1 className="title-font final-rank">{mine.rank}등</h1>
        <p>
          {mine.rank > 1 ? `${mine.score}점, 1등과 ${teams[0].score - mine.score}점 차이예요` : `${mine.score}점으로 ${winners > 1 ? '공동 우승' : '우승'}했어요`}
        </p>
      </div>
      <ol className="final-list">
        {teams.map((t) => (
          <li key={t.id} className={t.id === me.id ? 'mine' : ''}>
            <span className="num">{t.rank}</span>
            <span className="square" style={{ background: TEAM_COLORS[t.color] }} />
            <span className="name-font name">{t.name}</span>
            <span className="num">{t.score}</span>
          </li>
        ))}
      </ol>
      <Link className="btn wide" href="/">
        게임 목록으로
      </Link>
    </>
  );
}
