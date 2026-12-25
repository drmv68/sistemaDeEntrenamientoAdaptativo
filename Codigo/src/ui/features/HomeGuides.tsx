'use client';
import { useState } from 'react';
import { useAccount } from '@/ui/Account';
import { readPref, writePref } from '@/lib/clientPrefs';
import { poses } from '@/lib/poseLibrary';
import Demo from './ExerciseDemo';
import { PoseGuide } from './PoseGuide';
import type { Illustration } from '@/lib/poseLibrary';

function PracticeGuide({pose,children,done}:{pose:Illustration;children:React.ReactNode;done:boolean}) {
  const [open,setOpen]=useState(false);
  return <details name="practice" onToggle={e=>setOpen(e.currentTarget.open)} className="rounded-xl bg-[var(--surface)] px-3">
    <summary className="py-3 cursor-pointer">{done?'✓ ':''}{pose.name}</summary>
    {pose.alias && <p className="text-xs text-[var(--muted)]">{pose.alias}</p>}
    {open ? <Demo name={pose.name} query={pose.query} tip={pose.cue}/> : <PoseGuide guide={pose}/>}
    {children}
  </details>;
}

const groups = ['Yoga','Pilates','Peso corporal'];
export default function HomePractice({date}:{date:string}) {
  const {id}=useAccount();
  const key='gym.home:'+id;
  const [group,choose]=useState(()=>groups.find(g=>g===readPref(key+':group')) ?? groups[0]!);
  const [done,mark]=useState<string[]>(()=>{
    const saved=readPref<{date:string;done:string[]}>(key);
    return saved?.date===date && Array.isArray(saved.done) ? saved.done : [];
  });
  const items=poses.filter(p=>p.group===group);
  const count=items.filter(p=>done.includes(p.query)).length;
  return <section className="space-y-3 py-3 text-sm">
    <p className="text-xs text-[var(--muted)]">Práctica libre sin equipos. Tus marcas de hoy se guardan en este dispositivo y no cambian tu plan ni tus pesos.</p>
    <div className="flex flex-wrap gap-2">
      {groups.map(g=><button type="button" key={g} aria-pressed={group===g}
        className="min-h-11 rounded-xl border border-[var(--border)] px-3 text-xs aria-pressed:text-[var(--accent)] aria-pressed:border-[var(--accent)]"
        onClick={()=>{choose(g);writePref(key+':group',g);}}>{g}</button>)}
    </div>
    <p aria-live="polite" className="text-xs">{count} de {items.length} movimientos practicados</p>
    {items.map(p=><PracticeGuide key={p.query} pose={p} done={done.includes(p.query)}>
      <button className="min-h-11 text-[var(--accent)]" type="button" onClick={()=>{
        const next=done.includes(p.query)?done.filter(q=>q!==p.query):[...done,p.query];
        mark(next);
        writePref(key,{date,done:next});
      }}>{done.includes(p.query)?'Deshacer marca':'✓ Ya lo practiqué'}</button>
    </PracticeGuide>)}
  </section>;
}
