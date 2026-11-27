import { describe, expect, it } from 'vitest';
import { roundChip, sortProjects, type Project } from './project';

type Cur = Partial<NonNullable<Project['current']>>;
const project = (o: { id?: string; closedOn?: string; current?: Cur | null } = {}) =>
  ({
    id: o.id ?? 'p',
    roundDays: 14,
    startedOn: '2026-11-10',
    closedOn: o.closedOn ?? null,
    current: o.current === null ? null : { day: 4, lateDays: 0, dueOn: '2026-12-08', ...o.current },
  }) as unknown as Project;

describe('project cards', () => {
  it('says how far into the round, soon in the last days, or how late', () => {
    expect(roundChip(project())).toEqual({ text: 'DAY 4/14 · 8 DEC', tone: 'due' });
    expect(roundChip(project({ current: { day: 12 } })).tone).toBe('soon');
    expect(roundChip(project({ current: { lateDays: 1 } }))).toEqual({
      text: '1 DAY LATE',
      tone: 'late',
    });
    expect(roundChip(project({ current: { lateDays: 3 } })).text).toBe('3 DAYS LATE');
    expect(roundChip(project({ current: null, closedOn: '2026-11-24' })).text).toBe(
      'CLOSED 24 NOV',
    );
  });

  it('lists late first, then by due day; closed apart', () => {
    const { open, closed } = sortProjects([
      project({ id: 'later', current: { dueOn: '2026-12-10' } }),
      project({ id: 'gone', current: null }),
      project({ id: 'late', current: { lateDays: 2, dueOn: '2026-11-25' } }),
      project({ id: 'sooner', current: { dueOn: '2026-12-03' } }),
    ]);
    expect(open.map(p => p.id)).toEqual(['late', 'sooner', 'later']);
    expect(closed.map(p => p.id)).toEqual(['gone']);
  });
});
