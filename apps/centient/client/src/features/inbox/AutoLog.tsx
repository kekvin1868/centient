// Settings' "Auto-log payments" group: which account each app's payment notifications land on. The phone's
// Shortcut sends a banner with the app's name; the account picked here (its `provider`) is where it waits in the
// Inbox. One account per app: picking another moves it there (the server clears the last one).
import { everyday } from '../../lib/state';
import { accountApi } from '../../models/account';
import { persist } from '../../models/query';
import { PickerRow } from '../../ui/Fields';
import { Group } from '../../ui/List';
import { showToast } from '../../ui/Toast';

const APPS = [
  { app: 'MYBCA', label: 'myBCA' },
  { app: 'OVO', label: 'OVO' },
] as const;

export function AutoLog() {
  const accounts = everyday();
  return (
    <Group
      label="Auto-log payments"
      foot="A payment notification from these apps lands in the Inbox on the account picked here. Promos are ignored."
    >
      {APPS.map(({ app, label }) => {
        const current = accounts.find(a => a.provider === app) ?? null;
        return (
          <PickerRow
            key={app}
            label={label}
            value={current?.id ?? null}
            placeholder="Not set"
            options={accounts.map(a => ({ value: a.id, label: a.name }))}
            onChange={async id => {
              if (id === (current?.id ?? null)) return;
              const ok = await persist(() =>
                id
                  ? accountApi.update(id, { provider: app })
                  : accountApi.update(current!.id, { provider: null }),
              );
              if (ok) showToast('Saved');
            }}
          />
        );
      })}
    </Group>
  );
}
