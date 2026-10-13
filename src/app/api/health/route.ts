import mongoose from 'mongoose';
import { route } from '@/lib/http/route';

export const GET = route(
  { summary: 'Liveness + database check', description: 'Returns 500 if the database is unreachable.', access: 'public' },
  async () => {
    await mongoose.connection.db!.admin().ping();
    return { status: 'ok' };
  },
);
