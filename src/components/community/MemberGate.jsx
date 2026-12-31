import { useState } from 'react';
import { Users, Mail, ArrowRight, Loader2, Sparkles, ShieldCheck, Crown, Check, KeyRound } from 'lucide-react';
import { signInMember } from '../../services/community';

const PERKS = [
  'Private members-only feed',
  'Jobs, referrals & mentorship',
  'Events, reunions & meet-ups',
  'Your official membership number',
];

const MemberGate = ({ onJoin, onNavigatePay }) => {
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [codeSent, setCodeSent] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const run = async (withCode) => {
    if (submitting) return;
    setError('');
    setSubmitting(true);
    try {
      const result = await signInMember(email, withCode);
      if (result.ok) {
        onJoin(result.member);
      } else if (result.codeSent) {
        setCode('');
        setCodeSent(true);
      } else {
        setError(result.reason);
      }
    } catch {
      setError('Something went wrong. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const submit = (e) => {
    e.preventDefault();
    run(codeSent ? code : '');
  };

  const changeEmail = () => {
    setCodeSent(false);
    setCode('');
    setError('');
  };

  const notAMember = /[Nn]o paid membership/.test(error);

  return (
    <div className="max-w-lg mx-auto my-8 md:my-14">
      <div className="card p-6 md:p-8 relative overflow-hidden">
        <div className="absolute -right-10 -top-10 w-40 h-40 rounded-full bg-purple-500/20 blur-3xl" />
        <div className="absolute -left-10 -bottom-10 w-40 h-40 rounded-full bg-yellow-400/10 blur-3xl" />

        <div className="relative">
          <div className="w-16 h-16 bg-gradient-to-br from-purple-500 to-yellow-400 rounded-2xl flex items-center justify-center mx-auto mb-4 text-white shadow-lg">
            <Users className="w-8 h-8" />
          </div>

          <div className="text-center mb-6">
            <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-widest text-yellow-300 bg-yellow-400/10 border border-yellow-400/25 px-3 py-1 rounded-full mb-3">
              <Sparkles className="w-3 h-3" /> Members Only
            </div>
            <h3 className="text-2xl font-black font-mono text-white">The Alumni Community</h3>
            <p className="text-xs text-slate-400 mt-2 leading-relaxed">
              The private community for SHT alumni members. Already a member? Sign in below.
              New here? Become a member and step straight in.
            </p>
          </div>

          {/* --- Existing members --- */}
          <form onSubmit={submit} className="space-y-3">
            <label className="block text-xs font-bold uppercase text-slate-300">
              Member sign in
            </label>
            <div className="relative">
              <Mail className="input-icon" />
              <input
                type="email"
                required
                readOnly={codeSent}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="Email you paid with"
                className="input-field pl-10"
              />
            </div>

            {codeSent && (
              <>
                <p className="text-xs text-slate-300" role="status">
                  We emailed you a 6-digit code. It expires in 10 minutes. Check your spam folder too.
                </p>
                <div className="relative">
                  <KeyRound className="input-icon" />
                  <input
                    type="text"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    maxLength={6}
                    required
                    autoFocus
                    aria-label="Sign-in code"
                    value={code}
                    onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
                    placeholder="6-digit code"
                    className="input-field pl-10 font-mono tracking-widest"
                  />
                </div>
                <div className="flex justify-between text-[11px] font-bold text-yellow-300">
                  <button type="button" onClick={() => run('')} disabled={submitting}>Send a new code</button>
                  <button type="button" onClick={changeEmail}>Use another email</button>
                </div>
              </>
            )}

            {error && (
              <div className={`text-xs rounded-xl p-3 ${notAMember ? 'bg-yellow-400/10 border border-yellow-400/30 text-yellow-100' : 'bg-rose-500/10 border border-rose-400/30 text-rose-200'}`}>
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-3 bg-gradient-to-r from-purple-700 to-purple-600 hover:from-purple-600 hover:to-purple-500 disabled:opacity-60 text-white font-bold rounded-xl transition shadow-lg text-sm flex items-center justify-center gap-2"
            >
              {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <ArrowRight className="w-4 h-4" />}
              <span>{submitting ? 'Verifying membership…' : 'Enter the Community'}</span>
            </button>
          </form>

          {/* --- Divider --- */}
          <div className="flex items-center gap-3 my-6">
            <span className="flex-1 h-px bg-white/10" />
            <span className="text-[10px] font-bold uppercase tracking-widest text-slate-500">New to the Community?</span>
            <span className="flex-1 h-px bg-white/10" />
          </div>

          {/* --- Become a member (payment = membership) --- */}
          <div className={`rounded-2xl p-4 border ${notAMember ? 'border-yellow-400/50 bg-yellow-400/[0.06] ring-1 ring-yellow-400/30' : 'border-white/10 bg-white/[0.03]'}`}>
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="w-9 h-9 rounded-xl bg-gradient-to-br from-yellow-400 to-amber-300 text-purple-950 flex items-center justify-center shadow">
                  <Crown className="w-5 h-5" />
                </span>
                <div>
                  <p className="text-sm font-black text-white leading-none">Become a member</p>
                  <p className="text-[11px] text-slate-400 mt-0.5">Membership unlocks the Community</p>
                </div>
              </div>
              <div className="text-right">
                <p className="text-lg font-black text-yellow-300 leading-none">$2<span className="text-xs text-slate-400 font-bold">/mo</span></p>
              </div>
            </div>

            <ul className="grid grid-cols-2 gap-x-3 gap-y-1.5 mt-3">
              {PERKS.map((p) => (
                <li key={p} className="flex items-start gap-1.5 text-[11px] text-slate-300">
                  <Check className="w-3.5 h-3.5 text-emerald-400 flex-shrink-0 mt-0.5" />
                  <span>{p}</span>
                </li>
              ))}
            </ul>

            <button
              type="button"
              onClick={onNavigatePay}
              className="w-full mt-4 py-3 bg-gradient-to-r from-yellow-400 to-amber-300 hover:from-amber-300 hover:to-yellow-400 text-purple-950 font-black rounded-xl transition shadow-lg text-sm flex items-center justify-center gap-2"
            >
              <Crown className="w-4 h-4" />
              <span>Become a member for $2/month</span>
            </button>
          </div>

          <div className="mt-5 pt-4 border-t border-white/10 flex items-center justify-center gap-2 text-[11px] text-slate-500">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
            <span>Secure payment. Your membership is verified automatically.</span>
          </div>
        </div>
      </div>
    </div>
  );
};

export default MemberGate;
