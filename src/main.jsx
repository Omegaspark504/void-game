import { createRoot } from 'react-dom/client';
import App from './App';
import { preloadModels } from './components/game/models';
import './styles/global.css';
import './styles/menu.css';
import './styles/hud.css';

preloadModels();
createRoot(document.getElementById('root')).render(<App />);
