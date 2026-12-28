// The picture on each card: a night match under floodlights, built from a few shaded pieces.
import type { ReactNode } from 'react';
import type { Card } from '../../shared/rules.ts';
import { isShot } from './text.ts';

const INK = '#0a1226';
const CHALK = '#f4f7ff';
const RED = '#b8202b';

/** Cloth and skin: the shaded side and the side the lights catch. */
const KIT = { shade: '#a9b7d2', light: '#ffffff' };
const PADS = { shade: '#c3b796', light: '#fff9e8' };
const LEATHER = { shade: '#a8702a', light: '#ffdc98' };
const SKIN = '#c98a5e';

/** Shots stand on turf at y 70 of 90; deliveries on turf at y 50 of 60. */
const SHOT_BOX = '0 0 120 90';
const BALL_BOX = '0 0 120 60';

/** Every gradient the pictures share. Mounted once, by App; it must not be display: none or the fills vanish. */
export function ArtDefs() {
  return (
    <svg className="art-defs" width="0" height="0" aria-hidden="true" focusable="false">
      <defs>
        <radialGradient id="a-ball" cx="0.36" cy="0.3" r="0.75">
          <stop offset="0" stopColor="#f2676b" /><stop offset="0.35" stopColor="#c3232f" />
          <stop offset="0.75" stopColor="#861019" /><stop offset="1" stopColor="#4a060c" />
        </radialGradient>
        <linearGradient id="a-willow">
          <stop offset="0" stopColor="#a9742f" /><stop offset="0.25" stopColor="#f6dca2" />
          <stop offset="0.6" stopColor="#e6bd76" /><stop offset="1" stopColor="#96632a" />
        </linearGradient>
        <linearGradient id="a-stump">
          <stop offset="0" stopColor="#7d4d1d" /><stop offset="0.32" stopColor="#ffdf9e" />
          <stop offset="0.65" stopColor="#cf9546" /><stop offset="1" stopColor="#6d4118" />
        </linearGradient>
        <linearGradient id="a-bail" x2="0" y2="1">
          <stop offset="0" stopColor="#ffe5ae" /><stop offset="1" stopColor="#8c5a22" />
        </linearGradient>
        <linearGradient id="a-grip">
          <stop offset="0" stopColor="#5e0b12" /><stop offset="0.4" stopColor="#e4454f" /><stop offset="1" stopColor="#6d0d16" />
        </linearGradient>
        <radialGradient id="a-palm" cx="0.4" cy="0.3" r="0.8">
          <stop offset="0" stopColor="#ffe3a8" /><stop offset="0.6" stopColor="#d99c45" /><stop offset="1" stopColor="#8f5a1d" />
        </radialGradient>
        <radialGradient id="a-helmet" cx="0.35" cy="0.25" r="0.85">
          <stop offset="0" stopColor="#7fa4f0" /><stop offset="0.5" stopColor="#2a4fa8" /><stop offset="1" stopColor="#14275c" />
        </radialGradient>
        <radialGradient id="a-cloth" cx="0.4" cy="0.35" r="0.7">
          <stop offset="0" stopColor="#a92630" /><stop offset="1" stopColor="#4d0a11" />
        </radialGradient>
        <linearGradient id="a-turf" x2="0" y2="1">
          <stop offset="0" stopColor="#4fb869" /><stop offset="0.2" stopColor="#2f8f4b" /><stop offset="1" stopColor="#0f4a29" />
        </linearGradient>
        <linearGradient id="a-sky" x2="0" y2="1">
          <stop offset="0" stopColor="#0d1c44" /><stop offset="1" stopColor="#33599c" />
        </linearGradient>
        <radialGradient id="a-glow">
          <stop offset="0" stopColor="#fffbe6" stopOpacity="0.95" /><stop offset="0.18" stopColor="#fff2c2" stopOpacity="0.45" />
          <stop offset="1" stopColor="#fff2c2" stopOpacity="0" />
        </radialGradient>
        <pattern id="a-crowd" width="26" height="14" patternUnits="userSpaceOnUse">
          <rect width="26" height="14" fill="#16264f" />
          {CROWD.map(([x, y, c], i) => <circle key={i} cx={x} cy={y} r="1.5" fill={c} />)}
        </pattern>
      </defs>
    </svg>
  );
}
const CROWD: [number, number, string][] = [
  [2, 3, '#6b82b8'], [7, 2.5, '#c9a15f'], [12, 3.4, '#8a4a5c'], [17, 2.6, '#7f95c4'], [22, 3.2, '#b98f7a'],
  [4.5, 7.4, '#a35560'], [9.6, 7, '#5f77ae'], [14.6, 7.8, '#d1b27a'], [19.6, 7.1, '#6b82b8'], [24.4, 7.6, '#93657a'],
  [2, 11.8, '#bf9a6c'], [7.2, 12, '#7b8fbe'], [12.2, 11.6, '#546aa2'], [17.2, 12.1, '#a85c63'], [22.3, 11.7, '#8ea3cf'],
];

/** The ground behind the action. Runs far past the picture so it reaches the card's edges at any shape. */
const Night = ({ y }: { y: number }) => (
  <>
    <rect x="-300" y={y - 200} width="720" height="201" fill="url(#a-sky)" />
    <circle cx="112" cy={y - 58} r="42" fill="url(#a-glow)" opacity="0.8" />
    <rect x="-300" y={y - 13} width="720" height="13" fill="url(#a-crowd)" opacity="0.75" />
    <path d={`M-300 ${y - 13}h720`} stroke="#9db4e4" strokeWidth="0.8" opacity="0.6" />
    <rect x="-300" y={y - 2.5} width="720" height="3" fill="#e9eefb" />
  </>
);

const Turf = ({ y }: { y: number }) => (
  <>
    <Night y={y} />
    <rect x="-300" y={y} width="720" height="200" fill="url(#a-turf)" />
    {[-7, -5, -3, -1, 1, 3, 5, 7].map((i) => (
      <path key={i} d={`M${60 + i * 16} ${y}h16l${i * 26 + 40} 60h-42z`} fill="#d6ffce" opacity="0.1" />
    ))}
  </>
);

/** A soft shadow on the grass. */
const Shade = ({ x, y, w }: { x: number; y: number; w: number }) => (
  <ellipse cx={x} cy={y} rx={w} ry={w * 0.16 + 0.6} fill={INK} opacity="0.35" />
);

/** A rounded limb: a dark edge, the shaded side, then the side in the light. */
function Limb({ d, w = 6, c = KIT }: { d: string; w?: number; c?: { shade: string; light: string } }) {
  return (
    <g fill="none" strokeLinecap="round" strokeLinejoin="round">
      <path d={d} stroke={INK} strokeWidth={w + 2} />
      <path d={d} stroke={c.shade} strokeWidth={w} />
      <path d={d} stroke={c.light} strokeWidth={w * 0.58} transform={`translate(${-w * 0.13} ${-w * 0.13})`} />
    </g>
  );
}

/** Movement lines. */
const Dash = ({ d, dots }: { d: string; dots?: boolean }) => (
  <path d={d} fill="none" stroke={CHALK} strokeWidth="1.8" strokeLinecap="round" strokeDasharray={dots ? '0.5 5' : undefined} opacity="0.85" />
);

/** The light stays put while the seam turns, so a spinning ball looks round. */
export function CricketBall({ x, y, r = 5, turn = 20 }: { x: number; y: number; r?: number; turn?: number }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${r / 10})`}>
      <circle r="10" fill="url(#a-ball)" stroke="#2f0408" strokeWidth={Math.min(1.4, 6 / r)} />
      <g transform={`rotate(${turn})`}>
        <g className="seam" fill="none" strokeLinecap="round">
          <path d="M0.9 -9.300q4.2 9.3 0 18.6" stroke="#3d050a" strokeWidth="4.6" opacity="0.55" />
          <path d="M0 -9.500q4.2 9.5 0 19" stroke="#d9474e" strokeWidth="3.2" />
          <path d="M-1.7 -9.100q4.2 9.1 0 18.200M1.7 -9.100q4.2 9.1 0 18.2" stroke="#fff0dc" strokeWidth="1.1" strokeDasharray="1.5 1.1" strokeLinecap="butt" />
        </g>
      </g>
      <ellipse cx="-3.8" cy="-4.8" rx="3" ry="1.9" transform="rotate(-40 -3.8 -4.8)" fill="#fff" opacity="0.5" />
    </g>
  );
}

/** Held at the origin and hanging straight down before it is turned. */
const Bat = ({ x, y, turn }: { x: number; y: number; turn: number }) => (
  <g transform={`translate(${x} ${y}) rotate(${turn})`} strokeLinejoin="round">
    <rect x="-1.7" y="-4" width="3.4" height="16" rx="1.5" fill="url(#a-grip)" stroke={INK} strokeWidth="0.9" />
    <path d="M-1.6 -1h3.200M-1.6 2h3.200M-1.6 5h3.200M-1.6 8h3.2" stroke="#3d050a" strokeWidth="0.5" />
    <path d="M-2 10h4l2.6 3.500v18q0 3.5 -4.6 3.500t-4.6 -3.500v-18z" fill="url(#a-willow)" stroke={INK} strokeWidth="1.1" />
    <path d="M-2.6 16v16M-0.9 17v17M0.9 16.500v17M2.6 16v16" stroke="#8a5720" strokeWidth="0.350" opacity="0.7" />
    <path d="M-2 10L0 15.500L2 10z" fill="#c78e42" stroke="#7d4d1d" strokeWidth="0.4" />
    <path d="M-3.7 20h7.400v3h-7.400z" fill={RED} opacity="0.85" />
  </g>
);

/** A turned wooden stump, grooved near the top. */
const Stump = ({ x, y, h = 28, turn = 0 }: { x: number; y: number; h?: number; turn?: number }) => (
  <g transform={`rotate(${turn} ${x} ${y})`}>
    <rect x={x - 2.2} y={y - h} width="4.4" height={h} rx="1.6" fill="url(#a-stump)" stroke={INK} strokeWidth="0.9" />
    <path d={`M${x - 2} ${y - h + 4}h4M${x - 2} ${y - h + 6}h4`} stroke="#6d4118" strokeWidth="0.7" />
  </g>
);
const Bail = ({ x, y, turn = 0 }: { x: number; y: number; turn?: number }) => (
  <path d={`M${x - 5} ${y - 0.7}h1.500l1 -1h1.200l0.6 0.500h1.400l0.6 -0.500h1.200l1 1h1.500v1.600h-1.500l-1 1h-1.200l-0.6 -0.500h-1.400l-0.6 0.500h-1.200l-1 -1h-1.500z`}
    fill="url(#a-bail)" stroke={INK} strokeWidth="0.7" transform={`rotate(${turn} ${x} ${y})`} />
);

/** An impact, drawn as short strokes round a point. */
const Burst = ({ x, y, r = 8 }: { x: number; y: number; r?: number }) => (
  <g transform={`translate(${x} ${y})`} strokeLinecap="round">
    <circle r={r * 1.9} fill="url(#a-glow)" />
    {[0, 60, 120, 180, 240, 300].map((a) => (
      <path key={a} d={`M0 ${-r}v${-r * 0.6}`} transform={`rotate(${a + 15})`} stroke="#ffe08a" strokeWidth="2" />
    ))}
  </g>
);

/** The batter, facing left. Every pose is the same body with its joints moved. */
function Batter({ head, body, back, front, arms, bat, batBehind }: {
  head: [number, number]; body: string; back: string; front: string; arms: string;
  bat: [number, number, number]; batBehind?: boolean;
}) {
  const [hx, hy] = head;
  const theBat = <Bat x={bat[0]} y={bat[1]} turn={bat[2]} />;
  return (
    <>
      <Shade x={hx} y={71} w={26} />
      <Limb d={back} w={7} c={PADS} />
      <Limb d={body} w={11} />
      <Limb d={front} w={7.5} c={PADS} />
      {batBehind && theBat}
      <g strokeLinejoin="round">
        <circle cx={hx} cy={hy} r="6.5" fill={SKIN} stroke={INK} strokeWidth="1" />
        <path d={`M${hx + 7} ${hy + 1.6}a7.3 7.3 0 0 0 -14.2 -2.800l-4 1.300v1.500z`} fill="url(#a-helmet)" stroke={INK} strokeWidth="1" />
        <path d={`M${hx - 7.6} ${hy + 1.8}q-1.2 3 0.4 5.200q3 1.2 5.6 0.300M${hx - 8} ${hy + 4.2}h6M${hx - 4.6} ${hy + 1.8}v5.4`} fill="none" stroke="#dfe7f7" strokeWidth="0.7" />
      </g>
      {!batBehind && theBat}
      <Limb d={arms} w={5.5} />
      <circle cx={bat[0]} cy={bat[1]} r="4" fill="url(#a-palm)" stroke={INK} strokeWidth="1" />
    </>
  );
}

/** A keeper's padded glove, fingers up. */
const Glove = ({ x, y, turn, flip }: { x: number; y: number; turn: number; flip?: boolean }) => (
  <g transform={`translate(${x} ${y}) rotate(${turn}) scale(${flip ? -1 : 1} 1)`}>
    <Limb d="M0 28V10" w={9} />
    <Limb d="M-6 4v-11" w={4.2} c={LEATHER} />
    <Limb d="M-0.5 3v-14" w={4.2} c={LEATHER} />
    <Limb d="M5 4v-12" w={4.2} c={LEATHER} />
    <Limb d="M7 9l6 -6" w={4.2} c={LEATHER} />
    <path d="M7.5 -1l5 3l-4 5z" fill="#8f5a1d" stroke={INK} strokeWidth="0.7" />
    <path d="M-8.5 1q0 -2.5 2.5 -2.500h11q2.5 0 2.5 2.500v7q0 6 -8 6t-8 -6z" fill="url(#a-palm)" stroke={INK} strokeWidth="1" strokeLinejoin="round" />
    <path d="M-5 3.500q4.5 2.5 9 0M-5 7q4.5 2.5 9 0" fill="none" stroke="#7d4d1d" strokeWidth="0.7" />
    <path d="M-6.5 13h12v4.500h-12z" fill="url(#a-grip)" stroke={INK} strokeWidth="0.8" />
  </g>
);

const SCENES: Record<Card, ReactNode> = {
  0: (
    <>
      <Turf y={70} />
      <Batter head={[84, 19]} body="M84 31L87 45" back="M88 48L95 58L95 67" front="M86 48L77 57L77 67"
        arms="M84 32L75 39L66 36" bat={[66, 36, 0]} />
      <CricketBall x={54} y={65} />
      <Dash d="M45 58l-4 -4M44 65h-6" />
    </>
  ),
  1: (
    <>
      <Turf y={70} />
      <Dash d="M108 38h8M106 47h11" />
      <Batter head={[72, 18]} body="M75 30L83 44" back="M84 47L96 53L105 47" front="M83 47L70 53L68 67"
        arms="M75 31L66 40L56 37" bat={[56, 37, 58]} />
      <Dash d="M96 66q3 -5 6 0M105 66q2 -3 5 0" />
    </>
  ),
  2: (
    <>
      <Turf y={70} />
      <path d="M51 71l-6 30" stroke={CHALK} strokeWidth="3.5" />
      <Batter head={[84, 25]} body="M86 37L93 49" back="M94 51L104 58L107 67" front="M92 52L80 57L75 67"
        arms="M85 38L74 46L63 51" bat={[63, 51, 58]} />
      <Dash d="M100 22a17 17 0 0 1 13 20" />
      <path d="M108.5 39.500l4.5 3l2.5 -5" fill="none" stroke={CHALK} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </>
  ),
  3: (
    <>
      <Turf y={70} />
      <Dash d="M78 40h16M88 32h20M100 40h16" />
      <Batter head={[56, 50]} body="M69 54L83 57" back="M86 56L99 50L111 53" front="M86 58L100 62L113 62"
        arms="M66 57L54 63L42 61" bat={[42, 61, 82]} />
      <Dash d="M68 67q4 -5 8 0M80 67q3 -4 6 0" />
    </>
  ),
  4: (
    <>
      <Turf y={70} />
      <path d="M-300 67H7" fill="none" stroke={INK} strokeWidth="7" strokeLinecap="round" opacity="0.6" />
      <path d="M7 67H-300" fill="none" stroke={CHALK} strokeWidth="4" strokeDasharray="5 1.5" />
      <Batter head={[77, 21]} body="M81 33L90 46" back="M92 49L103 57L112 67" front="M89 49L75 53L73 67"
        arms="M80 34L70 42L60 38" bat={[60, 38, 38]} />
      <CricketBall x={20} y={63} />
      <Dash d="M29 59h8M29 65h11" />
    </>
  ),
  6: (
    <>
      <Turf y={70} />
      <Batter head={[74, 27]} body="M77 39L80 50" back="M82 52L93 58L97 67" front="M79 52L68 58L64 67"
        arms="M77 39L88 34L92 23" bat={[92, 23, -132]} batBehind />
      <Dash d="M50 56Q46 34 56 14" dots />
      <CricketBall x={58} y={5} r={6} />
    </>
  ),
  normal: (
    <>
      <Turf y={50} />
      <Dash d="M8 18h38M2 27h42M12 36h34" />
      <Shade x={76} y={54} w={18} />
      <CricketBall x={72} y={26} r={18} turn={8} />
    </>
  ),
  caught: (
    <>
      <Turf y={50} />
      <Dash d="M60 1v5M49 3l2 4M71 3l-2 4" />
      <Glove x={43} y={32} turn={14} />
      <Glove x={77} y={32} turn={-14} flip />
      <CricketBall x={60} y={23} r={11} />
    </>
  ),
  runout: (
    <>
      <Turf y={50} />
      <path d="M62 51l-7 30" stroke={CHALK} strokeWidth="3" />
      <Limb d="M-6 34L8 42" w={6} />
      <Bat x={10} y={43} turn={-82} />
      <Stump x={84} y={50} turn={6} /><Stump x={92} y={50} turn={13} /><Stump x={100} y={50} turn={22} />
      <Bail x={98} y={12} turn={-30} /><Bail x={110} y={17} turn={35} />
      <Burst x={80} y={27} r={8} />
      <CricketBall x={79} y={27} r={6} />
      <Dash d="M50 10l17 10M46 19l14 7" />
    </>
  ),
  spin: (
    <>
      <Turf y={50} />
      <path d="M6 16C28 4 40 24 46 44C52 22 70 10 68 25C66 36 52 26 64 15C72 8 82 12 88 20" fill="none" stroke={CHALK}
        strokeWidth="1.8" opacity="0.85" strokeLinecap="round" strokeDasharray="5 4" />
      <Shade x={98} y={53} w={12} />
      <CricketBall x={96} y={29} r={12} turn={60} />
      <Dash d="M108 12a20 20 0 0 1 6 12M84 45a20 20 0 0 0 10 4" />
    </>
  ),
  bye: (
    <>
      <Turf y={50} />
      <Glove x={44} y={20} turn={-24} />
      <Glove x={68} y={20} turn={6} flip />
      <Dash d="M4 34h16M8 42h76M78 35h8" />
      <Shade x={99} y={52} w={9} />
      <CricketBall x={98} y={39} r={9} />
    </>
  ),
  bowled: (
    <>
      <Turf y={50} />
      <Stump x={48} y={50} h={34} turn={-26} />
      <Stump x={76} y={50} h={34} turn={30} />
      <Stump x={60} y={50} h={14} turn={-4} />
      <Stump x={65} y={24} h={18} turn={48} />
      <Bail x={40} y={9} turn={-35} /><Bail x={92} y={8} turn={28} />
      <Burst x={61} y={32} r={11} />
      <CricketBall x={61} y={32} r={8} />
      <Dash d="M6 26h22M12 34h18" />
    </>
  ),
  noball: (
    <>
      <Turf y={50} />
      <path d="M38 51l-9 30" stroke={CHALK} strokeWidth="3.5" />
      <path d="M38 50V8" stroke="#ffe08a" strokeWidth="1.5" strokeDasharray="3 3" />
      <Limb d="M14 -8L24 30" w={11} />
      <path d="M17 30l13 -3q3 9 15 11q7 1.5 6 10.500H20z" fill={KIT.light} stroke={INK} strokeWidth="1.2" strokeLinejoin="round" />
      <path d="M20 44.500h31" stroke={RED} strokeWidth="3" />
      <Limb d="M94 28V44" w={15} />
      <Limb d="M92 25H67" w={5.5} />
      <circle cx="63" cy="25" r="3.2" fill={SKIN} stroke={INK} strokeWidth="1.5" />
      <Limb d="M100 27L104 40" w={5} />
      <circle cx="94" cy="11" r="6" fill={SKIN} stroke={INK} strokeWidth="1.7" />
      <path d="M84 8.500h20M88 8q0 -6 6 -6t6 6z" fill={KIT.light} stroke={INK} strokeWidth="1.2" strokeLinejoin="round" strokeLinecap="round" />
    </>
  ),
};

/** `thumb` crops in on the action, for the rows where an over is chosen. */
export function Art({ card, thumb = false }: { card: Card; thumb?: boolean }) {
  const box = isShot(card) ? (thumb ? THUMBS[card] ?? SHOT_BOX : SHOT_BOX) : thumb ? THUMBS[card] ?? BALL_BOX : BALL_BOX;
  return (
    <svg className={`art ${thumb ? 'thumb' : ''}`} viewBox={box} aria-hidden="true" focusable="false"
      preserveAspectRatio={thumb ? 'xMidYMid slice' : isShot(card) ? 'xMaxYMax meet' : 'xMidYMax meet'}>
      {SCENES[card]}
    </svg>
  );
}

const THUMBS: Partial<Record<Card, string>> = {
  0: '44 6 70 70', 1: '34 4 72 72', 2: '40 10 68 68', 3: '14 22 62 62', 4: '40 8 68 68', 6: '46 -4 76 76',
  normal: '44 0 56 56', caught: '30 -2 60 60', runout: '58 0 58 58', spin: '56 0 58 58',
  bye: '30 -6 62 62', bowled: '32 0 58 58', noball: '4 0 56 56',
};

/** The back of every card: a stitched ball on red leather. */
export function BackArt() {
  return (
    <svg className="art" viewBox="0 0 120 120" preserveAspectRatio="xMidYMid slice" aria-hidden="true" focusable="false">
      <rect x="-60" y="-60" width="240" height="240" fill="url(#a-cloth)" />
      <g stroke="#f0c653" strokeWidth="0.9" opacity="0.38">
        {Array.from({ length: 21 }, (_, i) => <path key={i} d={`M${i * 18 - 120} -60l240 240M${i * 18} -60l-240 240`} />)}
      </g>
      <circle cx="60" cy="60" r="43" fill="#4d0a11" stroke="#f0c653" strokeWidth="1.6" />
      <CricketBall x={60} y={60} r={36} turn={24} />
    </svg>
  );
}
