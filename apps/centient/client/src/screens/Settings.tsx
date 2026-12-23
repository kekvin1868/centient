// Settings (a page of the Menu): spending and income categories (a folded row per kind, one line each), hidden items,
// when the month and the forecast start, reminders, and which account each app's payment notifications land on.
// "Hide" keeps history.
import { Fragment, useState } from 'react';
import type { Category } from '../../../src/repos/categories';
import { ForecastStart } from '../features/budgets/ForecastStart';
import { AddCategorySheet } from '../features/categories/AddCategorySheet';
import { EditCategorySheet } from '../features/categories/EditCategorySheet';
import { AutoLog } from '../features/inbox/AutoLog';
import { PushSettings } from '../features/push/PushSettings';
import { HiddenItems } from '../features/workspace/HiddenItems';
import { MonthStart } from '../features/workspace/MonthStart';
import { Page, type Back } from '../layouts/Page';
import { CATEGORY_KINDS } from '../lib/format';
import { categoryEmoji } from '../lib/labels';
import { active, catalog } from '../lib/state';
import { Group, Row } from '../ui/List';
import { BOOKKEEPING_CATEGORIES } from '../../../src/domain/categories';

export function Settings({ back }: { back: Back }) {
  const [category, setCategory] = useState<Category | null>(null);
  /** The kind whose categories show; both start folded (15 rows pushed every other setting off the screen). */
  const [kindOpen, setKindOpen] = useState<Category['kind'] | null>(null);
  const [adding, setAdding] = useState<Category['kind'] | null>(null);
  const cats = active(catalog.value.categories).filter(
    c => !BOOKKEEPING_CATEGORIES.includes(c.name),
  );

  return (
    <Page title="Settings" back={back}>
      <Group label="Categories">
        {(Object.keys(CATEGORY_KINDS) as Category['kind'][]).map(kind => {
          const rows = cats.filter(c => c.kind === kind);
          const open = kindOpen === kind;
          return (
            <Fragment key={kind}>
              <Row
                title={CATEGORY_KINDS[kind]}
                trail={`${rows.length} ${open ? '▾' : '▸'}`}
                expanded={open}
                onClick={() => setKindOpen(open ? null : kind)}
              />
              {open && (
                <>
                  {rows.map(c => (
                    <Row
                      key={c.id}
                      title={`${categoryEmoji(c.name, c.kind)} ${c.name}`}
                      chevron
                      onClick={() => setCategory(c)}
                    />
                  ))}
                  <Row
                    title={<span className="text-primary">Add category</span>}
                    onClick={() => setAdding(kind)}
                  />
                </>
              )}
            </Fragment>
          );
        })}
      </Group>

      <HiddenItems />
      <MonthStart />
      <ForecastStart />
      <PushSettings />
      <AutoLog />

      {/* Sheets are keyed by what they show, so each opening starts from fresh state set at mount. */}
      <EditCategorySheet
        key={`category:${category?.id ?? 'none'}`}
        category={category}
        onClose={() => setCategory(null)}
      />
      <AddCategorySheet
        key={`add-category:${adding}`}
        open={adding !== null}
        initialKind={adding ?? 'EXPENSE'}
        onClose={() => setAdding(null)}
      />
    </Page>
  );
}
