'use client';
import {poses} from '@/lib/poseLibrary';
import {PoseGuide} from './PoseGuide';

export default function HomeGuides(){
  return <section className="mt-3 space-y-4">
    <p className="text-xs text-[var(--muted)]">Explora los movimientos sin cambiar tu rutina ni registrar series.</p>
    {['Yoga','Pilates','Peso corporal'].map(group=><div key={group}>
      <h3 className="text-xs font-bold tracking-wide text-[var(--accent)]">{group}</h3>
      {poses.filter(p=>p.group===group).map(p=><details key={p.query} name="home-guide" className="border-b border-[var(--border)] pb-1">
        <summary className="cursor-pointer py-3 text-sm">{p.name}</summary>
        <PoseGuide guide={p}/>
      </details>)}
    </div>)}
  </section>;
}
