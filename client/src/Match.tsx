import { useEffect, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import type { Ball, Seat } from '../../shared/engine.ts';
import type { RoomView } from '../../shared/protocol.ts';
import { BALLS, BALLS_PER_OVER, type Card } from '../../shared/rules.ts';
import type { InningsView, MatchView } from '../../shared/view.ts';
import { Art } from './art.tsx';
import { Back, Face, Strip, byDeckOrder, countOf, kindsOf } from './cards.tsx';
import { Effects, TickerTape } from './Effects.tsx';
import { game } from './game.ts';
import { calm, fadeIn, flyFrom, flyIn, slideFrom, tilt, untilt } from './motion.ts';
import { Scorebook } from './Scorebook.tsx';
import { cardLabel, cardName, headline, isShot, momentOf, plural, resultLine } from './text.ts';

/** How long a finished over's last ball stays up before the next screen. */
const HOLD_MS = 2200;
/** From a result arriving to it being on show. The `turn` animation in styles.css takes this long. */
const TURN_MS = { ball: 600, umpire: 900 };
/** How long effects get after that. With the turn, this must fit inside HOLD_MS. */
const EFFECT_MS = 1250;
/** A result stays up at least this long before the opponent's next card may clear it. Covers the turn and its effects. */
const REST_MS = { ball: 1900, umpire: 2200 };

interface Props { room: RoomView; roomAt: number; onHelp: () => void; onLeave: () => void }

export function Match({ room, roomAt, onHelp, onLeave }: Props) {
  const v = room.match!;
  const them = (1 - v.you) as Seat;
  const names = room.players.map((p) => p?.name ?? '') as [string, string];
  const theirName = names[them];
  const innings = v.innings.at(-1);
  const holding = useHold(v);
  const reveal = useReveal(v);
  const resting = useRest(v);
  const arrived = useArrival(v);
  const celebrating = useWin(v);
  const flights = useRef<Flights>({ step: -1, from: new Map() });
  // Until the cards have turned, the score is still what it was.
  const shown = innings && reveal?.stage === 'turning' ? before(innings, reveal.kind) : innings;
  const batting = innings?.batting === v.you;
  const both = v.phase === 'break' || v.phase === 'result';

  const last = innings?.balls.at(-1);
  const moment = last && reveal?.stage === 'landed' ? momentOf(last) : null;
  const announce = !last ? '' : `${headline(last)}. ${names[innings!.batting]} ${innings!.runs} for ${innings!.wickets}.`;

  return (
    <main className={`match phase-${v.phase}`}>
      <header className="bar">
        <ScoreLine v={v} innings={shown} names={names} landed={reveal?.stage === 'landed'} />
        <nav>
          <button className="link" onClick={onHelp}>How to play</button>
          <button className="link" onClick={onLeave}>Leave</button>
        </nav>
      </header>

      <div className={`book ${moment === 'six' ? 'shake' : ''}`}>
        <aside className={`page record ${both && !holding ? 'full' : ''}`}>
          {v.innings.length === 0
            ? <Scorebook name="First innings" innings={null} />
            : v.innings.map((inn, i) => (
              <div key={i} className={i === v.innings.length - 1 ? 'current' : 'earlier'}>
                <Scorebook name={inn.batting === v.you ? 'You' : theirName} innings={inn === innings ? shown! : inn} />
              </div>
            ))}
          {v.innings.length === 1 && (
            <div className="earlier"><Scorebook name={batting ? theirName : 'You'} innings={null} /></div>
          )}
          {innings && v.phase !== 'result' && v.phase !== 'break' && <Unplayed v={v} name={theirName} />}
        </aside>

        <section className="page play">
          <Status room={room} roomAt={roomAt} them={them} hidden={holding} />
          <p className="sr-only" aria-live="polite">{announce}</p>
          <p className="sr-only" aria-live="polite">{v.phase === 'ball' && !v.theirMove && `${theirName} has played.`}</p>
          {stage()}
          {moment && <Effects key={ballKey(v)} moment={moment} />}
          {celebrating && !holding && <TickerTape />}
        </section>
      </div>
    </main>
  );

  /** The table keeps its place in the tree from one phase to the next, so a card in the air is never restarted. */
  function stage() {
    const live = v.phase === 'ball' || v.phase === 'appeal' || v.phase === 'umpire';
    const settled = holding || v.phase !== 'ball';
    // The ball on the table: the last one until either of you plays, then the next.
    // Your own card moves it on at once; theirs waits until the last result has been seen.
    const n = innings?.balls.length ?? 0;
    const next = !settled && (n === 0 || v.picked !== null || (!v.theirMove && !resting));
    const ball = next ? n + 1 : n;
    return (
      <>
        {(live || holding) && (
          <Table key={`table-${v.innings.length}-${ball}`} v={v} theirName={theirName}
            result={next ? undefined : innings?.balls.at(-1)} reveal={next ? null : reveal} arriving={arrived} flights={flights} />
        )}
        {below()}
      </>
    );
  }

  function below() {
    // An empty hand, so the table doesn't move while the last ball is on show.
    if (holding) return <div className="hand" aria-hidden="true" />;
    switch (v.phase) {
      case 'toss':
      case 'choice': return <Toss v={v} theirName={theirName} />;
      case 'over': return v.over
        ? <Waiting title="Over locked in" text={`${theirName} is still choosing.`} />
        : <OverChooser key={v.step} v={v} theirName={theirName} />;
      case 'ball': return <Hand v={v} flights={flights} />;
      // Offering an appeal gives the wicket away, so the hand stays until the cards have turned.
      case 'appeal': return reveal?.stage === 'turning'
        ? <Hand v={v} flights={flights} />
        : <Appeal v={v} theirName={theirName} />;
      case 'umpire': return <Appeal v={v} theirName={theirName} />;
      case 'break': return <Break v={v} theirName={theirName} />;
      case 'result': return <Finish room={room} names={names} them={them} />;
    }
  }
}

/** Changes with every ball, and again when the third umpire rules on it. */
const ballKey = (v: MatchView) => v.innings.map((i) => `${i.balls.length}${i.balls.at(-1)?.appeal ?? ''}`).join('|');

/** True for a moment after a ball that ends an over or innings, so its result can be seen. */
function useHold(v: MatchView): boolean {
  const key = ballKey(v);
  const [seen, setSeen] = useState(key);
  const [holding, setHolding] = useState(false);
  if (seen !== key) {
    setSeen(key);
    const live = v.phase === 'ball' || v.phase === 'appeal' || v.phase === 'umpire';
    // An over that rolls straight into the next still shows its last ball on the table.
    setHolding(!live && (v.innings.at(-1)?.balls.length ?? 0) > 0);
  }
  useEffect(() => {
    if (!holding) return;
    const t = setTimeout(() => setHolding(false), HOLD_MS);
    return () => clearTimeout(t);
  }, [holding, key]);
  return holding;
}

/** True while a new result must be left on the table. False for a ball that was here on arrival. */
function useRest(v: MatchView): boolean {
  const key = ballKey(v);
  const balls = v.innings.at(-1)?.balls.length ?? 0;
  const [seen, setSeen] = useState({ key, balls });
  const [resting, setResting] = useState<number | null>(null);
  if (seen.key !== key) {
    setSeen({ key, balls });
    setResting(balls === 0 ? null : seen.balls === balls ? REST_MS.umpire : REST_MS.ball);
  }
  useEffect(() => {
    if (resting === null) return;
    const t = setTimeout(() => setResting(null), resting);
    return () => clearTimeout(t);
  }, [resting, key]);
  return resting !== null;
}

/** True if the opponent was seen to play this ball, rather than having played before the page loaded. */
function useArrival(v: MatchView): boolean {
  const { step, theirMove } = v;
  const [seen, setSeen] = useState({ step, theirMove, arrived: false });
  if (seen.step !== step || seen.theirMove !== theirMove) {
    setSeen({ step, theirMove, arrived: seen.step === step && seen.theirMove && !theirMove });
  }
  return seen.arrived;
}

interface Reveal { kind: 'ball' | 'umpire'; stage: 'turning' | 'landed' }

/** Follows a new result while it is turned over. Null once that is done, and for a ball that was here on arrival. */
function useReveal(v: MatchView): Reveal | null {
  const key = ballKey(v);
  const balls = v.innings.at(-1)?.balls.length ?? 0;
  const at = `${v.innings.length}-${balls}`;
  const [seen, setSeen] = useState({ key, at });
  const [reveal, setReveal] = useState<Reveal | null>(null);
  if (seen.key !== key) {
    setSeen({ key, at });
    setReveal(balls === 0 || calm() ? null : { kind: seen.at === at ? 'umpire' : 'ball', stage: 'turning' });
  }
  useEffect(() => {
    if (!reveal) return;
    const t = reveal.stage === 'turning'
      ? setTimeout(() => setReveal({ ...reveal, stage: 'landed' }), TURN_MS[reveal.kind])
      : setTimeout(() => setReveal(null), EFFECT_MS);
    return () => clearTimeout(t);
  }, [reveal]);
  return reveal;
}

/** True once you win, but not when you come back to a match already won. */
function useWin(v: MatchView): boolean {
  const over = v.phase === 'result';
  const [seen, setSeen] = useState(over);
  const [won, setWon] = useState(false);
  if (seen !== over) {
    setSeen(over);
    setWon(over && v.result?.winner === v.you && !calm());
  }
  return won;
}

/** The innings as it stood before its latest result. */
function before(innings: InningsView, kind: Reveal['kind']): InningsView {
  const last = innings.balls.at(-1)!;
  const balls = innings.balls.slice(0, -1);
  if (kind === 'umpire') balls.push(asGiven(last));
  return {
    ...innings, balls,
    runs: balls.reduce((n, b) => n + b.runs, 0),
    wickets: balls.filter((b) => b.out).length,
  };
}

/** An appealed ball as it was before the umpire looked at it. */
const asGiven = (b: Ball): Ball => ({ ...b, out: true, runs: 0, appeal: null });

/** Where cards were in the hand when they were played, so they can fly from there to the table. */
interface Flights { step: number; from: Map<Card, DOMRect> }

function ScoreLine({ v, innings: inn, names, landed }: {
  v: MatchView; innings: InningsView | undefined; names: [string, string]; landed: boolean;
}) {
  if (!inn) return <p className="score"><strong>The toss</strong></p>;
  const left = BALLS - inn.balls.length;
  const last = inn.balls.at(-1);
  const changed = landed && last && (last.out || last.runs > 0);
  return (
    <p className="score">
      <span>{inn.batting === v.you ? 'You' : names[inn.batting]}</span>
      <strong className={changed ? 'pop' : ''}><Roll n={inn.runs} />/<Roll n={inn.wickets} /></strong>
      {v.phase !== 'result' && v.phase !== 'break' && (
        <span className="need">
          {v.innings.length < 2 ? `${plural(left, 'ball')} left` : `Target ${v.target}, ${plural(left, 'ball')} left`}
        </span>
      )}
    </p>
  );
}

/** A number on the scoreboard: each digit is a reel that rolls round to its place. */
function Roll({ n }: { n: number }) {
  const digits = [...String(n)];
  return (
    <span className="roll">
      <span className="sr-only">{n}</span>
      {digits.map((d, i) => (
        <span key={digits.length - i} className="reel" aria-hidden="true">
          <span style={{ transform: `translateY(${-10 * Number(d)}%)` }}>
            {Array.from({ length: 10 }, (_, k) => <i key={k}>{k}</i>)}
          </span>
        </span>
      ))}
    </span>
  );
}

function Status({ room, roomAt, them, hidden }: { room: RoomView; roomAt: number; them: Seat; hidden: boolean }) {
  const [now, setNow] = useState(() => performance.now());
  useEffect(() => {
    const t = setInterval(() => setNow(performance.now()), 250);
    return () => clearInterval(t);
  }, []);
  const left = (ms: number) => Math.max(0, Math.ceil((ms - Math.max(0, now - roomAt)) / 1000));
  const opponent = room.players[them]!;
  const seconds = room.msLeft === null ? null : left(room.msLeft);
  return (
    <div className="status">
      {!opponent.connected && !opponent.left && room.match!.phase !== 'result' && (
        <p className="notice" role="status">
          {opponent.name} lost connection.
          {opponent.awayMs !== null && ` You win if they aren't back in ${left(opponent.awayMs)}s.`}
        </p>
      )}
      {seconds !== null && (
        <p className={`clock ${seconds <= 5 ? 'low' : ''} ${hidden ? 'off' : ''}`} role="timer" aria-live="off">
          {seconds}s {room.match!.yourMove ? 'to decide' : 'left'}
        </p>
      )}
    </div>
  );
}

function Unplayed({ v, name }: { v: MatchView; name: string }) {
  return (
    <details className="unplayed">
      <summary>Cards {name} still has</summary>
      <ul>
        {kindsOf(v.opponentUnplayed).map((card) => (
          <li key={card}>
            {countOf(v.opponentUnplayed, card)} × {isShot(card) ? `${card} (${cardName(card)})` : cardName(card)}
          </li>
        ))}
      </ul>
    </details>
  );
}

function Waiting({ title, text }: { title: string; text: string }) {
  return <div className="stage"><h2>{title}</h2><p>{text}</p></div>;
}

function Toss({ v, theirName }: { v: MatchView; theirName: string }) {
  const { caller, landed, winner } = v.toss;
  // Only spin a coin that was seen before it landed.
  const [watched] = useState(v.phase === 'toss');
  const calling = v.phase === 'toss';
  const mine = (calling ? caller : winner) === v.you;
  return (
    <div className="stage">
      <span className={`coin ${calling ? '' : `on-${landed}`} ${watched && !calling ? 'spin' : ''}`} aria-hidden="true">
        <i>H</i><i>T</i>{[-4, -2, 0, 2, 4].map((z) => <b key={z} style={{ transform: `translateZ(${z}px)` }} />)}
      </span>
      {calling
        ? <h2>{mine ? 'Call the toss' : `${theirName} is calling the toss`}</h2>
        : <h2>It's {landed}. {mine ? 'You won the toss' : `${theirName} won the toss`}</h2>}
      {calling && mine && (
        <div className="row" key="call">
          <button className="primary" onClick={() => game.act({ type: 'call', side: 'heads' })}>Heads</button>
          <button className="primary" onClick={() => game.act({ type: 'call', side: 'tails' })}>Tails</button>
        </div>
      )}
      {!calling && (mine ? (
        <div className="row" key="choose">
          <button className="primary" onClick={() => game.act({ type: 'choose', role: 'bat' })}>Bat first</button>
          <button className="primary" onClick={() => game.act({ type: 'choose', role: 'bowl' })}>Bowl first</button>
        </div>
      ) : <p>They're choosing whether to bat or bowl.</p>)}
    </div>
  );
}

function OverChooser({ v, theirName }: { v: MatchView; theirName: string }) {
  const [chosen, setChosen] = useState<Card[]>([]);
  const batting = v.innings.at(-1)!.batting === v.you;
  const over = v.innings.at(-1)!.balls.length / BALLS_PER_OVER + 1;
  const missing = BALLS_PER_OVER - chosen.length;
  const add = (card: Card) => setChosen((c) =>
    c.length < BALLS_PER_OVER && countOf(c, card) < countOf(v.deck, card) ? [...c, card] : c);
  const remove = (card: Card) => setChosen((c) => {
    const i = c.lastIndexOf(card);
    return i < 0 ? c : c.toSpliced(i, 1);
  });
  const fill = () => setChosen((c) => {
    const left = [...v.deck];
    for (const card of c) left.splice(left.indexOf(card), 1);
    const next = [...c];
    while (next.length < BALLS_PER_OVER) next.push(left.splice(Math.floor(Math.random() * left.length), 1)[0]!);
    return next;
  });
  return (
    <div className="chooser">
      <h2>{batting ? `You're batting. Pick 6 shots for over ${over}` : `You're bowling. Pick 6 balls for over ${over}`}</h2>
      <p>{v.deck.length} cards left. Each is used once per innings.</p>
      <p className={`rival ${v.theirMove ? '' : 'done'}`} role="status">
        {v.theirMove ? `${theirName} is choosing too` : `${theirName} has locked in their over`}
      </p>
      <ul className={batting ? 'bats' : 'bowls'}>
        {kindsOf(v.deck).map((card) => {
          const have = countOf(v.deck, card);
          const picked = countOf(chosen, card);
          const name = cardName(card);
          return (
            <li key={card} className={picked ? 'some' : ''}>
              <button className="add" onClick={() => add(card)} aria-disabled={picked === have || missing === 0}
                aria-label={`Add ${cardLabel(card)}. ${picked} of ${have} chosen`}>
                {isShot(card)
                  ? <><Art card={card} thumb /><span className="numeral">{card}</span><span className="card-name">{name}</span></>
                  : <><Art card={card} thumb /><span className="card-name">{name}</span><Strip delivery={card} /></>}
              </button>
              <button className="less" onClick={() => remove(card)} aria-disabled={picked === 0} aria-label={`Remove one ${name}`}>−</button>
              <span className="count" aria-hidden="true"><b>{picked}</b> of {have}</span>
            </li>
          );
        })}
      </ul>
      <div className="row lock">
        <button className="primary" disabled={missing > 0} onClick={() => game.act({ type: 'over', cards: chosen })}>
          {missing > 0 ? `Pick ${missing} more` : 'Lock in this over'}
        </button>
        {missing > 0
          ? <button onClick={fill}>Pick for me</button>
          : <button onClick={() => setChosen([])}>Start again</button>}
      </div>
    </div>
  );
}

/** The two cards in the middle, for one ball: `result` once it is known. Mounted afresh for each ball. */
function Table({ v, theirName, result: last, reveal, arriving, flights }: {
  v: MatchView; theirName: string; result: Ball | undefined; reveal: Reveal | null; arriving: boolean; flights: RefObject<Flights>;
}) {
  const inn = v.innings.at(-1)!;
  const batting = inn.batting === v.you;
  const mine = last ? (batting ? last.shot : last.delivery) : v.picked;
  const theirs = last && (batting ? last.delivery : last.shot);
  const waiting = !last && !v.theirMove;
  // Their card may already be lying there face down.
  const [wasDown, setWasDown] = useState(waiting);
  if (waiting && !wasDown) setWasDown(true);

  const playing = last && reveal?.kind === 'ball' ? reveal.stage : null;
  const turning = playing === 'turning';
  // The column that decided it would give the result away too.
  const against = turning ? undefined : last?.shot;
  const jolt = (bat: boolean) => (bat && playing === 'landed' && last!.out ? 'jolt' : '');
  const ruling = last && reveal?.kind === 'umpire';
  const read = last && (ruling && reveal.stage === 'turning' ? asGiven(last) : last);
  const tone = !read ? 'quiet' : read.out ? 'out' : read.runs >= 4 ? 'big' : '';
  const before = inn.balls.at(-1);

  return (
    <div className="table">
      <div className="ground" aria-hidden="true"><i /></div>
      <figure className={jolt(batting)}>
        {mine === null ? <span className="card slot" /> : (
          <PlayedCard card={mine} against={against} live={reveal !== null}
            from={flights.current.step >= v.step - 1 ? flights.current.from.get(mine) : undefined} />
        )}
        <figcaption>You {state(!v.yourMove, 'have')}</figcaption>
      </figure>
      <figure className={`${jolt(!batting)} ${waiting ? 'locked' : ''}`}>
        {theirs !== undefined || waiting ? (
          <TheirCard arriving={waiting && arriving}>
            <div className={`turner ${playing ? (wasDown ? 'turn' : 'land turn') : waiting ? 'down' : ''}`}>
              {theirs !== undefined && <Face card={theirs} against={against} />}
              {waiting ? <Back label="Face-down card" /> : playing && <Back />}
            </div>
          </TheirCard>
        ) : <span className="card slot" />}
        <figcaption>{theirName} {state(!v.theirMove, 'has')}</figcaption>
      </figure>
      <p key={read?.appeal ?? 'given'} className={`verdict ${tone} ${turning ? 'off' : ''} ${reveal?.stage === 'landed' ? 'stamped' : ''}`}>
        {read ? headline(read) : `Ball ${inn.balls.length + 1}`}
      </p>
      <p className="lockline">{v.phase === 'ball' && !turning && prompt()}</p>
      {ruling && (
        <div className="decision" aria-hidden="true">
          <div className="turner turn">
            <span className={`card ruling ${last.out ? 'out' : ''}`}>{last.out ? 'Out' : 'Not out'}</span>
            <Back />
          </div>
        </div>
      )}
    </div>
  );

  /** What each of you is doing about the ball to come. */
  function state(done: boolean, has: string) {
    if (v.phase !== 'ball') return null;
    return <span className={`state ${done ? 'done' : ''}`}>{done ? `${has} played` : `${has === 'have' ? 'are' : 'is'} choosing`}</span>;
  }

  function prompt() {
    if (!last && before) return `Last ball: ${headline(before)}`;
    return v.yourMove ? 'Play a card.' : `Waiting for ${theirName}.`;
  }
}

/** Their card on the table. It comes in from their side, but only if it was seen being played. */
function TheirCard({ arriving, children }: { arriving: boolean; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (arriving) flyIn(ref.current!);
    // Only on arrival: turning it over must not bring it in again.
  }, []);
  return <div className="played" ref={ref}>{children}</div>;
}

/** Your card on the table. It arrives once: from your hand if it was seen there, or by fading in if the clock played it. */
function PlayedCard({ card, against, live, from }: {
  card: Card; against: Card | undefined; live: boolean; from: DOMRect | undefined;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (from) flyFrom(ref.current!, from);
    else if (live) fadeIn(ref.current!);
    // Only on arrival: the result coming in must not send it off again.
  }, []);
  return <div className="played" ref={ref}><Face card={card} against={against} /></div>;
}

function Hand({ v, flights }: { v: MatchView; flights: RefObject<Flights> }) {
  const ref = useRef<HTMLDivElement>(null);
  const hadFocus = useRef(false);
  const cards = [...(v.over ?? [])].sort(byDeckOrder);
  // The locked card is on the table, not in the hand.
  if (v.picked !== null) cards.splice(cards.indexOf(v.picked), 1);
  const canPlay = v.phase === 'ball' && v.yourMove;
  const over = `${v.innings.length}-${Math.floor(v.innings.at(-1)!.balls.length / BALLS_PER_OVER)}`;
  // Deal only a full hand; coming back from an appeal shows what is left.
  const [dealt, setDealt] = useState<string | null>(null);
  if (cards.length === BALLS_PER_OVER && dealt !== over) setDealt(over);
  const keys = cards.map((card, i) => `${over}-${card}-${i - cards.indexOf(card)}`);

  const play = (i: number) => {
    const card = cards[i];
    const button = ref.current?.children[i];
    if (card === undefined || !button || !canPlay) return;
    if (flights.current.step !== v.step) flights.current = { step: v.step, from: new Map() };
    if (!flights.current.from.has(card)) flights.current.from.set(card, button.getBoundingClientRect());
    game.act({ type: 'play', card });
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.repeat || document.querySelector('dialog[open]')) return;
      play(Number(e.key) - 1);
    };
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  });
  // The played card disappears; keep keyboard focus in the hand.
  useEffect(() => {
    if (hadFocus.current && document.activeElement === document.body) {
      ref.current?.querySelector('button')?.focus();
    }
  }, [cards.length]);

  // The cards that are left slide along to close the gap.
  const places = useRef({ width: 0, at: new Map<string, [number, number]>() });
  const layout = keys.join();
  useLayoutEffect(() => {
    const hand = ref.current!;
    const old = places.current;
    const now = { width: hand.offsetWidth, at: new Map<string, [number, number]>() };
    places.current = now;
    keys.forEach((key, i) => {
      const el = hand.children[i] as HTMLElement;
      const [x, y] = [el.offsetLeft, el.offsetTop];
      now.at.set(key, [x, y]);
      const was = old.width === now.width && old.at.get(key);
      if (was && (was[0] !== x || was[1] !== y)) slideFrom(el, was[0] - x, was[1] - y);
    });
  }, [layout]);

  return (
    <div className="hand" ref={ref} role="group" aria-label="Your cards for this over"
      onFocus={() => { hadFocus.current = true; }}
      onBlur={(e) => { if (e.relatedTarget) hadFocus.current = false; }}>
      {cards.map((card, i) => (
        <button key={keys[i]} className={`play-card ${dealt === over ? 'dealt' : ''}`}
          aria-disabled={!canPlay} aria-label={`Play ${cardLabel(card)}`} onClick={() => play(i)}
          onPointerMove={tilt} onPointerLeave={untilt}>
          <Face card={card} />
        </button>
      ))}
    </div>
  );
}

function Appeal({ v, theirName }: { v: MatchView; theirName: string }) {
  const mine = v.yourMove;
  if (v.phase === 'appeal') {
    return mine ? (
      <div className="stage appeal">
        <h2>Appeal to the third umpire?</h2>
        <p>You get one appeal per match. It's a fifty-fifty pick between Out and Not out.</p>
        <div className="row">
          <button className="primary" onClick={() => game.act({ type: 'appeal', accept: true })}>Appeal</button>
          <button onClick={() => game.act({ type: 'appeal', accept: false })}>Accept the wicket</button>
        </div>
      </div>
    ) : <div className="stage appeal"><h2>{theirName} may appeal</h2><p>They're deciding whether to go to the third umpire.</p></div>;
  }
  return (
    <div className="stage appeal">
      <h2>{mine ? 'Turn over one card' : `${theirName} has appealed`}</h2>
      <p>One says Out, the other Not out.</p>
      <div className="umpire">
        {([0, 1] as const).map((index) => mine ? (
          <button key={index} className="play-card" aria-label={index === 0 ? 'Left card' : 'Right card'}
            onClick={() => game.act({ type: 'pick', index })}><Back label="Face-down card" /></button>
        ) : <Back key={index} label="Face-down card" />)}
      </div>
    </div>
  );
}

function Break({ v, theirName }: { v: MatchView; theirName: string }) {
  const chasing = v.innings[0]!.batting !== v.you;
  return (
    <div className="stage">
      <h2>{chasing ? `You need ${v.target} to win` : `${theirName} needs ${v.target} to win`}</h2>
      <p>{chasing ? 'You bat next' : 'You bowl next'}, with a full deck of 18 cards.</p>
      {v.yourMove
        ? <button className="primary" onClick={() => game.act({ type: 'ready' })}>Start second innings</button>
        : <p>Waiting for {theirName}.</p>}
      {v.yourMove && <p className={`rival ${v.theirMove ? '' : 'done'}`} role="status">{v.theirMove ? `${theirName} isn't ready yet` : `${theirName} is ready`}</p>}
    </div>
  );
}

function Finish({ room, names, them }: { room: RoomView; names: [string, string]; them: Seat }) {
  const v = room.match!;
  const me = room.players[v.you]!;
  const opponent = room.players[them]!;
  const r = v.result!;
  return (
    <div className={`stage finish ${r.winner === v.you ? 'won' : ''}`}>
      <h2>{resultLine(r, v.you, names)}</h2>
      <p className="tally">
        You {room.wins[v.you]}, {names[them]} {room.wins[them]}{room.ties > 0 && `, tied ${room.ties}`}
      </p>
      {opponent.left ? <p>{names[them]} has gone.</p> : (
        <>
          {opponent.wantsRematch && <p role="status">{names[them]} wants a rematch.</p>}
          <button className="primary" disabled={me.wantsRematch} onClick={() => game.send({ t: 'rematch' })}>
            {me.wantsRematch ? `Waiting for ${names[them]}` : 'Rematch'}
          </button>
        </>
      )}
      <button onClick={() => game.send({ t: 'leave' })}>Back to start</button>
    </div>
  );
}
