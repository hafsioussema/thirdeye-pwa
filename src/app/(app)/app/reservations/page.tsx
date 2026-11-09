import { Suspense } from 'react';
import { getTranslations } from 'next-intl/server';
import { PageHeader } from '@/components/app/page-header';
import { userLocale } from '@/i18n/user-locale';
import { BookingsView } from '@/components/spaces/bookings-view';
import { requireRole } from '@/lib/auth/server';
import { Role } from '@/lib/auth/roles';
import { connectDb } from '@/lib/db';
import { pageBookingsForUser } from '@/lib/spaces/service';

export const instant = false;

export const metadata = { title: 'Réservations et négociations' };

export default function ReservationsPage() { return <Suspense fallback={null}><ReservationsContent /></Suspense>; }

async function ReservationsContent() {
  const user = await requireRole([Role.HYPERMARKET, Role.COMPANY, Role.ADMIN], {
    next: '/app/reservations',
  });
  await connectDb();
  const t = await getTranslations({ locale: await userLocale(user.role), namespace: 'Phase2' });

  const bookings = await pageBookingsForUser(user,{page:1,pageSize:20});

  return (
    <div className="max-w-5xl space-y-6">
      <PageHeader title={t('pageTitle')} lead={t('pageLead')} />
      <BookingsView initialBookings={bookings.items} initialTotal={bookings.total} userRole={user.role} />
    </div>
  );
}
