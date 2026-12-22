// =====================================================================
// IconTile — the one way the app shows a "feature" icon: a lucide icon
// on a soft gradient tile with an inner highlight. Keeps every icon in
// the Community consistent (same stroke, radius, glow) and premium-looking.
// =====================================================================

export const TILE_TONES = {
  purple: 'from-purple-500 to-fuchsia-500 shadow-purple-900/40',
  gold: 'from-amber-400 to-yellow-300 shadow-amber-900/40 text-purple-950',
  sky: 'from-sky-500 to-cyan-400 shadow-sky-900/40',
  emerald: 'from-emerald-500 to-teal-400 shadow-emerald-900/40',
  rose: 'from-rose-500 to-pink-400 shadow-rose-900/40',
  amber: 'from-orange-500 to-amber-400 shadow-orange-900/40',
  indigo: 'from-indigo-500 to-violet-400 shadow-indigo-900/40',
  slate: 'from-slate-600 to-slate-500 shadow-black/40',
};

const SIZES = {
  xs: { box: 'w-6 h-6 rounded-lg', icon: 'w-3.5 h-3.5' },
  sm: { box: 'w-8 h-8 rounded-xl', icon: 'w-4 h-4' },
  md: { box: 'w-10 h-10 rounded-xl', icon: 'w-5 h-5' },
  lg: { box: 'w-12 h-12 rounded-2xl', icon: 'w-6 h-6' },
  xl: { box: 'w-16 h-16 rounded-2xl', icon: 'w-8 h-8' },
};

const IconTile = ({ icon: Icon, tone = 'purple', size = 'md', className = '' }) => {
  const s = SIZES[size] || SIZES.md;
  const toneCls = TILE_TONES[tone] || TILE_TONES.purple;
  return (
    <span
      className={`relative inline-flex items-center justify-center flex-shrink-0 bg-gradient-to-br ${toneCls} ${
        toneCls.includes('text-') ? '' : 'text-white'
      } shadow-lg ring-1 ring-inset ring-white/20 ${s.box} ${className}`}
    >
      <span className="absolute inset-x-1 top-0.5 h-1/2 rounded-[inherit] bg-gradient-to-b from-white/25 to-transparent pointer-events-none" />
      {Icon && <Icon className={`relative ${s.icon}`} strokeWidth={1.9} />}
    </span>
  );
};

export default IconTile;
