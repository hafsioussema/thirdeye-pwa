import mongoose from 'mongoose';
import { NextRequest } from 'next/server';
import { beforeAll,beforeEach,afterAll,describe,it,expect } from 'vitest';
import { POST as login } from '@/app/api/auth/login/route';
import { GET as bookings,POST as requestBooking } from '@/app/api/bookings/route';
import { PATCH as respond } from '@/app/api/bookings/[id]/respond/route';
import { PATCH as counter } from '@/app/api/bookings/[id]/counter/route';
import { GET as offers } from '@/app/api/marketplace/offers/route';
import { GET as notifications,PATCH as markRead } from '@/app/api/notifications/bookings/route';
import { PUT as upload,DELETE as remove } from '@/app/api/spaces/[id]/photos/route';
import { GET as photoFile } from '@/app/api/spaces/[id]/photos/[name]/route';
import { Role } from '@/lib/auth/roles';
import { connectDb } from '@/lib/db';
import { User } from '@/models/User';
import { Session } from '@/models/Session';
import { Store } from '@/models/Store';
import { SpaceZone } from '@/models/SpaceZone';
import { PromotionSpace } from '@/models/PromotionSpace';
import { SpaceOffer } from '@/models/SpaceOffer';
import { Booking } from '@/models/Booking';
import { SpaceDayLock } from '@/models/SpaceDayLock';
import { Client,makeUser,PASSWORD } from './helpers';
async function loginAs(email:string){const c=new Client();expect((await c.call(login,'POST','/api/auth/login',{body:{email,password:PASSWORD}})).status).toBe(200);return c;}
beforeAll(async()=>{await connectDb();await Promise.all([User.init(),Session.init(),Booking.init(),SpaceDayLock.init()]);});
afterAll(()=>mongoose.disconnect());
beforeEach(async()=>{await Promise.all(['users','sessions','ratelimits','stores','spacezones','promotionspaces','spaceoffers','bookings','spacedaylocks'].map(name=>mongoose.connection.db!.collection(name).deleteMany({})));});
async function fixture() {
    const owner = await makeUser(Role.HYPERMARKET), company = await makeUser(Role.COMPANY), other = await makeUser(Role.HYPERMARKET, { email: "other@phase1.test" });
    const store = await Store.create({ ownerId: owner._id, name: 'Store Alpha', chain: 'Chain', type: 'HYPERMARKET', address: { street: 'Test', city: 'Tunis', postalCode: '1000', country: 'TN' }, location: { type: 'Point', coordinates: [10, 36] }, openingHours: '08:00', contactEmail: 'test@test.test', contactPhone: '1234' });
    const zone = await SpaceZone.create({ storeId: store._id, name: 'Zone' });
    const space = await PromotionSpace.create({ storeId: store._id, zoneId: zone._id, name: 'Space Alpha', surfaceArea: 6, agentCapacity: 2, allowedActivities: ['ANIMATION'] });
    const offer = await SpaceOffer.create({ storeId: store._id, spaceId: space._id, title: 'Offer Alpha', pricePerDay: 120, minDurationDays: 1 });
    return { owner, company, other, store, space, offer, c: await loginAs(owner.email) };
}
describe('Phase 2 lists notifications and photos',()=>{
 it('paginates beyond 100 with stable sorting and preserves scoped search',async()=>{
  const f=await fixture();const base={storeId:f.store._id,spaceId:f.space._id,companyId:f.company._id,startsAt:new Date('2030-12-01'),endsAt:new Date('2030-12-05'),proposedDailyRate:120,totalPrice:600,activityType:'ANIMATION' as const,negotiation:[]};
  const rows=await Booking.insertMany(Array.from({length:123},(_,i)=>({...base,endsAt:new Date(Date.UTC(2030,11,5+i)),status:i===122?'CANCELLED':'PENDING'})));
  await Booking.create({...base,companyId:f.other._id,status:'PENDING'});
  const brand=await loginAs(f.company.email);
  const first=await brand.call(bookings,'GET','/api/bookings?page=1&pageSize=50');const last=await brand.call(bookings,'GET','/api/bookings?page=3&pageSize=50');expect(first.body.total).toBe(123);expect(last.body.items).toHaveLength(23);expect(new Set([...first.body.items,...last.body.items].map(b=>b.id)).size).toBe(73);
  expect((await brand.call(bookings,'GET','/api/bookings')).body).toHaveLength(123);
  const search=await brand.call(bookings,'GET',`/api/bookings?page=1&search=${rows[122].id.slice(-6)}&status=CANCELLED&space=${f.space.id}&company=${f.company.id}&from=2030-12-02&to=2030-12-03`);expect(search.body.items).toHaveLength(1);
  expect((await brand.call(bookings,'GET',`/api/bookings?page=1&company=${f.other.id}`)).body.total).toBe(0);
  expect((await brand.call(bookings,'GET','/api/bookings?page=0')).status).toBe(400);expect((await brand.call(bookings,'GET','/api/bookings?page=1&from=2031-01-01&to=2030-01-01')).status).toBe(400);
 });
 it('applies marketplace city and area before pagination and escapes search',async()=>{
  const f=await fixture();await SpaceOffer.insertMany(Array.from({length:122},(_,i)=>({spaceId:f.space._id,storeId:f.store._id,title:i===121?'Unique [offer]':'Other',pricePerDay:i+1,isPublished:true,minDurationDays:1})));
  const page=await f.c.call(offers,'GET','/api/marketplace/offers?page=3&pageSize=50&city=Tunis&minSurface=5&maxSurface=7');expect(page.body.total).toBe(123);expect(page.body.items).toHaveLength(23);
  const filtered=await f.c.call(offers,'GET','/api/marketplace/offers?page=1&search=%5Boffer%5D&minPricePerDay=100&maxPricePerDay=130');expect(filtered.body.items).toHaveLength(1);
  expect((await f.c.call(offers,'GET','/api/marketplace/offers?page=1&city=Missing')).body.total).toBe(0);
  const regional=await Store.create({...f.store.toObject(),_id:new mongoose.Types.ObjectId(),ownerId:f.other._id,address:{...f.store.address,city:'Sfax'}});
  const zone=await SpaceZone.create({storeId:regional._id,name:'Regional'});const regionalSpace=await PromotionSpace.create({storeId:regional._id,zoneId:zone._id,name:'Large space',surfaceArea:30,agentCapacity:2,allowedActivities:['ANIMATION']});
  await SpaceOffer.create({storeId:regional._id,spaceId:regionalSpace._id,title:'Regional offer beyond first 100',pricePerDay:500,minDurationDays:1});
  const regionalResults=await f.c.call(offers,'GET','/api/marketplace/offers?page=1&city=Sfax&minSurface=25&maxPricePerDay=600');expect(regionalResults.body.total).toBe(1);expect(regionalResults.body.items[0].title).toBe('Regional offer beyond first 100');
 });
 it('persists one notification per booking event for the right recipient with private read state',async()=>{
  const f=await fixture(),brand=await loginAs(f.company.email);
  const created=await brand.call(requestBooking,'POST','/api/bookings',{body:{spaceId:f.space.id,offerId:f.offer.id,startsAt:'2031-01-01',endsAt:'2031-01-03',proposedDailyRate:120,activityType:'ANIMATION'}});expect(created.status).toBe(201);const id=created.body.id;
  const inbox=await f.c.call(notifications,'GET','/api/notifications/bookings');expect(inbox.body).toHaveLength(1);expect((await f.c.call(notifications,'GET','/api/notifications/bookings')).body).toHaveLength(1);expect((await brand.call(notifications,'GET','/api/notifications/bookings')).body).toHaveLength(0);
  const key=inbox.body[0].eventId;
  expect((await brand.call(markRead,'PATCH','/api/notifications/bookings',{body:{eventId:key}})).status).toBe(404);
  expect((await f.c.call(markRead,'PATCH','/api/notifications/bookings',{body:{eventId:key}})).status).toBe(200);expect((await f.c.call(notifications,'GET','/api/notifications/bookings')).body[0].readAt).toBeTruthy();
  expect((await f.c.call(respond,'PATCH',`/api/bookings/${id}/respond`,{params:{id},body:{action:'COUNTER',counterDailyRate:125,message:'Counter'}})).status).toBe(200);
  expect((await brand.call(notifications,'GET','/api/notifications/bookings')).body[0].kind).toBe('COUNTER');
  expect((await brand.call(counter,'PATCH',`/api/bookings/${id}/counter`,{params:{id},body:{action:'ACCEPT',message:'Accepted'}})).status).toBe(200);
  expect((await f.c.call(notifications,'GET','/api/notifications/bookings')).body).toHaveLength(2);
  expect((await brand.call(counter,'PATCH',`/api/bookings/${id}/counter`,{params:{id},body:{action:'ACCEPT',message:'Retry'}})).status).toBe(400);
  expect((await f.c.call(notifications,'GET','/api/notifications/bookings')).body).toHaveLength(2);
  expect((await brand.call(counter,'PATCH',`/api/bookings/${id}/counter`,{params:{id},body:{action:'CANCEL',message:'Cancel',cancellationReason:'Campaign cancelled'}})).status).toBe(200);
  expect((await f.c.call(notifications,'GET','/api/notifications/bookings')).body[0].kind).toBe('CANCEL');
  const again=await brand.call(requestBooking,'POST','/api/bookings',{body:{spaceId:f.space.id,offerId:f.offer.id,startsAt:'2031-02-01',endsAt:'2031-02-03',proposedDailyRate:120,activityType:'ANIMATION'}});const refusedId=again.body.id;
  expect((await f.c.call(respond,'PATCH',`/api/bookings/${refusedId}/respond`,{params:{id:refusedId},body:{action:'REFUSE',message:'Not suitable'}})).status).toBe(200);
  expect((await brand.call(notifications,'GET','/api/notifications/bookings')).body.some((n:{kind:string})=>n.kind==='REFUSE')).toBe(true);
 });
 it('guards notification and photo handlers against forbidden and applicant roles',async()=>{
  const f=await fixture();for(const role of [Role.ADMIN,Role.PROJECT_MANAGER]){const u=await makeUser(role);const c=await loginAs(u.email);expect((await c.call(notifications,'GET','/api/notifications/bookings')).status).toBe(403);expect((await c.call(markRead,'PATCH','/api/notifications/bookings',{body:{eventId:`${f.space.id}:1`}})).status).toBe(403);expect((await c.call(remove,'DELETE',`/api/spaces/${f.space.id}/photos`,{params:{id:f.space.id},body:{url:'anything'}})).status).toBe(403);expect((await c.call(photoFile,'GET',`/api/spaces/${f.space.id}/photos/00000000-0000-0000-0000-000000000000.png`,{params:{id:f.space.id,name:'00000000-0000-0000-0000-000000000000.png'}})).status).toBe(403);expect((await c.call(upload,'PUT',`/api/spaces/${f.space.id}/photos`,{params:{id:f.space.id}})).status).toBe(403);}
 });
 it('validates uploads, persists owner photos and rejects cross-owner writes',async()=>{
  const f=await fixture();const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=','base64');
  async function send(c:Client,bytes:Buffer,mime='image/png'){return upload(new NextRequest(`http://localhost:3000/api/spaces/${f.space.id}/photos`,{method:'PUT',headers:{authorization:`Bearer ${c.token}`,'content-type':mime},body:new Uint8Array(bytes)}),{params:Promise.resolve({id:f.space.id})});}
  expect((await send(await loginAs(f.other.email),png)).status).toBe(404);expect((await send(await loginAs(f.company.email),png)).status).toBe(403);expect((await send(f.c,Buffer.from('not an image'))).status).toBe(400);expect((await send(f.c,Buffer.alloc(2_000_001))).status).toBe(413);
  const response=await send(f.c,png);expect(response.status).toBe(200);const saved=await response.json();expect(saved.photos).toHaveLength(1);expect((await PromotionSpace.findById(f.space._id))?.photos).toHaveLength(1);
  const name=saved.photos[0].split('/').at(-1);expect((await f.c.call(photoFile,'GET',saved.photos[0],{params:{id:f.space.id,name}})).status).toBe(200);
  expect((await (await loginAs(f.other.email)).call(remove,'DELETE',`/api/spaces/${f.space.id}/photos`,{params:{id:f.space.id},body:{url:saved.photos[0]}})).status).toBe(404);
  expect((await f.c.call(remove,'DELETE',`/api/spaces/${f.space.id}/photos`,{params:{id:f.space.id},body:{url:saved.photos[0]}})).body.photos).toHaveLength(0);
 });
});
