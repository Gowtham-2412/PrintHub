import React, { useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { BellRing, CheckCircle2, Send, X } from 'lucide-react';
import api from '../services/AxiosSetup';

const NotifyCustomerModal = ({ order, shop, onClose, onNotified }) => {
  const [message, setMessage] = useState('');
  const [sending, setSending] = useState(false);

  useEffect(() => {
    if (!order || !shop) return;
    const customerName = order.customerId?.name || 'Customer';
    const amountLine =
      order.priceFinalized || Number(order.totalAmount || 0) > 0
        ? ` Total bill: Rs ${Number(order.totalAmount || 0).toLocaleString()}.`
        : '';
    setMessage(
      `Hi ${customerName}, your print order ${order.orderNumber} at ${shop.businessName} is completed and ready for pickup.${amountLine}`
    );
  }, [order, shop]);

  if (!order || !shop) return null;

  const customerName = order.customerId?.name || 'Customer';
  const customerPhone = order.customerId?.phone || '';
  const history = Array.isArray(order.messages) ? order.messages : [];

  const quickTemplates = [
    {
      label: 'Ready for pickup',
      text: `Hi ${customerName}, your print order ${order.orderNumber} at ${shop.businessName} is completed and ready for pickup.`,
    },
    {
      label: 'Printing now',
      text: `Hi ${customerName}, we have started printing your order ${order.orderNumber} at ${shop.businessName}.`,
    },
    {
      label: 'Bill finalized',
      text: `Hi ${customerName}, your final bill for order ${order.orderNumber} is Rs ${Number(
        order.totalAmount || 0
      ).toLocaleString()}. Please collect from the counter.`,
    },
  ];

  const handleSendDirect = async (e) => {
    e.preventDefault();
    const trimmed = message.trim();
    if (!trimmed) {
      toast.error('Please enter a message to send');
      return;
    }

    setSending(true);
    try {
      const { data } = await api.post(`/shops/${shop._id}/orders/${order._id}/notify`, {
        message: trimmed,
        channel: 'in_app',
      });
      onNotified?.(data.order);
      if (data.deliveredLive) {
        toast.success('Message delivered live to customer browser');
      } else {
        toast.success("Message saved to customer's order status page");
      }
      onClose();
    } catch (error) {
      toast.error(error.response?.data?.message || 'Failed to send direct message');
    } finally {
      setSending(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      role="dialog"
      aria-modal="true"
    >
      <div className="relative w-full max-w-lg rounded-lg border border-border bg-card p-6 text-card-foreground shadow-lg space-y-5">
        <button
          type="button"
          onClick={onClose}
          aria-label="Close message dialog"
          className="absolute right-4 top-4 rounded-md p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground"
        >
          <X size={16} />
        </button>

        <div className="flex items-start gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-emerald-500/10 text-emerald-700 dark:text-emerald-400">
            <BellRing size={18} />
          </div>
          <div>
            <h3 className="text-base font-semibold">Direct Message to Customer</h3>
            <p className="text-xs text-muted-foreground">
              {customerName} {customerPhone ? `· ${customerPhone}` : ''} ·{' '}
              <span className="font-mono">{order.orderNumber}</span>
            </p>
          </div>
        </div>

        {history.length > 0 && (
          <div className="max-h-32 space-y-1.5 overflow-y-auto rounded-md border border-border bg-secondary p-3">
            <p className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
              Previously Sent
            </p>
            {history.map((msg, idx) => (
              <div
                key={msg._id || idx}
                className="flex items-start justify-between gap-2 rounded-sm bg-card px-2.5 py-1.5 text-xs"
              >
                <span className="leading-relaxed">{msg.text}</span>
                <span className="shrink-0 font-mono text-[10px] text-muted-foreground">
                  {msg.sentAt
                    ? new Date(msg.sentAt).toLocaleTimeString([], {
                        hour: '2-digit',
                        minute: '2-digit',
                      })
                    : ''}
                </span>
              </div>
            ))}
          </div>
        )}

        <form onSubmit={handleSendDirect} className="space-y-4">
          <div className="flex flex-wrap gap-1.5">
            {quickTemplates.map((tpl) => (
              <button
                key={tpl.label}
                type="button"
                onClick={() => setMessage(tpl.text)}
                className="rounded-sm border border-border bg-secondary px-2.5 py-1 text-[11px] font-medium text-muted-foreground hover:bg-muted hover:text-foreground"
              >
                {tpl.label}
              </button>
            ))}
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-muted-foreground">
              Message
            </label>
            <textarea
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              rows={4}
              maxLength={500}
              required
              className="w-full rounded-md border border-input bg-background p-3 text-sm outline-none focus:border-primary"
            />
            <p className="mt-1 text-[11px] text-muted-foreground">
              Delivered directly to the customer&apos;s PrintHub order status page and browser alerts.
            </p>
          </div>

          <div className="flex justify-end gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="rounded-md border border-border bg-background px-4 py-2 text-xs font-medium hover:bg-muted"
            >
              Skip
            </button>
            <button
              type="submit"
              disabled={sending || !message.trim()}
              className="inline-flex items-center gap-1.5 rounded-md bg-emerald-700 px-4 py-2 text-xs font-medium text-white hover:bg-emerald-800 disabled:opacity-50"
            >
              <Send size={13} />
              {sending ? 'Sending...' : 'Send Direct Message'}
            </button>
          </div>
        </form>

        {order.completionNotification?.sent && (
          <div className="flex items-center gap-1.5 text-[11px] text-emerald-700 dark:text-emerald-400">
            <CheckCircle2 size={12} /> Last notified at{' '}
            {new Date(order.completionNotification.sentAt).toLocaleTimeString([], {
              hour: '2-digit',
              minute: '2-digit',
            })}
          </div>
        )}
      </div>
    </div>
  );
};

export default NotifyCustomerModal;
