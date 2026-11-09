'use client';

import type { ReactNode } from 'react';

export function StudioToggle({ icon, label, checked, onChange }: { icon: ReactNode; label: string; checked: boolean; onChange: (checked: boolean) => void }) {
  return <label className="studio-toggle">
    <span className="studio-toggle-label">{icon}{label}</span>
    <input type="checkbox" role="switch" checked={checked} onChange={e => onChange(e.target.checked)} />
    <span className="studio-toggle-track" aria-hidden="true"><span /></span>
  </label>;
}
