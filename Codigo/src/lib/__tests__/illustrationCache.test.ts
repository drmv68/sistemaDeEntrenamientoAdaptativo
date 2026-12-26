import {runInNewContext} from 'node:vm';
import {readFileSync} from 'node:fs';
import {expect,it,vi} from 'vitest';

it('guarda solo láminas públicas al abrir, reutiliza sin red y reemplaza versiones',async()=>{
 const store=new Map<string,Response>();
 const cache={
   match:({url}:Request)=>store.get(url)?.clone(),
   put:({url}:Request,r:Response)=>store.set(url,r),
   keys:({url}:Request)=>[...store.keys()].filter(k=>k.split('?')[0]===url.split('?')[0]).map(url=>({url})),
   delete:({url}:Request)=>store.delete(url),
 };
 const fetch=vi.fn(async()=>new Response('svg',{headers:{'Content-Type':'image/svg+xml'}}));
 let listener!:(e:unknown)=>void;
 const origin='https://gym.test';
 runInNewContext(readFileSync('public/sw.js','utf8'),{URL,fetch,caches:{open:async()=>cache},self:{
   location:new URL(origin+'/sw.js'),addEventListener:(type:string,fn:typeof listener)=>{if(type==='fetch')listener=fn;}
 }});
 function open(path:string,v='1234567890abcdef'){
   let result:Promise<Response>|undefined;
   listener({request:{url:origin+path+'?v='+v,method:'GET',destination:'image'},respondWith:(p:Promise<Response>)=>{result=p;}});
   return result;
 }
 expect(open('/api/proxy/media')).toBeUndefined();
 expect(open('/guias/test.svg','sin-version')).toBeUndefined();
 for(const path of ['/guias/glute-bridge.svg','/ejercicios/Leg_Press.svg']){
   await open(path);await open(path);
 }
 expect(fetch).toHaveBeenCalledTimes(2);
 await open('/guias/glute-bridge.svg','abcdef1234567890');
 expect(fetch).toHaveBeenCalledTimes(3);
 expect(store.size).toBe(2);
});
