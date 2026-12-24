import type {ReactNode} from 'react';

/** Score ticket shared by every game: status, title, score, facts, then one primary action. */
export function ResultTicket({chip,title,score,unit,record,facts,children,actions,className='',label='Results'}:{
  chip:string;title:string;score:ReactNode;unit:string;record?:ReactNode;facts:[string,ReactNode][];
  children?:ReactNode;actions:ReactNode;className?:string;label?:string;
}) {
  return <section className={'results-frame '+className} aria-label={label}>
    <div className="score-ticket">
      <header><h1>{title}</h1><span className="chip">{chip}</span></header>
      {record}
      <p className="result-count">{score}</p><p className="result-unit">{unit}</p>
      <dl className="result-facts">{facts.map(([name,value])=><div key={name}><dt>{name}</dt><dd>{value}</dd></div>)}</dl>
      {children}
      <div className="result-actions">{actions}</div>
    </div>
  </section>;
}
