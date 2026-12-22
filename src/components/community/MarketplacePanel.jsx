import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Store, Package, Wrench, Utensils, BedDouble, Home, Car, Shirt, Laptop, Gem, Plus, X, Loader2, Search,
  MapPin, Tag, ImagePlus, Phone, Mail, Trash2, BadgeCheck, RotateCcw,
} from 'lucide-react';
import Avatar, { PhotoLightbox } from './Avatar';
import IconTile from '../ui/IconTile';
import ConfirmDialog from '../ConfirmDialog';
import { Chip, Empty, Meta, NotSetUp } from './OpportunitiesPanel';
import {
  fetchListings, createListing, setListingStatus, deleteListing, isMissingTable, whatsappLink,
} from '../../services/professional';
import { resizeImage, uploadImage, validateImageFile } from '../../services/media';
import { timeAgo } from '../../data/community';

export const LISTING_CATEGORIES = [
  { id: 'services', label: 'Services', icon: Wrench, tone: 'sky' },
  { id: 'food', label: 'Food & Catering', icon: Utensils, tone: 'amber' },
  { id: 'accommodation', label: 'Stays & Travel', icon: BedDouble, tone: 'emerald' },
  { id: 'products', label: 'Products', icon: Package, tone: 'purple' },
  { id: 'fashion', label: 'Fashion', icon: Shirt, tone: 'rose' },
  { id: 'electronics', label: 'Electronics', icon: Laptop, tone: 'indigo' },
  { id: 'property', label: 'Property', icon: Home, tone: 'slate' },
  { id: 'vehicles', label: 'Vehicles', icon: Car, tone: 'slate' },
  { id: 'other', label: 'Other', icon: Gem, tone: 'gold' },
];
const CAT_MAP = Object.fromEntries(LISTING_CATEGORIES.map((c) => [c.id, c]));
const CONDITIONS = { '': 'Not applicable', new: 'New', used: 'Used, like new', fair: 'Used, fair condition' };
const CURRENCIES = ['USD', 'ZWG', 'ZAR'];
const lower = (s) => String(s || '').toLowerCase();

export const formatPrice = (l) => {
  if (l.price === null) return l.priceNote || 'Price on request';
  const amount = l.price.toLocaleString(undefined, { minimumFractionDigits: l.price % 1 ? 2 : 0, maximumFractionDigits: 2 });
  const symbol = l.currency === 'USD' ? '$' : l.currency === 'ZAR' ? 'R' : `${l.currency} `;
  return `${symbol}${amount}${l.priceNote ? ` ${l.priceNote}` : ''}`;
};

const MarketplacePanel = ({ viewer, onToast }) => {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [unavailable, setUnavailable] = useState(false);
  const [creating, setCreating] = useState(false);
  const [busy, setBusy] = useState(false);
  const [category, setCategory] = useState('all');
  const [query, setQuery] = useState('');
  const [mineOnly, setMineOnly] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(null);

  const load = useCallback(async () => {
    try {
      setItems(await fetchListings());
    } catch (err) {
      if (isMissingTable(err)) setUnavailable(true);
      else onToast?.(err.message || 'Could not load the marketplace.', 'error');
    } finally {
      setLoading(false);
    }
  }, [onToast]);

  useEffect(() => {
    load();
  }, [load]);

  const me = lower(viewer.email);
  const shown = useMemo(() => {
    const q = lower(query).trim();
    return items
      .filter((l) => (mineOnly ? lower(l.sellerEmail) === me : true))
      .filter((l) => category === 'all' || l.category === category)
      .filter((l) => !q || [l.title, l.description, l.location, l.sellerName].some((v) => lower(v).includes(q)))
      .sort((a, b) => (a.status === 'sold') - (b.status === 'sold'));
  }, [items, category, query, mineOnly, me]);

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

  const toggleSold = (l) =>
    run(async () => {
      const next = l.status === 'sold' ? 'available' : 'sold';
      await setListingStatus(l.id, next);
      setItems((prev) => prev.map((x) => (x.id === l.id ? { ...x, status: next } : x)));
      onToast?.(next === 'sold' ? 'Marked as sold.' : 'Listing is available again.', 'info');
    }, 'Could not update the listing.');

  if (loading) {
    return (
      <div className="flex items-center justify-center py-16 text-slate-400">
        <Loader2 className="w-5 h-5 animate-spin mr-2" /> Loading the marketplace…
      </div>
    );
  }

  if (unavailable) return <NotSetUp what="Marketplace" />;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <IconTile icon={Store} tone="gold" size="md" />
          <div>
            <h3 className="text-base font-black text-white">Marketplace</h3>
            <p className="text-[11px] text-slate-400">Buy from, sell to and hire fellow alumni.</p>
          </div>
        </div>
        {!creating && (
          <button type="button" onClick={() => setCreating(true)} className="btn btn-secondary text-xs flex-shrink-0">
            <Plus className="w-4 h-4" /> Sell
          </button>
        )}
      </div>

      {creating && (
        <ListingForm
          viewer={viewer}
          busy={busy}
          onToast={onToast}
          onCancel={() => setCreating(false)}
          onCreate={(data) =>
            run(async () => {
              const created = await createListing(viewer, data);
              setItems((prev) => [created, ...prev]);
              setCreating(false);
              setCategory('all');
              onToast?.('Your listing is live in the Marketplace.', 'success');
            }, 'Could not publish the listing.')
          }
        />
      )}

      <div className="relative">
        <Search className="input-icon" />
        <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search the marketplace" className="input-field pl-10" />
      </div>

      <div className="flex items-center gap-1.5 overflow-x-auto pb-1 -mx-1 px-1">
        <Chip active={category === 'all' && !mineOnly} onClick={() => { setCategory('all'); setMineOnly(false); }} label="All" />
        <Chip active={mineOnly} onClick={() => setMineOnly((v) => !v)} icon={Tag} label="My listings" />
        {LISTING_CATEGORIES.map((c) => (
          <Chip key={c.id} active={category === c.id} onClick={() => setCategory(c.id)} icon={c.icon} label={c.label} />
        ))}
      </div>

      {shown.length === 0 ? (
        <Empty
          icon={Store}
          title={items.length ? 'No matches' : 'The marketplace is open'}
          text={items.length ? 'Try another category or search.' : 'List a product or service. Your fellow alumni are your first customers.'}
        />
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {shown.map((l) => (
            <ListingCard key={l.id} item={l} viewer={viewer} busy={busy} onToggle={() => toggleSold(l)} onDelete={() => setConfirmDelete(l)} />
          ))}
        </div>
      )}

      <ConfirmDialog
        isOpen={!!confirmDelete}
        onClose={() => setConfirmDelete(null)}
        onConfirm={() =>
          run(async () => {
            await deleteListing(confirmDelete.id);
            setItems((prev) => prev.filter((x) => x.id !== confirmDelete.id));
            onToast?.('Listing deleted.', 'info');
          }, 'Could not delete the listing.')
        }
        title="Delete this listing?"
        message={`"${confirmDelete?.title}" will be removed from the Marketplace.`}
        confirmText="Delete"
      />
    </div>
  );
};

const ListingCard = ({ item: l, viewer, busy, onToggle, onDelete }) => {
  const [viewPhoto, setViewPhoto] = useState(false);
  const c = CAT_MAP[l.category] || CAT_MAP.other;
  const mine = lower(l.sellerEmail) === lower(viewer.email);
  const canManage = mine || viewer.isAdmin;
  const sold = l.status === 'sold';
  const wa = whatsappLink(l.contactPhone, `Hi ${l.sellerName}, is "${l.title}" from the Alumni Community Marketplace still available?`);

  return (
    <article className={`glass rounded-2xl border overflow-hidden flex flex-col ${sold ? 'border-white/5' : 'border-white/10 hover:border-yellow-400/30'} transition`}>
      <div className="relative aspect-[4/3] bg-gradient-to-br from-slate-800 to-slate-900">
        {l.imageUrl ? (
          <button type="button" onClick={() => setViewPhoto(true)} className="absolute inset-0 w-full h-full" title="View photo">
            <img src={l.imageUrl} alt={l.title} loading="lazy" className={`w-full h-full object-cover ${sold ? 'grayscale opacity-60' : ''}`} />
          </button>
        ) : (
          <div className="absolute inset-0 flex items-center justify-center">
            <IconTile icon={c.icon} tone={c.tone} size="xl" />
          </div>
        )}
        <span className="absolute top-2 left-2 inline-flex items-center gap-1 text-[10px] font-bold px-2 py-1 rounded-full bg-black/60 backdrop-blur text-white">
          <c.icon className="w-3 h-3" strokeWidth={2} /> {c.label}
        </span>
        {sold && (
          <span className="absolute top-2 right-2 text-[10px] font-black uppercase tracking-wider px-2 py-1 rounded-full bg-rose-500 text-white">Sold</span>
        )}
        {viewPhoto && <PhotoLightbox src={l.imageUrl} name={l.title} full onClose={() => setViewPhoto(false)} />}
      </div>

      <div className="p-3.5 flex flex-col flex-1">
        <div className="flex items-start gap-2">
          <h4 className="text-sm font-black text-white flex-1 break-words">{l.title}</h4>
          {canManage && (
            <div className="flex gap-0.5 flex-shrink-0 -mr-1 -mt-1">
              <button type="button" disabled={busy} onClick={onToggle} title={sold ? 'Mark available' : 'Mark sold'}
                className="p-1.5 text-slate-400 hover:text-emerald-300 hover:bg-white/10 rounded-lg">
                {sold ? <RotateCcw className="w-4 h-4" /> : <BadgeCheck className="w-4 h-4" />}
              </button>
              <button type="button" disabled={busy} onClick={onDelete} title="Delete"
                className="p-1.5 text-slate-400 hover:text-rose-400 hover:bg-white/10 rounded-lg">
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          )}
        </div>
        <p className="text-lg font-black text-yellow-300 leading-tight mt-0.5">{formatPrice(l)}</p>
        <div className="flex flex-wrap gap-x-3 gap-y-1 mt-1 text-[11px] text-slate-300">
          {l.location && <Meta icon={MapPin}>{l.location}</Meta>}
          {l.condition && <Meta icon={Tag}>{CONDITIONS[l.condition] || l.condition}</Meta>}
        </div>
        {l.description && <p className="text-xs text-slate-400 mt-2 whitespace-pre-wrap break-words line-clamp-3">{l.description}</p>}

        <div className="mt-auto pt-3">
          <div className="flex items-center gap-2 pt-3 border-t border-white/10">
            <Avatar name={l.sellerName} email={l.sellerEmail} size="sm" />
            <span className="text-[11px] text-slate-400 min-w-0 flex-1 truncate">
              <span className="font-bold text-slate-200">{mine ? 'You' : l.sellerName}</span> · {timeAgo(l.createdAt)}
            </span>
          </div>
          {!sold && !mine && (
            <div className="flex gap-2 mt-2.5">
              {wa && (
                <a href={wa} target="_blank" rel="noopener noreferrer"
                  className="flex-1 inline-flex items-center justify-center gap-1.5 py-2 rounded-xl text-xs font-bold bg-emerald-500 hover:bg-emerald-400 text-white transition">
                  <Phone className="w-3.5 h-3.5" /> WhatsApp
                </a>
              )}
              <a href={`mailto:${l.sellerEmail}?subject=${encodeURIComponent(`Alumni Marketplace: ${l.title}`)}`}
                className="flex-1 inline-flex items-center justify-center gap-1.5 py-2 rounded-xl text-xs font-bold bg-white/10 hover:bg-white/15 text-white transition">
                <Mail className="w-3.5 h-3.5" /> Email
              </a>
            </div>
          )}
        </div>
      </div>
    </article>
  );
};

const ListingForm = ({ viewer, busy, onToast, onCancel, onCreate }) => {
  const [f, setF] = useState({
    title: '', description: '', price: '', currency: 'USD', priceNote: '', category: 'services',
    condition: '', location: '', contactPhone: '',
  });
  const [photo, setPhoto] = useState(null);
  const [uploading, setUploading] = useState(false);
  const fileRef = useRef(null);
  const set = (k) => (e) => setF((prev) => ({ ...prev, [k]: e.target.value }));

  useEffect(() => () => photo && URL.revokeObjectURL(photo.preview), [photo]);

  const pick = (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const problem = validateImageFile(file);
    if (problem) return onToast?.(problem, 'error');
    setPhoto({ file, preview: URL.createObjectURL(file) });
  };

  const submit = async (e) => {
    e.preventDefault();
    let imageUrl = null;
    if (photo) {
      setUploading(true);
      try {
        const blob = await resizeImage(photo.file, { maxSide: 1080 });
        imageUrl = await uploadImage(blob, { bucket: 'community-media', prefix: `listing-${viewer.email}` });
      } catch (err) {
        onToast?.(err.message || 'Could not upload the photo.', 'error');
        setUploading(false);
        return;
      }
      setUploading(false);
    }
    onCreate({ ...f, imageUrl });
  };

  const working = busy || uploading;

  return (
    <form onSubmit={submit} className="glass-strong rounded-2xl border border-yellow-400/30 p-4 space-y-3">
      <div className="flex items-center justify-between">
        <h4 className="text-sm font-black text-white">Create a listing</h4>
        <button type="button" onClick={onCancel} className="text-slate-400 hover:text-white" aria-label="Cancel">
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="grid grid-cols-3 sm:grid-cols-5 gap-1.5">
        {LISTING_CATEGORIES.map((c) => (
          <button
            key={c.id}
            type="button"
            onClick={() => setF((p) => ({ ...p, category: c.id }))}
            className={`flex flex-col items-center gap-1 p-2 rounded-xl border text-[10px] font-bold text-center transition ${
              f.category === c.id ? 'border-yellow-400 bg-yellow-400/10 text-white' : 'border-white/10 text-slate-400 hover:bg-white/5'
            }`}
          >
            <IconTile icon={c.icon} tone={c.tone} size="sm" />
            {c.label}
          </button>
        ))}
      </div>

      <div className="flex gap-3">
        <button
          type="button"
          onClick={() => fileRef.current?.click()}
          className="relative w-24 h-24 flex-shrink-0 rounded-xl border border-dashed border-white/20 hover:border-yellow-400/60 bg-white/5 overflow-hidden flex flex-col items-center justify-center text-[10px] text-slate-400 gap-1"
        >
          {photo ? (
            <img src={photo.preview} alt="Listing photo" className="absolute inset-0 w-full h-full object-cover" />
          ) : (
            <>
              <ImagePlus className="w-5 h-5" /> Add photo
            </>
          )}
        </button>
        <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={pick} />
        <div className="flex-1 space-y-2 min-w-0">
          <input value={f.title} onChange={set('title')} placeholder="What are you selling?" required minLength={3} maxLength={100} className="input-field" />
          <div className="flex gap-2">
            <select value={f.currency} onChange={set('currency')} className="input-field w-24" aria-label="Currency">
              {CURRENCIES.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
            <input type="number" min="0" step="0.01" value={f.price} onChange={set('price')} placeholder="Price" className="input-field flex-1 min-w-0" />
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        <input value={f.priceNote} onChange={set('priceNote')} placeholder="Price note, e.g. per night, negotiable" maxLength={40} className="input-field" />
        <select value={f.condition} onChange={set('condition')} className="input-field" aria-label="Condition">
          {Object.entries(CONDITIONS).map(([id, label]) => <option key={id} value={id}>{id ? label : 'Condition: n/a'}</option>)}
        </select>
        <input value={f.location} onChange={set('location')} placeholder="Location, e.g. Bulawayo" maxLength={120} className="input-field" />
        <input value={f.contactPhone} onChange={set('contactPhone')} placeholder="WhatsApp number, e.g. 0771234567" maxLength={40} className="input-field" />
      </div>
      <textarea value={f.description} onChange={set('description')} rows={3} maxLength={2000} placeholder="Describe it: what's included, delivery, availability…" className="input-field resize-none" />
      <p className="text-[10px] text-slate-500">Buyers can reach you by email ({viewer.email}) and WhatsApp if you add a number.</p>

      <div className="flex justify-end gap-2">
        <button type="button" onClick={onCancel} className="btn btn-ghost text-xs">Cancel</button>
        <button type="submit" disabled={working || f.title.trim().length < 3} className="btn btn-secondary text-xs disabled:opacity-50">
          {working ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />} {uploading ? 'Uploading…' : 'Publish listing'}
        </button>
      </div>
    </form>
  );
};

export default MarketplacePanel;
