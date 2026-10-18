import { PageHeader } from '@/components/app/page-header';
import { BookingsView } from '@/components/spaces/bookings-view';
import { requireRole } from '@/lib/auth/server';
import { Role } from '@/lib/auth/roles';
import { connectDb } from '@/lib/db';
import { listBookingsForUser } from '@/lib/spaces/service';

export const instant = false;

export const metadata = { title: 'Réservations et négociations' };

export default async function ReservationsPage() {
  const user = await requireRole([Role.HYPERMARKET, Role.COMPANY, Role.ADMIN], {
    next: '/app/reservations',
  });
  await connectDb();

  const bookings = await listBookingsForUser(user);

  return (
    <div className="max-w-5xl space-y-6">
      <PageHeader
        title="Réservations et négociations"
        lead="Suivez les demandes de créneaux, validez ou proposez des contre-offres sur vos stands."
      />
      <BookingsView initialBookings={bookings} userRole={user.role} />
    </div>
  );
}
