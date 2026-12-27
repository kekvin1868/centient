// "■ BCA · Food": the account and pocket an entry's money is in, with the pocket's color. The words say it all; the
// color only makes it quick to find.
import type { Place } from '../../lib/labels';

/** `hideAccount`: the list already shows one account, so only the pocket is news. */
export function PlaceLine({ place, hideAccount }: { place: Place; hideAccount?: boolean }) {
  const words = [hideAccount ? '' : place.account, place.pocket?.name].filter(Boolean).join(' · ');
  if (!words) return null;
  return (
    <span className="flex items-start gap-1.5">
      {place.pocket && (
        <span
          className="mt-[0.42em] size-3 shrink-0 rounded-[3px] border border-ink"
          style={{ background: place.pocket.color }}
          aria-hidden="true"
        />
      )}
      <span className="line-clamp-2 min-w-0 break-words">{words}</span>
    </span>
  );
}
