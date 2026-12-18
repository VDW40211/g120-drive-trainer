'use client';
// Commissioning wizard - mirrors the STARTER quick-commissioning path
import { useState } from 'react';
import DrawerShell from './DrawerShell';
import type { Engine, Snap } from '@/lib/engine';

interface Props {
  engine: Engine;
  snap: Snap;
  onClose: () => void;
  onDone: () => void;
}

const STEPS = [
  { key: 'welcome', title: 'Welcome & safety' },
  { key: 'comm', title: 'Quick commissioning' },
  { key: 'motor', title: 'Motor nameplate' },
  { key: 'mode', title: 'Control mode & ramps' },
  { key: 'end', title: 'Calculate (P3900)' },
  { key: 'motid', title: 'Motor identification' },
  { key: 'done', title: 'Handover' },
];

export default function WizardDrawer({ engine, snap, onClose, onDone }: Props) {
  const p = engine.params;
  const [step, setStep] = useState(0);
  const [mval, setMval] = useState({
    P0304: 400, P0305: 11, P0307: 5.5, P0308: 0.82, P0311: 1450,
  });
  const [mode, setMode] = useState(20);
  const [ramps, setRamps] = useState({ P1120: 10, P1121: 10 });
  const [msg, setMsg] = useState<string | null>(null);

  const apply = (code: string, v: number) => {
    const r = engine.setParam(code, v);
    setMsg(r.ok ? null : r.reason ?? null);
    return r.ok;
  };

  const next = () => setStep(s => Math.min(STEPS.length - 1, s + 1));
  const back = () => setStep(s => Math.max(0, s - 1));

  const startQuickComm = () => {
    apply('P0003', 2);
    apply('P0010', 1);
    next();
  };

  const applyMotor = () => {
    apply('P0300', 1);
    const bad = (mval.P0305 < 0.1) || (mval.P0307 < 0.1) || (mval.P0311 < 100);
    if (bad) { setMsg('Check nameplate values - they look implausible.'); return; }
    let ok = true;
    (['P0304', 'P0305', 'P0307', 'P0308', 'P0311'] as const).forEach(k => { if (!apply(k, mval[k as keyof typeof mval])) ok = false; });
    if (ok) next();
  };

  const endQuick = () => {
    apply('P1300', mode);
    apply('P1120', ramps.P1120);
    apply('P1121', ramps.P1121);
    engine.endQuickComm();
    setStep(5);
  };

  return (
    <DrawerShell
      title="Commissioning wizard"
      sub={snap.commissioned ? 'Drive commissioned - wizard for reference / re-run' : 'Quick commissioning path (P0010 → motor data → P3900 → P1900)'}
      onClose={onClose}
      badge={snap.commissioned ? <span className="badge ok">commissioned</span> : <span className="badge">unconfigured</span>}
    >
      <div className="steps">
        {STEPS.map((s, i) => (
          <div key={s.key} className={`stepdot ${i < step ? 'done' : ''} ${i === step ? 'cur' : ''}`} title={s.title} />
        ))}
      </div>
      <div style={{ fontSize: 11, color: 'var(--dimmer)', marginBottom: 12 }}>
        Step {step + 1} / {STEPS.length} — {STEPS[step].title}
      </div>

      {step === 0 && (
        <div>
          <div className="tagline">
            This trainer mirrors the commissioning flow of a real SINAMICS G120 (CU240S + PM240, fw V3.2 behaviour).
            On a real site you would add: mechanical check, motor wiring megger test, correct voltage/star-delta, PE connection.
          </div>
          <div className="group">
            <div className="gtitle">Before you power up</div>
            <div className="gbody dimtxt">
              <p>• Verify the motor nameplate is at hand - all data in this wizard comes from it.</p>
              <p>• Motor identification (later) must run on a COLD motor, with nothing suspended (hoists!).</p>
              <p>• Never stand in line with the coupling - the drive can spin the shaft unexpectedly during ID.</p>
            </div>
          </div>
          <div style={{ display: 'flex', gap: 8, marginTop: 14 }}>
            <button className="btn ok" onClick={startQuickComm}>Begin quick commissioning (P0010 = 1)</button>
          </div>
        </div>
      )}

      {step === 1 && (
        <div>
          <div className="tagline">
            <span className="pcode">P0010 = 1</span> — quick commissioning active. Notice: the drive is now <b>BLOCKED</b> for operation.
            Motor data becomes editable, everything else freezes. This is the state gate you know from STARTER.
          </div>
          <div className="group">
            <div className="gtitle">Current drive state</div>
            <div className="gbody">
              <div className="kv"><span className="k">Drive state</span><span className="v">{snap.state}</span></div>
              <div className="kv"><span className="k">P0003 access level</span><span className="v">{p.P0003}</span></div>
              <div className="kv"><span className="k">P0010</span><span className="v">{p.P0010}</span></div>
            </div>
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <button className="btn" onClick={back}>Back</button>
            <button className="btn ok" onClick={next}>Continue to motor data</button>
          </div>
        </div>
      )}

      {step === 2 && (
        <div>
          <div className="tagline">Enter the nameplate of the 5.5 kW motor (values from the plate, not from memory).</div>
          <div className="group">
            <div className="gtitle">Motor nameplate data</div>
            <div className="gbody" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
              {(['P0304', 'P0305', 'P0307', 'P0308', 'P0311'] as const).map(k => (
                <div className="field" key={k}>
                  <label><span className="pcode">{k}</span> {MOTOR_FIELDS[k]}</label>
                  <input
                    type="number" step={k === 'P0308' ? 0.01 : k === 'P0305' ? 0.1 : 1}
                    value={mval[k as keyof typeof mval]}
                    onChange={e => setMval({ ...mval, [k]: parseFloat(e.target.value) || 0 })}
                  />
                </div>
              ))}
            </div>
          </div>
          {msg && <div className="lockmsg">{msg}</div>}
          <div style={{ display: 'flex', gap: 8 }}>
            <button className="btn" onClick={back}>Back</button>
            <button className="btn ok" onClick={applyMotor}>Write motor data</button>
          </div>
        </div>
      )}

      {step === 3 && (
        <div>
          <div className="tagline">Control mode and ramps - decide for the APPLICATION, not by habit.</div>
          <div className="radiogrid">
            <ModeCard sel={mode === 0} on={() => setMode(0)} t="V/f linear (P1300=0)" d="Simple, robust. Weak torque under ~10 Hz without boost. Pumps/fans/light duty." />
            <ModeCard sel={mode === 1} on={() => setMode(1)} t="V/f FCC (P1300=1)" d="Flux-optimised V/f - saves energy on long cables, still no low-speed torque." />
            <ModeCard sel={mode === 20} on={() => setMode(20)} t="SLVC (P1300=20) ★" d="Sensorless vector: full torque at low speed, no encoder needed. Recommended for this conveyor." />
            <ModeCard sel={mode === 21} on={() => setMode(21)} t="Vector + encoder (P1300=21)" d="Needs an encoder - not installed in this trainer." />
          </div>
          <div className="group" style={{ marginTop: 12 }}>
            <div className="gtitle">Ramp times</div>
            <div className="gbody" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
              <div className="field">
                <label><span className="pcode">P1120</span> ramp-up [s]</label>
                <input type="number" min={0.5} max={60} value={ramps.P1120}
                  onChange={e => setRamps({ ...ramps, P1120: parseFloat(e.target.value) || 10 })} />
              </div>
              <div className="field">
                <label><span className="pcode">P1121</span> ramp-down [s]</label>
                <input type="number" min={0.5} max={60} value={ramps.P1121}
                  onChange={e => setRamps({ ...ramps, P1121: parseFloat(e.target.value) || 10 })} />
              </div>
            </div>
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <button className="btn" onClick={back}>Back</button>
            <button className="btn ok" onClick={endQuick}>End quick commissioning (P3900 = 1)</button>
          </div>
        </div>
      )}

      {step === 4 && (
        <div>
          <div className="tagline">P3900 executed - the drive calculates the motor model and sets P0010 back to 0.</div>
          <div className="group">
            <div className="gtitle">Calculation</div>
            <div className="gbody">
              {snap.state === 'CALC' ? (
                <div>
                  <div className="progressbar"><div style={{ width: '60%' }} /></div>
                  <div style={{ fontSize: 12, color: 'var(--dim)', marginTop: 8 }}>Calculating motor model ...</div>
                </div>
              ) : (
                <div>
                  <div className="kv"><span className="k">Commissioned</span><span className="v" style={{ color: 'var(--ok)' }}>YES</span></div>
                  <div className="kv"><span className="k">P0010</span><span className="v">{p.P0010} (auto-reset)</span></div>
                </div>
              )}
            </div>
          </div>
          <button className="btn ok" onClick={next} disabled={!snap.commissioned}>Continue</button>
        </div>
      )}

      {step === 5 && (
        <div>
          <div className="tagline">
            Motor identification: <span className="pcode">P1900 = 2</span> (standstill ECD) or <span className="pcode">3</span> (+ magnetizing curve).
            Motor must be <b>cold</b>. Start the measurement now.
          </div>
          <div className="group">
            <div className="gtitle">Motor identification</div>
            <div className="gbody">
              {snap.motId ? (
                <div>
                  <div className="progressbar"><div style={{ width: `${snap.motId.pct}%` }} /></div>
                  <div style={{ fontSize: 12, color: 'var(--accent)', marginTop: 8 }} className="mono">{snap.motId.phase}</div>
                  <div style={{ fontSize: 11, color: 'var(--dim)', marginTop: 4 }}>~{Math.ceil(snap.motId.left)} s remaining - keep hands clear of the shaft</div>
                </div>
              ) : snap.motIdResult ? (
                <div>
                  <div className="kv"><span className="k">Quality</span><span className={`badge ${snap.motIdResult.quality === 'good' ? 'ok' : 'warn'}`}>{snap.motIdResult.quality}</span></div>
                  <div className="kv"><span className="k">Rs</span><span className="v">{snap.motIdResult.rs} Ω</span></div>
                  <div className="kv"><span className="k">Xσ</span><span className="v">{snap.motIdResult.xs} Ω</span></div>
                  <div className="kv"><span className="k">Xm</span><span className="v">{snap.motIdResult.xm} Ω</span></div>
                  <div className="kv"><span className="k">I_mag</span><span className="v">{snap.motIdResult.imag}% In</span></div>
                </div>
              ) : (
                <div className="dimtxt">
                  Not yet executed. Temperature now: <b>{snap.temp.toFixed(0)} °C</b> {snap.temp > 55 ? '(warm - measurement will be degraded!)' : '(cold - OK)'}
                </div>
              )}
            </div>
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button className="btn" onClick={back}>Back</button>
            <button className="btn ok" disabled={!snap.commissioned || !!snap.motId || !!snap.motIdResult}
              onClick={() => { apply('P1900', 2); engine.runMotorId(); }}>
              Run motor ID (P1900 = 2)
            </button>
            <button className="btn ghost" onClick={() => setStep(6)}>Skip</button>
          </div>
        </div>
      )}

      {step === 6 && (
        <div>
          <div className="group">
            <div className="gtitle">Handover</div>
            <div className="gbody dimtxt">
              <p style={{ marginBottom: 6 }}>Commissioning path completed. The drive is ready for operation.</p>
              <p>Recommended next steps as a trainer:</p>
              <p>1. Start the motor from the control deck (ON), setpoint 25 Hz.</p>
              <p>2. Work through the lessons drawer - each one is a real field situation.</p>
              <p>3. Free play: fault injection, braking, mains dips, PID are all live.</p>
            </div>
          </div>
          <button className="btn ok" onClick={onDone}>Finish</button>
        </div>
      )}
    </DrawerShell>
  );
}

const MOTOR_FIELDS: Record<string, string> = {
  P0304: 'rated voltage [V]',
  P0305: 'rated current [A]',
  P0307: 'rated power [kW]',
  P0308: 'cos phi',
  P0311: 'rated speed [rpm]',
};

function ModeCard({ sel, on, t, d }: { sel: boolean; on: () => void; t: string; d: string }) {
  return (
    <div className={`optioncard ${sel ? 'sel' : ''}`} onClick={on}>
      <div className="t">{t}</div>
      <div className="d">{d}</div>
    </div>
  );
}
