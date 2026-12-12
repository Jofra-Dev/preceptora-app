// Desenhos "de caderno" da trilha, em SVG. Cada um cabe numa caixa de 64x64, so com tracos (sem preenchimento) para
// poder ser pintado com a cor que a tela pedir. O tremido do contorno vem do filtro #rough (RoughDefs).

import type { JSX } from 'preact'

export type DoodleName =
  | 'signpost' | 'book' | 'notepad' | 'mic' | 'bubbles' | 'headphones' | 'page' // dentro das estacoes
  | 'coffee' | 'laptop' | 'branch' | 'bug' | 'terminal' | 'plant' | 'chest' // paisagem

type Ink = { ink: string; accent: string }

const ART: Record<DoodleName, (c: Ink) => JSX.Element> = {
  signpost: ({ accent }) => (
    <>
      <path d="M32 6 V58 M24 58 H40" />
      <path d="M34 12 H14 L7 19 L14 26 H34 Z" />
      <path d="M30 32 H50 L57 39 L50 46 H30 Z" stroke={accent} />
    </>
  ),
  book: ({ accent }) => (
    <>
      <path d="M32 16 C24 10 14 10 7 14 V49 C14 45 24 45 32 51 M32 16 C40 10 50 10 57 14 V49 C50 45 40 45 32 51 M32 16 V51" />
      <path d="M14 22 H25 M14 29 H25 M14 36 H22 M39 22 H47 M39 29 H50" />
      <path d="M50 14 V27 L53 24 L56 27 V15" stroke={accent} />
    </>
  ),
  notepad: ({ accent }) => (
    <>
      <path d="M12 12 H40 V54 H12 Z M18 8 V16 M25 8 V16 M32 8 V16 M18 26 H34 M18 33 H34 M18 40 H27" />
      <path d="M38 46 L50 20 L57 24 L45 50 L37 52 Z M50 20 L57 24" stroke={accent} />
    </>
  ),
  mic: ({ accent }) => (
    <>
      <path d="M26 6 H38 A6 6 0 0 1 44 12 V28 A6 6 0 0 1 38 34 H26 A6 6 0 0 1 20 28 V12 A6 6 0 0 1 26 6 Z" />
      <path d="M13 26 C13 40 21 46 32 46 C43 46 51 40 51 26 M32 46 V57 M23 57 H41" />
      <path d="M7 12 L11 15 M5 22 H10 M57 12 L53 15 M59 22 H54" stroke={accent} />
    </>
  ),
  bubbles: ({ accent }) => (
    <>
      <path d="M10 10 H38 A4 4 0 0 1 42 14 V28 A4 4 0 0 1 38 32 H22 L14 40 V32 H10 A4 4 0 0 1 6 28 V14 A4 4 0 0 1 10 10 Z" />
      <path d="M17 21 H17.1 M24 21 H24.1 M31 21 H31.1" />
      <path d="M30 38 H54 A4 4 0 0 1 58 42 V52 A4 4 0 0 1 54 56 H46 L40 62 V56 H30 A4 4 0 0 1 26 52 V42 A4 4 0 0 1 30 38 Z" stroke={accent} />
    </>
  ),
  headphones: ({ accent }) => (
    <>
      <path d="M10 40 V32 C10 18 20 10 32 10 C44 10 54 18 54 32 V40" />
      <path d="M10 36 H17 V52 H12 A2 2 0 0 1 10 50 Z M54 36 H47 V52 H52 A2 2 0 0 0 54 50 Z" stroke={accent} />
    </>
  ),
  page: ({ accent }) => (
    <>
      <path d="M16 6 H38 L50 18 V58 H16 Z M38 6 V18 H50" />
      <path d="M23 30 H43 M23 38 H43 M23 46 H36" stroke={accent} />
    </>
  ),
  coffee: ({ accent }) => (
    <>
      <path d="M10 24 H42 V40 A12 12 0 0 1 30 52 H22 A12 12 0 0 1 10 40 Z M42 28 H48 A6 6 0 0 1 48 40 H42 M6 57 H46" />
      <path d="M20 18 C16 14 24 11 20 6 M31 18 C27 14 35 11 31 6" stroke={accent} />
    </>
  ),
  laptop: ({ accent }) => (
    <>
      <path d="M14 12 H50 V38 H14 Z M7 43 H57 L52 52 H12 Z" />
      <path d="M27 20 L21 25 L27 30 M37 20 L43 25 L37 30" stroke={accent} />
    </>
  ),
  branch: ({ accent }) => (
    <>
      <circle cx="20" cy="12" r="5" />
      <circle cx="20" cy="52" r="5" />
      <circle cx="46" cy="20" r="5" stroke={accent} />
      <path d="M20 17 V47 M46 25 C46 36 20 30 20 40" />
    </>
  ),
  bug: ({ accent }) => (
    <>
      <ellipse cx="32" cy="38" rx="12" ry="15" />
      <circle cx="32" cy="18" r="6" />
      <path d="M32 24 V53 M20 30 L10 26 M20 38 L8 40 M22 46 L12 54 M44 30 L54 26 M44 38 L56 40 M42 46 L52 54" />
      <path d="M28 13 L24 6 M36 13 L40 6" stroke={accent} />
    </>
  ),
  terminal: ({ accent }) => (
    <>
      <path d="M7 10 H57 V54 H7 Z M7 21 H57 M14 15.5 H14.1 M20 15.5 H20.1 M26 15.5 H26.1 M16 32 L24 38 L16 44" />
      <path d="M30 46 H44" stroke={accent} />
    </>
  ),
  plant: ({ accent }) => (
    <>
      <path d="M18 40 H46 L41 57 H23 Z M32 40 V20" />
      <path d="M32 32 C22 32 15 26 15 17 C25 17 32 23 32 32 M32 26 C42 26 49 20 49 11 C39 11 32 17 32 26" stroke={accent} />
    </>
  ),
  chest: ({ accent }) => (
    <>
      <path d="M8 38 H56 V60 H8 Z M8 38 C8 24 56 24 56 38 M20 31 V60 M44 31 V60 M29 45 H35 V52 H29 Z" />
      <path d="M50 29 V4 M50 4 L62 9 L50 14 Z" stroke={accent} />
    </>
  ),
}

/** Desenho dentro de um <svg>: `size` e o lado em pixels do quadrado de 64 unidades, (x, y) o canto de cima a esquerda. */
export function Doodle({ name, x = 0, y = 0, size = 64, ink = 'var(--text)', accent = 'var(--accent)', width = 3 }: {
  name: DoodleName; x?: number; y?: number; size?: number; ink?: string; accent?: string; width?: number
}): JSX.Element {
  return (
    <g transform={`translate(${x} ${y}) scale(${size / 64})`} fill="none" stroke={ink} stroke-width={width} stroke-linecap="round" stroke-linejoin="round">
      {ART[name]({ ink, accent })}
    </g>
  )
}

/** Filtro que "treme" o contorno, como traco a mao. Fica num <svg> escondido e e usado por qualquer desenho com filter="url(#rough)". */
export function RoughDefs(): JSX.Element {
  return (
    <svg width="0" height="0" style="position:absolute" aria-hidden="true" focusable="false">
      <defs>
        <filter id="rough" x="-8%" y="-8%" width="116%" height="116%">
          <feTurbulence type="fractalNoise" baseFrequency="0.035" numOctaves="2" seed="4" result="noise" />
          <feDisplacementMap in="SourceGraphic" in2="noise" scale="2.2" xChannelSelector="R" yChannelSelector="G" />
        </filter>
      </defs>
    </svg>
  )
}

function rng(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** Circulo "desenhado a mao": 12 pontos com raio levemente irregular, ligados por curvas suaves. Mesma semente, mesmo desenho. */
export function blobPath(cx: number, cy: number, r: number, seed: number, amp = 0.05): string {
  const rnd = rng(seed)
  const n = 12
  const pts = Array.from({ length: n }, (_, i) => {
    const a = (2 * Math.PI * i) / n + (rnd() - 0.5) * 0.12
    const rr = r * (1 + (rnd() - 0.5) * 2 * amp)
    return { x: cx + Math.cos(a) * rr, y: cy + Math.sin(a) * rr }
  })
  const f = (v: number) => Math.round(v * 100) / 100
  let d = `M ${f(pts[0].x)} ${f(pts[0].y)}`
  for (let i = 0; i < n; i++) {
    const p0 = pts[(i - 1 + n) % n]
    const p1 = pts[i]
    const p2 = pts[(i + 1) % n]
    const p3 = pts[(i + 2) % n]
    d += ` C ${f(p1.x + (p2.x - p0.x) / 6)} ${f(p1.y + (p2.y - p0.y) / 6)}, ${f(p2.x - (p3.x - p1.x) / 6)} ${f(p2.y - (p3.y - p1.y) / 6)}, ${f(p2.x)} ${f(p2.y)}`
  }
  return `${d} Z`
}
