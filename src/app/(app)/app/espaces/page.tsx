import { Suspense } from 'react';
import { SpacesView } from '@/components/spaces/spaces-view';
import { requireRole } from '@/lib/auth/server';
import { Role } from '@/lib/auth/roles';
import { connectDb } from '@/lib/db';
import {
  getOrCreateStoreForUser,
  listSpacesForStore,
  listZonesForStore,
} from '@/lib/spaces/service';

export const instant = false;

export const metadata = { title: 'Gestion des espaces' };

type PageProps = { searchParams: Promise<{ view?: string; space?: string; offer?: string }> };

export default function EspacesPage({ searchParams }: PageProps) { return <Suspense fallback={null}><SpacesContent searchParams={searchParams} /></Suspense>; }

async function SpacesContent({ searchParams }: PageProps) {
  const params = await searchParams;
  const inventory = params.view === 'inventory';
  const id = (value?: string) => value && /^[0-9a-f]{24}$/i.test(value) ? value : undefined;
  const focus = { space: id(params.space), offer: id(params.offer) };
  const user = await requireRole([Role.HYPERMARKET], { next: '/app/espaces' });
  await connectDb();

  const [store, zones, spaces] = await Promise.all([
    getOrCreateStoreForUser(user),
    listZonesForStore(user),
    listSpacesForStore(user),
  ]);

  return (
    <div className="spaces-page" data-spaces-page="spaces">
      <SpacesView
        key={`${params.view ?? ''}:${focus.space ?? ''}:${focus.offer ?? ''}`}
        focus={focus}
        initialView={inventory ? 'LIST' : '3D'}
        initialStore={store}
        initialZones={zones}
        initialSpaces={spaces}
      />
    </div>
  );
}
