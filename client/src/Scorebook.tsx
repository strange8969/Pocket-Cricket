import { BALLS_PER_OVER, OVERS } from '../../shared/rules.ts';
import type { InningsView } from '../../shared/view.ts';
import { headline, mark } from './text.ts';

export function Scorebook({ name, innings }: { name: string; innings: InningsView | null }) {
  return (
    <table className="scorebook">
      <caption>
        <span>{name}</span>
        <strong>{innings ? `${innings.runs}/${innings.wickets}` : 'Yet to bat'}</strong>
      </caption>
      <tbody>
        {Array.from({ length: OVERS }, (_, over) => {
          const balls = innings?.balls.slice(over * BALLS_PER_OVER, (over + 1) * BALLS_PER_OVER) ?? [];
          const total = balls.reduce((n, b) => n + b.runs, 0);
          return (
            <tr key={over}>
              <th scope="row">Over {over + 1}</th>
              {Array.from({ length: BALLS_PER_OVER }, (_, i) => {
                const b = balls[i];
                return (
                  <td key={i} className={b ? (b.out ? 'wicket' : b.runs >= 4 ? 'big' : '') : 'empty'}>
                    {b && <span className={`ink ${mark(b).length > 2 ? 'long' : ''}`} role="img" aria-label={headline(b)}><span>{mark(b)}</span></span>}
                  </td>
                );
              })}
              <td className="over-total">{balls.length > 0 && total}</td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
