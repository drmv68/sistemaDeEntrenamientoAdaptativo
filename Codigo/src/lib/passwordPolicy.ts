// Solo para altas. El acceso de cuentas anteriores sigue verificando el hash original.
export const MIN_PASSWORD_CHARS = 6;
const MAX_BCRYPT_BYTES = 72;

export function newPasswordError(value: string): string | null {
  if (Array.from(value).length < MIN_PASSWORD_CHARS || !value.trim()) {
    return `Usa al menos ${MIN_PASSWORD_CHARS} caracteres. Evita las claves de solo espacios.`;
  }
  if (new TextEncoder().encode(value).length > MAX_BCRYPT_BYTES) {
    return 'La contraseña supera 72 bytes. Acórtala un poco o usa menos emojis.';
  }
  return null;
}
