import { watchRoute } from '@/lib/watchAuth';
import { nextCard } from '@/services/watchV2';

export const GET = watchRoute(async (device) => {
  const card = await nextCard(device.user_id);
  if (!card.finished) return card;
  return { ...card, message: card.sessionId ? 'Entrenamiento completado' : 'Hoy es día de descanso' };
});
