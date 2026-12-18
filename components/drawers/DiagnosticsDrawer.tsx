'use client';
// Diagnostics drawer: scope / fault buffer / terminal I/O / motor data
import { useState } from 'react';
import DrawerShell from './DrawerShell';
import { ScopeCanvas } from '@/components/ScopeCanvas';
import type { Engine, Snap } from '@/lib/engine';

interface Props {
  engine: Engine;
  snap: Snap;
  onClose: () => void;
  onCmd: (c: string) => void;
  onSetpoint: (hz: number) => void;
  setpoint: number;
}

export default function DiagnosticsDrawer({ engine, snap, onClose, onCmd, onSetpoint, setpoint }: Props) {
  const [tab, setTab] = useState<'scope' | 'faults' | 'io' | 'motor'>('scope');
  const p = engine.params;

  return (
    <DrawerShell
      title="Diagnostics"
      sub="Scope trace, diagnostic buffer, terminals, motor model"
      onClose={onClose}
      badge={snap.fault ? <span className="badge danger mono">{snap.fault.code}</span> : snap.alarms.length ? <span className="badge warn mono">{snap.alarms.join(' ')}</span> : <span className="badge ok">healthy</span>}
    >
      <div className="tabs">
        <button className={`tab ${tab === 'scope' ? 'on' : ''}`} onClick={() => setTab('scope')}>Scope</button>
        <button className={`tab ${tab === 'faults' ? 'on' : ''}`} onClick={() => setTab('faults')}>Buffer {engine.events.some(e => e.kind === 'fault') ? '⚠' : ''}</button>
        <button className={`tab ${tab === 'io' ? 'on' : ''}`} onClick={() => setTab('io')}>Terminals</button>
        <button className={`tab ${tab === 'motor' ? 'on' : ''}`} onClick={() => setTab('motor')}>Motor data</button>
      </div>

      {tab === 'scope' && (
        <div>
          <ScopeCanvas engine={engine} height={170} />
          <div className="hr" />
          <div className="group">
            <div className="gtitle">Live values (r-parameters)</div>
            <div className="gbody">
              <div className="kv"><span className="k">r0021 output frequency</span><span className="v">{snap.fOut.toFixed(2)} Hz</span></div>
              <div className="kv"><span className="k">r0026 DC-link voltage</span><span className="v" style={{ color: snap.Vdc > 760 ? 'var(--warn)' : undefined }}>{snap.Vdc.toFixed(0)} V</span></div>
              <div className="kv"><span className="k">r0027 output current</span><span className="v">{snap.I.toFixed(2)} A</span></div>
              <div className="kv"><span className="k">r0031 torque (model)</span><span className="v">{snap.T.toFixed(1)} Nm</span></div>
              <div className="kv"><span className="k">motor speed</span><span className="v">{snap.n.toFixed(0)} rpm</span></div>
              <div className="kv"><span className="k">thermal model</span><span className="v" style={{ color: snap.temp > 80 ? 'var(--warn)' : undefined }}>{snap.temp.toFixed(0)} °C</span></div>
              {snap.hw.load !== 'conveyor' && (
                <div className="kv"><span className="k">process pressure</span><span className="v">{snap.pressure.toFixed(2)} bar</span></div>
              )}
            </div>
          </div>
          <div className="tagline" style={{ borderColor: 'var(--accent-line)' }}>
            Read the Vdc trace during a ramp-down: that rising edge IS the kinetic energy of the load looking for a home.
          </div>
        </div>
      )}

      {tab === 'faults' && (
        <div>
          {snap.fault && (
            <div className="group">
              <div className="gtitle" style={{ color: 'var(--danger)' }}>Active fault</div>
              <div className="gbody">
                <div className="kv"><span className="k mono" style={{ color: 'var(--danger)' }}>{snap.fault.code}</span><span className="v">{snap.fault.text}</span></div>
                <button className="btn danger sm" style={{ marginTop: 8 }} onClick={() => onCmd('RESET')}>Acknowledge (fault reset)</button>
              </div>
            </div>
          )}
          <div className="group">
            <div className="gtitle">Diagnostic buffer (newest first)</div>
            <div>
              {engine.events.map((e, i) => (
                <div className={`evrow ${e.kind === 'fault' ? 'fault' : e.kind === 'warn' ? 'warn' : e.kind === 'info' ? 'info' : e.kind === 'cmd' ? 'cmd' : 'param'}`} key={i}>
                  <span className="t">{e.t.toFixed(1)}s</span>
                  <span className="c">{e.code}</span>
                  <span className="x">{e.text}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {tab === 'io' && (
        <div>
          <div className="tagline">
            Terminal strip of the CU (simplified). In <b>3-wire</b> (P0727 = 0) commands are pulses;
            in <b>2-wire</b> the terminal level IS the command — and automatic restart is then disabled (per the function manual).
          </div>
          <div className="group">
            <div className="gtitle">Digital inputs</div>
            <div className="gbody">
              <Term label="DI 0" fn={p.P0727 === 0 ? 'ON / OFF1 (pulse)' : 'ON/OFF1 (level)'} on={snap.run} onToggle={() => onCmd(snap.run ? 'OFF1' : 'ON')} />
              <Term label="DI 1" fn="OFF2 — coast (level)" on={snap.state === 'SAFE' ? false : false} onToggle={() => onCmd('OFF2')} />
              <Term label="DI 3" fn="Fault acknowledge (pulse)" on={false} onToggle={() => onCmd('RESET')} />
            </div>
          </div>
          <div className="group">
            <div className="gtitle">Analog input AI0 — frequency setpoint</div>
            <div className="gbody">
              <input type="range" min={0} max={50} step={0.5} value={setpoint} className="slider" style={{ width: '100%' }}
                disabled={snap.pidActive} onChange={e => onSetpoint(parseFloat(e.target.value))} />
              <div className="kv" style={{ marginTop: 6 }}>
                <span className="k">AI0 scaled to</span>
                <span className="v">{snap.pidActive ? 'controlled by PID' : `${setpoint.toFixed(1)} Hz`}</span>
              </div>
            </div>
          </div>
          <div className="group">
            <div className="gtitle">Digital outputs</div>
            <div className="gbody">
              <div className="kv"><span className="k">DO 0 — fault</span><span className={`badge ${snap.fault ? 'danger' : 'ok'}`}>{snap.fault ? 'HIGH' : 'low'}</span></div>
              <div className="kv"><span className="k">DO 1 — running</span><span className={`badge ${snap.run ? 'ok' : ''}`}>{snap.run ? 'HIGH' : 'low'}</span></div>
            </div>
          </div>
          <div className="tagline">
            BICO in one sentence: every terminal is a source/ sink — <span className="pcode">P0700</span> selects where commands come from, <span className="pcode">P0840</span> where ON/OFF1 is wired. This trainer wires them for you.
          </div>
        </div>
      )}

      {tab === 'motor' && (
        <div>
          <div className="group">
            <div className="gtitle">Nameplate (commissioning data)</div>
            <div className="gbody">
              <div className="kv"><span className="k">P0304 / P0305 / P0307</span><span className="v">{p.P0304} V / {p.P0305} A / {p.P0307} kW</span></div>
              <div className="kv"><span className="k">P0308 cos φ / P0311 speed</span><span className="v">{p.P0308} / {p.P0311} rpm</span></div>
              <div className="kv"><span className="k">Pole pairs (derived)</span><span className="v">{engine.polePairs()}</span></div>
              <div className="kv"><span className="k">Rated torque (calc)</span><span className="v">{engine.ratedTorque().toFixed(1)} Nm</span></div>
            </div>
          </div>
          <div className="group">
            <div className="gtitle">Identification result (P1900)</div>
            <div className="gbody">
              {snap.motIdResult ? (
                <div>
                  <div className="kv"><span className="k">Quality</span><span className={`badge ${snap.motIdResult.quality === 'good' ? 'ok' : 'warn'}`}>{snap.motIdResult.quality}</span></div>
                  <div className="kv"><span className="k">Stator resistance Rs</span><span className="v">{snap.motIdResult.rs} Ω</span></div>
                  <div className="kv"><span className="k">Leakage Xσ</span><span className="v">{snap.motIdResult.xs} Ω</span></div>
                  <div className="kv"><span className="k">Magnetizing Xm</span><span className="v">{snap.motIdResult.xm} Ω</span></div>
                  <div className="kv"><span className="k">Mag. current</span><span className="v">{snap.motIdResult.imag} % In</span></div>
                </div>
              ) : <div className="dimtxt">Motor identification not yet executed.</div>}
            </div>
          </div>
          <div className="group">
            <div className="gtitle">Thermal model</div>
            <div className="gbody">
              <div className="progressbar"><div style={{ width: `${Math.min(100, (snap.temp - 40) / 80 * 100)}%`, background: snap.temp > 80 ? 'var(--warn)' : undefined }} /></div>
              <div className="kv" style={{ marginTop: 6 }}>
                <span className="k">winding temperature (model)</span>
                <span className="v" style={{ color: snap.temp > 80 ? 'var(--warn)' : undefined }}>{snap.temp.toFixed(0)} °C</span>
              </div>
              <div className="dimtxt" style={{ marginTop: 6 }}>Identification quality gate: below 55 °C = good. Warm motors measure Rs too high → torque at low speed suffers.</div>
            </div>
          </div>
        </div>
      )}
    </DrawerShell>
  );
}

function Term({ label, fn, on, onToggle }: { label: string; fn: string; on: boolean; onToggle: () => void }) {
  return (
    <div className="termrow">
      <span className="term">{label}</span>
      <span className="fn">{fn}</span>
      <label className="ioswitch">
        <input type="checkbox" checked={on} onChange={onToggle} />
        <span className="tr" />
      </label>
    </div>
  );
}
