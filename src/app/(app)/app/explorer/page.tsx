import { Suspense } from 'react';
import { requireRole } from '@/lib/auth/server';
import { Role } from '@/lib/auth/roles';
import { connectDb } from '@/lib/db';
import { listStores } from '@/lib/spaces/service';
import { StoreExplorer } from '@/components/layouts/store-explorer';
export const instant = false;
export default function Page() { return <Suspense fallback={null}><Explore /></Suspense>; }
async function Explore() {
  await requireRole([Role.COMPANY]);
  await connectDb();
  const stores = await listStores();
  return <StoreExplorer stores={stores.map(s => ({ id: s.id, name: s.name }))} />;
}
