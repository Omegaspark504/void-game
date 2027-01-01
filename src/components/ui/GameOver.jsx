import { useGameStore } from '../../store/gameStore';
import { uiSound } from './uiSound';
import Blade, { useCountUp } from './Blade';

export default function GameOver() {
  const { result, records, startGame, quitToMenu } = useGameStore();
  const score = useCountUp(result?.score ?? 0, 1300, 350);
  if (!result) return null;
  const rows = [
    ['WAVES SURVIVED', result.wavesSurvived],
    ['ENEMIES DESTROYED', result.enemies],
    ['ASTEROIDS DESTROYED', result.asteroids],
    ['HIGHEST COMBO', result.maxCombo],
    ['ACCURACY', `${Math.round(result.accuracy * 100)}%`],
  ];
  return (
    <Blade title="SHIP DESTROYED" tone="danger" width={560} className="gameover-blade">
      <div className="big-number">
        <span>FINAL SCORE</span>
        <b>{score.toLocaleString()}</b>
        {result.newBest
          ? <em className="new-best">NEW HIGH SCORE</em>
          : <em>BEST {records.highScore.toLocaleString()}</em>}
      </div>
      <div className="line-stats">
        {rows.map(([k, v]) => <div key={k}><span>{k}</span><b>{v}</b></div>)}
      </div>
      <nav className="menu-list blade-actions">
        <button className="menu-item primary" onClick={() => startGame(false)} {...uiSound}><span className="menu-label">RESTART</span></button>
        <button className="menu-item" onClick={quitToMenu} {...uiSound}><span className="menu-label">MAIN MENU</span></button>
      </nav>
    </Blade>
  );
}
