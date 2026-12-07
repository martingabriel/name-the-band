/** Decorative bouncing equalizer bars (static when reduced motion is preferred). */
export function Equalizer({ className = "" }: { className?: string }) {
  const bars = [0.55, 0.85, 1, 0.7, 0.45];
  return (
    <span aria-hidden="true" className={`flex h-10 items-end gap-1.5 ${className}`}>
      {bars.map((height, i) => (
        <span
          key={i}
          className="eq-bar bg-accent-gradient w-2.5 origin-bottom rounded-full"
          style={{ height: `${height * 100}%`, animationDelay: `${i * -0.23}s` }}
        />
      ))}
    </span>
  );
}
