import { useEffect, useState } from 'react';
import { evidenceLines, parseNumber } from '../shared/rules';
import { MAX_QUESTIONS, type EvidenceKind } from '../shared/types';
import { api, postJson, tokens } from './api';
import { Link, navigate } from './ui';

interface Draft {
  text: string;
  answer: string;
  unit: string;
  kind: EvidenceKind;
  evidence: string;
  photo: Blob | null;
}
const blank = (): Draft => ({ text: '', answer: '', unit: '', kind: 'none', evidence: '', photo: null });
const SAVE_KEY = 'ww:draft';

function load(): { name: string; questions: Draft[] } {
  try {
    const saved = JSON.parse(localStorage.getItem(SAVE_KEY) ?? '');
    if (Array.isArray(saved.questions) && saved.questions.length)
      return { name: String(saved.name ?? ''), questions: saved.questions.map((q: Partial<Draft>) => ({ ...blank(), ...q, photo: null })) };
  } catch {
    // 저장된 초안 없음
  }
  return { name: '', questions: Array.from({ length: 5 }, blank) };
}

/** 사진을 긴 변 1600px 이하 JPEG로 줄인다 */
async function shrink(file: File): Promise<Blob> {
  const bitmap = await createImageBitmap(file);
  for (const [max, quality] of [[1600, 0.85], [1200, 0.75], [900, 0.6]]) {
    const scale = Math.min(1, max / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const context = canvas.getContext('2d')!;
    context.fillStyle = '#fff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/jpeg', quality));
    if (blob && blob.size < 1_800_000) return blob;
  }
  throw new Error('too big');
}

function problem(q: Draft): string | null {
  if (!q.text.trim()) return '문제를 적어주세요.';
  if (!q.answer.trim()) return '정답을 적어주세요.';
  if (parseNumber(q.answer) === null) return '정답은 숫자만 적을 수 있어요.';
  if (q.kind === 'photo' && !q.photo) return '보여줄 사진을 골라주세요.';
  if (q.kind === 'text' && !evidenceLines(q.evidence).length) return '보여줄 글을 적어주세요.';
  return null;
}

function PhotoPicker({ photo, onPick }: { photo: Blob | null; onPick: (photo: Blob) => void }) {
  const [error, setError] = useState('');
  const [url, setUrl] = useState('');
  useEffect(() => {
    if (!photo) return setUrl('');
    const next = URL.createObjectURL(photo);
    setUrl(next);
    return () => URL.revokeObjectURL(next);
  }, [photo]);
  const pick = async (file?: File) => {
    if (!file) return;
    try {
      const small = await shrink(file);
      setError('');
      onPick(small);
    } catch {
      setError('이 파일은 열 수 없어요. JPG나 PNG 사진을 골라주세요.');
    }
  };
  return (
    <>
      <label
        className="photo-drop"
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          void pick(e.dataTransfer.files[0]);
        }}
      >
        {url ? <img src={url} alt="고른 사진" /> : '사진을 끌어다 놓거나 눌러서 고르세요'}
        <input
          type="file"
          accept="image/*"
          className="sr-only"
          onChange={(e) => {
            void pick(e.target.files?.[0]);
            e.target.value = '';
          }}
        />
      </label>
      {error && <p className="error">{error}</p>}
    </>
  );
}

export function Create() {
  const [{ name, questions }, setForm] = useState(load);
  const [current, setCurrent] = useState(0);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const q = questions[current];

  useEffect(() => {
    localStorage.setItem(SAVE_KEY, JSON.stringify({ name, questions: questions.map(({ photo: _p, ...rest }) => rest) }));
  }, [name, questions]);

  const update = (patch: Partial<Draft>) => {
    setError('');
    setForm((f) => ({ ...f, questions: f.questions.map((old, i) => (i === current ? { ...old, ...patch } : old)) }));
  };
  const resize = (count: number) => {
    if (count < 1 || count > MAX_QUESTIONS) return;
    const last = questions[questions.length - 1];
    if (count < questions.length && (last.text || last.answer) && !confirm(`Q${questions.length}에 적은 내용이 지워져요. 줄일까요?`)) return;
    setForm((f) => ({ ...f, questions: count > f.questions.length ? [...f.questions, blank()] : f.questions.slice(0, count) }));
    setCurrent((c) => Math.min(c, count - 1));
  };

  const open = async () => {
    if (!name.trim()) return setError('게임 이름을 적어주세요.');
    const bad = questions.findIndex(problem);
    if (bad >= 0) {
      setCurrent(bad);
      return setError(`Q${bad + 1}: ${problem(questions[bad])}`);
    }
    setBusy(true);
    setError('');
    try {
      const { id, hostToken } = await postJson<{ id: string; hostToken: string }>('', {
        name,
        questions: questions.map((d) => ({
          text: d.text, answer: parseNumber(d.answer), unit: d.unit, evidence: { kind: d.kind, text: d.evidence },
        })),
      });
      const headers = { authorization: `Bearer ${hostToken}` };
      for (const [i, d] of questions.entries())
        if (d.kind === 'photo' && d.photo)
          await api(`/${id}/photo/${i}`, { method: 'PUT', headers: { ...headers, 'content-type': 'image/jpeg' }, body: d.photo });
      await api(`/${id}/open`, { method: 'POST', headers });
      tokens.set('host', id, hostToken);
      localStorage.removeItem(SAVE_KEY);
      navigate(`/host/${id}`);
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  };

  return (
    <main className="page create">
      <Link className="back" href="/">
        목록으로
      </Link>
      <div className="create-head">
        <h1 className="title-font">게임 만들기</h1>
        <label className="field name">
          게임 이름
          <input type="text" maxLength={40} value={name} onChange={(e) => (setError(''), setForm((f) => ({ ...f, name: e.target.value })))} />
        </label>
        <div className="field">
          <span id="count">문제 수</span>
          <div className="stepper" role="group" aria-labelledby="count">
            <button type="button" aria-label="문제 하나 줄이기" disabled={questions.length <= 1} onClick={() => resize(questions.length - 1)}>
              −
            </button>
            <output className="num">{questions.length}</output>
            <button type="button" aria-label="문제 하나 늘리기" disabled={questions.length >= MAX_QUESTIONS} onClick={() => resize(questions.length + 1)}>
              +
            </button>
          </div>
        </div>
      </div>
      <div className="create-body">
        <ol className="question-list">
          {questions.map((item, i) => (
            <li key={i}>
              <button type="button" aria-current={i === current} onClick={() => (setCurrent(i), setError(''))}>
                <span className="title-font">Q{i + 1}</span>
                <span className={item.text ? 'preview' : 'preview empty'}>{item.text || '아직 비어 있어요'}</span>
              </button>
            </li>
          ))}
        </ol>
        <form
          className="editor"
          onSubmit={(e) => {
            e.preventDefault();
            void open();
          }}
        >
          <label className="field">
            Q{current + 1} 문제
            <textarea rows={2} maxLength={300} value={q.text} onChange={(e) => update({ text: e.target.value })} />
          </label>
          <div className="answer-row">
            <label className="field answer">
              정답 (숫자만)
              <input className="num" type="text" inputMode="decimal" value={q.answer} onChange={(e) => update({ answer: e.target.value })} />
            </label>
            <label className="field unit">
              단위 (선택)
              <input type="text" maxLength={10} value={q.unit} onChange={(e) => update({ unit: e.target.value })} />
            </label>
          </div>
          <div className="field">
            <span id="evidence">정답과 함께 보여줄 자료 (선택)</span>
            <div className="choices" role="group" aria-labelledby="evidence">
              {(['none', 'photo', 'text'] as const).map((kind) => (
                <button key={kind} type="button" aria-pressed={q.kind === kind} onClick={() => update({ kind })}>
                  {{ none: '없음', photo: '사진', text: '글' }[kind]}
                </button>
              ))}
            </div>
            {q.kind === 'text' && (
              <>
                <textarea rows={4} maxLength={2000} aria-label="보여줄 글" value={q.evidence} onChange={(e) => update({ evidence: e.target.value })} />
                <span className="hint">/ 를 넣은 곳에서 줄이 바뀌어요.</span>
              </>
            )}
            {q.kind === 'photo' && <PhotoPicker key={current} photo={q.photo} onPick={(photo) => update({ photo })} />}
          </div>
          <div className="create-foot">
            <span role="status" className={error ? 'error' : 'muted'}>
              {error || '세션이 열리면 참가 신청을 받아요.'}
            </span>
            <button className="btn big" type="submit" disabled={busy}>
              {busy ? '여는 중' : '세션 열기'}
            </button>
          </div>
        </form>
      </div>
    </main>
  );
}
