import { useEffect, useState } from 'react';
import { CheckCircle2, XCircle, Loader2, RefreshCw, Home, Users } from 'lucide-react';
import MemberCard, { MemberCardActions, MemberCardModal } from '../components/community/MemberCard';
import { checkClickNPayOrderStatus } from '../services/clicknpay';
import { fetchPayments, updatePaymentStatus } from '../services/payments';
import { assignMembershipNumber, formatMembershipCode } from '../services/membership';
import { setMemberSession } from '../services/community';

const toMember = (card) => ({
  email: (card?.alumnus?.email || '').toLowerCase(),
  name: card?.alumnus?.fullName || 'Member',
  membershipCode: card?.membershipCode,
  memberSince: card?.memberSince || new Date().toISOString(),
});

const MembershipCard = ({ card, onDone, onToast }) => {
  const member = toMember(card);
  const [showModal, setShowModal] = useState(true);

  // Payment = membership: drop the new member straight into the Community.
  const enterCircle = () => {
    setMemberSession(member);
    window.location.href = '/?view=community';
  };

  return (
    <div className="flex flex-col md:flex-row gap-6 items-center">
      <MemberCard member={member} />

      <div className="text-left space-y-3 w-full md:w-auto">
        <p className="text-sm font-bold text-white">Your membership is active.</p>
        <p className="text-xs text-slate-300 leading-relaxed max-w-xs">
          Your membership number is <span className="font-mono font-bold text-yellow-400">{card.membershipCode}</span>.
          We've emailed it with your digital card to <span className="text-white">{member.email || 'your inbox'}</span>.
          Add a profile photo in the Community and it appears on your card.
        </p>
        <button
          onClick={enterCircle}
          className="w-full py-3 bg-gradient-to-r from-purple-700 to-purple-600 hover:from-purple-600 hover:to-purple-500 text-white font-black rounded-xl transition shadow-lg text-sm flex items-center justify-center gap-2"
        >
          <Users className="w-4 h-4" />
          Enter the Alumni Community
        </button>
        <div className="flex flex-wrap gap-2">
          <MemberCardActions member={member} onToast={onToast} compact />
          <button onClick={onDone} className="btn btn-ghost text-xs">
            <Home className="w-4 h-4" />
            Home
          </button>
        </div>
      </div>

      {showModal && (
        <MemberCardModal
          member={member}
          onToast={onToast}
          onClose={() => setShowModal(false)}
          title={`Welcome, member ${card.membershipCode}!`}
          subtitle="Your payment was received and your membership number has been issued. Save your card. You'll also find it in the Community."
        />
      )}
    </div>
  );
};

const PaymentReturnView = ({ addToast }) => {
  const [status, setStatus] = useState('checking');
  const [message, setMessage] = useState('Verifying your payment with ClickNPay...');
  const [clientReference, setClientReference] = useState(null);
  const [membership, setMembership] = useState(null);
  const [retrying, setRetrying] = useState(false);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    let ref = params.get('clientReference') || params.get('client_reference') || params.get('reference');

    if (!ref) {
      ref = localStorage.getItem('clicknpay_return_ref');
      if (ref) localStorage.removeItem('clicknpay_return_ref');
    }

    setClientReference(ref);

    if (!ref) {
      setStatus('error');
      setMessage('Missing payment reference. Please contact support if you completed the payment.');
      return;
    }

    verifyPayment(ref);
  }, []);

  const issueMembership = async (payment, ref) => {
    let alumnus = null;
    try {
      const raw = localStorage.getItem('clicknpay_return_alumnus');
      if (raw) {
        alumnus = JSON.parse(raw);
        localStorage.removeItem('clicknpay_return_alumnus');
      }
    } catch {
      alumnus = null;
    }

    // The payment record is the source of truth for who paid.
    if (payment?.alumniEmail) {
      alumnus = {
        ...(alumnus || {}),
        fullName: payment.alumniName || alumnus?.fullName,
        email: payment.alumniEmail,
        whatsapp: payment.alumniWhatsapp || alumnus?.whatsapp,
      };
    }

    if (!alumnus?.email) return null;

    try {
      const result = await assignMembershipNumber(payment, alumnus);
      setMembership({ ...result, alumnus, memberSince: new Date().toISOString() });

      const { sendMembershipCard } = await import('../services/email.js');
      sendMembershipCard(alumnus, result.membershipCode);

      return result;
    } catch (err) {
      console.warn('Membership issue failed:', err);
      return null;
    }
  };

  const verifyPayment = async (ref) => {
    try {
      const result = await checkClickNPayOrderStatus(ref);
      const raw = (result.status || '').toUpperCase();

      if (raw === 'SUCCESS' || raw === 'SUCCEEDED') {
        setStatus('success');
        setMessage('Your membership payment was successful. Your membership number is ready below.');
      } else if (['PENDING', 'INITIATED', 'PROCESSING'].includes(raw)) {
        setStatus('pending');
        setMessage('Your payment is being processed. We will confirm once it is completed.');
      } else if (raw === 'FAILED' || raw === 'ERROR') {
        setStatus('failed');
        setMessage('Your payment was declined or failed. Please try again or contact support.');
      } else {
        setStatus('unknown');
        setMessage(`Payment status: ${result.status || 'unknown'}. Please keep this page open.`);
      }

      try {
        const payments = await fetchPayments();
        let payment = payments.find(p => p.reference === ref || p.transactionId === ref);

        const mapped = raw === 'SUCCESS' || raw === 'SUCCEEDED'
          ? 'paid'
          : ['FAILED', 'ERROR'].includes(raw)
            ? 'failed'
            : 'pending';

        // 1. Persist the verified status first, preserving any membership data.
        if (payment) {
          await updatePaymentStatus(payment.id, mapped, {
            metadata: { ...payment.metadata, clicknPay: result.raw },
          });
          payment = {
            ...payment,
            status: mapped,
            metadata: { ...payment.metadata, clicknPay: result.raw },
          };
        }

        // 2. Only a successful payment unlocks a membership number.
        if (payment && mapped === 'paid') {
          if (payment.metadata?.membershipNumber) {
            const n = Number(payment.metadata.membershipNumber);
            setMembership({
              membershipNumber: n,
              membershipCode: formatMembershipCode(n),
              memberSince: payment.metadata.membershipIssuedAt || payment.createdAt,
              alumnus: {
                fullName: payment.alumniName,
                email: payment.alumniEmail,
                whatsapp: payment.alumniWhatsapp,
              },
            });
          } else {
            await issueMembership(payment, ref);
          }
        }
      } catch (updateErr) {
        console.warn('Could not update payment record status:', updateErr);
      }
    } catch (err) {
      setStatus('error');
      setMessage('We could not verify your payment right now. Please try again or contact support.');
      console.error(err);
    }
  };

  const handleRetry = async () => {
    if (!clientReference) return;
    setRetrying(true);
    await verifyPayment(clientReference);
    setRetrying(false);
  };

  const getStatusColor = () => {
    if (status === 'success') return 'text-emerald-300 border-emerald-400/40 bg-emerald-950/50';
    if (status === 'failed' || status === 'error') return 'text-rose-300 border-rose-500/40 bg-rose-950/50';
    if (status === 'pending' || status === 'checking') return 'text-yellow-300 border-yellow-500/40 bg-yellow-950/50';
    return 'text-slate-300 border-white/15 bg-slate-900/40';
  };

  const getStatusIcon = () => {
    if (status === 'checking') return <Loader2 className="w-10 h-10 animate-spin" />;
    if (status === 'success') return <CheckCircle2 className="w-10 h-10" />;
    if (status === 'failed' || status === 'error') return <XCircle className="w-10 h-10" />;
    return <RefreshCw className="w-10 h-10" />;
  };

  return (
    <section className="flex-1 text-slate-100 py-8 px-4">
      <div className="max-w-3xl mx-auto space-y-4">
        <div className={`glass-strong p-6 flex items-start gap-4 ${getStatusColor()}`}>
          <div className="flex-shrink-0 mt-0.5">{getStatusIcon()}</div>
          <div>
            <p className="text-sm font-bold">Payment Verification</p>
            <p className="text-xs mt-1 leading-relaxed">{message}</p>
            {clientReference && status !== 'checking' && (
              <p className="text-[11px] mt-2 font-mono text-slate-300/80 break-all">
                Reference: {clientReference}
              </p>
            )}
          </div>
        </div>

        {status === 'success' && membership && (
          <div className="glass-strong p-6">
            <MembershipCard
              card={membership}
              onDone={() => { window.location.href = '/'; }}
              onToast={addToast}
            />
          </div>
        )}

        {(status === 'pending' || status === 'error' || status === 'failed') && (
          <div className="flex justify-center gap-3">
            <button
              onClick={handleRetry}
              disabled={retrying}
              className="btn btn-secondary flex items-center gap-2"
            >
              <RefreshCw className={`w-4 h-4 ${retrying ? 'animate-spin' : ''}`} />
              {retrying ? 'Checking...' : 'Check Again'}
            </button>
            <button
              onClick={() => { window.location.href = '/'; }}
              className="btn btn-ghost flex items-center gap-2"
            >
              <Home className="w-4 h-4" />
              Home
            </button>
          </div>
        )}

        {status === 'success' && !membership && (
          <div className="flex justify-center">
            <button
              onClick={() => { window.location.href = '/'; }}
              className="btn btn-secondary flex items-center gap-2"
            >
              <Home className="w-4 h-4" />
              Back to Home
            </button>
          </div>
        )}
      </div>
    </section>
  );
};

export default PaymentReturnView;
