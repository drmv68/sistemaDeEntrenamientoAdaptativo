import { watchRoute, watchBody } from '@/lib/watchAuth';
import { sync } from '@/services/watchV2';
export const POST = watchRoute(async (device, req) => sync(device, await watchBody(req, 4096)));
