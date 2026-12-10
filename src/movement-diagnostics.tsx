import {useState} from 'react';

export function MovementDiagnostics({read}:{read:()=>Record<string,unknown>}) {
  const [report,setReport] = useState('');
  const [status,setStatus] = useState('');
  function capture() {
    const text = JSON.stringify(read(),(_,value) =>
      typeof value==='number' && Number.isFinite(value) ? Math.round(value*1000)/1000 : value,2);
    setReport(text);
    setStatus('');
    return text;
  }
  return <details className="diagnostics" onToggle={event=>{ if (event.currentTarget.open) capture(); }}>
    <summary>Developer movement diagnostics</summary>
    <p>Local measurements only. The report contains joint confidence and normalized movement, without camera images or landmark coordinates.</p>
    <div className="controls">
      <button onClick={capture}>Capture current checks</button>
      <button onClick={() => {
        const text = report || capture();
        void navigator.clipboard.writeText(text).then(()=>setStatus('Copied.'))
          .catch(()=>setStatus('Select and copy the report below.'));
      }}>Copy movement report</button>
    </div>
    {report && <textarea aria-label="Movement diagnostics report" readOnly value={report} rows={12} style={{width:'100%'}}/>}
    <p role="status">{status}</p>
  </details>;
}
