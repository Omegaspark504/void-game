import { useGameStore } from '../../store/gameStore';
import Blade, { useCountUp } from './Blade';

// Personal bests and lifetime totals, saved locally.
export default function Records() {
  const { goto, records } = useGameStore();
  const best = useCountUp(records.highScore, 1100);
  const rows = [
    ['WAVES CLEARED', records.bestWave],
    ['BEST COMBO', records.bestCombo],
    ['TOTAL KILLS', records.totalKills.toLocaleString()],
    ['RUNS', records.runs],
  ];
  return (
    <Blade title="RECORDS" onBack={() => goto('menu')} width={520}>
      <div className="big-number">
        <span>HIGH SCORE</span>
        <b>{best.toLocaleString()}</b>
      </div>
      <div className="line-stats">
        {rows.map(([k, v]) => <div key={k}><span>{k}</span><b>{v}</b></div>)}
      </div>
    </Blade>
  );
}
