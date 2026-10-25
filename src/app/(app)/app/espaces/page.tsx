import Link from 'next/link';
import { getTranslations } from 'next-intl/server';
import { Button } from '@/components/ui/button';
import { PageHeader } from '@/components/app/page-header';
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

export default async function EspacesPage() {
  const t = await getTranslations('Twin');
  const user = await requireRole([Role.HYPERMARKET], { next: '/app/espaces' });
  await connectDb();

  const [store, zones, spaces] = await Promise.all([
    getOrCreateStoreForUser(user),
    listZonesForStore(user),
    listSpacesForStore(user),
  ]);

  return (
    <div className="max-w-6xl space-y-6">
      <PageHeader
        title="Gestion des espaces promotionnels"
        lead="Organisez vos zones, stands, dimensions et publiez vos disponibilités pour les marques."
      />
      <Button asChild><Link href="/app/espaces/atelier">{t('title')}</Link></Button>
      <SpacesView
        initialStore={store}
        initialZones={zones}
        initialSpaces={spaces}
      />
    </div>
  );
}
