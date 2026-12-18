'use client';
import { useRef, useEffect } from 'react';
import type { Engine } from '@/lib/engine';

export function ScopeCanvas({ engine, height = 150 }: { engine: Engine; height?: number }) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const cv = ref.current!;
    const ctx = cv.getContext('2d')!;
    let raf = 0;
    const draw = () => {
      raf = requestAnimationFrame(draw);
      const w = cv.clientWidth, h = cv.clientHeight;
      if (cv.width !== w * 2 || cv.height !== h * 2) {
        cv.width = w * 2; cv.height = h * 2;
      }
      ctx.setTransform(2, 0, 0, 2, 0, 0);
      ctx.clearRect(0, 0, w, h);

      // background grid
      ctx.strokeStyle = '#161d27';
      ctx.lineWidth = 1;
      for (let i = 1; i < 4; i++) {
        ctx.beginPath();
        ctx.moveTo(0, (h / 4) * i);
        ctx.lineTo(w, (h / 4) * i);
        ctx.stroke();
      }
      for (let i = 1; i < 6; i++) {
        ctx.beginPath();
        ctx.moveTo((w / 6) * i, 0);
        ctx.lineTo((w / 6) * i, h);
        ctx.stroke();
      }

      const hist = engine.hist;
      if (hist.length < 2) {
        ctx.fillStyle = '#5d6675';
        ctx.font = '11px ui-monospace, monospace';
        ctx.fillText('waiting for data ...', 10, 16);
        return;
      }
      const N = hist.length;
      const t1 = hist[N - 1].t;
      const t0 = t1 - 60;

      const traces: { key: 'fOut' | 'I' | 'Vdc' | 'T' | 'p'; color: string; min: number; max: number }[] = [
        { key: 'fOut', color: '#00b3b3', min: -55, max: 55 },
        { key: 'I', color: '#f0b429', min: 0, max: 22 },
        { key: 'Vdc', color: '#5aa7e8', min: 200, max: 900 },
        { key: 'T', color: '#35c98e', min: -10, max: 45 },
      ];
      for (const tr of traces) {
        ctx.strokeStyle = tr.color;
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        let started = false;
        for (let i = 0; i < N; i++) {
          const pt = hist[i];
          if (pt.t < t0) continue;
          const x = ((pt.t - t0) / (t1 - t0)) * w;
          const nv = (pt[tr.key] - tr.min) / (tr.max - tr.min);
          const y = h - Math.max(0, Math.min(1, nv)) * h;
          if (!started) { ctx.moveTo(x, y); started = true; }
          else ctx.lineTo(x, y);
        }
        ctx.stroke();
      }
      // time ticks
      ctx.fillStyle = '#5d6675';
      ctx.font = '10px ui-monospace, monospace';
      ctx.fillText('t-60s', 6, h - 6);
      ctx.textAlign = 'right';
      ctx.fillText('now', w - 6, h - 6);
      ctx.textAlign = 'left';
    };
    draw();
    return () => cancelAnimationFrame(raf);
  }, [engine]);

  return (
    <div>
      <canvas ref={ref} style={{ width: '100%', height, display: 'block', borderRadius: 8, background: '#0c1016', border: '1px solid #1e2530' }} />
      <div className="legend">
        <div className="li"><div className="sw" style={{ background: '#00b3b3' }} />r0021 f_out Hz</div>
        <div className="li"><div className="sw" style={{ background: '#f0b429' }} />r0027 I A</div>
        <div className="li"><div className="sw" style={{ background: '#5aa7e8' }} />r0026 Vdc V</div>
        <div className="li"><div className="sw" style={{ background: '#35c98e' }} />r0031 M Nm</div>
      </div>
    </div>
  );
}
