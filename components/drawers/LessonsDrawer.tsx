'use client';
// Lessons drawer with live objective tracking + trainer-style scoring
import { useEffect, useRef, useState } from 'react';
import DrawerShell from './DrawerShell';
import { LESSONS, lessonStars, lessonFeedback, type LessonProgress } from '@/lib/lessons';
import type { Engine, Snap } from '@/lib/engine';

interface Props {
  engine: Engine;
  snap: Snap;
  onClose: () => void;
  activeId: string | null;
  setActiveId: (id: string | null) => void;
  progress: Record<string, LessonProgress>;
  setProgress: (fn: (p: Record<string, LessonProgress>) => Record<string, LessonProgress>) => void;
}

const LEVEL_LABEL: Record<string, string> = { basic: 'basics', core: 'field core', pro: 'pro' };

export default function LessonsDrawer({ engine, snap, onClose, activeId, setActiveId, progress, setProgress }: Props) {
  const [hold, setHold] = useState<Record<string, number>>({});
  const [tipIdx, setTipIdx] = useState<Record<string, number>>({});
  const startRef = useRef<Record<string, { faults: number; changes: number }>>({});

  const lesson = LESSONS.find(l => l.id === activeId) ?? null;

  // ensure per-lesson counters start fresh
  useEffect(() => {
    if (lesson && !startRef.current[lesson.id]) {
      startRef.current[lesson.id] = { faults: engine.faultsTotal, changes: engine.paramChanges };
    }
  }, [lesson?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // live evaluation
  useEffect(() => {
    if (!lesson) return;
    const results = lesson.objectives.map(o => o.check(engine, snap));
    const allDone = results.every(Boolean);
    // objective 3+ that need "held" conditions get grace anyway here
    if (allDone && !progress[lesson.id]?.done) {
      const st = startRef.current[lesson.id] ?? { faults: engine.faultsTotal, changes: engine.paramChanges };
      const faults = engine.faultsTotal - st.faults;
      const changes = engine.paramChanges - st.changes;
      const stars = lessonStars(engine, faults, changes);
      setProgress(p => ({
        ...p,
        [lesson.id]: { id: lesson.id, done: true, stars, faults, paramChanges: changes, at: Date.now() },
      }));
    }
  }, [snap.t]); // eslint-disable-line react-hooks/exhaustive-deps

  // hold tracking for objectives that need sustained state (pressure loop)
  useEffect(() => {
    if (!lesson) return;
    if (lesson.id === 'pid' && !progress[lesson.id]?.done) {
      const ok = Math.abs(snap.pressure - 2.56) < 0.08 && snap.state === 'RUN' && snap.pidActive;
      const cur = hold['pid'] ?? 0;
      setHold(h => ({ ...h, pid: ok ? cur + 1 : 0 }));
    }
  }, [snap.t]); // eslint-disable-line react-hooks/exhaustive-deps

  const doneCount = Object.values(progress).filter(p => p.done).length;

  return (
    <DrawerShell
      title="Training lessons"
      sub="Guided field situations - objectives are checked live against the simulator"
      onClose={onClose}
      badge={<span className="badge mono">{doneCount}/{LESSONS.length} done</span>}
    >
      {!lesson && LESSONS.map(l => {
        const pr = progress[l.id];
        return (
          <div key={l.id} className={`lcard ${activeId === l.id ? 'on' : ''}`} onClick={() => setActiveId(l.id)}>
            <div className="lt">
              <span className="t">{l.title}</span>
              <span className={`badge ${l.level === 'basic' ? '' : l.level === 'core' ? 'warn' : 'ok'}`}>{LEVEL_LABEL[l.level]}</span>
              <span className="badge">{l.minutes}′</span>
            </div>
            {pr?.done && (
              <div className="meta">
                <span className="stars">{'★'.repeat(pr.stars)}{'☆'.repeat(3 - pr.stars)}</span>
                <span style={{ fontSize: 11, color: 'var(--dim)' }}>{pr.faults} faults · {pr.paramChanges} param changes</span>
              </div>
            )}
            <div className="intro">{l.intro.slice(0, 120)}{l.intro.length > 120 ? '…' : ''}</div>
          </div>
        );
      })}

      {lesson && (
        <div>
          <button className="btn sm ghost" style={{ marginBottom: 10 }} onClick={() => setActiveId(null)}>← all lessons</button>
          <h3 style={{ fontSize: 16, marginBottom: 6 }}>{lesson.title}</h3>
          <div className="tagline">{lesson.intro}</div>

          <div className="group">
            <div className="gtitle">Objectives {progress[lesson.id]?.done ? '— completed' : ''}</div>
            <div className="gbody">
              {lesson.objectives.map((o, i) => {
                const done = o.check(engine, snap);
                return (
                  <div className={`obj ${done ? 'done' : ''}`} key={i}>
                    <div className="tick">✓</div>
                    <div className="lbl">{o.label}</div>
                  </div>
                );
              })}
              {lesson.id === 'pid' && !progress['pid']?.done && (
                <div className="obj" style={{ opacity: 0.75 }}>
                  <div className={`tick ${snap.pidHoldSec >= 8 ? 'done' : ''}`}>✓</div>
                  <div className="lbl">Pressure loop stability — {snap.pidHoldSec.toFixed(0)} / 8 s in band</div>
                </div>
              )}
            </div>
          </div>

          <div className="group">
            <div className="gtitle">Field notes (tap to cycle)</div>
            <div className="gbody">
              <div className="tagline" style={{ marginBottom: 0, cursor: 'pointer' }} onClick={() => setTipIdx(t => ({ ...t, [lesson.id]: ((t[lesson.id] ?? 0) + 1) % lesson.tips.length }))}>
                <span className="pcode">{`${(tipIdx[lesson.id] ?? 0) + 1}/${lesson.tips.length}`}</span> {lesson.tips[(tipIdx[lesson.id] ?? 0) % lesson.tips.length]}
              </div>
            </div>
          </div>

          {progress[lesson.id]?.done && (
            <div className="group">
              <div className="gtitle" style={{ color: 'var(--ok)' }}>Result</div>
              <div className="gbody">
                <div style={{ fontSize: 15, marginBottom: 6 }}>
                  <span className="stars">{'★'.repeat(progress[lesson.id].stars)}{'☆'.repeat(3 - progress[lesson.id].stars)}</span>
                </div>
                <div className="dimtxt">{lessonFeedback(progress[lesson.id].stars, progress[lesson.id].faults)}</div>
                <div className="dimtxt" style={{ marginTop: 6 }}>{lesson.successNote}</div>
                <button className="btn sm" style={{ marginTop: 10 }} onClick={() => setActiveId(null)}>Continue</button>
              </div>
            </div>
          )}
        </div>
      )}
    </DrawerShell>
  );
}
