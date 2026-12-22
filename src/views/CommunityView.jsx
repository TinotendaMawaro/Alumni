import { useState, useEffect, useMemo } from 'react';
import { LogOut, Users, Award, Sparkles, HeartHandshake, CreditCard } from 'lucide-react';
import MemberGate from '../components/community/MemberGate';
import CircleHub from '../components/community/CircleHub';
import Confetti from '../components/community/Confetti';
import Avatar from '../components/community/Avatar';
import ProfilePhotoEditor from '../components/community/ProfilePhotoEditor';
import MemberCard, { MemberCardModal } from '../components/community/MemberCard';
import IconTile from '../components/ui/IconTile';
import FollowButton, { FollowStats } from '../components/community/FollowButton';
import { getMemberSession, setMemberSession, clearMemberSession, verifyMember } from '../services/community';
import { fetchPayments } from '../services/payments';
import { formatMembershipCode } from '../services/membership';

const GUIDELINES = [
  'Keep it professional, kind and inclusive.',
  'Share insights, opportunities, wins and genuine questions.',
  'Marketplace: honest listings only; deal directly and safely.',
  'No spam, hate speech or confidential data.',
  'Admins may remove posts that break these rules.',
];

const CommunityView = ({ addToast, onNavigate }) => {
  const [member, setMember] = useState(() => getMemberSession());
  const [celebrate, setCelebrate] = useState(false);
  const [paidMembers, setPaidMembers] = useState([]);
  const [showCard, setShowCard] = useState(false);

  // Refresh a saved sign-in in the background so it picks up a newly issued
  // membership number and the member-since date.
  useEffect(() => {
    const saved = getMemberSession();
    if (!saved?.email) return undefined;
    let active = true;
    verifyMember(saved.email)
      .then((r) => {
        if (!active || !r.ok) return;
        const fresh = { ...saved, ...r.member, name: saved.name || r.member.name };
        if (fresh.membershipCode !== saved.membershipCode || fresh.memberSince !== saved.memberSince) {
          setMemberSession(fresh);
          setMember(fresh);
        }
      })
      .catch(() => {});
    return () => { active = false; };
  }, []);

  // Load the paid-member directory (public within the Community).
  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const payments = await fetchPayments();
        if (!active) return;
        const map = new Map();
        payments
          .filter((p) => p.status === 'paid')
          .forEach((p) => {
            const key = (p.alumniEmail || '').toLowerCase() || p.id;
            if (!map.has(key)) {
              map.set(key, {
                name: p.alumniName,
                email: p.alumniEmail,
                membership: p.metadata?.membershipNumber
                  ? formatMembershipCode(p.metadata.membershipNumber)
                  : null,
                when: new Date(p.updatedAt || p.createdAt || 0).getTime(),
              });
            }
          });
        setPaidMembers([...map.values()].sort((a, b) => b.when - a.when));
      } catch {
        /* directory is best-effort */
      }
    })();
    return () => { active = false; };
  }, [member]);

  const handleJoin = (m) => {
    setMemberSession(m);
    setMember(m);
    setCelebrate(true);
    setShowCard(true);
    addToast?.(`Welcome to the Community, ${m.name?.split(' ')[0] || 'member'}!`, 'success');
    setTimeout(() => setCelebrate(false), 3000);
  };

  const handleLeave = () => {
    clearMemberSession();
    setMember(null);
    addToast?.('You have left the Community. Your membership stays active.', 'info');
  };

  const viewer = useMemo(() => (member ? { ...member, isAdmin: false } : null), [member]);

  if (!member) {
    return (
      <section className="flex-1 text-slate-100 py-6 px-4">
        <MemberGate onJoin={handleJoin} onNavigatePay={() => onNavigate?.('payments')} />
      </section>
    );
  }

  return (
    <section className="flex-1 text-slate-100 py-6 px-4 lg:px-8">
      {celebrate && <Confetti />}
      <div className="max-w-6xl mx-auto">
        {/* Welcome banner */}
        <div className="glass-strong p-5 rounded-2xl mb-5 flex flex-col sm:flex-row sm:items-center gap-4">
          <ProfilePhotoEditor member={member} onToast={addToast} />
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-widest text-yellow-300">
              <Sparkles className="w-3.5 h-3.5" /> Alumni Community
            </div>
            <h2 className="text-xl md:text-2xl font-black text-white truncate">Welcome, {member.name}</h2>
            <div className="flex items-center gap-2 mt-1 flex-wrap">
              {member.membershipCode && (
                <span className="text-[11px] font-mono font-bold text-yellow-300 bg-yellow-400/10 border border-yellow-400/25 px-2 py-0.5 rounded">
                  {member.membershipCode}
                </span>
              )}
              <span className="text-[11px] text-slate-400">{member.email}</span>
            </div>
            <FollowStats viewer={viewer} email={member.email} onToast={addToast} className="mt-1.5" />
          </div>
          <button
            onClick={() => setShowCard(true)}
            className="self-start sm:self-center px-3 py-2 rounded-xl text-xs font-black text-purple-950 bg-gradient-to-r from-yellow-400 to-amber-300 hover:from-amber-300 hover:to-yellow-400 shadow transition flex items-center gap-1.5"
          >
            <CreditCard className="w-3.5 h-3.5" /> My card
          </button>
          <button
            onClick={handleLeave}
            className="self-start sm:self-center px-3 py-2 rounded-xl text-xs font-bold text-slate-300 hover:text-white hover:bg-white/10 border border-white/10 transition flex items-center gap-1.5"
          >
            <LogOut className="w-3.5 h-3.5" /> Leave Community
          </button>
        </div>

        <div className="flex flex-col lg:flex-row gap-5">
          {/* Feed */}
          <div className="flex-1 min-w-0">
            <CircleHub viewer={viewer} onToast={addToast} />
          </div>

          {/* Sidebar */}
          <aside className="w-full lg:w-72 flex-shrink-0 space-y-4 order-first lg:order-last">
            <button type="button" onClick={() => setShowCard(true)} className="hidden lg:block w-full text-left group" title="Open your member card">
              <MemberCard member={member} className="transition group-hover:-translate-y-0.5 group-hover:shadow-yellow-400/20" />
            </button>

            <div className="glass p-4 rounded-2xl border border-white/10">
              <div className="flex items-center gap-2 mb-3">
                <IconTile icon={Users} tone="purple" size="xs" />
                <h3 className="text-sm font-black text-white">Members</h3>
                <span className="ml-auto text-xs font-bold text-yellow-300">{paidMembers.length}</span>
              </div>
              <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
                {paidMembers.slice(0, 30).map((m) => (
                  <div key={m.email || m.name} className="flex items-center gap-2.5">
                    <Avatar name={m.name} email={m.email} size="sm" />
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-semibold text-slate-100 truncate">{m.name}</p>
                      {m.membership && <p className="text-[10px] font-mono text-yellow-300/80">{m.membership}</p>}
                    </div>
                    <FollowButton viewer={viewer} email={m.email} name={m.name} size="xs" onToast={addToast} />
                  </div>
                ))}
                {paidMembers.length === 0 && (
                  <p className="text-[11px] text-slate-500">Be the first paid member to appear here.</p>
                )}
              </div>
            </div>

            <div className="glass p-4 rounded-2xl border border-white/10">
              <div className="flex items-center gap-2 mb-2">
                <IconTile icon={Award} tone="gold" size="xs" />
                <h3 className="text-sm font-black text-white">Community Guidelines</h3>
              </div>
              <ul className="space-y-1.5">
                {GUIDELINES.map((g) => (
                  <li key={g} className="text-[11px] text-slate-400 flex gap-2">
                    <span className="text-yellow-300">•</span>
                    <span>{g}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="glass p-4 rounded-2xl border border-white/10 text-center">
              <div className="flex justify-center mb-2"><IconTile icon={HeartHandshake} tone="rose" size="sm" /></div>
              <p className="text-[11px] text-slate-400">
                Your $2/month membership keeps this community and student bursaries alive. Thank you!
              </p>
            </div>
          </aside>
        </div>
      </div>
      {showCard && (
        <MemberCardModal member={member} onToast={addToast} onClose={() => setShowCard(false)} />
      )}
    </section>
  );
};

export default CommunityView;
