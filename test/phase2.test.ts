import {it,expect} from 'vitest';
import {bookingListQuery,literalSearch} from '../src/lib/spaces/list-query';
import {appendNotification} from '../src/lib/spaces/notifications';
import {Types} from 'mongoose';
import type {BookingDoc} from '../src/models/Booking';
it('treats search input literally rather than as a regular expression',()=>{const input='[x].*';expect(new RegExp(literalSearch(input)).test(input)).toBe(true);expect(new RegExp(literalSearch(input)).test('x-anything')).toBe(false);});
it('validates pages and date filters',()=>{expect(bookingListQuery.safeParse({page:'0'}).success).toBe(false);expect(bookingListQuery.safeParse({from:'2026-02-30'}).success).toBe(false);expect(bookingListQuery.safeParse({from:'2026-12-02',to:'2026-12-01'}).success).toBe(false);});
it('deduplicates stable notification event identifiers before the atomic booking save',()=>{const id=new Types.ObjectId();const booking={_id:id,negotiation:[{}],notifications:[]} as unknown as BookingDoc;appendNotification(booking,id,'ACCEPT');appendNotification(booking,id,'ACCEPT');expect(booking.notifications).toHaveLength(1);expect(booking.notifications![0].eventId).toBe(`${id}:1`);});
