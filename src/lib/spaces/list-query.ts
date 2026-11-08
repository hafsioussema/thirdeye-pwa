import { z } from 'zod';
import { BOOKING_STATUSES } from './constants';
const paging = { page: z.coerce.number().int().min(1).optional(), pageSize: z.coerce.number().int().min(1).max(50).default(20), search: z.string().trim().max(120).optional() };
export const bookingListQuery = z.strictObject({ ...paging, status: z.enum(BOOKING_STATUSES).optional(), from: z.iso.date().optional(), to: z.iso.date().optional(), company: z.string().trim().max(120).optional(), space: z.string().trim().max(120).optional() }).refine(v => !v.from || !v.to || v.from <= v.to, {message:'La fin doit suivre le début',path:['to']});
export const offerListQuery = z.strictObject({ ...paging, owned: z.enum(['true']).optional(), city: z.string().trim().max(100).optional(), minSurface: z.coerce.number().min(0).optional(), maxSurface: z.coerce.number().min(0).optional(), minPricePerDay: z.coerce.number().min(0).optional(), maxPricePerDay: z.coerce.number().min(0).optional() });
export type BookingFilters = z.infer<typeof bookingListQuery>;
export type OfferFilters = z.infer<typeof offerListQuery>;
export const literalSearch = (value: string) => [...value].map(c => '.*+?^${}()|[]'.includes(c) || c.charCodeAt(0) === 92 ? String.fromCharCode(92) + c : c).join('');
