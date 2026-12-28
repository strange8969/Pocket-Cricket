// The ground at night, behind every screen. It never takes input and is hidden from screen readers.
import { memo, type CSSProperties } from 'react';

/** Floodlight towers, by position and size. The middle two are the ones a phone sees. */
const TOWERS: [x: number, foot: number, size: number][] = [[150, 330, 1.25], [640, 268, 0.8], [960, 268, 0.8], [1450, 330, 1.25]];

/** Where cameras go off in the stands, in percent of the scene. The first few are near the middle, for phones. */
const FLASHES: [x: number, y: number][] = [
  [41, 31], [57, 34], [48, 32.5], [61, 30.5], [38, 35], [8, 33], [17, 37], [24, 31], [31, 35.5], [69, 32], [76, 36], [84, 32.5], [92, 36.5],
];

const Tower = ({ x, foot, size }: { x: number; foot: number; size: number }) => (
  <g transform={`translate(${x} ${foot}) scale(${size})`}>
    <path d="M-7 0L-3 -170H3L7 0M-6 -30L4 -60M6 -30L-4 -60M-5 -90L3 -120M5 -90L-3 -120" fill="none" stroke="#2b3f6d" strokeWidth="3" />
    <circle cy="-196" r="190" fill="url(#a-glow)" opacity="0.75" />
    <rect x="-46" y="-226" width="92" height="58" rx="4" fill="#25365f" />
    {[0, 1, 2].map((row) => [0, 1, 2, 3, 4].map((col) => (
      <circle key={`${row}${col}`} cx={-36 + col * 18} cy={-215 + row * 18} r="7" fill="#fffdf0" />
    )))}
  </g>
);

export const Stadium = memo(function Stadium() {
  return (
    <div className="stadium" aria-hidden="true">
      <div className="scene">
        <svg viewBox="0 0 1600 900" focusable="false">
          <defs>
            <linearGradient id="s-sky" x2="0" y2="1">
              <stop offset="0" stopColor="#050d26" /><stop offset="0.6" stopColor="#14306b" /><stop offset="1" stopColor="#3b65ad" />
            </linearGradient>
            <linearGradient id="s-grass" x2="0" y2="1">
              <stop offset="0" stopColor="#43a75c" /><stop offset="0.35" stopColor="#237a42" /><stop offset="1" stopColor="#0b3a22" />
            </linearGradient>
            <linearGradient id="s-pitch" x2="0" y2="1">
              <stop offset="0" stopColor="#d9c48c" /><stop offset="1" stopColor="#a78a50" />
            </linearGradient>
            <linearGradient id="s-stand" x2="0" y2="1">
              <stop offset="0" stopColor="#050d26" stopOpacity="0.75" /><stop offset="0.5" stopColor="#050d26" stopOpacity="0.1" />
              <stop offset="1" stopColor="#050d26" stopOpacity="0.45" />
            </linearGradient>
          </defs>
          <rect width="1600" height="400" fill="url(#s-sky)" />
          {TOWERS.map(([x, foot, size]) => <Tower key={x} x={x} foot={foot} size={size} />)}
          {/* Two tiers of seats under a roof, bending round the ground. */}
          <path d="M0 236Q800 290 1600 236V420H0z" fill="#0d1a3b" />
          <path d="M0 252Q800 300 1600 252V318Q800 344 0 318z" fill="url(#a-crowd)" />
          <path d="M0 252Q800 300 1600 252V318Q800 344 0 318z" fill="url(#s-stand)" />
          <path d="M0 330Q800 354 1600 330V392Q800 374 0 392z" fill="url(#a-crowd)" />
          <path d="M0 330Q800 354 1600 330V392Q800 374 0 392z" fill="url(#s-stand)" />
          <path d="M0 232Q800 288 1600 232" fill="none" stroke="#c5d5f7" strokeWidth="5" />
          <path d="M0 324Q800 349 1600 324" fill="none" stroke="#e9eefb" strokeWidth="6" />
          {/* The outfield, mown towards the far end, with the boundary rope and the pitch. */}
          <path d="M0 402Q800 366 1600 402V900H0z" fill="url(#s-grass)" />
          {[-9, -7, -5, -3, -1, 1, 3, 5, 7, 9].map((i) => (
            <path key={i} d={`M${800 + i * 62 - 31} 386h62L${800 + i * 210 + 105} 900h-210z`} fill="#caffc4" opacity="0.08" />
          ))}
          <path d="M0 392Q800 374 1600 392V404Q800 382 0 404z" fill="#1d3f8f" />
          <path d="M0 414Q800 392 1600 414" fill="none" stroke="#fff" strokeWidth="4" />
          <ellipse cx="800" cy="600" rx="560" ry="150" fill="none" stroke="#fff" strokeWidth="2.5" strokeDasharray="10 14" opacity="0.4" />
          <path d="M752 470H848L960 900H640z" fill="url(#s-pitch)" />
          <path d="M738 492H862M650 800H950" stroke="#fff" strokeWidth="4" opacity="0.85" />
        </svg>
        <div className="beams"><i /><i /></div>
        {FLASHES.map(([x, y], i) => (
          <i key={i} className="flash" style={{ left: `${x}%`, top: `${y}%`, '--n': i } as CSSProperties} />
        ))}
      </div>
    </div>
  );
});
