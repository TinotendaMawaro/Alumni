import { avatarGradient, initialsOf } from '../../data/community';

const SIZES = { sm: 'w-8 h-8 text-[11px]', md: 'w-10 h-10 text-xs', lg: 'w-12 h-12 text-sm' };

const Avatar = ({ name, email, size = 'md' }) => (
  <span
    className={`${SIZES[size]} rounded-full bg-gradient-to-br ${avatarGradient(email || name || '')} text-white font-black flex items-center justify-center flex-shrink-0 shadow-inner`}
    aria-hidden="true"
  >
    {initialsOf(name)}
  </span>
);

export default Avatar;
