import {z} from 'zod';
import {route} from '@/lib/http/route';
import {Role} from '@/lib/auth/roles';
import {localPhoto} from '@/lib/spaces/photos';
export const GET=route({access:[Role.HYPERMARKET,Role.COMPANY],summary:'Read a commercial space photo in local development storage',params:z.strictObject({id:z.string().regex(/^[a-f0-9]{24}$/i),name:z.string().regex(/^[a-f0-9-]{36}\.(png|jpg|webp)$/)}),response:z.any()},async({user,params})=>localPhoto(user,params.id,params.name));
