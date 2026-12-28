// The whole game for someone who has never seen cricket. Every number and card count is read from the rules.
import { Fragment, useRef, type ReactNode } from 'react';
import {
  APPEALS_PER_MATCH, BALLS, BALLS_PER_OVER, CLOCKS, DELIVERIES, DELIVERY_COUNTS, OVERS, RESULTS, SHOTS, SHOT_COUNTS, WICKETS,
  battingDeck, bowlingDeck, overturnedRuns, type Card, type Delivery, type Shot,
} from '../../shared/rules.ts';
import { Back, Face, countOf, kindsOf } from './cards.tsx';
import poster from './media/how-to-play.jpg';
import video from './media/how-to-play.mp4';
import { calm } from './motion.ts';
import { DELIVERY_NAMES, SHOT_NAMES, plural } from './text.ts';

const DECK = battingDeck().length;

/** "3 or 6", "1, 2 or 3". */
const oneOf = (items: readonly (string | number)[], word = 'or') =>
  items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} ${word} ${items.at(-1)}`;
const shotsWhere = (test: (shot: Shot) => boolean) => SHOTS.filter(test);
const outTo = (d: Delivery) => oneOf(shotsWhere((s) => RESULTS[d][s] === 'OUT'));

const WHAT_IT_DOES: Record<Delivery, string> = {
  normal: 'No tricks. The batter scores exactly what their shot says.',
  caught: `The big hit goes to a fielder. A ${outTo('caught')} is a wicket. Any other shot scores as normal.`,
  runout: `The batter is still running when the ball hits the stumps. A ${outTo('runout')} is a wicket. Any other shot scores as normal.`,
  spin: `The ball turns and small shots miss it. A ${oneOf(shotsWhere((s) => s > 0 && RESULTS.spin[s] === 0))} scores nothing. Bigger shots score as normal.`,
  bye: `The ball slips past everyone, so the shot itself doesn't count. A 0 scores ${RESULTS.bye[0]}. Any other shot scores ${RESULTS.bye[1]}.`,
  bowled: `The ball hits the stumps. Every shot is a wicket except a ${oneOf(shotsWhere((s) => RESULTS.bowled[s] !== 'OUT'))}.`,
  noball: `The bowler broke the rules, so the batter can't be out and gets extra: ${RESULTS.noball[0]} plus double the shot. A 6 scores ${RESULTS.noball[6]}.`,
};

const TERMS: [string, string][] = [
  ['Run', 'One point.'],
  ['Ball', 'One turn. You each play one card.'],
  ['Over', `A set of ${BALLS_PER_OVER} balls.`],
  ['Wicket', 'The batter is out. That ball scores nothing.'],
  ['Innings', `One side's whole turn at batting: up to ${OVERS} overs.`],
  ['Target', "One more run than the first side scored. It's what the second side needs to win."],
];

/** One over for the worked example. Only the cards are chosen here; the scores come from the rules. */
const EXAMPLE: [Shot, Delivery, string][] = [
  [1, 'normal', 'A plain ball, so the shot counts.'],
  [4, 'normal', 'Another plain ball, and a big shot.'],
  [2, 'spin', 'Spin beats a small shot.'],
  [0, 'bye', 'A block looks dull, but the ball slips past everyone.'],
  [6, 'caught', 'Too greedy. The bowler guessed a six was coming.'],
  [3, 'noball', "The bowler's gift: a wicket isn't possible."],
];

/** The example with its running score. */
function played() {
  let runs = 0;
  let wickets = 0;
  return EXAMPLE.map(([shot, delivery, why]) => {
    const result = RESULTS[delivery][shot];
    if (result === 'OUT') wickets++;
    else runs += result;
    return { shot, delivery, why, result, score: `${runs}/${wickets}` };
  });
}

function CardSet({ who, cards }: { who: string; cards: Card[] }) {
  return (
    <ul className="card-set" aria-label={`The ${who}'s ${cards.length} cards`}>
      {kindsOf(cards).map((card) => (
        <li key={card}><Face card={card} /><strong className="times">×{countOf(cards, card)}</strong></li>
      ))}
    </ul>
  );
}

function ResultsTable() {
  return (
    <table className="results">
      <caption>Find the bowler's card on the left and the batter's shot along the top. W is a wicket.</caption>
      <thead><tr><th scope="col">Card</th>{SHOTS.map((s) => <th key={s} scope="col">{s}</th>)}</tr></thead>
      <tbody>
        {DELIVERIES.map((d) => (
          <tr key={d}>
            <th scope="row">{DELIVERY_NAMES[d]}</th>
            {SHOTS.map((s) => {
              const r = RESULTS[d][s];
              return <td key={s} className={r === 'OUT' ? 'is-out' : ''}>{r === 'OUT' ? 'W' : r}</td>;
            })}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

const rest = DECK - BALLS_PER_OVER;

const SECTIONS: [title: string, body: ReactNode][] = [
  ['The aim', (
    <>
      <p>Score more runs than the other player. One of you bats and tries to score. The other bowls and tries to stop them. Then you swap.</p>
      <p>On every ball you both secretly choose a card and turn them over together. The two cards decide what happens. It's a guessing game: what will they play next?</p>
      <h4>Six cricket words</h4>
      <dl className="terms">{TERMS.map(([word, means]) => <Fragment key={word}><dt>{word}</dt><dd>{means}</dd></Fragment>)}</dl>
    </>
  )],
  ['Your cards', (
    <>
      <p>You each get {DECK} cards. The batter's cards are shots, and the number is how many runs the shot is worth.</p>
      <h4>The batter's {battingDeck().length}</h4>
      <CardSet who="batter" cards={battingDeck()} />
      <p>The bowler's cards decide what becomes of the shot. The top row of the strip is the batter's shot, and the result is below it.</p>
      <h4>The bowler's {bowlingDeck().length}</h4>
      <CardSet who="bowler" cards={bowlingDeck()} />
      <p>Each card is used once per innings. You swap jobs after the first innings and get a full new set of {DECK} for the other job.</p>
    </>
  )],
  ['The match', (
    <ol className="steps">
      <li><b>Toss.</b> One of you calls heads or tails. Whoever wins the toss chooses to bat or bowl first.</li>
      <li><b>Pick over 1.</b> Secretly choose {BALLS_PER_OVER} of your {DECK} cards.</li>
      <li><b>Play {BALLS_PER_OVER} balls,</b> one card each per ball, until those {BALLS_PER_OVER} are gone.</li>
      <li><b>Pick over 2.</b> Choose {BALLS_PER_OVER} of the {rest} you have left, and play them.</li>
      <li><b>Play over 3.</b> Your last {rest - BALLS_PER_OVER} cards are over {OVERS}, so there is nothing to choose.</li>
      <li><b>Swap.</b> The bowler now bats, with a full new set.</li>
      <li><b>Chase.</b> The second side tries to reach the target.</li>
    </ol>
  )],
  ['One ball', (
    <>
      <ol className="steps">
        <li>Choose a card from the {BALLS_PER_OVER} you picked for this over.</li>
        <li>It goes on the table. The other player sees that you have played, but only the back of the card.</li>
        <li>Once you have both played, the cards turn over.</li>
        <li>Find the batter's shot in the top row of the bowler's card. The result is right below it: a number of runs, or W for a wicket.</li>
      </ol>
      <div className="one-ball">
        <figure><Back label="Face-down card" /><figcaption>What they see first</figcaption></figure>
        <figure><Face card={3} /><figcaption>The shot</figcaption></figure>
        <figure><Face card="caught" against={3} /><figcaption>{RESULTS.caught[3] === 'OUT' ? 'Out!' : plural(RESULTS.caught[3], 'run')}</figcaption></figure>
      </div>
    </>
  )],
  ['Bowling cards', (
    <>
      <dl className="does">
        {DELIVERIES.map((d) => (
          <Fragment key={d}><dt>{DELIVERY_NAMES[d]} <span>×{DELIVERY_COUNTS[d]}</span></dt><dd>{WHAT_IT_DOES[d]}</dd></Fragment>
        ))}
      </dl>
      <ResultsTable />
    </>
  )],
  ['An example over', (
    <>
      <p>The score is written as runs, then wickets. The side starts at 0/0.</p>
      <ol className="example">
        {played().map((b, i) => (
          <li key={i}>
            <p>
              <b>{SHOT_NAMES[b.shot]} ({b.shot}) against {DELIVERY_NAMES[b.delivery]}:</b>{' '}
              {b.result === 'OUT' ? 'wicket' : plural(b.result, 'run')}. {b.why}
            </p>
            <strong>{b.score}</strong>
          </li>
        ))}
      </ol>
    </>
  )],
  ['Third umpire', (
    <>
      <p>
        The umpire is the referee. When you lose a wicket you can ask the third umpire to look again.
        You get {plural(APPEALS_PER_MATCH, 'appeal')} per match, so choose your moment.
      </p>
      <p>You turn over one of two hidden cards. One says Out and the other says Not out, so the chance is 50/50.</p>
      <p><b>Not out:</b> the wicket is cancelled and you score your shot. A 6 that was caught becomes {overturnedRuns(6)} runs.</p>
      <p><b>Out:</b> the wicket stands and your appeal is gone.</p>
    </>
  )],
  ['How it ends', (
    <>
      <p>An innings ends when any of these happens:</p>
      <ul className="dots">
        <li>all {BALLS} balls have been played</li>
        <li>{plural(WICKETS, 'wicket')} have fallen</li>
        <li>the second side reaches the target</li>
      </ul>
      <p>If the side batting second reaches the target, it wins by the wickets it has left. If it falls short, the side that batted first wins by the difference in runs. Equal scores are a tie.</p>
    </>
  )],
  ['Clocks and leaving', (
    <>
      <p>Against a person, every decision has a clock:</p>
      <dl className="terms">
        <dt>Pick an over</dt><dd>{CLOCKS.over} seconds</dd>
        <dt>Play a ball</dt><dd>{CLOCKS.ball} seconds</dd>
        <dt>Toss, bat or bowl, appeal</dt><dd>{CLOCKS.short} seconds each</dd>
        <dt>Break between innings</dt><dd>{CLOCKS.break} seconds</dd>
      </dl>
      <p>If time runs out, the game plays for you. It picks at random, and it turns down an appeal. There is no clock against the computer.</p>
      <p>If you lose connection, open the page again to carry on. Staying away for {CLOCKS.away} seconds against a person loses the match, and so does pressing Leave.</p>
    </>
  )],
  ['Tips', (
    <ul className="dots">
      <li>Spread your sixes out. You only have {SHOT_COUNTS[6]}, and the bowler knows it.</li>
      <li>A 0 is never a wicket. Play one when you expect a Clean Bowled.</li>
      <li>When bowling, save {DELIVERY_NAMES.caught} for a moment when the batter needs a big shot.</li>
      <li>Open "Cards they still have" during a match to see what is left to come.</li>
      <li>Keep your appeal for a wicket that hurts: your last one, or a big shot.</li>
      <li>On a computer, press 1 to {BALLS_PER_OVER} to play a card from your hand.</li>
    </ul>
  )],
];

export function HowToPlay() {
  const ref = useRef<HTMLDivElement>(null);
  const jump = (i: number) => {
    const heading = ref.current?.querySelectorAll<HTMLElement>('section > h3')[i];
    heading?.scrollIntoView({ behavior: calm() ? 'auto' : 'smooth', block: 'start' });
    heading?.focus({ preventScroll: true });
  };
  return (
    <div className="help" ref={ref}>
      <h2>How to play</h2>
      <p>New to cricket? Start here. Watch the one-minute video, or read the guide below in about three.</p>
      {/* Its captions are part of the picture, and the guide says everything it does. */}
      <video controls playsInline preload="none" poster={poster} src={video} width={720} height={1280} aria-label="How to play, a one-minute video" />
      <nav aria-label="Sections">
        {SECTIONS.map(([title], i) => <button key={title} onClick={() => jump(i)}>{title}</button>)}
      </nav>
      {SECTIONS.map(([title, body]) => (
        <section key={title}><h3 tabIndex={-1}>{title}</h3>{body}</section>
      ))}
    </div>
  );
}
