import { DELIVERY_COUNTS, RESULTS, SHOTS, SHOT_COUNTS, type Card, type Delivery } from '../../shared/rules.ts';
import { Art, BackArt } from './art.tsx';
import { cardLabel, cardName, isShot } from './text.ts';

export const kindsOf = (cards: readonly Card[]): Card[] => [...new Set(cards)].sort(byDeckOrder);
export const countOf = (cards: readonly Card[], card: Card) => cards.filter((c) => c === card).length;
const ORDER: Card[] = [...(Object.keys(SHOT_COUNTS).map(Number) as Card[]), ...(Object.keys(DELIVERY_COUNTS) as Card[])];
export const byDeckOrder = (a: Card, b: Card) => ORDER.indexOf(a) - ORDER.indexOf(b);

/** The result of a delivery against each shot, so nobody has to memorise the table. */
export function Strip({ delivery, hit }: { delivery: Delivery; hit?: Card | undefined }) {
  return (
    <span className="strip" aria-hidden="true">
      {SHOTS.map((shot) => {
        const r = RESULTS[delivery][shot];
        return (
          <span key={shot} className={`${r === 'OUT' ? 'is-out' : ''} ${hit === shot ? 'is-hit' : ''}`}>
            <i>{shot}</i><b>{r === 'OUT' ? 'W' : r}</b>
          </span>
        );
      })}
    </span>
  );
}

export function Face({ card, against }: { card: Card; against?: Card | undefined }) {
  return isShot(card) ? (
    <span className="card bat" role="img" aria-label={cardLabel(card)}>
      <Art card={card} />
      <span className="numeral" aria-hidden="true">{card}</span>
      <span className="card-name" aria-hidden="true">{cardName(card)}</span>
    </span>
  ) : (
    <span className="card bowl" role="img" aria-label={cardLabel(card)}>
      <span className="card-name" aria-hidden="true">{cardName(card)}</span>
      <Art card={card} />
      <Strip delivery={card} hit={against} />
    </span>
  );
}

/** Without a label it is only the reverse of a card that is being turned over. */
export function Back({ label }: { label?: string }) {
  return (
    <span className="card back" {...(label ? { role: 'img', 'aria-label': label } : { 'aria-hidden': true })}>
      <BackArt />
    </span>
  );
}
