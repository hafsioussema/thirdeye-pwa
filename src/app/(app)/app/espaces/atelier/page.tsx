import { Suspense } from 'react';
import { getTranslations } from 'next-intl/server';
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
  const t = await getTranslations('Twin');
  return <div className="space-y-4"><p className="text-muted-foreground">{t('intro')}</p><LayoutEditor storeId={store.id} spaces={spaces} zones={zones} /></div>;
}
