// Home's Inbox: an 8-bit letter tray in the header, one tap from the payments waiting for your OK. Its picture and badge
// tell three states apart: empty (nothing waits), waiting (a letter lies in it, dark count) and new (a letter drops in,
// pink count) for anything that arrived since the Inbox was last opened.
import { useQuery } from '@tanstack/react-query';
import { inboxQueries, inboxSeen } from '../../models/inbox';
import { InboxIcon } from '../../ui/InboxIcon';

export function InboxButton({ onOpen }: { onOpen: () => void }) {
  const { data } = useQuery(inboxQueries.count());
  const waiting = data?.waiting ?? 0;
  const fresh = waiting > 0 && data!.newest > inboxSeen.value;
  return (
    <button
      type="button"
      onClick={onOpen}
      aria-haspopup="dialog"
      aria-label={
        waiting
          ? `Inbox, ${waiting} payment${waiting === 1 ? '' : 's'} to review${fresh ? ', new' : ''}`
          : 'Inbox, nothing waiting'
      }
      className="panel relative grid size-11 shrink-0 place-items-center rounded-xl bg-white active:opacity-80 dark:bg-raised"
    >
      {/* A new letter hops three times, then rests. */}
      <span className={fresh ? 'inbox-hop' : undefined}>
        <InboxIcon state={fresh ? 'new' : waiting ? 'waiting' : 'empty'} />
      </span>
      {waiting > 0 && (
        <span aria-hidden="true" className={`inbox-badge ${fresh ? 'fresh' : ''}`}>
          {waiting > 99 ? '99+' : waiting}
        </span>
      )}
    </button>
  );
}
