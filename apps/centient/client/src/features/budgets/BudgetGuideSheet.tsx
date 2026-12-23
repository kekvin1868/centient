// Budget words: the three budget statuses (as the same coloured tags Budgets rows show) and how the Budget
// forecast is worked out. Opened by the `?` beside the Budgets heading on Money (and on Insights).
import { Group, Row } from '../../ui/List';
import { Sheet } from '../../ui/Sheet';
import { StatusTag } from './StatusTag';

const WORDS = [
  ['ON_TRACK', 'At this rate, you end the month under the limit.'],
  ['LIKELY_OVER', 'Not over yet. At this rate, you end the month over the limit.'],
  ['OVER', 'You already spent more than the limit.'],
] as const;

export function BudgetGuideSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Sheet open={open} onClose={onClose} title="Budget words">
      <Group foot="Forecast: your average day so far, times the days in the month. Pick the day it starts in Settings.">
        {WORDS.map(([status, meaning]) => (
          <Row key={`guide:${status}`} title={<StatusTag status={status} />} sub={meaning} />
        ))}
      </Group>
    </Sheet>
  );
}
