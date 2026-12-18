'use client';
// Parameter drawer - curated, searchable, access-level-filtered (not a 5000-param dump)
import { useMemo, useState } from 'react';
import DrawerShell from './DrawerShell';
import { PARAMS, PARAM_MAP, GROUP_LABEL, type ParamGroup } from '@/lib/catalog';
import type { Engine, Snap } from '@/lib/engine';

interface Props {
  engine: Engine;
  snap: Snap;
  onClose: () => void;
  onParam: (code: string) => void;
}

const GROUPS: (ParamGroup | 'all')[] = ['all', 'commissioning', 'motor', 'control', 'ramps', 'braking', 'restart', 'io', 'pid'];

export default function ParamsDrawer({ engine, snap, onClose, onParam }: Props) {
  const p = engine.params;
  const [q, setQ] = useState('');
  const [grp, setGrp] = useState<ParamGroup | 'all'>('all');
  const [msg, setMsg] = useState<{ code: string; text: string } | null>(null);

  const ctx = engine.ctx();

  // contextual suggestion: what matters right now
  const suggested = useMemo((): ParamGroup | 'all' => {
    if (snap.fault?.code === 'F0002') return 'braking';
    if (snap.fault?.code === 'F0003') return 'restart';
    if (snap.fault) return 'restart';
    if (!snap.commissioned) return 'motor';
    if (snap.pidActive) return 'pid';
    if (snap.state === 'RUN' && engine.hw.load === 'conveyor') return 'control';
    return 'all';
  }, [snap]);

  const list = useMemo(() => {
    const access = p.P0003;
    return PARAMS.filter(pd => {
      if (q && !pd.code.toLowerCase().includes(q.toLowerCase()) && !pd.name.toLowerCase().includes(q.toLowerCase())) return false;
      if (grp !== 'all' && pd.group !== grp) return false;
      return true;
    }).filter(pd => pd.level <= access || q.length > 0);
  }, [q, grp, p.P0003]);

  const hiddenCount = PARAMS.filter(pd => pd.level > p.P0003 && !(q && (pd.code.toLowerCase().includes(q.toLowerCase()) || pd.name.toLowerCase().includes(q.toLowerCase())))).length;

  const shown = list.filter(pd => grp === 'all' || pd.group === grp);
  const byGroup = new Map<ParamGroup, typeof PARAMS>();
  for (const pd of shown) {
    if (!byGroup.has(pd.group)) byGroup.set(pd.group, []);
    byGroup.get(pd.group)!.push(pd);
  }

  const setVal = (code: string, v: number) => {
    const r = engine.setParam(code, v);
    setMsg(r.ok ? { code, text: `${code} written: ${v}` } : { code, text: r.reason ?? 'rejected' });
    onParam(code);
  };

  return (
    <DrawerShell
      title="Parameters"
      sub={`${shown.length} of ${PARAMS.length} curated parameters shown - level P0003 = ${p.P0003}`}
      onClose={onClose}
      badge={<span className="badge mono">{engine.paramChanges} changes</span>}
    >
      <input className="searchinput" placeholder="search code or name …  (P1300, boost, restart)" value={q} onChange={e => setQ(e.target.value)} />
      <div className="filterchips">
        {GROUPS.map(g => (
          <button key={g} className={`fchip ${grp === g ? 'on' : ''} ${suggested === g && grp !== g ? '' : ''}`}
            onClick={() => setGrp(g)}>
            {g === 'all' ? 'all' : GROUP_LABEL[g]}
            {suggested === g && <span style={{ color: 'var(--accent)' }}> •</span>}
          </button>
        ))}
      </div>

      {suggested !== 'all' && (
        <div className="tagline">
          Suggested now: <b>{GROUP_LABEL[suggested as ParamGroup]}</b> — because {snap.fault ? `fault ${snap.fault.code} is active` : snap.pidActive ? 'the PID controller is running' : !snap.commissioned ? 'the drive is unconfigured' : 'the current operating state'}.
        </div>
      )}

      {msg && (
        <div className={`tagline ${msg.text.includes('written') ? '' : ''}`} style={{ borderColor: 'rgba(240,180,41,0.4)' }}>
          <span className="mono">{msg.code}</span> — {msg.text}
        </div>
      )}

      {[...byGroup.entries()].map(([g, items]) => (
        <div className="group" key={g}>
          <div className="gtitle">{GROUP_LABEL[g]} <span className="badge">{items.length}</span></div>
          <div style={{ padding: '2px 10px' }}>
            {items.map(pd => {
              const locked = pd.lock?.(ctx);
              const val = p[pd.code];
              return (
                <div key={pd.code} className={`prow ${locked ? 'locked' : ''}`}>
                  <div className="code">{pd.code}</div>
                  <div className="nm">
                    <div className="n">{pd.name}</div>
                    <div className="h" title={pd.desc}>{pd.desc}</div>
                  </div>
                  <div className="ctrl">
                    {pd.enum ? (
                      <select className="penum" value={val} disabled={!!locked} onChange={e => setVal(pd.code, parseInt(e.target.value))}>
                        {Object.entries(pd.enum).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                      </select>
                    ) : (
                      <>
                        <button className="stepctl" disabled={!!locked} onClick={() => setVal(pd.code, Math.max(pd.min, val - pd.step))}>−</button>
                        <span className="val">{val}<small>{pd.unit ?? ''}</small></span>
                        <button className="stepctl" disabled={!!locked} onClick={() => setVal(pd.code, Math.min(pd.max, val + pd.step))}>+</button>
                      </>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
          {items.filter(pd => pd.lock?.(ctx)).map(pd => (
            <div className="lockmsg" key={pd.code + 'lock'}>
              <span className="pcode">{pd.code}</span> locked: {PARAM_MAP[pd.code].lock!(ctx)}
            </div>
          ))}
        </div>
      ))}

      {hiddenCount > 0 && !q && (
        <div className="tagline">
          {hiddenCount} parameters hidden by access level — set <span className="pcode">P0003</span> = {Math.min(3, p.P0003 + 1)} to reveal more.
        </div>
      )}
      <div className="hr" />
      <div className="dimtxt" style={{ fontSize: 11.5 }}>
        Trainer note: the real G120 has thousands of BICO parameters; this trainer curates the ~35 that matter for commissioning behaviour.
        Interlocks are authentic: motor data needs P0010 = 1, P1900 needs completed quick commissioning, P1236 needs V/f mode, P1210 is disabled in 2-wire control.
      </div>
    </DrawerShell>
  );
}
