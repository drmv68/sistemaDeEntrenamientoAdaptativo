import { watchRoute } from '@/lib/watchAuth';
import { nextCard } from '@/services/watchV2';
export const GET = watchRoute((device) => nextCard(device.user_id));
