import { useLayoutEffect, useRef, useState, type AnchorHTMLAttributes, type CSSProperties, type ReactNode } from 'react';
import { TEAM_COLORS } from '../shared/types';

const MEEPLE =
  'M20 0C23.6 0 26 2.6 26 5.8C26 7.4 25.4 8.7 24.5 9.8C31 11 40 13.5 40 17.5C40 20 37 21 30 21.2L37 33C37.8 34.6 37 36 35.2 36H25L20 28L15 36H4.8C3 36 2.2 34.6 3 33L10 21.2C3 21 0 20 0 17.5C0 13.5 9 11 15.5 9.8C14.6 8.7 14 7.4 14 5.8C14 2.6 16.4 0 20 0Z';

export function Meeple({ color, size, ghost, pop }: { color: string; size: number; ghost?: boolean; pop?: boolean }) {
  const paint = ghost ? { fill: 'none', stroke: color, strokeWidth: 2, strokeDasharray: '4 3', opacity: 0.75 } : { fill: color };
  return (
    <svg aria-hidden="true" className={pop ? 'meeple pop' : 'meeple'} width={size} height={Math.round(size * 0.9)} viewBox="-1 -1 42 38">
      <path {...paint} d={MEEPLE} />
    </svg>
  );
}

export const Slots = ({ colors }: { colors: number[] }) => (
  <span className="slots" role="img" aria-label={`다섯 자리 중 ${colors.length}팀 참가`}>
    {TEAM_COLORS.map((c, i) => (
      <span key={c} style={colors.includes(i) ? { background: c } : { border: '2px solid #B4B0BD' }} />
    ))}
  </span>
);

/** 다 같이 보는 큰 화면. 1440×810으로 그리고 창 크기에 맞춰 통째로 키운다. */
export function Stage({ children }: { children: ReactNode }) {
  const fit = () => Math.min(innerWidth / 1440, innerHeight / 810);
  const [scale, setScale] = useState(fit);
  useLayoutEffect(() => {
    const update = () => setScale(fit());
    addEventListener('resize', update);
    return () => removeEventListener('resize', update);
  }, []);
  return (
    <div className="stage-window">
      <div className="stage" style={{ transform: `translate(-50%, -50%) scale(${scale})` }}>
        {children}
      </div>
    </div>
  );
}

/** 상자에 다 들어갈 때까지 단계별로 줄인다. steps는 큰 것부터. */
export function Fit({ steps, className, style, children }: { steps: CSSProperties[]; className?: string; style?: CSSProperties; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = box.current!;
    const run = () => {
      for (const step of steps) {
        Object.assign(el.style, step);
        if (el.scrollHeight <= el.clientHeight + 1 && el.scrollWidth <= el.clientWidth + 1) return;
      }
    };
    run();
    let alive = true;
    void document.fonts.ready.then(() => alive && run());
    return () => {
      alive = false;
    };
  });
  return (
    <div ref={box} className={className} style={style}>
      {children}
    </div>
  );
}

const sameTab = (e: React.MouseEvent) => e.button === 0 && !e.metaKey && !e.ctrlKey && !e.shiftKey;
export function navigate(path: string) {
  history.pushState(null, '', path);
  dispatchEvent(new PopStateEvent('popstate'));
  scrollTo(0, 0);
}
export const Link = ({ href, ...props }: AnchorHTMLAttributes<HTMLAnchorElement> & { href: string }) => (
  <a
    href={href}
    {...props}
    onClick={(e) => {
      if (!sameTab(e)) return;
      e.preventDefault();
      navigate(href);
    }}
  />
);

export const Notice = ({ title, children }: { title: string; children?: ReactNode }) => (
  <main className="notice">
    <h1 className="title-font">{title}</h1>
    {children}
    <Link className="btn" href="/">
      게임 목록으로
    </Link>
  </main>
);
