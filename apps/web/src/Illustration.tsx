import type { ReactNode } from "react";

// Dessins originaux, intégrés au code : aucune image externe ni droit d'auteur à suivre.
const OR = "#ffd76a";
const CREME = "#fff4e3";
const trait = { fill: "none", stroke: CREME, strokeWidth: 3, strokeLinecap: "round", strokeLinejoin: "round" } as const;

const DESSINS: Record<string, { fond: [string, string]; motif: ReactNode }> = {
  tout: {
    fond: ["#8a5a24", "#2b1d2f"],
    motif: (
      <>
        <path d="M80 34C68 24 50 24 38 30v40c12-6 30-6 42 4 12-10 30-10 42-4V30c-12-6-30-6-42 4Z" fill={CREME} />
        <path d="M80 34v40M48 40c8-3 16-2 23 2M48 50c8-3 16-2 23 2M112 40c-8-3-16-2-23 2M112 50c-8-3-16-2-23 2" stroke="#8a5a24" strokeWidth="2.5" fill="none" />
        <path d="M80 8v12M58 13l6 9M102 13l-6 9" {...trait} stroke={OR} />
      </>
    ),
  },
  ancien: {
    fond: ["#6b4f2a", "#241c2e"],
    motif: (
      <>
        <path d="M46 76V34a16 16 0 0 1 32 0v42ZM82 76V34a16 16 0 0 1 32 0v42Z" fill="#d9c7a3" />
        <path d="M54 40h16M54 50h16M54 60h16M90 40h16M90 50h16M90 60h16" stroke="#6b4f2a" strokeWidth="3" strokeLinecap="round" />
      </>
    ),
  },
  nouveau: {
    fond: ["#2f6690", "#1b2344"],
    motif: (
      <>
        <path d="M44 52c14 2 22-2 28-10C66 30 66 18 70 12c6 14 16 20 26 22 6-8 18-8 20 0l10 3-10 4c-2 16-18 26-36 22L62 78l4-18c-10 0-18-3-22-8Z" fill={CREME} />
        <circle cx="108" cy="36" r="2.5" fill="#1b2344" />
        <path d="M126 40c6 4 10 10 10 18M132 50l8-2M134 56l6 6" {...trait} stroke={OR} />
      </>
    ),
  },
  "ancien-divers": {
    fond: ["#7a6232", "#1f2433"],
    motif: (
      <>
        <path d="M46 24h60v46H46Z" fill="#e8d6ae" />
        <path d="M58 36h36M58 46h36M58 56h24" stroke="#7a6232" strokeWidth="3" strokeLinecap="round" />
        <g fill={OR}><rect x="38" y="18" width="12" height="58" rx="6" /><rect x="102" y="18" width="12" height="58" rx="6" /></g>
        <path d="M132 20v12M126 26h12M26 60v10M21 65h10" {...trait} stroke={OR} />
      </>
    ),
  },
  "nouveau-divers": {
    fond: ["#35708a", "#231d3f"],
    motif: (
      <>
        <path d="M38 58c0 12 18 18 40 18s36-8 38-16l18-14-22 4c-8-6-20-8-34-8-24 0-40 6-40 16Z" fill={CREME} />
        <path d="M38 54c-16-2-16 20 4 16" {...trait} />
        <ellipse cx="74" cy="52" rx="14" ry="4" fill="#35708a" />
        <path d="M134 14c4 10 10 14 10 22a10 10 0 0 1-20 0c0-8 6-12 10-22Z" fill={OR} />
        <path d="M28 20v12M22 26h12" {...trait} stroke={OR} />
      </>
    ),
  },
  pentateuque: {
    fond: ["#2c7a7b", "#172c44"],
    motif: (
      <>
        <path d="M30 52a50 44 0 0 1 100 0" {...trait} stroke="#ff9d7a" />
        <path d="M37 52a43 37 0 0 1 86 0" {...trait} stroke={OR} />
        <path d="M44 52a36 30 0 0 1 72 0" {...trait} stroke="#8fe3b0" />
        <path d="M46 56h68l-12 18H58ZM62 56V44l18-8 18 8v12" fill="#a8713f" />
        <path d="M20 78c10-6 20 6 30 0s20 6 30 0 20 6 30 0 20 6 30 0" {...trait} />
      </>
    ),
  },
  histoire: {
    fond: ["#8b3a3a", "#2b1a33"],
    motif: (
      <>
        <path d="M46 68 40 28l22 18 18-28 18 28 22-18-6 40Z" fill={OR} />
        <path d="M46 76h68" {...trait} stroke={OR} />
        <g fill={CREME}><circle cx="40" cy="24" r="4" /><circle cx="80" cy="14" r="4" /><circle cx="120" cy="24" r="4" /></g>
      </>
    ),
  },
  "poesie-sagesse": {
    fond: ["#5b4a9e", "#221c45"],
    motif: (
      <>
        <path d="M54 76C40 52 42 22 58 14c10 12 36 16 52 6-2 26-14 46-36 56Z" fill="none" stroke={OR} strokeWidth="5" strokeLinejoin="round" />
        <path d="M62 24v46M72 27v48M82 28v42M92 27v34M101 24v24" stroke={CREME} strokeWidth="1.8" />
        <path d="M124 52v-18l10-3v16" {...trait} />
        <g fill={CREME}><circle cx="121" cy="53" r="4" /><circle cx="131" cy="48" r="4" /></g>
      </>
    ),
  },
  prophetes: {
    fond: ["#a8502a", "#2a1a28"],
    motif: (
      <>
        <path d="M80 10c4 16 24 22 24 42a24 24 0 0 1-48 0c0-10 5-15 9-19 1 8 5 10 8 10-4-14 0-24 7-33Z" fill={OR} />
        <path d="M80 42c2 8 11 11 11 20a11 11 0 0 1-22 0c0-8 8-10 11-20Z" fill="#ff8a4c" />
        <path d="M56 78c8-14 12-18 24-4 12-14 16-10 24 4M68 78l-8-12M92 78l8-12" {...trait} />
      </>
    ),
  },
  evangiles: {
    fond: ["#1f6f8b", "#14243d"],
    motif: (
      <>
        <path d="M34 44c20-26 54-26 76 0l18-16v32l-18-16c-22 26-56 26-76 0Z" fill={CREME} />
        <circle cx="52" cy="41" r="3" fill="#14243d" />
        <path d="M22 70c10-6 20 6 30 0s20 6 30 0 20 6 30 0 20 6 30 0" {...trait} stroke={OR} />
      </>
    ),
  },
  actes: {
    fond: ["#b0413e", "#2d1b3d"],
    motif: (
      <>
        {[38, 80, 122].map((x) => (
          <path key={x} d={`M${x} 14c3 11 15 15 15 27a15 15 0 0 1-30 0c0-12 12-16 15-27Z`} fill={OR} />
        ))}
        <g fill={CREME}>
          {[38, 80, 122].map((x) => (
            <path key={x} d={`M${x - 14} 80a14 16 0 0 1 28 0ZM${x} 52a8 8 0 1 1-.1 0Z`} />
          ))}
        </g>
      </>
    ),
  },
  lettres: {
    fond: ["#3f7d5a", "#172c3a"],
    motif: (
      <>
        <path d="M40 28h70v48H40Z" fill={CREME} />
        <path d="m40 28 35 27 35-27M40 76l27-28M110 76 83 48" stroke="#3f7d5a" strokeWidth="2.5" fill="none" />
        <circle cx="75" cy="57" r="7" fill="#b0413e" />
        <path d="M100 62c8-24 20-40 34-48-2 18-10 32-26 42Z" fill={OR} />
      </>
    ),
  },
  apocalypse: {
    fond: ["#49358c", "#120f2b"],
    motif: (
      <>
        <path d="m80 8 5 13 14 1-11 9 4 14-12-8-12 8 4-14-11-9 14-1Z" fill={OR} />
        <path d="M34 80V58h14v-8h10v8h10V46l12-8 12 8v12h10v-8h10v8h14v22Z" fill={CREME} />
        <path d="M74 80V68a6 6 0 0 1 12 0v12Z" fill="#49358c" />
        <g fill={CREME}><circle cx="30" cy="20" r="2" /><circle cx="128" cy="26" r="2" /><circle cx="114" cy="10" r="1.5" /><circle cx="46" cy="38" r="1.5" /></g>
      </>
    ),
  },
};

export function Illustration({ theme, className = "" }: { theme: string; className?: string }) {
  const { fond, motif } = DESSINS[theme] ?? DESSINS.tout!;
  return (
    <svg aria-hidden viewBox="0 0 160 90" preserveAspectRatio="xMidYMid slice" className={className}>
      <defs>
        <linearGradient id={`fond-${theme}`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor={fond[0]} />
          <stop offset="1" stopColor={fond[1]} />
        </linearGradient>
      </defs>
      <rect width="160" height="90" fill={`url(#fond-${theme})`} />
      {motif}
    </svg>
  );
}
