// Decoration for the big moments. It sits over the play panel, takes no input and is hidden from screen readers.
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import { CricketBall } from './art.tsx';
import type { Moment } from './text.ts';

const vars = (v: Record<`--${string}`, string | number>) => v as CSSProperties;

/** Tells the stadium behind the page what has happened, so its cameras and lights can join in. */
function useCrowd(moment: Moment | 'win') {
  useEffect(() => {
    const root = document.documentElement;
    root.dataset.moment = moment;
    return () => { delete root.dataset.moment; };
  }, [moment]);
}

/** Starts at the batting card, wherever that is on the table. */
export function Effects({ moment }: { moment: Moment }) {
  const ref = useRef<HTMLDivElement>(null);
  useCrowd(moment);
  useLayoutEffect(() => {
    const layer = ref.current!;
    const bat = layer.parentElement!.querySelector('.table .bat');
    if (!bat) return;
    const box = layer.getBoundingClientRect();
    const card = bat.getBoundingClientRect();
    const x = card.left + card.width / 2 - box.left;
    layer.style.setProperty('--x', `${x}px`);
    layer.style.setProperty('--y', `${card.top + card.height / 2 - box.top}px`);
    layer.style.setProperty('--foot', `${card.bottom - box.top - 12}px`);
    // A four runs to whichever side is further away.
    const left = x > box.width / 2;
    layer.classList.toggle('to-left', left);
    layer.style.setProperty('--run', `${left ? 14 - x : box.width - 14 - x}px`);
  }, []);
  return (
    <div className={`effects ${moment}`} ref={ref} aria-hidden="true">
      {moment === 'six' && (
        <>
          <Ball />
          {SPARKS.map(([x, y], i) => <i key={i} className="spark" style={vars({ '--left': `${x}%`, '--top': `${y}%`, '--wait': `${0.45 + i * 0.07}s` })} />)}
          <span className="six-stamp">6</span>
        </>
      )}
      {moment === 'four' && (
        <>
          <svg className="rope" viewBox="0 0 40 120">
            <path d="M20 0Q44 60 20 120" /><path className="twist" d="M20 0Q44 60 20 120" />
          </svg>
          {GRASS.map((i) => (
            <i key={i} className="blade" style={vars({
              '--part': i / GRASS.length, '--wait': `${(i / GRASS.length) * 0.5}s`,
              '--up': `${-18 - ((i * 7) % 5) * 7}px`, '--spin': `${(i % 2 ? 1 : -1) * (120 + i * 20)}deg`,
            })} />
          ))}
          <Ball />
        </>
      )}
      {moment === 'wicket' && (
        <>
          <i className="red-flash" />
          <svg className="stumps" viewBox="-60 -60 120 120">
            {[-1, 0, 1].map((i) => (
              <g key={i} className="piece" style={vars({ '--dx': `${i * 44 + 8}px`, '--up': `${i === 0 ? -34 : -20}px`, '--spin': `${i * 110 + 35}deg` })}>
                <rect x={i * 13 - 3} y="-28" width="6" height="56" rx="2" fill="url(#a-stump)" />
              </g>
            ))}
            {[-1, 1].map((i) => (
              <g key={i} className="piece" style={vars({ '--dx': `${i * 30 + 10}px`, '--up': '-70px', '--spin': `${i * 540}deg` })}>
                <rect x={i * 7 - 7} y="-33" width="14" height="4.5" rx="2" fill="url(#a-bail)" />
              </g>
            ))}
          </svg>
          <Ball />
        </>
      )}
    </div>
  );
}

const SPARKS = [[18, 8], [78, 5], [48, 12], [30, 3], [88, 14], [62, 7], [8, 15]] as const;
const GRASS = Array.from({ length: 11 }, (_, i) => i);

const Ball = () => (
  <span className="fx-ball"><svg viewBox="-12 -12 24 24"><CricketBall x={0} y={0} r={10} /></svg></span>
);

const TAPE = ['#ffc845', '#e4454f', '#ffffff', '#5fd587', '#6f9bff'];
const TAPE_MS = 3600;

/** Confetti for a win, while the floodlights sweep the ground. */
export function TickerTape() {
  const [done, setDone] = useState(false);
  return done ? null : <Confetti onDone={() => setDone(true)} />;
}

function Confetti({ onDone }: { onDone: () => void }) {
  useCrowd('win');
  const [strips] = useState(() => Array.from({ length: 48 }, (_, i) => vars({
    '--left': `${Math.random() * 100}%`,
    '--drift': `${Math.random() * 90 - 45}px`,
    '--spin': `${Math.random() * 900 - 450}deg`,
    '--time': `${1.7 + Math.random() * 0.9}s`,
    '--wait': `${Math.random() * 0.9}s`,
    '--long': `${8 + Math.random() * 10}px`,
    '--paper': TAPE[i % TAPE.length]!,
  })));
  useEffect(() => {
    const t = setTimeout(onDone, TAPE_MS);
    return () => clearTimeout(t);
    // Runs once; the callback only ever does the same thing.
  }, []);
  return (
    <div className="effects tape" aria-hidden="true">
      <div className="beams"><i /><i /></div>
      {strips.map((style, i) => <i key={i} className="paper" style={style} />)}
    </div>
  );
}
