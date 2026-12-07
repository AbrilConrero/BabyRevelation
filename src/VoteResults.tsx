import { useId } from 'react';
import './vote-results.css';

export type VoteCounts = { girl: number; boy: number };

export function VoteResults({ counts, closed = false }: { counts: VoteCounts; closed?: boolean }) {
  const headingId = useId();
  const total = counts.girl + counts.boy;
  const girlShare = total ? counts.girl / total * 100 : 0;
  const boyShare = total ? 100 - girlShare : 0;
  // Complementary rounded percentages always add up to 100 when there are votes.
  const girlPercent = Math.round(girlShare);
  const boyPercent = total ? 100 - girlPercent : 0;
  const number = new Intl.NumberFormat('es-AR');

  return <figure className="vote-results" aria-labelledby={headingId}>
    <figcaption className="vote-results-heading">
      <div>
        <span className="section-kicker">LAS CORAZONADAS DE TODOS</span>
        <h2 id={headingId}>{closed ? 'Así quedaron las predicciones' : 'Así van las predicciones'}</h2>
        <p>{closed ? 'La votación cerró. ¡Gracias por sumar tu intuición!' : '¿Niña o niño? Mirá qué dice nuestra gente.'}</p>
      </div>
      <div className="vote-results-total">
        <strong>{number.format(total)}</strong>
        <span>{total === 1 ? 'voto en total' : 'votos en total'}</span>
      </div>
    </figcaption>
    <div className="vote-results-bar" aria-hidden="true">
      <span className="vote-results-segment girl" style={{ width: `${girlShare}%` }} />
      <span className="vote-results-segment boy" style={{ width: `${boyShare}%` }} />
    </div>
    <dl className="vote-results-legend" aria-live="polite" aria-atomic="true">
      {([
        { choice: 'girl', label: 'Niña', percent: girlPercent },
        { choice: 'boy', label: 'Niño', percent: boyPercent },
      ] as const).map(({ choice, label, percent }) => <div key={choice} className={`vote-results-option ${choice}`}>
        <dt><span className="vote-results-dot" aria-hidden="true" />{label}</dt>
        <dd>
          <strong className="vote-results-percent">{percent}<span> %</span></strong>
          <span className="vote-results-count">{number.format(counts[choice])} {counts[choice] === 1 ? 'voto' : 'votos'}</span>
        </dd>
      </div>)}
    </dl>
    <p className="vote-results-note">{total === 0
      ? closed ? 'La votación cerró sin predicciones.' : 'Todavía no hay votos. ¡Tu corazonada puede ser la primera!'
      : 'Cada voto es una corazonada. La sorpresa la comparten Daniela y Luciano.'}</p>
  </figure>;
}
