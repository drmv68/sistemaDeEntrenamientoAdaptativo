'use client';
import {useState} from 'react';
import dynamic from 'next/dynamic';
import {todayBogota} from '@/lib/calendar';

const HomePractice=dynamic(()=>import('./HomeGuides'));
export function HomeEntry({message}:{message?:string}) {
  const [open,setOpen]=useState(false);
  const date=todayBogota();
  return <aside className="rounded-2xl border border-[var(--border)] bg-[var(--card)] px-4">
    {message && <div className="pt-4 text-sm leading-relaxed">
      <p className="mb-1 font-semibold text-[var(--accent)]">Para ti, papi</p>
      <p>{message}</p>
    </div>}
    <button type="button" className="flex w-full min-h-12 items-center justify-between text-sm font-semibold" aria-expanded={open} onClick={()=>setOpen(v=>!v)}>
      Practicar en casa <span aria-hidden="true">{open?'−':'＋'}</span>
    </button>
    {open && <HomePractice key={date} date={date}/>}
  </aside>;
}
