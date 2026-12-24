import {afterEach,it,expect,vi} from 'vitest';
import {exerciseGif} from '@/services/externalService';
import {mergeState} from '@/services/userRepo';
import {BaselineEngine} from '@/engines/BaselineEngine';
import {demoFor} from '@/lib/exerciseDemo';
import {existsSync} from 'node:fs';
vi.mock('server-only',()=>({}));
afterEach(()=>vi.unstubAllGlobals());

const url='https://static.exercisedb.dev/test.gif';
function mockMedia(gifUrl:string,body='GIF89a…'){
  const request=vi.fn().mockResolvedValueOnce(Response.json({data:[{name:'cable fly',gifUrl}]}))
    .mockResolvedValueOnce(new Response(body,{headers:{'Content-Type':'image/gif'}}));
  vi.stubGlobal('fetch',request);
  return request;
}
it('acepta GIF del proveedor con el movimiento exacto',async()=>{
  mockMedia(url);
  expect((await exerciseGif('cable fly'))?.type).toBe('image/gif');
});
it('rechaza un origen inesperado antes de descargar',async()=>{
  const request=mockMedia('https://example.org/video.gif');
  expect(await exerciseGif('cable fly')).toBeNull();
  expect(request).toHaveBeenCalledTimes(1);
});
it.each(['<html>no disponible</html>','GIF89a'+'a'.repeat(3145728)])('rechaza contenido inválido o pesado %#',async(body)=>{
  mockMedia(url,body);
  expect(await exerciseGif('cable fly')).toBeNull();
});
it('conserva una ilustración si el buscador devuelve HTML',async()=>{
  vi.stubGlobal('fetch',vi.fn(async()=>new Response('<html>challenge</html>')));
  expect(await exerciseGif('cable fly')).toBeNull();
  expect(existsSync('public'+demoFor('cable fly')!.url)).toBe(true);
});
it('normaliza fechas imposibles y pendientes no finitas sin inventar muestras',()=>{
  const m=new BaselineEngine({sex:'M',weight_kg:80,level:'intermedio'}).fromTest(40,8,1,'2026-01-02');
  m.samples.push({date:'2026-02-31',e1rm:90},{date:'2026-01-04',e1rm:Infinity});
  const result=mergeState({e1rm_map:{press:{...m,slope:NaN}}});
  expect(result.e1rm_map.press?.samples).toHaveLength(1);
  expect(result.e1rm_map.press?.slope).toBe(0);
});
it('detecta una fecha de ciclo corrupta antes de escribir',()=>{
  expect(()=>mergeState({plan_start_date:'2026-13-45'})).toThrow(/fecha/);
});
it('una variante distinta no inicia la descarga de un GIF',async()=>{
  const request=mockMedia(url);
  expect(await exerciseGif('incline dumbbell press')).toBeNull();
  expect(request).toHaveBeenCalledTimes(1);
});
it('busca la coincidencia válida aunque no sea la primera y descarta dominios externos',async()=>{
  const fetcher=vi.fn().mockResolvedValueOnce(Response.json({data:[
    {name:'cable rear delt fly',gifUrl:url},
    {name:'cable fly',gifUrl:'https://example.org/fly.gif'},
    {name:'cable fly',gifUrl:url},
  ]})).mockResolvedValueOnce(new Response('GIF89a…',{headers:{'Content-Type':'image/gif'}}));
  vi.stubGlobal('fetch',fetcher);
  expect(await exerciseGif('cable fly')).toBeInstanceOf(Blob);
  expect(fetcher).toHaveBeenCalledTimes(2);
  expect(String(fetcher.mock.calls[1]?.[0])).toBe(url);
});
