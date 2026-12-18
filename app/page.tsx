'use client';
import { useEffect, useRef, useState, useCallback } from 'react';
import { Engine, type Snap } from '@/lib/engine';
import { LESSONS, type LessonProgress } from '@/lib/lessons';
import Scene3D from '@/components/Scene3D';
import ControlDeck from '@/components/ControlDeck';
import WizardDrawer from '@/components/drawers/WizardDrawer';
import ParamsDrawer from '@/components/drawers/ParamsDrawer';
import DiagnosticsDrawer from '@/components/drawers/DiagnosticsDrawer';
import LessonsDrawer from '@/components/drawers/LessonsDrawer';
import HardwareDrawer from '@/components/drawers/HardwareDrawer';
import HelpDrawer from '@/components/drawers/HelpDrawer';

type DrawerId = 'wizard' | 'params' | 'diag' | 'lessons' | 'hw' | 'help' | null;

interface Toast { id: number; kind: string; code: string; text: string; }

const FAULT_REMEDY: Record<string, string> = {
  F0001: 'Remedy: clear the mechanical jam first, then reset. If restarting into a rotating load: P1200 flying restart.',
  F0002: 'Remedy: longer P1121 · braking resistor (PM240) · compound braking P1236 (V/f) · P1240 · or PM250/260.',
  F0003: 'Remedy: P1240 kinetic buffering · P1210 automatic restart (+ P1200 to catch the spinning load).',
};

export default function Home() {
  const engineRef = useRef<Engine | null>(null);
  if (!engineRef.current) engineRef.current = new Engine();
  const engine = engineRef.current;

  const [snap, setSnap] = useState<Snap>(() => engine.snap());
  const [drawer, setDrawer] = useState<DrawerId>('wizard');
  const [setpoint, setSetpointState] = useState(25);
  const [infoCard, setInfoCard] = useState<{ title: string; rows: [string, string][] } | null>(null);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [activeLesson, setActiveLesson] = useState<string | null>(null);
  const [progress, setProgress] = useState<Record<string, LessonProgress>>({});
  const lastEvtRef = useRef<string>('');
  const toastId = useRef(1);

  // simulation heartbeat
  useEffect(() => {
    let n = 0;
    const iv = setInterval(() => {
      engine.tick(0.1);
      n++;
      if (n % 2 === 0) setSnap(engine.snap());

      // toasts from important events
      const ev = engine.events[0];
      const key = ev ? `${ev.t}|${ev.code}` : '';
      if (ev && (ev.kind === 'fault' || ev.kind === 'warn') && lastEvtRef.current !== key) {
        const t: Toast = { id: toastId.current++, kind: ev.kind, code: ev.code, text: ev.text };
        setToasts(ts => [...ts.slice(-1), t]);
        setTimeout(() => setToasts(ts => ts.filter(x => x.id !== t.id)), 6500);
        lastEvtRef.current = key;
      }
    }, 100);
    return () => clearInterval(iv);
  }, [engine]);

  const onCmd = useCallback((c: string) => {
    switch (c) {
      case 'ON': engine.cmdOn(); break;
      case 'OFF1': engine.cmdOff1(); break;
      case 'OFF2': engine.cmdOff2(); break;
      case 'OFF3': engine.cmdOff3(); break;
      case 'DIR': engine.setDir(engine.dir === 1 ? -1 : 1); break;
      case 'RESET': engine.faultReset(); break;
    }
    setSnap(engine.snap());
  }, [engine]);

  const onSetpoint = useCallback((hz: number) => {
    setSetpointState(hz);
    engine.setSetpoint(hz);
  }, [engine]);

  const onScen = useCallback((s: string) => {
    const sn = engine.snap();
    if (s === 'dip') engine.mainsDip(1.2);
    if (s === 'block') engine.setBlockBelt(!sn.blockedBelt);
    if (s === 'load') engine.setLoadStep(!sn.loadStep);
    if (s === 'valve') engine.setValve(sn.valve >= 35 ? 30 : 40);
    if (s === 'sto') engine.setSTO(!sn.sto);
  }, [engine]);

  // keep 3D + engine synchronized props without re-creating scene
  const snapForScene = snap;

  const doneLessons = Object.values(progress).filter(p => p.done).length;

  return (
    <div id="app">
      <header className="hdr">
        <div className="brand">
          <b>SINAMICS G120 — Commissioning Trainer</b>
          <span>3D simulator · fw V3.2 behaviour · {LESSONS.length} lessons</span>
        </div>
        <div className="spacer" />
        <div className="chips">
          <span className="chip mono">{snap.hw.cu} + {snap.hw.pm}{snap.hw.resistor ? ' +R' : ''}</span>
          <span className="chip">{snap.hw.load}</span>
          <span className={`chip st-${snap.state === 'RUN' ? 'run' : snap.state === 'FAULT' ? 'fault' : snap.state === 'SAFE' ? 'safe' : (snap.state.startsWith('RAMP') || snap.state === 'MOT_ID') ? 'warn' : 'off'}`}>
            <span className="dot" />{snap.state.replace('_', ' ')}
          </span>
          {snap.fault && <span className="chip st-fault mono">{snap.fault.code}</span>}
        </div>
      </header>

      <div className="main">
        <div className={`viewport ${snap.fault ? 'faulting' : ''}`}>
          <Scene3D
            engine={engine}
            load={snapForScene.hw.load}
            cu={snapForScene.hw.cu}
            pm={snapForScene.hw.pm}
            resistor={snapForScene.hw.resistor}
            blockedBelt={snapForScene.blockedBelt}
            onSelect={setInfoCard}
          />

          {/* HUD */}
          <div className="hud tl">
            <div className={`bigstate s-${snap.state}`}>{snap.state.replace('_', ' ')}</div>
            {snap.stateInfo && snap.state !== 'RUN' && snap.state !== 'OFF' && <div className="alertline">{String(snap.stateInfo).slice(0, 52)}</div>}
            {snap.motId && (
              <div className="alertline" style={{ color: 'var(--accent)' }}>
                MOT ID {snap.motId.pct.toFixed(0)}% · {snap.motId.phase.slice(0, 30)}
              </div>
            )}
          </div>
          <div className="hud tr">
            <div className="alertline" style={{ opacity: 0.75 }}>
              drag: orbit · wheel: zoom · click: inspect
            </div>
          </div>

          {/* fault banner */}
          {snap.fault && (
            <div className="faultbanner">
              <div>
                <div className="code">{snap.fault.code}</div>
              </div>
              <div className="txt">
                {snap.fault.text}
                <div className="fix">{FAULT_REMEDY[snap.fault.code] ?? 'Acknowledge and inspect.'}</div>
              </div>
              <button className="btn danger sm" onClick={() => onCmd('RESET')}>Acknowledge</button>
            </div>
          )}

          {/* selected equipment card */}
          {infoCard && (
            <div className="infocard">
              <h3>{infoCard.title}</h3>
              {infoCard.rows.map(([k, v]) => (
                <div className="row" key={k}><span style={{ color: 'var(--dim)' }}>{k}</span><span className="mono">{v}</span></div>
              ))}
              <button className="btn sm ghost" style={{ marginTop: 8 }} onClick={() => setInfoCard(null)}>close</button>
            </div>
          )}

          {/* toasts */}
          <div className="toasts">
            {toasts.map(t => (
              <div className={`toast ${t.kind}`} key={t.id}>
                <span className="c">{t.code}</span>
                <span>{t.text.length > 70 ? t.text.slice(0, 68) + '…' : t.text}</span>
              </div>
            ))}
          </div>

          {/* right rail */}
          <div className="rail">
            <RailBtn on={drawer === 'wizard'} label="Wizard" tip="Commissioning wizard" badge={!snap.commissioned}
              onClick={() => setDrawer(drawer === 'wizard' ? null : 'wizard')}
              d="M5 3l14 9-6 1-3 6-5-16z" />
            <RailBtn on={drawer === 'params'} label="Params" tip="Parameters"
              onClick={() => setDrawer(drawer === 'params' ? null : 'params')}
              d="M4 7h9M4 12h9M4 17h9M16 5v4M16 10v4M16 15v4M14 7h4M14 12h4M14 17h4" />
            <RailBtn on={drawer === 'diag'} label="Diag" tip="Diagnostics & scope" badge={!!snap.fault}
              onClick={() => setDrawer(drawer === 'diag' ? null : 'diag')}
              d="M3 12h3l2-6 3 12 2-8 2 2h6" />
            <RailBtn on={drawer === 'lessons'} label="Lessons" tip={`Training lessons (${doneLessons}/${LESSONS.length})`}
              badge={activeLesson !== null}
              onClick={() => setDrawer(drawer === 'lessons' ? null : 'lessons')}
              d="M12 4l9 5-9 5-9-5 9-5zM5 11v5c0 1.5 3 3 7 3s7-1.5 7-3v-5" />
            <RailBtn on={drawer === 'hw'} label="Hardware" tip="Hardware configuration"
              onClick={() => setDrawer(drawer === 'hw' ? null : 'hw')}
              d="M8 8h8v8H8zM4 9h2M4 12h2M4 15h2M18 9h2M18 12h2M18 15h2M9 4v2M12 4v2M15 4v2M9 18v2M12 18v2M15 18v2" />
            <RailBtn on={drawer === 'help'} label="Guide" tip="Field guide"
              onClick={() => setDrawer(drawer === 'help' ? null : 'help')}
              d="M9 9a3 3 0 1 1 6 0c0 2-3 2.5-3 5M12 18v.5" />
          </div>

          {/* drawers */}
          {drawer === 'wizard' && (
            <WizardDrawer engine={engine} snap={snap} onClose={() => setDrawer(null)} onDone={() => setDrawer(null)} />
          )}
          {drawer === 'params' && (
            <ParamsDrawer engine={engine} snap={snap} onClose={() => setDrawer(null)} onParam={() => setSnap(engine.snap())} />
          )}
          {drawer === 'diag' && (
            <DiagnosticsDrawer engine={engine} snap={snap} onClose={() => setDrawer(null)} onCmd={onCmd} onSetpoint={onSetpoint} setpoint={setpoint} />
          )}
          {drawer === 'lessons' && (
            <LessonsDrawer
              engine={engine} snap={snap} onClose={() => setDrawer(null)}
              activeId={activeLesson} setActiveId={setActiveLesson}
              progress={progress} setProgress={setProgress}
            />
          )}
          {drawer === 'hw' && <HardwareDrawer engine={engine} snap={snap} onClose={() => setDrawer(null)} />}
          {drawer === 'help' && <HelpDrawer onClose={() => setDrawer(null)} />}
        </div>
      </div>

      <ControlDeck engine={engine} snap={snap} onCmd={onCmd} onSetpoint={onSetpoint} setpoint={setpoint} onScen={onScen} />
    </div>
  );
}

function RailBtn({ on, label, tip, onClick, d, badge }: {
  on: boolean; label: string; tip: string; onClick: () => void; d: string; badge?: boolean;
}) {
  return (
    <button className={`railbtn ${on ? 'on' : ''}`} onClick={onClick} aria-label={label}>
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
        <path d={d} />
      </svg>
      {badge && <span className="badge" />}
      <span className="tip">{tip}</span>
    </button>
  );
}
