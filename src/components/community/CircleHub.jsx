import { useState } from 'react';
import { Newspaper, Hash, CalendarDays } from 'lucide-react';
import CommunityFeed from './CommunityFeed';
import StatusBar from './StatusBar';
import ChannelsPanel from './ChannelsPanel';
import MeetingsPanel from './MeetingsPanel';

const TABS = [
  { id: 'feed', label: 'Feed', icon: Newspaper },
  { id: 'channels', label: 'Channels', icon: Hash },
  { id: 'meetings', label: 'Meetings', icon: CalendarDays },
];

/** The Alumni Circle: statuses + feed, channels and meetings. */
const CircleHub = ({ viewer, onToast }) => {
  const [tab, setTab] = useState('feed');

  return (
    <div className="space-y-4">
      <div className="glass rounded-2xl border border-white/10 p-1 flex gap-1">
        {TABS.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            className={`flex-1 flex items-center justify-center gap-1.5 py-2 rounded-xl text-xs font-bold transition ${
              tab === id ? 'bg-yellow-400 text-purple-950 shadow' : 'text-slate-300 hover:bg-white/10'
            }`}
          >
            <Icon className="w-4 h-4" /> {label}
          </button>
        ))}
      </div>

      {tab === 'feed' && (
        <>
          <StatusBar viewer={viewer} onToast={onToast} />
          <CommunityFeed viewer={viewer} onToast={onToast} />
        </>
      )}
      {tab === 'channels' && <ChannelsPanel viewer={viewer} onToast={onToast} />}
      {tab === 'meetings' && <MeetingsPanel viewer={viewer} onToast={onToast} />}
    </div>
  );
};

export default CircleHub;
