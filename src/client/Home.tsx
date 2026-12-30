import type { GameSummary } from '../shared/types';
import { tokens, useGameList } from './api';
import { Link, Slots } from './ui';

function Row({ game }: { game: GameSummary }) {
  const hosting = tokens.get('host', game.id);
  const joined = tokens.get('play', game.id);
  const open = game.phase === 'lobby';
  const body = (
    <>
      <span className="title-font game-name">{game.name}</span>
      <span className="game-count">{game.questionCount}문제</span>
      <span className="game-status">{open ? '참가 신청 받는 중' : '게임 중'}</span>
      <Slots colors={game.colors} />
    </>
  );
  if (!open && !hosting && !joined) return <div className="game-row closed">{body}</div>;
  return (
    <Link className="game-row" href={`/${hosting ? 'host' : 'play'}/${game.id}`}>
      {body}
    </Link>
  );
}

export function Home() {
  const { games, failed } = useGameList();
  return (
    <main className="page home">
      <header>
        <div>
          <h1 className="title-font">재치와 눈치</h1>
          <p>정답을 몰라도, 누가 맞을지 찍으면 이겨요.</p>
        </div>
        <Link className="btn big" href="/new">
          게임 만들기
        </Link>
      </header>
      <h2>열려 있는 게임</h2>
      <div className="game-list">
        {games?.map((g) => <Row key={g.id} game={g} />)}
        {games?.length === 0 && <p className="muted">아직 열린 게임이 없어요.</p>}
        {failed && !games && <p className="muted">게임 목록을 불러오지 못했어요. 다시 시도하고 있어요.</p>}
      </div>
    </main>
  );
}
