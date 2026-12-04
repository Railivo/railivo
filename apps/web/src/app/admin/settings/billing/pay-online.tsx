'use client';

import type { OnlineOrderDto } from '@railivo/shared';
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { buttonClass, Card } from '@/components/ui';
import { confirmOnlineTopUpAction, startOnlineTopUpAction } from './online-actions';

interface RazorpayResponse {
  razorpay_order_id: string;
  razorpay_payment_id: string;
  razorpay_signature: string;
}
type RazorpayCtor = new (options: Record<string, unknown>) => { open: () => void };

/** Razorpay's own payment window, loaded only when someone pays. */
function loadCheckout(): Promise<RazorpayCtor> {
  const w = window as unknown as { Razorpay?: RazorpayCtor };
  if (w.Razorpay) return Promise.resolve(w.Razorpay);
  return new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = 'https://checkout.razorpay.com/v1/checkout.js';
    s.onload = () => (w.Razorpay ? resolve(w.Razorpay) : reject(new Error('not loaded')));
    s.onerror = () => reject(new Error('not loaded'));
    document.body.appendChild(s);
  });
}

/** Add money to the company's Railivo wallet with UPI, card or net banking (decision 0078). */
export function PayOnline() {
  const router = useRouter();
  const [amount, setAmount] = useState('');
  const [error, setError] = useState<string>();
  const [done, setDone] = useState<string>();
  const [pending, start] = useTransition();

  function pay() {
    setError(undefined);
    setDone(undefined);
    start(async () => {
      const res = await startOnlineTopUpAction(amount);
      if (!res.order) {
        setError(res.error);
        return;
      }
      const order: OnlineOrderDto = res.order;
      let Razorpay: RazorpayCtor;
      try {
        Razorpay = await loadCheckout();
      } catch {
        setError('The payment window could not load. Check the internet connection and try again.');
        return;
      }
      new Razorpay({
        key: order.keyId,
        order_id: order.orderId,
        amount: order.amountPaise,
        currency: order.currency,
        name: order.name,
        description: order.description,
        prefill: order.prefill,
        handler: async (r: RazorpayResponse) => {
          const ok = await confirmOnlineTopUpAction({
            orderId: r.razorpay_order_id,
            paymentId: r.razorpay_payment_id,
            signature: r.razorpay_signature,
          });
          if (ok.error) setError(ok.error);
          else {
            setDone('Paid. The money is in your wallet.');
            setAmount('');
            router.refresh();
          }
        },
      }).open();
    });
  }

  return (
    <Card className="space-y-3 p-5">
      <h2 className="font-semibold text-slate-900">Add money online</h2>
      <p className="text-sm text-slate-600">
        Pay by UPI, card or net banking. The money is in your wallet as soon as the payment goes
        through.
      </p>
      <div className="flex flex-wrap items-end gap-2">
        <label className="block text-sm font-medium text-slate-700">
          Amount (₹)
          <input
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            inputMode="decimal"
            placeholder="e.g. 10000"
            className="mt-1 block w-40 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm shadow-soft"
          />
        </label>
        <button
          type="button"
          disabled={pending || !amount.trim()}
          onClick={pay}
          className={buttonClass('brand')}
        >
          {pending ? 'Opening…' : 'Pay'}
        </button>
      </div>
      {done ? (
        <p role="status" className="text-sm font-medium text-rail">
          {done}
        </p>
      ) : null}
      {error ? (
        <p role="alert" className="text-sm text-red-600">
          {error}
        </p>
      ) : null}
    </Card>
  );
}
