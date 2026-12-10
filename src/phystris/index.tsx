import {useEffect,useRef} from 'react';
import {mount} from './app.mjs';
import shell from './shell.html?raw';
import './style.css';

export default function PhysTris() {
  const root=useRef<HTMLDivElement>(null);
  useEffect(()=>root.current ? mount(root.current) : undefined,[]);
  return <div ref={root} className="phystris" dangerouslySetInnerHTML={{__html:shell}}/>;
}
