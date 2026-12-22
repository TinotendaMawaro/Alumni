// =====================================================================
// Digital member card: profile photo, name, membership number, member
// since and status, styled like a premium credit card. Can be shown
// inline or in a modal, downloaded as a PNG, and re-sent by email.
// =====================================================================

import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Download, X, Mail, Loader2, BadgeCheck, Crown } from 'lucide-react';
import { useProfilePhoto } from '../../services/profiles';
import { avatarGradient, initialsOf } from '../../data/community';
import { requestMembershipEmail } from '../../services/email';

const LOGO = '/logo.jpeg';

export const formatSince = (date) => {
  const d = date ? new Date(date) : null;
  return d && Number.isFinite(d.getTime())
    ? d.toLocaleDateString('en-GB', { month: 'short', year: 'numeric' })
    : null;
};

// ---------------------------------------------------------------------
// The card
// ---------------------------------------------------------------------
const MemberCard = ({ member, className = '' }) => {
  const photo = useProfilePhoto(member.email);
  const since = formatSince(member.memberSince);

  // Every size is in cqw (1% of the card's own width), so the card keeps
  // its proportions whether it is 260px in the sidebar or 420px in a modal.
  const fs = (n) => ({ fontSize: `${n}cqw` });

  return (
    <div
      className={`relative w-full max-w-[420px] aspect-[1.586] rounded-[22px] overflow-hidden text-white shadow-2xl shadow-purple-950/60 select-none ${className}`}
      style={{ background: 'linear-gradient(135deg, #2e1065 0%, #5b21b6 48%, #1e1b4b 100%)', containerType: 'inline-size' }}
    >
      {/* Sheen + border */}
      <div className="absolute inset-0 rounded-[22px] ring-1 ring-inset ring-yellow-300/50" />
      <div className="absolute -right-16 -top-20 w-64 h-64 rounded-full bg-fuchsia-400/20 blur-3xl" />
      <div className="absolute -left-10 -bottom-24 w-56 h-56 rounded-full bg-yellow-300/15 blur-3xl" />
      <div className="absolute inset-0 bg-[linear-gradient(115deg,transparent_35%,rgba(255,255,255,0.10)_50%,transparent_65%)]" />

      <div className="relative h-full flex flex-col p-[6%]">
        {/* Top row */}
        <div className="flex items-start justify-between gap-[3cqw]">
          <div className="min-w-0">
            <p className="font-bold uppercase tracking-[0.2em] text-yellow-300 whitespace-nowrap leading-tight" style={fs(2.3)}>
              School of Hospitality &amp; Tourism
            </p>
            <p className="font-black tracking-[0.18em] mt-[0.8cqw] flex items-center gap-[1cqw] whitespace-nowrap" style={fs(2.9)}>
              <Crown className="w-[1.2em] h-[1.2em] text-yellow-300" strokeWidth={2.2} /> ALUMNI MEMBER
            </p>
          </div>
          {/* The logo is landscape (248×160): show all of it on a white plate. */}
          <span
            className="aspect-[1.55] rounded-[1.8cqw] bg-white p-[1cqw] ring-1 ring-white/40 shadow flex items-center justify-center flex-shrink-0"
            style={{ height: '11cqw' }}
          >
            <img src={LOGO} alt="School of Hospitality and Tourism" className="max-w-full max-h-full object-contain" />
          </span>
        </div>

        {/* Identity */}
        <div className="flex items-center gap-[3.5cqw] mt-auto">
          {photo ? (
            <img src={photo} alt="" className="w-[17%] aspect-square rounded-full object-cover ring-[3px] ring-yellow-300 flex-shrink-0" />
          ) : (
            <span
              className={`w-[17%] aspect-square rounded-full bg-gradient-to-br ${avatarGradient(member.email || member.name)} ring-[3px] ring-yellow-300 flex items-center justify-center font-black flex-shrink-0`}
              style={fs(5)}
            >
              {initialsOf(member.name)}
            </span>
          )}
          <div className="min-w-0">
            <p className="font-black leading-tight truncate" style={fs(4.4)}>{member.name}</p>
            {since && <p className="text-slate-300 mt-[0.5cqw]" style={fs(2.6)}>Member since {since}</p>}
          </div>
        </div>

        {/* Number */}
        <div className="flex items-end justify-between gap-[3cqw] mt-[5%]">
          <div className="min-w-0">
            <p className="uppercase tracking-[0.25em] text-indigo-200" style={fs(2.1)}>Membership No.</p>
            <p className="font-mono font-black text-yellow-300 tracking-[0.18em] leading-none mt-[1cqw]" style={fs(5.8)}>
              {member.membershipCode || 'PENDING'}
            </p>
          </div>
          <span
            className="inline-flex items-center gap-[1cqw] font-black uppercase tracking-wider text-emerald-300 bg-emerald-400/10 border border-emerald-300/30 rounded-full px-[2cqw] py-[1cqw] flex-shrink-0"
            style={fs(2.4)}
          >
            <BadgeCheck className="w-[1.2em] h-[1.2em]" strokeWidth={2.2} /> Active
          </span>
        </div>
      </div>
    </div>
  );
};

// ---------------------------------------------------------------------
// PNG export (drawn on a canvas so it works without extra libraries)
// ---------------------------------------------------------------------
const loadImg = (src) =>
  new Promise((resolve) => {
    if (!src) return resolve(null);
    const img = new Image();
    if (!src.startsWith('data:') && !src.startsWith('/')) img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });

const roundRect = (ctx, x, y, w, h, r) => {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
};

export const downloadMemberCard = async (member, photoUrl) => {
  const W = 1012;
  const H = 638; // ID-1 card ratio at ~300 dpi
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  const [logo, photo] = await Promise.all([loadImg(LOGO), loadImg(photoUrl)]);

  // Background
  roundRect(ctx, 0, 0, W, H, 52);
  ctx.save();
  ctx.clip();
  const bg = ctx.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, '#2e1065');
  bg.addColorStop(0.48, '#5b21b6');
  bg.addColorStop(1, '#1e1b4b');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);
  const glow = (x, y, r, c) => {
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, c);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
  };
  glow(W - 80, 40, 360, 'rgba(232,121,249,0.28)');
  glow(60, H, 320, 'rgba(253,224,71,0.18)');
  ctx.restore();
  ctx.lineWidth = 4;
  ctx.strokeStyle = 'rgba(253,224,71,0.65)';
  roundRect(ctx, 2, 2, W - 4, H - 4, 50);
  ctx.stroke();

  const P = 60;
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#fde047';
  ctx.font = '700 22px system-ui, Arial, sans-serif';
  ctx.fillText('SCHOOL OF HOSPITALITY & TOURISM', P, P + 26);
  ctx.fillStyle = '#ffffff';
  ctx.font = '900 28px system-ui, Arial, sans-serif';
  ctx.fillText('ALUMNI MEMBER', P, P + 64);

  if (logo) {
    // White plate sized to the logo's own proportions, so nothing is cropped.
    const plateH = 104;
    const plateW = Math.round(plateH * (logo.naturalWidth / logo.naturalHeight || 1.55));
    const px0 = W - P - plateW;
    roundRect(ctx, px0, P - 8, plateW, plateH, 16);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    const pad = 8;
    const scale = Math.min((plateW - pad * 2) / logo.naturalWidth, (plateH - pad * 2) / logo.naturalHeight);
    const lw = logo.naturalWidth * scale;
    const lh = logo.naturalHeight * scale;
    ctx.drawImage(logo, px0 + (plateW - lw) / 2, P - 8 + (plateH - lh) / 2, lw, lh);
  }

  // Photo / initials
  const R = 82;
  const cx = P + R;
  const cy = 330;
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, R, 0, Math.PI * 2);
  ctx.closePath();
  ctx.clip();
  if (photo) {
    const s = Math.min(photo.naturalWidth, photo.naturalHeight);
    ctx.drawImage(photo, (photo.naturalWidth - s) / 2, (photo.naturalHeight - s) / 2, s, s, cx - R, cy - R, R * 2, R * 2);
  } else {
    const g = ctx.createLinearGradient(cx - R, cy - R, cx + R, cy + R);
    g.addColorStop(0, '#a855f7');
    g.addColorStop(1, '#e879f9');
    ctx.fillStyle = g;
    ctx.fillRect(cx - R, cy - R, R * 2, R * 2);
    ctx.fillStyle = '#ffffff';
    ctx.font = '900 64px system-ui, Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(initialsOf(member.name), cx, cy + 22);
    ctx.textAlign = 'left';
  }
  ctx.restore();
  ctx.lineWidth = 8;
  ctx.strokeStyle = '#fde047';
  ctx.beginPath();
  ctx.arc(cx, cy, R, 0, Math.PI * 2);
  ctx.stroke();

  const tx = cx + R + 36;
  ctx.fillStyle = '#ffffff';
  ctx.font = '900 44px system-ui, Arial, sans-serif';
  let name = member.name || 'Member';
  while (ctx.measureText(name).width > W - tx - P && name.length > 4) name = `${name.slice(0, -2)}…`;
  ctx.fillText(name, tx, cy + 4);
  const since = formatSince(member.memberSince);
  if (since) {
    ctx.fillStyle = '#cbd5e1';
    ctx.font = '400 24px system-ui, Arial, sans-serif';
    ctx.fillText(`Member since ${since}`, tx, cy + 44);
  }

  ctx.fillStyle = '#c7d2fe';
  ctx.font = '600 18px system-ui, Arial, sans-serif';
  ctx.fillText('MEMBERSHIP NO.', P, H - P - 62);
  ctx.fillStyle = '#fde047';
  ctx.font = '900 60px "Courier New", ui-monospace, monospace';
  ctx.fillText(member.membershipCode || 'PENDING', P, H - P - 6);

  // Active pill
  const pill = 'ACTIVE';
  ctx.font = '900 22px system-ui, Arial, sans-serif';
  const pw = ctx.measureText(pill).width + 64;
  const px = W - P - pw;
  const py = H - P - 46;
  roundRect(ctx, px, py, pw, 46, 23);
  ctx.fillStyle = 'rgba(52,211,153,0.15)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(110,231,183,0.5)';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.fillStyle = '#6ee7b7';
  ctx.beginPath();
  ctx.arc(px + 26, py + 23, 6, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillText(pill, px + 42, py + 31);

  const finish = (url) => {
    const a = document.createElement('a');
    a.download = `SHT-Alumni-Card-${member.membershipCode || 'member'}.png`;
    a.href = url;
    a.click();
  };
  try {
    finish(canvas.toDataURL('image/png'));
  } catch {
    // A photo served without CORS headers taints the canvas: redraw without it.
    if (photoUrl) return downloadMemberCard(member, null);
    throw new Error('Could not create the card image.');
  }
  return true;
};

// ---------------------------------------------------------------------
// Card + actions (download / email)
// ---------------------------------------------------------------------
export const MemberCardActions = ({ member, onToast, compact = false }) => {
  const photo = useProfilePhoto(member.email);
  const [downloading, setDownloading] = useState(false);
  const [emailing, setEmailing] = useState(false);

  const download = async () => {
    setDownloading(true);
    try {
      await downloadMemberCard(member, photo);
    } catch (err) {
      onToast?.(err.message || 'Could not download the card.', 'error');
    } finally {
      setDownloading(false);
    }
  };

  const email = async () => {
    setEmailing(true);
    const r = await requestMembershipEmail(member.email, { resend: true });
    setEmailing(false);
    if (r.success) onToast?.(r.skipped ? 'Your card is already in your inbox.' : `Card sent to ${member.email}.`, 'success');
    else if (r.notConfigured) onToast?.('Email delivery is not set up yet. Download your card instead.', 'info');
    else onToast?.(r.error || 'Could not email your card.', 'error');
  };

  return (
    <div className={`flex gap-2 ${compact ? '' : 'flex-wrap justify-center'}`}>
      <button type="button" onClick={download} disabled={downloading} className="btn btn-primary text-xs">
        {downloading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />} Download card
      </button>
      {member.membershipCode && (
        <button type="button" onClick={email} disabled={emailing} className="btn btn-ghost text-xs">
          {emailing ? <Loader2 className="w-4 h-4 animate-spin" /> : <Mail className="w-4 h-4" />} Email it to me
        </button>
      )}
    </div>
  );
};

export const MemberCardModal = ({ member, onClose, onToast, title = 'Your member card', subtitle }) => {
  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return createPortal(
    <div className="fixed inset-0 z-[95] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4" onClick={onClose}>
      <div
        className="relative w-full max-w-md bg-slate-900/95 border border-white/10 rounded-3xl p-5 sm:p-6 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label={title}
      >
        <button type="button" onClick={onClose} className="absolute top-3 right-3 w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 text-white flex items-center justify-center" aria-label="Close">
          <X className="w-4 h-4" />
        </button>
        <h3 className="text-lg font-black text-white pr-8">{title}</h3>
        <p className="text-xs text-slate-400 mt-1 mb-4">
          {subtitle || 'Show it at alumni events and partner venues. Your membership number is your ID in the Community.'}
        </p>
        <MemberCard member={member} className="mx-auto" />
        <div className="mt-5">
          <MemberCardActions member={member} onToast={onToast} />
        </div>
      </div>
    </div>,
    document.body
  );
};

export default MemberCard;
