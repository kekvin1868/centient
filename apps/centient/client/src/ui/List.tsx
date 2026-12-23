// Grouped inset lists (Konsta List on flat gray cards). Group = optional bold heading (with an optional button at its
// far right) + list + footnote.
import { BlockFooter, BlockTitle, List, ListItem } from 'konsta/react';
import type { ReactNode } from 'react';

/** A group's heading on its own, for content that is not a list (Money's account cards). */
export function GroupTitle({ aside, children }: { aside?: ReactNode; children: string }) {
  return (
    <BlockTitle
      medium
      className={`!pl-4 !text-[22px] !font-extrabold !leading-none !tracking-[0.02em] ${aside ? '!flex items-center justify-between gap-3 !pr-4' : ''}`}
    >
      {aside ? (
        <>
          <span>{children}</span>
          {aside}
        </>
      ) : (
        children
      )}
    </BlockTitle>
  );
}

export function Group({
  label,
  aside,
  foot,
  children,
}: {
  label?: string;
  aside?: ReactNode;
  foot?: string;
  children: ReactNode;
}) {
  return (
    <>
      {label && <GroupTitle aside={aside}>{label}</GroupTitle>}
      <List strong inset dividers>
        {children}
      </List>
      {foot && <BlockFooter inset>{foot}</BlockFooter>}
    </>
  );
}

type RowProps = {
  title: ReactNode;
  sub?: ReactNode;
  trail?: ReactNode;
  media?: ReactNode;
  onClick?: () => void;
  chevron?: boolean;
  /** A row that folds the ones under it: whether they show. */
  expanded?: boolean;
  /** A destructive action (Disconnect, Delete everything): the app's delete pink, in pixel bold. */
  danger?: boolean;
};

/** One list row. Tappable rows render a real button, so they work from the keyboard too. */
export function Row({ title, sub, trail, media, onClick, chevron, expanded, danger }: RowProps) {
  return (
    <ListItem
      title={
        danger ? <span className="k-color-brand-red font-bold text-primary">{title}</span> : title
      }
      subtitle={sub && <span className="text-muted">{sub}</span>}
      after={trail}
      media={media}
      strongTitle={false}
      chevron={Boolean(onClick && chevron)}
      link={Boolean(onClick)}
      linkComponent="button"
      linkProps={onClick ? { type: 'button', onClick, 'aria-expanded': expanded } : undefined}
    />
  );
}
