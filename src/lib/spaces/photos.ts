import { mkdir,writeFile,rm,readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { Types } from 'mongoose';
import { env } from '@/lib/env';
import { scanMode } from '@/lib/stores/service';
import { HttpError } from '@/lib/http/errors';
import type { Principal } from '@/lib/auth/principal';
import { PromotionSpace,toPublicPromotionSpace } from '@/models/PromotionSpace';
import { Store } from '@/models/Store';
import { audit } from '@/lib/auth/audit';
export const MAX_PHOTO_BYTES=2_000_000;
export function photoType(bytes:Buffer){
 if(bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])))return {ext:'png',mime:'image/png'};
 if(bytes[0]===255&&bytes[1]===216&&bytes[2]===255)return {ext:'jpg',mime:'image/jpeg'};
 if(bytes.toString('ascii',0,4)==='RIFF'&&bytes.toString('ascii',8,12)==='WEBP')return {ext:'webp',mime:'image/webp'};
 throw new HttpError(400,'Utilisez une image PNG, JPEG ou WEBP.');
}
async function ownSpace(user:Principal,id:string){
 const store=await Store.findOne({ownerId:new Types.ObjectId(user.id)}).select('_id');
 const space=store?await PromotionSpace.findOne({$and:[{storeId:store._id},{_id:new Types.ObjectId(id)}]}):null;
 if(!space)throw new HttpError(404,'Espace introuvable');return space;
}
const folder=(id:string)=>join(process.cwd(),'.data','space-photos',id);
export async function uploadPhoto(user:Principal,id:string,req:Request){
 const space=await ownSpace(user,id);const mode=scanMode();if(!mode)throw new HttpError(503,'Le stockage des photos n’est pas configuré.');
 if(space.photos.length>=10)throw new HttpError(400,'Dix photos maximum par espace.');
 if(!req.body)throw new HttpError(400,'Image manquante');
 if(Number(req.headers.get('content-length'))>MAX_PHOTO_BYTES)throw new HttpError(413,'La photo dépasse 2 Mo.');
 const reader=req.body.getReader(),chunks:Uint8Array[]=[];let size=0;
 while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>MAX_PHOTO_BYTES){await reader.cancel();throw new HttpError(413,'La photo dépasse 2 Mo.');}chunks.push(value);}
 const bytes=Buffer.concat(chunks),type=photoType(bytes);
 if(req.headers.get('content-type')?.split(';')[0]!==type.mime)throw new HttpError(400,'Le type déclaré ne correspond pas à l’image.');
 const name=`${randomUUID()}.${type.ext}`,path=`spaces/${id}/photos/${name}`;
 let url:string;
 if(mode==='blob'){const {put}=await import('@vercel/blob');url=(await put(path,bytes,{access:'public',contentType:type.mime,token:env().blobToken,addRandomSuffix:false})).url;}
 else{await mkdir(folder(id),{recursive:true});await writeFile(join(folder(id),name),bytes,{flag:'wx'});url=`/api/spaces/${id}/photos/${name}`;}
 const saved=await PromotionSpace.findOneAndUpdate({_id:space._id,storeId:space.storeId,'photos.9':{$exists:false}},{$addToSet:{photos:url}},{returnDocument:'after'});
 if(!saved){await removeStoredPhoto(id,url);throw new HttpError(409,'La liste des photos a changé. Rechargez.');}
 audit('space.photo.uploaded',{actorId:user.id,spaceId:id});return toPublicPromotionSpace(saved);
}
async function removeStoredPhoto(id:string,url:string){
 const prefix=`/api/spaces/${id}/photos/`;
 if(url.startsWith(prefix)&&/^[a-f0-9-]+\.(png|jpg|webp)$/.test(url.slice(prefix.length)))await rm(join(folder(id),url.slice(prefix.length)),{force:true});
 else{let u:URL;try{u=new URL(url);}catch{return;}if(u.protocol==='https:'&&u.hostname.endsWith('.public.blob.vercel-storage.com')&&u.pathname.startsWith(`/spaces/${id}/photos/`)&&env().blobToken){const {del}=await import('@vercel/blob');await del(url,{token:env().blobToken});}}
}
export async function removePhoto(user:Principal,id:string,url:string){
 const space=await ownSpace(user,id);if(!space.photos.includes(url))throw new HttpError(404,'Photo introuvable');
 const saved=await PromotionSpace.findOneAndUpdate({_id:space._id,storeId:space.storeId},{$pull:{photos:url}},{returnDocument:'after'});
 // Metadata is authoritative. A storage cleanup failure cannot reattach the photo.
 await removeStoredPhoto(id,url).catch(()=>audit('space.photo.cleanup_failed',{actorId:user.id,spaceId:id}));
 audit('space.photo.removed',{actorId:user.id,spaceId:id});return toPublicPromotionSpace(saved!);
}
export async function localPhoto(user:Principal,id:string,name:string){
 if(scanMode()!=='local')throw new HttpError(404,'Photo introuvable');
 const space=await PromotionSpace.findOne({_id:new Types.ObjectId(id),photos:`/api/spaces/${id}/photos/${name}`});
 if(!space)throw new HttpError(404,'Photo introuvable');
 if(user.role==='HYPERMARKET'){if(!await Store.exists({_id:space.storeId,ownerId:new Types.ObjectId(user.id)}))throw new HttpError(404,'Photo introuvable');}
 else if(space.status!=='ACTIVE')throw new HttpError(404,'Photo introuvable');
 const bytes=await readFile(join(folder(id),name)).catch(()=>{throw new HttpError(404,'Photo introuvable');});
 return new Response(new Uint8Array(bytes),{headers:{'Content-Type':photoType(bytes).mime,'Cache-Control':'private, max-age=300','X-Content-Type-Options':'nosniff'}});
}
