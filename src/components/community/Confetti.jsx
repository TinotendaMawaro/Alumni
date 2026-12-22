import { useMemo } from 'react';

// Pure-CSS confetti burst — no dependencies. Render it briefly after a
// celebratory moment (e.g. joining the Community).
const COLORS = ['#facc15', '#a855f7', '#34d399', '#f472b6', '#38bdf8', '#fb7185'];

const Confetti = ({ pieces = 80 }) => {
  const bits = useMemo(
    () =>
      Array.from({ length: pieces }, (_, i) => ({
        id: i,
        left: Math.random() * 100,
        delay: Math.random() * 0.6,
        duration: 2 + Math.random() * 1.8,
        color: COLORS[i % COLORS.length],
        size: 6 + Math.random() * 8,
        rotate: Math.random() * 360,
      })),
    [pieces]
  );

  return (
    <div className="confetti-root" aria-hidden="true">
      {bits.map((b) => (
        <span
          key={b.id}
          className="confetti-bit"
          style={{
            left: `${b.left}%`,
            width: `${b.size}px`,
            height: `${b.size * 0.4}px`,
            background: b.color,
            animationDelay: `${b.delay}s`,
            animationDuration: `${b.duration}s`,
            transform: `rotate(${b.rotate}deg)`,
          }}
        />
      ))}
    </div>
  );
};

export default Confetti;
