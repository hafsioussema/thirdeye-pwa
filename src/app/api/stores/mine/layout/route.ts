import { Role } from '@/lib/auth/roles';
import { route } from '@/lib/http/route';
import { layoutResponse, saveLayoutBody, publishLayoutBody } from '@/lib/layouts/schema';
import { readLayout, saveLayout, publishLayout } from '@/lib/layouts/service';
export const GET = route({ access: [Role.HYPERMARKET], summary: 'Read own draft and published digital twin', response: layoutResponse }, ({ user }) => readLayout(user));
export const PUT = route({ access: [Role.HYPERMARKET], summary: 'Save own digital twin draft with revision check', limit: { name: 'layout-save', max: 30, windowSec: 60 }, body: saveLayoutBody, response: layoutResponse }, ({ user, body }) => saveLayout(user, body.revision, body.layout));
export const POST = route({ access: [Role.HYPERMARKET], summary: 'Publish own validated digital twin', limit: { name: 'layout-publish', max: 10, windowSec: 60 }, body: publishLayoutBody, response: layoutResponse }, ({ user, body }) => publishLayout(user, body.revision));
