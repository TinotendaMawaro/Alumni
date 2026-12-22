import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Briefcase, GraduationCap, Zap, ScrollText, HeartHandshake, Users2, Plus, X, Loader2, Search,
  MapPin, Building2, Globe2, CalendarClock, ExternalLink, Mail, Phone, Trash2, CheckCircle2, RotateCcw, Database,
} from 'lucide-react';
import Avatar from './Avatar';
import IconTile from '../ui/IconTile';
import ConfirmDialog from '../ConfirmDialog';
import {
  fetchOpportunities, createOpportunity, setOpportunityStatus, deleteOpportunity, isMissingTable, whatsappLink,
} from '../../services/professional';
import { safeHttpUrl } from '../../services/media';
import { timeAgo } from '../../data/community';

export const OPPORTUNITY_TYPES = [
  { id: 'job', label: 'Job', icon: Briefcase, tone: 'sky' },
  { id: 'internship', label: 'Internship', icon: GraduationCap, tone: 'indigo' },
  { id: 'gig', label: 'Gig / Contract', icon: Zap, tone: 'amber' },
  { id: 'tender', label: 'Tender', icon: ScrollText, tone: 'slate' },
  { id: 'mentorship', label: 'Mentorship', icon: HeartHandshake, tone: 'emerald' },
  { id: 'partnership', label: 'Partnership', icon: Users2, tone: 'purple' },
];
const TYPE_MAP = Object.fromEntries(OPPORTUNITY_TYPES.map((t) => [t.id, t]));
const WORK_MODES = { onsite: 'On-site', remote: 'Remote', hybrid: 'Hybrid' };
const lower = (s) => String(s || '').toLowerCase();

const OpportunitiesPanel = ({ viewer, onToast }) => {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [unavailable, setUnavailable] = useState(false);
  const [creating, setCreating] = useState(false);
  const [busy, setBusy] = useState(false);
  const [type, setType] = useState('all');
  const [query, setQuery] = useState('');
  const [showClosed, setShowClosed] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(null);

  const load = useCallback(async () => {
    try {
      setItems(await fetchOpportunities());
    } catch (err) {
      if (isMissingTable(err)) setUnavailable(true);
      else onToast?.(err.message || 'Could not load opportunities.', 'error');
    } finally {
      setLoading(false);
    }
  }, [onToast]);

  useEffect(() => {
    load();
  }, [load]);

  const shown = useMemo(() => {
    const q = lower(query).trim();
    return items.filter((o) => {
      if (!showClosed && o.status === 'closed') return false;
      if (type !== 'all' && o.type !== type) return false;
      if (!q) return true;
      return [o.title, o.organisation, o.location, o.description].some((v) => lower(v).includes(q));
    });
  }, [items, type, query, showClosed]);

  const run = async (fn, errMsg) => {
    setBusy(true);
    try {
      return await fn();
    } catch (err) {
      onToast?.(err.message || errMsg, 'error');
      return null;
    } finally {
      setBusy(false);
    }
  };

  const toggleStatus = (o) =>
    run(async () => {
      const next = o.status === 'closed' ? 'open' : 'closed';
      await setOpportunityStatus(o.id, next);
      setItems((prev) => prev.map((x) => (x.id === o.id ? { ...x, status: next } : x)));
      onToast?.(next === 'closed' ? 'Marked as filled / closed.' : 'Re-opened.', 'info');
    }, 'Could not update the opportunity.');

  if (loading) {
    return (
      <div className="flex items-center justify-center py-16 text-slate-400">
        <Loader2 className="w-5 h-5 animate-spin mr-2" /> Loading opportunities…
      </div>
    );
  }

  if (unavailable) return <NotSetUp what="Opportunities board" />;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <IconTile icon={Briefcase} tone="sky" size="md" />
          <div>
            <h3 className="text-base font-black text-white">Opportunities</h3>
            <p className="text-[11px] text-slate-400">Jobs, internships, gigs, tenders and mentorship from fellow alumni.</p>
          </div>
        </div>
        {!creating && (
          <button type="button" onClick={() => setCreating(true)} className="btn btn-secondary text-xs flex-shrink-0">
            <Plus className="w-4 h-4" /> Post
          </button>
        )}
      </div>

      {creating && (
        <OpportunityForm
          busy={busy}
          onCancel={() => setCreating(false)}
          onCreate={(data) =>
            run(async () => {
              const created = await createOpportunity(viewer, data);
              setItems((prev) => [created, ...prev]);
              setCreating(false);
              setType('all');
              onToast?.('Opportunity posted to the Community.', 'success');
            }, 'Could not post the opportunity.')
          }
        />
      )}

      <div className="relative">
        <Search className="input-icon" />
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search by role, company or city"
          className="input-field pl-10"
        />
      </div>

      <div className="flex items-center gap-1.5 overflow-x-auto pb-1 -mx-1 px-1">
        <Chip active={type === 'all'} onClick={() => setType('all')} label="All" />
        {OPPORTUNITY_TYPES.map((t) => (
          <Chip key={t.id} active={type === t.id} onClick={() => setType(t.id)} icon={t.icon} label={t.label} />
        ))}
        <label className="ml-auto flex items-center gap-1.5 text-[11px] text-slate-400 whitespace-nowrap pl-2">
          <input type="checkbox" checked={showClosed} onChange={(e) => setShowClosed(e.target.checked)} className="w-3.5 h-3.5 rounded bg-slate-900 border-slate-600" />
          Show closed
        </label>
      </div>

      {shown.length === 0 ? (
        <Empty
          icon={Briefcase}
          title={items.length ? 'No matches' : 'No opportunities yet'}
          text={items.length ? 'Try another filter or search.' : 'Hiring, freelancing or mentoring? Post the first opportunity.'}
        />
      ) : (
        <div className="space-y-3">
          {shown.map((o) => (
            <OpportunityCard
              key={o.id}
              item={o}
              viewer={viewer}
              busy={busy}
              onToggle={() => toggleStatus(o)}
              onDelete={() => setConfirmDelete(o)}
            />
          ))}
        </div>
      )}

      <ConfirmDialog
        isOpen={!!confirmDelete}
        onClose={() => setConfirmDelete(null)}
        onConfirm={() =>
          run(async () => {
            await deleteOpportunity(confirmDelete.id);
            setItems((prev) => prev.filter((x) => x.id !== confirmDelete.id));
            onToast?.('Opportunity deleted.', 'info');
          }, 'Could not delete the opportunity.')
        }
        title="Delete this opportunity?"
        message={`"${confirmDelete?.title}" will be removed for everyone.`}
        confirmText="Delete"
      />
    </div>
  );
};

const OpportunityCard = ({ item: o, viewer, busy, onToggle, onDelete }) => {
  const t = TYPE_MAP[o.type] || TYPE_MAP.job;
  const mine = lower(o.posterEmail) === lower(viewer.email);
  const canManage = mine || viewer.isAdmin;
  const closed = o.status === 'closed';
  const link = safeHttpUrl(o.applyUrl);
  const isEmail = /\S+@\S+\.\S+/.test(o.contact);
  const wa = !isEmail ? whatsappLink(o.contact, `Hi ${o.posterName}, I saw "${o.title}" in the Alumni Community.`) : null;
  const deadline = o.deadline ? new Date(o.deadline) : null;
  const daysLeft = deadline ? Math.ceil((deadline.getTime() - Date.now()) / 86400000) : null;

  return (
    <article className={`glass rounded-2xl border p-4 ${closed ? 'border-white/5 opacity-70' : 'border-white/10 hover:border-white/20'} transition`}>
      <div className="flex gap-3">
        <IconTile icon={t.icon} tone={t.tone} size="lg" />
        <div className="min-w-0 flex-1">
          <div className="flex items-start gap-2">
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-[10px] font-bold uppercase tracking-wider text-sky-200">{t.label}</span>
                {closed && <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-white/10 text-slate-300">Closed</span>}
                {!closed && daysLeft !== null && daysLeft >= 0 && daysLeft <= 7 && (
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-rose-500/15 text-rose-200 border border-rose-400/30">
                    {daysLeft === 0 ? 'Closes today' : `${daysLeft} day${daysLeft === 1 ? '' : 's'} left`}
                  </span>
                )}
              </div>
              <h4 className="text-sm font-black text-white mt-0.5 break-words">{o.title}</h4>
            </div>
            {canManage && (
              <div className="flex gap-1 flex-shrink-0">
                <button type="button" disabled={busy} onClick={onToggle} title={closed ? 'Re-open' : 'Mark filled / closed'}
                  className="p-1.5 text-slate-400 hover:text-emerald-300 hover:bg-white/10 rounded-lg">
                  {closed ? <RotateCcw className="w-4 h-4" /> : <CheckCircle2 className="w-4 h-4" />}
                </button>
                <button type="button" disabled={busy} onClick={onDelete} title="Delete"
                  className="p-1.5 text-slate-400 hover:text-rose-400 hover:bg-white/10 rounded-lg">
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            )}
          </div>

          <div className="flex flex-wrap gap-x-3 gap-y-1 mt-1.5 text-[11px] text-slate-300">
            {o.organisation && <Meta icon={Building2}>{o.organisation}</Meta>}
            {o.location && <Meta icon={MapPin}>{o.location}</Meta>}
            <Meta icon={Globe2}>{WORK_MODES[o.workMode] || 'On-site'}</Meta>
            {deadline && <Meta icon={CalendarClock}>Apply by {deadline.toLocaleDateString()}</Meta>}
          </div>

          {o.description && <p className="text-xs text-slate-300 mt-2 whitespace-pre-wrap break-words line-clamp-6">{o.description}</p>}

          <div className="flex flex-wrap items-center gap-2 mt-3 pt-3 border-t border-white/10">
            <Avatar name={o.posterName} email={o.posterEmail} size="sm" />
            <span className="text-[11px] text-slate-400 min-w-0 truncate">
              <span className="font-bold text-slate-200">{mine ? 'You' : o.posterName}</span>
              {o.posterMembership && <span className="font-mono text-yellow-300/80"> · {o.posterMembership}</span>}
              {' · '}{timeAgo(o.createdAt)}
            </span>
            {!closed && (
              <div className="flex gap-2 ml-auto">
                {link && (
                  <a href={link} target="_blank" rel="noopener noreferrer" className="btn btn-secondary text-xs py-1.5">
                    <ExternalLink className="w-3.5 h-3.5" /> Apply
                  </a>
                )}
                {isEmail && (
                  <a href={`mailto:${o.contact}?subject=${encodeURIComponent(o.title)}`} className="btn btn-ghost text-xs py-1.5">
                    <Mail className="w-3.5 h-3.5" /> Email
                  </a>
                )}
                {wa && (
                  <a href={wa} target="_blank" rel="noopener noreferrer" className="btn btn-ghost text-xs py-1.5">
                    <Phone className="w-3.5 h-3.5" /> WhatsApp
                  </a>
                )}
                {!link && !isEmail && !wa && o.contact && <span className="text-[11px] text-slate-300">{o.contact}</span>}
              </div>
            )}
          </div>
        </div>
      </div>
    </article>
  );
};

const OpportunityForm = ({ busy, onCancel, onCreate }) => {
  const [f, setF] = useState({
    type: 'job', title: '', organisation: '', location: '', workMode: 'onsite',
    description: '', applyUrl: '', contact: '', deadline: '',
  });
  const set = (k) => (e) => setF((prev) => ({ ...prev, [k]: e.target.value }));

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        onCreate(f);
      }}
      className="glass-strong rounded-2xl border border-sky-400/30 p-4 space-y-3"
    >
      <div className="flex items-center justify-between">
        <h4 className="text-sm font-black text-white">Post an opportunity</h4>
        <button type="button" onClick={onCancel} className="text-slate-400 hover:text-white" aria-label="Cancel">
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="grid grid-cols-3 sm:grid-cols-6 gap-1.5">
        {OPPORTUNITY_TYPES.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setF((p) => ({ ...p, type: t.id }))}
            className={`flex flex-col items-center gap-1 p-2 rounded-xl border text-[10px] font-bold transition ${
              f.type === t.id ? 'border-yellow-400 bg-yellow-400/10 text-white' : 'border-white/10 text-slate-400 hover:bg-white/5'
            }`}
          >
            <IconTile icon={t.icon} tone={t.tone} size="sm" />
            {t.label}
          </button>
        ))}
      </div>

      <input value={f.title} onChange={set('title')} placeholder="Title, e.g. Front Office Manager" required minLength={3} maxLength={120} className="input-field" />
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        <input value={f.organisation} onChange={set('organisation')} placeholder="Company / organisation" maxLength={120} className="input-field" />
        <input value={f.location} onChange={set('location')} placeholder="City, e.g. Harare" maxLength={120} className="input-field" />
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        <select value={f.workMode} onChange={set('workMode')} className="input-field" aria-label="Work mode">
          {Object.entries(WORK_MODES).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
        </select>
        <label className="flex items-center gap-2">
          <span className="text-[11px] text-slate-400 whitespace-nowrap">Deadline</span>
          <input type="date" value={f.deadline} onChange={set('deadline')} className="input-field flex-1" />
        </label>
      </div>
      <textarea value={f.description} onChange={set('description')} rows={4} maxLength={3000}
        placeholder="Role, requirements, pay range, how to apply…" className="input-field resize-none" />
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        <input value={f.applyUrl} onChange={set('applyUrl')} placeholder="Application link (https://…)" maxLength={500} className="input-field" />
        <input value={f.contact} onChange={set('contact')} placeholder="Or contact email / WhatsApp number" maxLength={200} className="input-field" />
      </div>

      <div className="flex justify-end gap-2">
        <button type="button" onClick={onCancel} className="btn btn-ghost text-xs">Cancel</button>
        <button type="submit" disabled={busy || f.title.trim().length < 3} className="btn btn-secondary text-xs disabled:opacity-50">
          {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />} Post opportunity
        </button>
      </div>
    </form>
  );
};

// ---------------------------------------------------------------------
// Small shared pieces (also used by the Marketplace)
// ---------------------------------------------------------------------
export const Meta = ({ icon: Icon, children }) => (
  <span className="flex items-center gap-1 min-w-0">
    <Icon className="w-3.5 h-3.5 text-slate-400" />
    <span className="truncate">{children}</span>
  </span>
);

export const Chip = ({ active, onClick, label, icon: Icon }) => (
  <button
    type="button"
    onClick={onClick}
    className={`whitespace-nowrap inline-flex items-center gap-1.5 text-xs font-bold px-3 py-1.5 rounded-full border transition flex-shrink-0 ${
      active ? 'bg-yellow-400 text-purple-950 border-yellow-400' : 'bg-white/5 text-slate-300 border-white/10 hover:bg-white/10'
    }`}
  >
    {Icon && <Icon className="w-3.5 h-3.5" strokeWidth={2} />}
    {label}
  </button>
);

export const Empty = ({ icon, title, text }) => (
  <div className="glass p-10 rounded-2xl border border-white/10 text-center">
    <div className="flex justify-center mb-3"><IconTile icon={icon} tone="slate" size="lg" /></div>
    <p className="text-sm font-bold text-white">{title}</p>
    <p className="text-xs text-slate-400 mt-1">{text}</p>
  </div>
);

export const NotSetUp = ({ what }) => (
  <div className="glass p-8 rounded-2xl border border-amber-400/30 text-center">
    <div className="flex justify-center mb-3"><IconTile icon={Database} tone="amber" size="lg" /></div>
    <p className="text-sm font-bold text-white">The {what} is almost ready</p>
    <p className="text-xs text-slate-400 mt-1 max-w-sm mx-auto">
      An administrator needs to run the latest <span className="font-mono">supabase/schema.sql</span> in Supabase to switch it on.
    </p>
  </div>
);

export default OpportunitiesPanel;
