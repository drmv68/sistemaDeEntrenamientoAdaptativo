'use client';
import { useAccount } from '@/ui/Account';
import type {Illustration,Pose} from '@/lib/poseLibrary';

export function Frame({points,guide,female}:{points:Pose;guide:Illustration;female:boolean}) {
  const [head, shoulder, elbow, hand, hip, knee, ankle, toe, knee2, ankle2, toe2, elbow2, hand2]=points;
  const accent=female?'#f0ad95':'#80ddc6';
  const path=(...coords:number[][])=>coords.map(p=>p.join(',')).join(' ');
  return <svg viewBox="0 0 190 125" aria-hidden="true" fill="none" strokeLinecap="round" strokeLinejoin="round">
    <path stroke="#445469" strokeWidth="2" d="M12 115H178"/>
    {guide.seat && <path d={'M65 113V'+(guide.query==='chair squat'?85:hip[1]+7)+'h39V113'} stroke="#556778" strokeWidth="4"/>}
    {knee2 && ankle2 && toe2 && <polyline points={path(hip,knee2,ankle2,toe2)} stroke="#667688" strokeWidth="9"/>}
    {elbow2 && hand2 && <polyline points={path(shoulder,elbow2,hand2)} stroke="#667688" strokeWidth="7"/>}
    <polyline points={path(head,shoulder)} stroke="#d0a486" strokeWidth="7"/>
    <circle cx={head[0]} cy={head[1]} r="8" fill="#f6caaa"/>
    <ellipse cx={head[0]} cy={head[1]-4} rx="8.4" ry="5.2" fill="#79584b"/>
    {female && <circle cx={head[0]+7} cy={head[1]-6} r="4" fill="#79584b"/>}
    <polyline points={path(hip,knee,ankle)} stroke="#9daec7" strokeWidth="10"/>
    <polyline points={path(ankle,toe)} stroke="#e8eef2" strokeWidth="6"/>
    <polyline points={path(shoulder,hip)} stroke={accent} strokeWidth={female?14:16}/>
    <polyline points={path(shoulder,elbow,hand)} stroke="#f6caaa" strokeWidth="7"/>
    {guide.weights && <circle cx={hand[0]} cy={hand[1]} r="6" fill="#52667e" stroke="#c3d5e4"/>}
  </svg>;
}

export function PoseGuide({guide}:{guide:Illustration}) {
  const {sex}=useAccount();
  return <figure className="space-y-2">
    <div className="grid grid-cols-2 divide-x divide-white/10 rounded-2xl bg-[#101b29] py-3 text-center text-xs text-white">
      {[guide.start,guide.end].map((points,i)=><div key={i}>
        <Frame points={points} female={sex==='F'} guide={guide}/>
        {i?'02 · Movimiento':'01 · Inicio'}
      </div>)}
    </div>
    <figcaption className="text-sm leading-relaxed">{guide.cue}</figcaption>
  </figure>;
}
