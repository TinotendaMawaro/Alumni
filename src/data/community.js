// Shared constants for the Alumni Circle community feature.
import {
  MessagesSquare, Trophy, Briefcase, CalendarDays, HelpCircle, Megaphone, Lightbulb,
} from 'lucide-react';

// Ids are stored on posts, so existing ids ('general', 'jobs', …) are kept.
export const CATEGORIES = [
  { id: 'general', label: 'Discussion', icon: MessagesSquare, tone: 'purple', hint: 'Industry talk, ideas & conversation' },
  { id: 'jobs', label: 'Opportunities', icon: Briefcase, tone: 'sky', hint: 'Jobs, referrals, gigs & leads' },
  { id: 'advice', label: 'Career Advice', icon: Lightbulb, tone: 'indigo', hint: 'Ask for or share professional advice' },
  { id: 'wins', label: 'Wins', icon: Trophy, tone: 'amber', hint: 'Promotions, launches & achievements' },
  { id: 'events', label: 'Events', icon: CalendarDays, tone: 'emerald', hint: 'Conferences, meetups & reunions' },
  { id: 'questions', label: 'Questions', icon: HelpCircle, tone: 'rose', hint: 'Ask the community' },
  { id: 'announcement', label: 'Announcement', icon: Megaphone, tone: 'gold', hint: 'Official notice (admin)' },
];

export const CATEGORY_MAP = Object.fromEntries(CATEGORIES.map((c) => [c.id, c]));

// Categories a normal member may post in (announcements are admin-only).
export const MEMBER_CATEGORIES = CATEGORIES.filter((c) => c.id !== 'announcement');

// Stored values; rendered as icons via data/icons.js.
export const REACTIONS = ['👍', '❤️', '🎉', '👏', '🔥'];

// Tailwind class sets per category tone (chips / accents).
export const TONE_CLASSES = {
  purple: 'bg-purple-500/15 text-purple-200 border-purple-400/30',
  amber: 'bg-amber-500/15 text-amber-200 border-amber-400/30',
  sky: 'bg-sky-500/15 text-sky-200 border-sky-400/30',
  emerald: 'bg-emerald-500/15 text-emerald-200 border-emerald-400/30',
  rose: 'bg-rose-500/15 text-rose-200 border-rose-400/30',
  indigo: 'bg-indigo-500/15 text-indigo-200 border-indigo-400/30',
  gold: 'bg-yellow-400/15 text-yellow-200 border-yellow-400/40',
};

// Deterministic gradient for a member avatar based on their name/email.
export const avatarGradient = (seed = '') => {
  const palettes = [
    'from-purple-500 to-fuchsia-400',
    'from-amber-500 to-yellow-300',
    'from-sky-500 to-cyan-300',
    'from-emerald-500 to-teal-300',
    'from-rose-500 to-pink-400',
    'from-indigo-500 to-purple-400',
  ];
  let h = 0;
  for (let i = 0; i < seed.length; i += 1) h = (h * 31 + seed.charCodeAt(i)) >>> 0;
  return palettes[h % palettes.length];
};

export const initialsOf = (name = '') =>
  name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || '')
    .join('') || '?';

export const timeAgo = (date) => {
  const d = new Date(date).getTime();
  if (!Number.isFinite(d)) return '';
  const s = Math.floor((Date.now() - d) / 1000);
  if (s < 60) return 'just now';
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ago`;
  const days = Math.floor(h / 24);
  if (days < 7) return `${days}d ago`;
  return new Date(date).toLocaleDateString();
};
