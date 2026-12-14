MODULO: ui/disclosure/ — F2. Motor de las 3 capas.
SmartDisclosure.tsx: props {trigger:ReactNode (capa 0 o su titulo), simple:()=>ReactNode, tech?:()=>ReactNode,
  title:string}. Contenido como FUNCIONES (render perezoso). useDevice: canHover → Popover (abre tras 120 ms
  de hover, cierra 150 ms tras salir; tambien abre con focus/Enter); si no → BottomSheet al tap.
  Dentro de capa 1, si hay tech → HelpDot que expande TechAccordion. Cerrado = no se monta nada.
  Solo 1 disclosure abierto a la vez (contexto simple o evento global).
Popover.tsx: posicion absoluta bajo/encima del trigger segun espacio, max-w 280px, fondo cardHi + blur,
  fade+scale desde .96. Cierra con Escape/click fuera.
BottomSheet.tsx: portal a body, backdrop oscuro, panel desde abajo (translateY), arrastrar hacia abajo
  >80px cierra, bloquea scroll del body mientras esta abierto, safe-area. Max alto 70vh.
TechAccordion.tsx: expande con grid-template-rows 0fr→1fr; texto pequeño, monoespaciado para numeros.
