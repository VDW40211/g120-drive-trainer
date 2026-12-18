'use client';
// Bottom control deck: commands, setpoint, live readouts, field-event injection
import type { Engine, Snap } from '@/lib/engine';

interface Props {
  engine: Engine;
  snap: Snap;
  onCmd: (c: string) => void;
  onSetpoint: (hz: number) => void;
  setpoint: number;
  onScen: (s: string) => void;
}

const fmt = (v: number, d = 1) => v.toFixed(d);

export default function ControlDeck({ snap, engine, onCmd, onSetpoint, setpoint, onScen }: Props) {
  const p = engine.params;
  const running = snap.run;
  const stateCls =
    snap.state === 'RUN' ? 'ok' :
    snap.state === 'FAULT' ? 'danger' :
    (snap.state === 'RAMP_UP' || snap.state === 'RAMP_DOWN' || snap.state === 'MOT_ID' || snap.state === 'CALC') ? 'warn' :
    snap.state === 'SAFE' ? 'on' : '';

  const vHot = snap.Vdc > 760;
  const iHot = snap.I > p.P0640 / 100 * p.P0305 * 0.97;
  const tempHot = snap.temp > 80;

  return (
    <div className="deck">
      <div className="deckrow">
        <button className={`btn ok ${running ? 'on' : ''}`} onClick={() => onCmd('ON')} disabled={snap.fault !== null || snap.sto || p.P0010 === 1}>
          {snap.dir === 1 ? '▶' : '◀'} ON
        </button>
        <button className="btn" onClick={() => onCmd('OFF1')}>OFF1 <small style={{ color: 'var(--dimmer)' }}>ramp</small></button>
        <button className="btn warn" onClick={() => onCmd('OFF2')}>OFF2 <small style={{ color: 'var(--dimmer)' }}>coast</small></button>
        <button className="btn danger" onClick={() => onCmd('OFF3')}>OFF3 <small style={{ color: 'var(--dimmer)' }}>quick</small></button>
        <button className="btn" onClick={() => onCmd('DIR')} title="Reverse direction (only at standstill)">⇄ DIR</button>
        <button className="btn danger" onClick={() => onCmd('RESET')} disabled={!snap.fault}>Ack fault</button>

        <div style={{ flex: 1 }} />

        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 1 }}>
          <div className="readout">
            <span className="k">setpoint</span>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <input
                type="range" min={0} max={50} step={0.5} value={setpoint}
                className="slider" style={{ width: 170 }}
                disabled={snap.pidActive}
                onChange={e => onSetpoint(parseFloat(e.target.value))}
              />
              <span className="v mono" style={{ color: snap.pidActive ? 'var(--dimmer)' : 'var(--accent)' }}>
                {snap.pidActive ? 'PID' : fmt(setpoint)}<small>Hz</small>
              </span>
            </div>
          </div>
        </div>

        <div className="freqbig">
          {fmt(Math.abs(snap.fOut), 1)}<small> Hz</small>
        </div>

        <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
          <Readout k="n rpm" v={fmt(snap.n, 0)} />
          <Readout k="I A" v={fmt(snap.I, 1)} hot={iHot} />
          <Readout k="Vdc" v={fmt(snap.Vdc, 0)} hot={vHot} />
          <Readout k="M Nm" v={fmt(snap.T, 1)} />
          <Readout k="P kW" v={fmt(snap.P, 2)} />
          <Readout k="temp °C" v={fmt(snap.temp, 0)} hot={tempHot} />
        </div>

        <span className={`chip st-${snap.state === 'RUN' ? 'run' : snap.state === 'FAULT' ? 'fault' : snap.state === 'SAFE' ? 'safe' : (snap.state.startsWith('RAMP') || snap.state === 'MOT_ID') ? 'warn' : 'off'}`}>
          <span className="dot" /> {snap.state.replace('_', ' ')}
        </span>
      </div>

      <div className="deckrow wrap">
        <span style={{ fontSize: 11, color: 'var(--dimmer)', letterSpacing: 1 }}>FIELD EVENTS</span>
        <button className={`scenbtn ${snap.mains < 1 ? 'armed' : ''}`} onClick={() => onScen('dip')}>⚡ mains dip</button>
        <button className={`scenbtn ${snap.blockedBelt ? 'on' : ''}`} onClick={() => onScen('block')}>📦 block belt</button>
        <button className={`scenbtn ${snap.loadStep ? 'on' : ''}`} onClick={() => onScen('load')}>＋ load +30%</button>
        <button className={`scenbtn ${snap.valve >= 35 ? 'armed' : ''}`} onClick={() => onScen('valve')} title="pump consumption step (valve 30->40%)">⌇ valve step</button>
        <button className={`scenbtn ${snap.sto ? 'on' : ''}`} onClick={() => onScen('sto')} title={engine.hw.cu === 'CU240S F' ? 'Safe Torque Off' : 'requires CU240S F'}>🛑 STO</button>

        {snap.pidActive && (
          <div className="pidbar" style={{ marginLeft: 12 }}>
            <span style={{ color: 'var(--dim)' }}>SP</span>
            <span className="mono">{(p.P2240 / 100 * 3.2).toFixed(2)} bar</span>
            <div className="track"><div className="fill" style={{ width: `${Math.min(100, snap.pressure / 3.2 * 100)}%` }} /></div>
            <span className="mono">{snap.pressure.toFixed(2)}</span>
          </div>
        )}
        {snap.fault && (
          <span className="badge danger mono">{snap.fault.code} active</span>
        )}
        {snap.alarms.map(a => <span key={a} className="badge warn mono">{a} active</span>)}
        {snap.chopperActive && <span className="badge ok">chopper</span>}
        {snap.dcBraking && <span className="badge warn">DC brake</span>}
        {snap.mains < 1 && <span className="badge warn">MAINS DIP</span>}
      </div>
    </div>
  );
}

function Readout({ k, v, hot }: { k: string; v: string; hot?: boolean }) {
  return (
    <div className={`readout ${hot ? 'hot' : ''}`}>
      <span className="k">{k}</span>
      <span className="v">{v}</span>
    </div>
  );
}
