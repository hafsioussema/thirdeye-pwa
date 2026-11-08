import { Suspense } from 'react';
import { requireRole } from '@/lib/auth/server';
import { Role } from '@/lib/auth/roles';
import { connectDb } from '@/lib/db';
import { getOrCreateStoreForUser, listSpacesForStore, listZonesForStore } from '@/lib/spaces/service';
import { LayoutEditor } from '@/components/layouts/layout-editor';
export const instant = false;
export default function Page() { return <Suspense fallback={null}><Editor /></Suspense>; }
async function Editor() {
  const user = await requireRole([Role.HYPERMARKET]);
  await connectDb();
  const store = await getOrCreateStoreForUser(user);
  const [spaces, zones] = await Promise.all([listSpacesForStore(user), listZonesForStore(user)]);
  return <div className="spaces-page" data-spaces-page="atelier"><LayoutEditor headerRoute="atelier" storeId={store.id} storeName={store.name} spaces={spaces} zones={zones} /></div>;
}
