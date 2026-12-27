import { it, expect, vi, afterEach } from 'vitest';
import { enqueue, pendingCount, flush } from '@/lib/offlineQueue';
import { setAccount } from '@/lib/apiClient';

afterEach(() => {
  vi.unstubAllGlobals();
  setAccount('');
});
it('conserva pendientes tras un fallo y los aísla por cuenta', async () => {
  const storage: Record<string, string> = {};
  vi.stubGlobal('window', {
    localStorage: Object.assign(storage, {
      setItem: (k: string, v: string) => {
        storage[k] = v;
      },
      getItem: (k: string) => storage[k],
      removeItem: (k: string) => {
        delete storage[k];
      },
    }),
  });
  const request = vi
    .fn()
    .mockResolvedValueOnce(Response.json({ ok: false, error: { message: 'Sin acceso' } }))
    .mockResolvedValueOnce(Response.json({ ok: true }));
  vi.stubGlobal('fetch', request);
  setAccount('A');
  enqueue({ id: 'a', url: '/api/session', body: { action: 'close' }, method: 'PATCH' });
  expect((await flush()).remaining).toBe(1);
  setAccount('B');
  expect(pendingCount()).toBe(0);
  setAccount('A');
  expect((await flush()).sent).toBe(1);
  expect(pendingCount()).toBe(0);
});

function trackedStorage() {
  const data: Record<string,string> = {};
  let visits=0;
  const storage = new Proxy(Object.assign(data, {
    getItem:(k:string)=>data[k] ?? null,
    setItem:(k:string,v:string)=>{data[k]=v;},
    removeItem:(k:string)=>{delete data[k];},
  }), {ownKeys(target) {
    const keys = Reflect.ownKeys(target);
    visits+=keys.filter(k=>String(k).startsWith('gym.queue:')).length;
    return keys;
  }});
  vi.stubGlobal('window',{localStorage:storage});
  setAccount('A');
  return ()=>visits;
}
function add(i:number,action='set',date='2026-12-27') {
  return enqueue({id:String(i),url:'/api/session',method:'PATCH',body:{ action,i,date,day_key:'am',run_id:'a' }});
}

it('sincroniza mil operaciones en orden sin recorrer el almacenamiento por cada elemento',async()=>{
  const visits=trackedStorage();
  const sent:number[]=[];
  vi.stubGlobal('fetch',async (_:string,init:RequestInit)=>{
    sent.push(JSON.parse(String(init.body)).i);
    return Response.json({ok:true});
  });
  for(let i=0;i<1000;i++) expect(add(i,i%10===9?'close':'set')).toBe(i+1);
  expect(await flush()).toMatchObject({sent:1000,remaining:0});
  expect(sent).toEqual(Array.from({length:1000},(_,i)=>i));
  expect(visits()).toBeLessThanOrEqual(3000);
  console.info('Claves pendientes inspeccionadas',visits());
});
it('incluye en el lote siguiente las series registradas durante el envío',async()=>{
  trackedStorage();
  add(1); add(2);
  const sent:number[]=[];
  vi.stubGlobal('fetch',async (_:string,init:RequestInit)=>{
    const n=JSON.parse(String(init.body)).i;
    sent.push(n);
    if(n===1) add(3);
    return Response.json({ok:true});
  });
  const [a,b]=await Promise.all([flush(),flush()]);
  expect(a).toEqual(b);
  expect(a).toMatchObject({sent:3,remaining:0});
  expect(sent).toEqual([1,2,3]);
});
it('un conflicto bloquea solo el cierre de su turno, incluso en el mismo lote',async()=>{
  trackedStorage();
  add(1); add(2,'close'); add(3,'close','2026-12-26');
  const request=vi.fn().mockResolvedValueOnce(Response.json({ok:false,error:{code:'invalid',message:'Revisar'}},{status:400}))
    .mockResolvedValueOnce(Response.json({ok:true}));
  vi.stubGlobal('fetch',request);
  expect(await flush()).toMatchObject({sent:1,reviewed:2,remaining:0});
  expect(JSON.parse(request.mock.calls[1]![1].body).i).toBe(3);
});
it('si cambia la cuenta durante el lote no consume los pendientes de ninguna de las dos',async()=>{
  trackedStorage();
  add(1); add(2);
  vi.stubGlobal('fetch',async()=>{setAccount('B');add(3);return Response.json({ok:true});});
  expect((await flush()).sent).toBe(0);
  expect(pendingCount()).toBe(1);
  setAccount('A');
  expect(pendingCount()).toBe(2);
});
