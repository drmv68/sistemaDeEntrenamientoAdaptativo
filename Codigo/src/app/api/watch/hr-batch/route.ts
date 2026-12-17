import { watchRoute, watchBody } from '@/lib/watchAuth';
import { savePulse } from '@/services/watchRecovery';
export const POST = watchRoute(async (device, req) =>
  savePulse(device.user_id, await watchBody(req, 256000)),
);
