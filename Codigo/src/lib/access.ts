export function canPublish(id: string, admins = process.env.GYM_ADMIN_IDS ?? '') {
  return Boolean(id) && admins.split(',').some((value) => value.trim() === id);
}
