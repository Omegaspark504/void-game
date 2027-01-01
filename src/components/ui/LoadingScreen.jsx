import { useProgress } from '@react-three/drei';
import { useEffect, useState } from 'react';

export default function LoadingScreen() {
  const { progress, active } = useProgress();
  const [gone, setGone] = useState(false);
  useEffect(() => {
    if (!active && progress >= 100) {
      const t = setTimeout(() => setGone(true), 600);
      return () => clearTimeout(t);
    }
    return undefined;
  }, [active, progress]);
  if (gone) return null;
  return (
    <div className={`loading ${!active && progress >= 100 ? 'done' : ''}`}>
      <div className="loading-title">VOID</div>
      <div className="loading-bar"><i style={{ transform: `scaleX(${progress / 100})` }} /></div>
      <div className="loading-text">{Math.round(progress)}%</div>
    </div>
  );
}
