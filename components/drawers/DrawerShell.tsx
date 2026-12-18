'use client';
import type { ReactNode } from 'react';

export default function DrawerShell({
  title, sub, onClose, children, badge,
}: { title: string; sub?: string; onClose: () => void; children: ReactNode; badge?: ReactNode }) {
  return (
    <div className="drawer">
      <div className="dhdr">
        <div style={{ flex: 1, minWidth: 0 }}>
          <h2>{title}</h2>
          {sub && <div className="sub">{sub}</div>}
        </div>
        {badge}
        <button className="xbtn" onClick={onClose} aria-label="close">✕</button>
      </div>
      <div className="dbody">{children}</div>
    </div>
  );
}
