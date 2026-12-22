// Icon registry for user-chosen icons (channels) and reactions.
// Values stored in the database are short keys ("briefcase"); channels
// created before icons existed stored an emoji, which LEGACY_EMOJI maps.

import {
  MessagesSquare, Briefcase, GraduationCap, ChefHat, Hotel, Plane, Trophy, PartyPopper,
  BookOpen, Lightbulb, HeartHandshake, Heart, Rocket, Landmark, Camera, Coffee,
  ThumbsUp, Flame, Sparkles,
} from 'lucide-react';

export const CHANNEL_ICONS = {
  chat: { icon: MessagesSquare, tone: 'purple', label: 'Chat' },
  briefcase: { icon: Briefcase, tone: 'sky', label: 'Careers' },
  graduation: { icon: GraduationCap, tone: 'indigo', label: 'Learning' },
  chef: { icon: ChefHat, tone: 'amber', label: 'Culinary' },
  hotel: { icon: Hotel, tone: 'emerald', label: 'Hospitality' },
  plane: { icon: Plane, tone: 'sky', label: 'Travel' },
  trophy: { icon: Trophy, tone: 'gold', label: 'Wins' },
  party: { icon: PartyPopper, tone: 'rose', label: 'Social' },
  book: { icon: BookOpen, tone: 'indigo', label: 'Reading' },
  idea: { icon: Lightbulb, tone: 'gold', label: 'Ideas' },
  network: { icon: HeartHandshake, tone: 'emerald', label: 'Networking' },
  rocket: { icon: Rocket, tone: 'purple', label: 'Startups' },
  finance: { icon: Landmark, tone: 'slate', label: 'Finance' },
  camera: { icon: Camera, tone: 'rose', label: 'Media' },
  coffee: { icon: Coffee, tone: 'amber', label: 'Coffee' },
  heart: { icon: Heart, tone: 'rose', label: 'Wellbeing' },
};

const LEGACY_EMOJI = {
  '💬': 'chat', '💼': 'briefcase', '🎓': 'graduation', '🍽️': 'chef', '🍽': 'chef', '🏨': 'hotel',
  '✈️': 'plane', '✈': 'plane', '⚽': 'trophy', '🎉': 'party', '📚': 'book', '💡': 'idea',
  '🤝': 'network', '❤️': 'heart', '❤': 'heart',
};

export const channelIcon = (value) => CHANNEL_ICONS[value] || CHANNEL_ICONS[LEGACY_EMOJI[value]] || CHANNEL_ICONS.chat;

// Reactions keep their original stored values (emoji) for compatibility
// with existing rows, but render as icons.
export const REACTION_ICONS = {
  '👍': { icon: ThumbsUp, label: 'Like', color: 'text-sky-300', fill: false },
  '❤️': { icon: Heart, label: 'Love', color: 'text-rose-400', fill: true },
  '🎉': { icon: PartyPopper, label: 'Celebrate', color: 'text-amber-300', fill: false },
  '👏': { icon: Sparkles, label: 'Inspiring', color: 'text-yellow-300', fill: false },
  '🔥': { icon: Flame, label: 'Hot', color: 'text-orange-400', fill: false },
};

export const reactionIcon = (value) => REACTION_ICONS[value] || REACTION_ICONS['👍'];
