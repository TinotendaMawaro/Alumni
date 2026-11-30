import { useState } from 'react';
import { Users, Mail, ArrowRight, Loader2, Sparkles, ShieldCheck, Wallet } from 'lucide-react';
import { verifyMember } from '../../services/community';

const MemberGate = ({ onJoin, onNavigatePay }) => {
  const [email, setEmail] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const submit = async (e) => {
    e.preventDefault();
    if (submitting) return;
    setError('');
    setSubmitting(true);
    try {
      const result = await verifyMember(email);
      if (result.ok) {
        onJoin(result.member);
      } else {
        setError(result.reason);
      }
    } catch {
      setError('Something went wrong. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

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
            <h3 className="text-2xl font-black font-mono text-white">The Alumni Circle</h3>
            <p className="text-xs text-slate-400 mt-2 leading-relaxed">
              An exclusive community for paid SHT alumni members. Celebrate wins, share opportunities,
              and stay connected with your family. Enter your membership email to join.
            </p>
          </div>

          <form onSubmit={submit} className="space-y-4">
            <div>
              <label className="block text-xs font-bold uppercase text-slate-300 mb-1">
                Membership Email <span className="text-yellow-400">*</span>
              </label>
              <div className="relative">
                <Mail className="input-icon" />
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="input-field pl-10"
                />
              </div>
              <p className="text-[11px] text-slate-500 mt-1">Use the email you registered and paid with.</p>
            </div>

            {error && (
              <div className="bg-rose-500/10 border border-rose-400/30 text-rose-200 text-xs rounded-xl p-3">
                {error}
                {/[Nn]o paid membership/.test(error) && (
                  <button
                    type="button"
                    onClick={onNavigatePay}
                    className="mt-2 flex items-center gap-1.5 text-yellow-300 font-bold hover:underline"
                  >
                    <Wallet className="w-3.5 h-3.5" /> Go to membership payment
                  </button>
                )}
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-3.5 bg-gradient-to-r from-purple-700 to-purple-600 hover:from-purple-600 hover:to-purple-500 disabled:opacity-60 text-white font-bold rounded-xl transition shadow-lg text-sm flex items-center justify-center gap-2"
            >
              {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <ArrowRight className="w-4 h-4" />}
              <span>{submitting ? 'Verifying membership…' : 'Enter the Circle'}</span>
            </button>
          </form>

          <div className="mt-5 pt-4 border-t border-white/10 flex items-center justify-center gap-2 text-[11px] text-slate-500">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
            <span>Your membership is verified securely. Only paid members can see posts.</span>
          </div>
        </div>
      </div>
    </div>
  );
};

export default MemberGate;
