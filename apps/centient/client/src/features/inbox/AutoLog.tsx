// Settings' "Auto-log payments": which account each app's payment notifications land on, whether this person's
// iPhone is connected and working, and the notifications Centient couldn't read.
// - Pickers: the account picked here (its `provider`) is where an app's banners wait in the Inbox; one account per
//   app (picking another moves it). "I don't use it" = none. Switching an app on later shows the one phone step it
//   needs: tick that app in the iPhone automation too.
// - iPhone: "heard" = the phone sent anything (promos too); "Last payment" = the last one caught. Never heard =
//   the phone setup is broken; heard but no new payment = a sentence Centient doesn't know.
// - Not understood: banners with an amount and no known sentence, kept 7 days; Add puts one in the Inbox.
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { formatMoney } from '../../lib/format';
import { everyday, me } from '../../lib/state';
import { appName, BANNER_APPS } from '../../models/inbox';
import { agoText, phoneApi, phoneQueries } from '../../models/phone';
import { persist } from '../../models/query';
import { ConfirmSheet } from '../../ui/ConfirmSheet';
import { Group, Row } from '../../ui/List';
import { showToast } from '../../ui/Toast';
import { AppPickers } from './AppPickers';
import { ConnectSheet } from './ConnectSheet';
import { AutomationPic } from './PhonePics';

export function AutoLog() {
  const { data: phone } = useQuery(phoneQueries.status());
  const { data: banners } = useQuery(phoneQueries.banners());
  // Each opening is a fresh sheet (a new number), told once whether a phone was connected before: connecting
  // makes `phone.connected` true while the sheet is still open.
  const [connecting, setConnecting] = useState({ n: 0, again: false });
  const [open, setOpen] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [switchedOn, setSwitchedOn] = useState<string | null>(null);
  const today = me.value?.today ?? '';
  const ago = (iso: string) => agoText(iso, Date.now(), today);
  const used = BANNER_APPS.filter(a => everyday().some(x => x.provider === a.app)).map(
    a => a.label,
  );
  const last = banners?.last;

  return (
    <>
      <Group
        label="Auto-log payments"
        foot="Payments from these apps land in your Inbox. Promos are skipped."
      >
        <AppPickers onSwitchOn={label => phone?.connected && setSwitchedOn(label)} />
      </Group>
      {switchedOn && (
        <div className="panel mx-4 mb-4 flex flex-col gap-3 rounded-2xl bg-white p-4 dark:bg-raised">
          <AutomationPic apps={used} fresh={switchedOn} />
          <p className="text-center text-[16px] font-bold">Also tick {switchedOn} on your iPhone</p>
          <p className="-mt-2 text-center text-[14px] text-muted">
            Shortcuts → Automation → your Centient one
          </p>
          <button
            type="button"
            className="panel rounded-sm bg-miku px-3 py-2 text-[15px] text-on-miku"
            onClick={() => setSwitchedOn(null)}
          >
            Got it
          </button>
        </div>
      )}

      <Group label="iPhone">
        <Row
          title="Heard"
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
        {phone?.connected && (
          <Row
            title={<span className="text-bad">Disconnect</span>}
            onClick={() => setLeaving(true)}
          />
        )}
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
