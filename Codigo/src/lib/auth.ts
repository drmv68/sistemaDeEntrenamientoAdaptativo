import 'server-only';
import bcrypt from 'bcryptjs';
import { SignJWT, jwtVerify } from 'jose';
import { cookies } from 'next/headers';
import type { NextResponse } from 'next/server';
import { COOKIE_NAME, JWT_DAYS } from '@/config/constants';
import type { Sex } from '@/types/contracts';

export interface SessionPayload {
  sub: string;
  name: string;
  sex: Sex;
}

function getSecret(): Uint8Array {
  const s = process.env.JWT_SECRET;
  if (!s || s.length < 16) {
    throw new Error('Falta JWT_SECRET (mínimo 16 caracteres)');
  }
  return new TextEncoder().encode(s);
}

export async function hashPassword(plain: string): Promise<string> {
  return bcrypt.hash(plain, 10);
}

const BCRYPT_PREFIX = /^\$2[aby]\$\d{2}\$/;

export async function verifyPassword(
  plain: string,
  storedHash: string,
): Promise<{ ok: boolean; upgrade: boolean }> {
  if (storedHash.startsWith('plain:')) {
    return { ok: plain === storedHash.slice(6), upgrade: true };
  }
  if (!BCRYPT_PREFIX.test(storedHash)) {
    return { ok: plain === storedHash, upgrade: true };
  }
  const ok = await bcrypt.compare(plain, storedHash);
  return { ok, upgrade: false };
}

export async function signSession(payload: SessionPayload): Promise<string> {
  return new SignJWT({ name: payload.name, sex: payload.sex })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(payload.sub)
    .setIssuedAt()
    .setExpirationTime(`${JWT_DAYS}d`)
    .sign(getSecret());
}

export async function verifyToken(token: string): Promise<SessionPayload | null> {
  try {
    const { payload } = await jwtVerify(token, getSecret());
    if (!payload.sub || typeof payload.name !== 'string') return null;
    const sex: Sex = payload.sex === 'F' ? 'F' : 'M';
    return { sub: payload.sub, name: payload.name, sex };
  } catch {
    return null;
  }
}

export async function readSession(): Promise<SessionPayload | null> {
  const store = await cookies();
  const token = store.get(COOKIE_NAME)?.value;
  if (!token) return null;
  return verifyToken(token);
}

export function setSessionCookie(res: NextResponse, token: string): void {
  res.cookies.set(COOKIE_NAME, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: JWT_DAYS * 86_400,
  });
}

export function clearSessionCookie(res: NextResponse): void {
  res.cookies.set(COOKIE_NAME, '', {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: 0,
  });
}
