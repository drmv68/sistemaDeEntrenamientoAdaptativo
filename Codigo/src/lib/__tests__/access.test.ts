import { expect, it, vi } from 'vitest';
import { canPublish } from '@/lib/access';
import bcrypt from 'bcryptjs';
vi.mock('server-only', () => ({}));
import { verifyPassword } from '@/lib/auth';

it('solo los IDs completos autorizados pueden publicar', () => {
  expect(canPublish('12', '123, 17')).toBe(false);
  expect(canPublish('17', '123, 17')).toBe(true);
  expect(canPublish('17', '')).toBe(false);
});
it('el login manual exige bcrypt', async () => {
  expect(await verifyPassword('ejemplo', 'plain:ejemplo')).toBe(false);
  expect(await verifyPassword('ejemplo', await bcrypt.hash('ejemplo', 4))).toBe(true);
});
