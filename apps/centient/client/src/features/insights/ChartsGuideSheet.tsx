// How Daily spendings and Daily average spendings differ: what each chart shows, the question it answers, and one
// example (two weeks of November) read both ways. Opened by the `?` beside either chart's title on Insights.
import { Group, Row } from '../../ui/List';
import { Sheet } from '../../ui/Sheet';

const SPENT = [
  ['Mon 2 Nov', 'Lunch', 'Rp50.000'],
  ['Wed 4 Nov', 'Groceries', 'Rp300.000'],
  ['Sat 7 Nov', 'Dinner out', 'Rp200.000'],
  ['Mon 9 Nov', 'Lunch', 'Rp50.000'],
  ['Sat 14 Nov', 'Cinema', 'Rp300.000'],
];

export function ChartsGuideSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Sheet open={open} onClose={onClose} title="Daily vs daily average">
      <Group>
        <Row
          title="Daily spendings"
          sub="When did I spend? One bar per date, or per month in the year view."
        />
        <Row
          title="Daily average spendings"
          sub="Which weekday costs me most? One bar per weekday: what a usual Monday, Tuesday and so on costs."
        />
      </Group>
      <Group label="Example: two weeks">
        {SPENT.map(([day, what, amount]) => (
          <Row
            key={`spent:${day}`}
            title={what}
            trail={
              <span className="num">
                {day} · {amount}
              </span>
            }
          />
        ))}
      </Group>
      <p className="mx-4 mb-6 text-[15px] text-muted" data-testid="charts-guide-summary">
        Daily spendings: the 4th and the 14th stand out. Daily average spendings: Saturday Rp250.000
        is the highest, from Rp500.000 over 2 Saturdays.
      </p>
    </Sheet>
  );
}
