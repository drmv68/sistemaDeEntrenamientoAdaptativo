MODULO: ui/tokens/theme.ts — F2
export const theme = { bg:'#09090B', card:'#121216', cardHi:'#18181D', border:'rgba(255,255,255,0.07)',
  text:'#F4F4F5', muted:'#A1A1AA', faint:'#52525B',
  state:{ fire:'#F59E0B', solid:'#10B981', tired:'#8B5CF6', rest:'#27272A' },
  radius:{sm:10, md:16, lg:24, pill:999}, dur:{fast:150, base:220, slow:320}, blur:'12px' }
Exportar tambien como variables CSS (--bg, --card, ...) que usa globals.css y Tailwind (@theme).
Heat del BodyMap: interpolar opacidad 0.15→1 del color solid; 'high' usa fire.
