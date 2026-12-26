// Settings' "Auto-log payments": the person's own list of apps and the account each one's payments land on, whether their
// iPhone is connected and working, and the notifications that were no payment.
// - Apps (AppList): add, pick the account, swipe to remove. Adding one with a phone connected shows the one step left:
//   pick that app in the iPhone automation too.
// - iPhone: "Last contact" = the phone sent anything (promos too); "Last payment" = the last one caught. Never =
//   the phone setup is broken; contact but no new payment = a sentence Centient doesn't know.
// - Not understood: banners with an amount and no known sentence, kept 7 days; Add puts one in the Inbox.
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { formatMoney } from '../../lib/format';
import { me } from '../../lib/state';
import { appName, inboxQueries } from '../../models/inbox';
import { agoText, phoneApi, phoneQueries } from '../../models/phone';
import { persist } from '../../models/query';
import { ConfirmSheet } from '../../ui/ConfirmSheet';
import { Group, Row } from '../../ui/List';
import { showToast } from '../../ui/Toast';
import { AppList } from './AppList';
import { ConnectSheet } from './ConnectSheet';
import { AppsPic } from './PhonePics';

export function AutoLog() {
  const { data: phone } = useQuery(phoneQueries.status());
  const { data: banners } = useQuery(phoneQueries.banners());
  const { data: apps } = useQuery(inboxQueries.apps());
  // Each opening is a fresh sheet (a new number), told once whether a phone was connected before: connecting
  // makes `phone.connected` true while the sheet is still open.
  const [connecting, setConnecting] = useState({ n: 0, again: false });
  const [open, setOpen] = useState(false);
  const [leaving, setLeaving] = useState(false);
  /** An app just added, still to be picked on the iPhone. */
  const [added, setAdded] = useState<string | null>(null);
  const today = me.value?.today ?? '';
  const ago = (iso: string) => agoText(iso, Date.now(), today);
  const last = banners?.last;

  return (
    <>
      <Group
        label="Auto-log payments"
        foot={
          apps?.length
            ? 'Payments from these apps land in your Inbox. Swipe an app left to remove it.'
            : 'Tap an app you pay with. Its payments land in your Inbox.'
        }
      >
        <AppList onAdded={name => phone?.connected && setAdded(name)} />
      </Group>
      {added && (
        <div className="panel mx-4 mb-4 flex flex-col gap-3 rounded-2xl bg-white p-4 dark:bg-raised">
          <AppsPic apps={(apps ?? []).map(a => appName(a.app))} fresh={added} />
          <p className="text-center text-[16px] font-bold">Also add {added} on your iPhone</p>
          <p className="-mt-2 text-center text-[14px] text-muted">
            Shortcuts → ‹ Library → Automation → your Centient one → +
          </p>
          <button
            type="button"
            className="panel rounded-sm bg-miku px-3 py-2 text-[15px] text-on-miku"
            onClick={() => setAdded(null)}
          >
            Got it
          </button>
        </div>
      )}

      <Group label="iPhone">
        <Row
          title="Last contact"
          trail={!phone?.connected ? 'Not connected' : phone.heardAt ? ago(phone.heardAt) : 'Never'}
        />
        <Row
          title="Last payment"
          sub={
            last
              ? `${formatMoney(Math.abs(last.amount ?? 0), 'IDR')}${last.merchant || last.note ? ` · ${last.merchant ?? last.note}` : ''}`
              : undefined
          }
          trail={last ? ago(last.caughtAt) : 'None yet'}
        />
        <Row
          title={
            <span className="text-primary">
              {phone?.connected ? 'Connect again' : 'Connect iPhone'}
            </span>
          }
          onClick={() => {
            setConnecting(c => ({ n: c.n + 1, again: Boolean(phone?.connected) }));
            setOpen(true);
          }}
        />
        {phone?.connected && <Row title="Disconnect" danger onClick={() => setLeaving(true)} />}
      </Group>

      {Boolean(banners?.misses.length) && (
        <Group
          label="Not understood"
          foot="Kept 7 days. A payment here? Add it, and share its words so Centient learns them."
        >
          {banners!.misses.map(m => (
            <Row
              key={m.id}
              title={`${m.amount ? formatMoney(m.amount, 'IDR') : '?'}${m.app ? ` · ${appName(m.app)}` : ''}`}
              sub={`${m.text.replace(/\s+/g, ' ')} · ${ago(m.caughtAt)}`}
              trail={<span className="text-primary">Add</span>}
              onClick={() =>
                persist(() => phoneApi.addMiss(m.id)).then(ok => ok && showToast('In the Inbox'))
              }
            />
          ))}
        </Group>
      )}

      {connecting.n > 0 && (
        <ConnectSheet
          key={`connect:${connecting.n}`}
          open={open}
          again={connecting.again}
          onClose={() => setOpen(false)}
        />
      )}
      <ConfirmSheet
        open={leaving}
        message="Disconnect your iPhone? Its payments stop arriving until you connect again."
        confirmLabel="Disconnect"
        onCancel={() => setLeaving(false)}
        onConfirm={async () => {
          setLeaving(false);
          if (await persist(() => phoneApi.disconnect(), [phoneQueries.all()]))
            showToast('Disconnected');
        }}
      />
    </>
  );
}
