'use client';

import { createContext, useContext, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

export type StudioRoute = 'spaces' | 'atelier';
export const StudioHeaderContext = createContext<{ target: HTMLDivElement | null; route?: StudioRoute }>({ target: null });

/** Keep editor state in the editor while rendering its actions in the shared app header. */
export function StudioHeader({ route, children }: { route?: StudioRoute; children: ReactNode }) {
  const slot = useContext(StudioHeaderContext);
  const target = route && route === slot.route ? slot.target : null;
  return target
    ? createPortal(<div className="studio-header" data-studio-header-route={route}>{children}</div>, target)
    : <header className="studio-header">{children}</header>;
}
