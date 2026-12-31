import { useState } from 'react';
import { Wallet, Lock, PartyPopper } from 'lucide-react';
import PaymentForm from '../components/payments/PaymentForm';
import { usePaymentMethods } from '../hooks/usePayments';
import { createPayment, updatePaymentStatus } from '../services/payments';
import { createClickNPayOrder } from '../services/clicknpay';
import { assertProfessionalName } from '../utils/language';
import { assignMembershipNumber } from '../services/membership';

const MONTHLY_FEE = 2;

const PaymentsView = ({ addToast, registeredAlumnus }) => {
  const { methods, loading } = usePaymentMethods();
  const [issuedCard, setIssuedCard] = useState(null);

  const handleSubmit = async (payload) => {
    try {
      // Checked before any money moves: this name is shown to other members.
      assertProfessionalName(payload.alumniName);

      if (payload.methodType === 'clicknpay') {
        const clientReference = `CNP-${Date.now()}-${Math.random().toString(36).slice(2, 8).toUpperCase()}`;

        const order = await createClickNPayOrder({
          amount: payload.amount,
          currency: payload.currency,
          customerEmail: payload.alumniEmail,
          customerPhone: payload.alumniWhatsapp,
          description: `Alumni Membership for ${payload.alumniName}`,
          clientReference,
        });

        if (!order.paymeUrl) {
          throw new Error('Payment gateway did not return a payment URL');
        }

        const savedPayment = await createPayment({
          ...payload,
          reference: order.clientReference,
          transactionId: order.transactionId || order.clientReference,
          status: 'pending',
          metadata: {
            clicknpay: order.raw,
            paymeUrl: order.paymeUrl,
          },
        });

        localStorage.setItem('clicknpay_return_ref', order.clientReference);
        // Stash the alumni details so the return page can issue a membership number.
        localStorage.setItem(
          'clicknpay_return_alumnus',
          JSON.stringify({
            fullName: payload.alumniName,
            email: payload.alumniEmail,
            whatsapp: payload.alumniWhatsapp,
          })
        );

        if (savedPayment?.id) {
          await updatePaymentStatus(savedPayment.id, 'pending', {
            transactionId: order.transactionId || order.clientReference,
            reference: order.clientReference,
            metadata: {
              clicknpay: order.raw,
              paymeUrl: order.paymeUrl,
            },
          });
        }

        window.location.href = order.paymeUrl;
      } else {
        await createPayment(payload);
        addToast('Payment request submitted successfully. We will contact you to confirm.', 'success');
      }
    } catch (error) {
      console.error(error);
      addToast(error?.message || 'Payment could not be started. Please try again.', 'error');
    }
  };

  if (loading) {
    return (
      <section className="flex-1 text-slate-100 py-8 px-4">
        <div className="max-w-3xl mx-auto text-center text-xs text-slate-400">Loading payment methods...</div>
      </section>
    );
  }

  const activeMethods = methods.filter(m => m.isActive);

  return (
    <section className="flex-1 text-slate-100 py-8 px-4">
      <div className="max-w-3xl mx-auto space-y-6">
        <div className="text-center">
          <div className="inline-flex items-center justify-center p-3 bg-white rounded-2xl shadow-xl mb-4 border-2 border-yellow-400">
            <div className="w-14 h-14 relative flex items-center justify-center overflow-hidden">
              <img src="/logo.jpeg" alt="School of Hospitality and Tourism" className="w-full h-full object-contain" />
            </div>
          </div>
          <h2 className="text-3xl md:text-4xl font-black font-mono text-yellow-400 uppercase tracking-tight">
            Alumni Membership
          </h2>
          <p className="text-xs text-slate-300 mt-1 max-w-md mx-auto">
            Membership is <span className="font-bold text-yellow-400">$2 per month</span> and unlocks the private <span className="font-bold text-yellow-400">Alumni Community</span>. You may pay any amount. Your membership number is issued immediately after payment.
          </p>
        </div>

        {registeredAlumnus && !issuedCard && (
          <div className="glass-strong p-4 flex items-start gap-3">
            <span className="w-10 h-10 rounded-full bg-emerald-500/20 text-emerald-300 flex items-center justify-center flex-shrink-0">
              <PartyPopper className="w-5 h-5" />
            </span>
            <div>
              <p className="text-sm font-bold text-white">
                Welcome to the alumni database, {registeredAlumnus.fullName}!
              </p>
              <p className="text-xs text-slate-300 mt-0.5">
                Please complete the suggested $2 monthly membership payment below to activate your membership and receive your membership number.
              </p>
            </div>
          </div>
        )}

        <div className="flex items-center justify-center gap-2 text-[11px] text-slate-400">
          <Lock className="w-3 h-3" />
          <span>Your information is protected by industry-standard encryption</span>
        </div>

        {activeMethods.length === 0 ? (
          <div className="glass-strong p-8 rounded-2xl text-center text-xs text-slate-400">
            <Wallet className="w-8 h-8 mx-auto mb-2 text-slate-600" />
            No active payment methods configured. Please contact administration.
          </div>
        ) : (
          <PaymentForm
            methods={activeMethods}
            onSubmit={handleSubmit}
            addToast={addToast}
            defaultAmount={MONTHLY_FEE}
            prefill={{
              alumniName: registeredAlumnus?.fullName || '',
              alumniEmail: registeredAlumnus?.email || '',
              alumniWhatsapp: registeredAlumnus?.whatsapp || '',
            }}
          />
        )}
      </div>
    </section>
  );
};

export default PaymentsView;
