import { useState } from 'react';
import { MessagesSquare, Briefcase, Store, Hash, CalendarDays } from 'lucide-react';
import CommunityFeed from './CommunityFeed';
import StatusBar from './StatusBar';
import ChannelsPanel from './ChannelsPanel';
import MeetingsPanel from './MeetingsPanel';
import OpportunitiesPanel from './OpportunitiesPanel';
import MarketplacePanel from './MarketplacePanel';

const TABS = [
  { id: 'feed', label: 'Discuss', icon: MessagesSquare },
  { id: 'opportunities', label: 'Opportunities', icon: Briefcase },
  { id: 'market', label: 'Marketplace', icon: Store },
  { id: 'channels', label: 'Channels', icon: Hash },
  { id: 'meetings', label: 'Meetings', icon: CalendarDays },
];

/** The Alumni Community: professional discussion, opportunities, marketplace, channels and meetings. */
const CircleHub = ({ viewer, onToast }) => {
  const [tab, setTab] = useState('feed');

  return (
    <div className="space-y-4">
      <div className="glass rounded-2xl border border-white/10 p-1 flex gap-1 overflow-x-auto">
        {TABS.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            className={`flex-1 min-w-fit whitespace-nowrap flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl text-xs font-bold transition ${
              tab === id ? 'bg-yellow-400 text-purple-950 shadow' : 'text-slate-300 hover:bg-white/10'
            }`}
          >
            <Icon className="w-4 h-4" strokeWidth={2} /> {label}
          </button>
        ))}
      </div>

      {tab === 'feed' && (
        <>
          <StatusBar viewer={viewer} onToast={onToast} />
          <CommunityFeed
            viewer={viewer}
            onToast={onToast}
            placeholder={viewer.isAdmin ? undefined : `Start a professional discussion, ${viewer.name?.split(' ')[0] || 'friend'}: an industry insight, a question, a win…`}
          />
        </>
      )}
      {tab === 'opportunities' && <OpportunitiesPanel viewer={viewer} onToast={onToast} />}
      {tab === 'market' && <MarketplacePanel viewer={viewer} onToast={onToast} />}
      {tab === 'channels' && <ChannelsPanel viewer={viewer} onToast={onToast} />}
      {tab === 'meetings' && <MeetingsPanel viewer={viewer} onToast={onToast} />}
    </div>
  );
};

export default CircleHub;
