import {createRoot} from 'react-dom/client';
import {Shell} from './arena';
import './style.css';
import './arena.css';
import './arcade.css';

createRoot(document.getElementById('root')!).render(<Shell/>);
