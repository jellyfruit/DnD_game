import { render } from 'preact';
import { App } from './components/App';
import './styles.css';
import './game.css';
import './tiles.css';
import './beats.css';
import './phone.css';
import './layout.css';
import './tray.css';
import './party.css';
import './fight.css';
import './story.css';
import './room.css';

const root = document.getElementById('app');
if (root) render(<App />, root);
