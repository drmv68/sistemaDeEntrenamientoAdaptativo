// Personalización visual de una cuenta concreta. No otorga permisos.
export function familyProfile(id:string, configured=process.env.GYM_RICARDO_ID) {
  return !!configured?.trim() && configured.trim()===id;
}
