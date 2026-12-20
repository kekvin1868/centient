// A picker per app whose payment notifications are caught (Settings → Auto-log payments, and step 1 of Connect
// iPhone): the account picked is where that app's banners wait in the Inbox (its `provider`); one account per app,
// picking another moves it; "I don't use it" = none.
import { everyday } from '../../lib/state';
import { accountApi } from '../../models/account';
import { BANNER_APPS } from '../../models/inbox';
import { persist } from '../../models/query';
import { PickerRow } from '../../ui/Fields';
import { showToast } from '../../ui/Toast';

/** The names of the apps that have an account, so the ones to tick on the phone. */
export const appsInUse = () =>
  BANNER_APPS.filter(a => everyday().some(x => x.provider === a.app)).map(a => a.label);

/** A picker per app; `onSwitchOn` hears an app go from "I don't use it" to an account. */
export function AppPickers({ onSwitchOn }: { onSwitchOn?: (label: string) => void }) {
  const accounts = everyday();
  return BANNER_APPS.map(({ app, label }) => {
    const current = accounts.find(a => a.provider === app) ?? null;
    return (
      <PickerRow
        key={app}
        label={label}
        value={current?.id ?? null}
        placeholder="I don't use it"
        options={accounts.map(a => ({ value: a.id, label: a.name }))}
        onChange={async id => {
          if (id === (current?.id ?? null)) return;
          const ok = await persist(() =>
            id
              ? accountApi.update(id, { provider: app })
              : accountApi.update(current!.id, { provider: null }),
          );
          if (!ok) return;
          showToast('Saved');
          if (id && !current) onSwitchOn?.(label);
        }}
      />
    );
  });
}
