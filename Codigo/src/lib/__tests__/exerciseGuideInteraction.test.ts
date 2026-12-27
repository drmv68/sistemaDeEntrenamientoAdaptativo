// @vitest-environment happy-dom
import { act, createElement as h, StrictMode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { SessionItemDTO } from '@/types/contracts';
import { ExerciseCard } from '@/ui/features/ExerciseCard';
import { ExerciseDeck } from '@/ui/features/ExerciseDeck';

let root: Root;
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  localStorage.setItem('gym.deck:', 'list');
  root = createRoot(document.body.appendChild(document.createElement('main')));
});
afterEach(() => {
  act(() => root.unmount());
  document.body.replaceChildren();
  localStorage.clear();
  vi.unstubAllGlobals();
});

function card(id: string, home = false): SessionItemDTO {
  return {
    ex_id:id, original_ex_id:id, name:id, chip:home ? 'gluteo' : 'delt_ant',
    home:home ? {unit:'reps',mode:'fuerza'} : undefined,
    plan:{order:1,ex_id:id,sets:3,rep_min:8,rep_max:12,rir:2,tempo:null,technique:'normal',rest_s:90},
    prediction:{kg:home ? 0 : 25,reps:10,sets:3,rir:2,action:'hold',reason_simple:'Mantén el ritmo.'},
    step_kg:2.5, done:[], substitutes:[], layer1:{tip:'Guía', media_query:home ? 'glute bridge' :
      id === 'press_militar_maq' ? 'machine shoulder press' : 'dumbbell shoulder press'}, layer2:{tech:'',science:'',e1rm:home ? null : 35},
    reference:{date:'2026-12-22',low:9,kg:home ? undefined : 25},
  };
}
const gym = card('press_militar_maq');
const home = card('vit_puente',true);
const renderCard = (item:SessionItemDTO) => h(ExerciseCard,{item,key:item.ex_id,onSwap:vi.fn(),onSet:vi.fn()});
function render(items: SessionItemDTO[]) {
  act(() => root.render(h(StrictMode,null,h(ExerciseDeck,{items,renderCard}))));
}
const buttons = (text: string) => [...document.querySelectorAll('button')].filter(b=>b.textContent?.includes(text));
const triggers = () => buttons('¿Cómo lo hago?');
async function click(button: HTMLButtonElement) {
  await act(async () => { button.click(); });
  await act(async () => { await vi.dynamicImportSettled(); });
}
function counts(open: number, total = 1) {
  expect(triggers()).toHaveLength(total);
  expect(triggers().filter(b => b.getAttribute('aria-expanded') === 'true')).toHaveLength(open);
  expect(document.querySelectorAll('h4')).toHaveLength(open);
  expect(document.querySelectorAll('figure')).toHaveLength(open);
}

it.each([gym, home])('una sola guía al tocar repetidamente y actualizar $ex_id', async (item) => {
  render([item]);
  counts(0);
  for (let i=0;i<3;i++) {
    await click(triggers()[0]!);
    render([{...item}]);
    counts(1);
    await click(triggers()[0]!);
    counts(0);
  }
});

it('el cierre inferior devuelve el foco y la ampliación se cierra por separado', async () => {
  render([gym,home]);
  await click(triggers()[1]!);
  await click(document.querySelector<HTMLButtonElement>('[aria-label^="Ampliar"]')!);
  expect(document.querySelectorAll('[role="dialog"]')).toHaveLength(1);
  await click(document.querySelector<HTMLButtonElement>('[aria-label="Cerrar"]')!);
  counts(1,2);
  await click(buttons('Cerrar guía')[0]!);
  counts(0,2);
  expect(document.activeElement).toBe(triggers()[1]);
  expect(document.body.style.overflow).not.toBe('hidden');
});

it('una sustitución actualiza la guía abierta sin conservar la imagen anterior', async () => {
  render([gym]);
  await click(triggers()[0]!);
  render([{...card('press_militar_mancuerna'),original_ex_id:gym.ex_id}]);
  counts(1);
  expect(document.querySelector('[aria-label^="Ampliar"]')?.getAttribute('aria-label')).toContain('mancuerna');
  await click(triggers()[0]!);
  counts(0);
});

it('diez pulsaciones rápidas cierran la guía sin copiarla y Escape solo cierra la activa', async () => {
  render([gym,home]);
  const button = triggers()[0]!;
  await act(async () => { for (let i=0;i<10;i++) button.click(); });
  counts(0,2);
  await click(button);
  await click(triggers()[1]!);
  counts(2,2);
  act(() => { button.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true})); });
  counts(1,2);
  expect(triggers()[1]?.getAttribute('aria-expanded')).toBe('true');
});

it.each(['auto','stack'])('recoger una ficha en %s cierra la guía sin borrar el peso elegido', async mode => {
  localStorage.setItem('gym.deck:',mode);
  render([gym]);
  const expand = () => document.querySelector<HTMLButtonElement>('[data-exercise] > button')!;
  await click(expand());
  const plus = document.querySelector<HTMLButtonElement>('[aria-label="Sumar Peso"]')!;
  act(() => {
    plus.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true}));
    plus.dispatchEvent(new PointerEvent('pointerup',{bubbles:true}));
  });
  await click(triggers()[0]!);
  counts(1);
  await click(buttons('Recoger ficha')[0]!);
  await click(expand());
  counts(0);
  expect(plus.parentElement?.textContent).toContain('27.5');
  expect(plus.isConnected).toBe(true);
});

it.each([gym, home])('diez toques en una serie de $ex_id generan un solo registro', async item => {
  const onSet = vi.fn();
  act(() => root.render(h(ExerciseCard, {item, onSwap:vi.fn(), onSet})));
  const button = buttons('Serie 1 de 3')[0]!;
  await act(async () => { for (let i=0; i<10; i++) button.click(); });
  expect(onSet).toHaveBeenCalledTimes(1);
});
