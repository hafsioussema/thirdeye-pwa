import {z} from 'zod';
import {route} from '@/lib/http/route';
import {Role} from '@/lib/auth/roles';
import {idParams,spaceResponse} from '@/lib/spaces/schemas';
import {uploadPhoto,removePhoto} from '@/lib/spaces/photos';
export const PUT=route({access:[Role.HYPERMARKET],summary:'Upload an owned commercial space photo',params:idParams,response:spaceResponse},async({user,params,req})=>uploadPhoto(user,params.id,req));
export const DELETE=route({access:[Role.HYPERMARKET],summary:'Remove an owned commercial space photo',params:idParams,body:z.strictObject({url:z.string().max(1000)}),response:spaceResponse},async({user,params,body})=>removePhoto(user,params.id,body.url));
