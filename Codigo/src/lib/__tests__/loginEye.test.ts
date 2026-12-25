import { expect, it } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import LoginPage from '@/app/login/page';

it('el acceso inicial oculta la contraseña y ofrece un botón independiente del envío', () => {
  const html = renderToStaticMarkup(createElement(LoginPage));
  const field = html.match(/<input [^>]*id="user-pass"[^>]*>/)?.[0];
  const toggle = html.match(/<button [^>]*aria-controls="user-pass"[^>]*>/)?.[0];
  expect(field).toContain('type="password"');
  expect(field).toContain('autoComplete="current-password"');
  expect(toggle).toContain('type="button"');
  expect(toggle).toContain('aria-label="Mostrar contraseña"');
});
