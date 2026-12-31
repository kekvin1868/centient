import { describe, expect, it } from 'vitest';
import {
  monthlyOf,
  payoutTag,
  roundChip,
  runningOn,
  sortProjects,
  type Project,
  type ShownProject,
} from './project';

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
  it('says how long is left, soon in the last two days, or how late', () => {
    const on = (today: string, current: Cur = {}) => roundChip(project({ current }), today);
    expect(on('2026-11-28')).toEqual({ text: '10 DAYS LEFT', tone: 'plain' });
    expect(on('2026-12-07')).toEqual({ text: '1 DAY LEFT', tone: 'miku' });
    expect(on('2026-12-08')).toEqual({ text: 'DUE TODAY', tone: 'miku' });
    expect(on('2026-12-09', { lateDays: 1 })).toEqual({ text: '1 DAY LATE', tone: 'warn' });
    expect(on('2026-12-11', { lateDays: 3 }).text).toBe('3 DAYS LATE');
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

describe('which projects money that came in could be from', () => {
  it('running, in its currency, with their round started; late first, each in its own colour', () => {
    const p = (id: string, currency: string, current: Cur | null) =>
      ({ ...project({ id, current }), currency }) as ShownProject;
    const list = runningOn(
      [
        p('on time', 'IDR', { startsOn: '2026-11-24', dueOn: '2026-12-08' }),
        p('dollars', 'USD', { startsOn: '2026-11-24', dueOn: '2026-12-08' }),
        p('closed', 'IDR', null),
        p('new', 'IDR', { startsOn: '2026-12-09', dueOn: '2026-12-23' }),
        p('late', 'IDR', { startsOn: '2026-11-21', dueOn: '2026-12-05', lateDays: 3 }),
      ],
      'IDR',
      '2026-12-08',
    );
    expect(list.map(x => [x.p.id, x.look])).toEqual([
      ['late', 'proj-4'],
      ['on time', 'proj-0'],
    ]);
  });

  it('says how the day stands against the due day', () => {
    const on = (day: string) => payoutTag({ dueOn: '2026-12-08' }, day).text;
    expect(on('2026-12-04')).toBe('4 days early');
    expect(on('2026-12-08')).toBe('On time');
    expect(on('2026-12-09')).toBe('1 day late');
  });
});

describe('what projects pay in an average month', () => {
  const running = (principal: number, ratePct: number, o: object = {}) =>
    ({
      ratePct,
      roundDays: 14,
      mode: 'RECURRING',
      current: { principal, withdrawal: null },
      ...o,
    }) as unknown as Project;

  it("adds every running project's share, whatever its round length", () => {
    // 250.000 every 14 days and 100.000 every 7: 25.000 a day more or less, × 30,42 days.
    expect(monthlyOf([running(5_000_000, 5), running(2_000_000, 5, { roundDays: 7 })])).toBe(
      977_700,
    );
    expect(monthlyOf([])).toBe(0);
  });

  it('leaves out money asked back, projects that pay once, and closed ones', () => {
    const asked = (amount: number) => ({
      current: { principal: 5_000_000, withdrawal: { amount } },
    });
    expect(monthlyOf([running(5_000_000, 5, asked(2_500_000))])).toBe(271_600);
    expect(monthlyOf([running(5_000_000, 5, asked(5_000_000))])).toBe(0);
    expect(monthlyOf([running(5_000_000, 5, { mode: 'FIXED' })])).toBe(0);
    expect(monthlyOf([running(5_000_000, 5, { current: null })])).toBe(0);
  });
});

describe('waiting project changes on the list', () => {
  it('a new project, its withdraw and PAID show as the server will make them', async () => {
    const { withWaitingProjects } = await import('./project');
    const item = (project: object, n: number) =>
      ({
        key: `k${n}`,
        entryId: `e${n}`,
        op: 'project',
        project,
        at: n,
        state: 'waiting',
      }) as never;
    const list = { today: '2026-11-24', items: [], gone: [], totals: [] };
    const shown = withWaitingProjects(
      list,
      [
        item(
          {
            kind: 'create',
            currency: 'IDR',
            json: {
              id: 'p1',
              name: 'P1',
              amount: 5_000_000,
              fromAccountId: null,
              ratePct: 5,
              roundDays: 14,
              mode: 'RECURRING',
              paysIntoId: 'bca',
              startedOn: '2026-11-10',
            },
          },
          1,
        ),
        item({ kind: 'withdraw', projectId: 'p1', amount: 2_500_000 }, 2),
        item(
          {
            kind: 'paid',
            projectId: 'p1',
            json: { id: 's', paidOn: '2026-11-24', share: 250_000, paysIntoId: 'bca', topUp: null },
          },
          3,
        ),
      ],
      0,
    );
    const [p] = shown.items;
    expect(p).toMatchObject({ waiting: true, local: true, balance: 2_500_000, earned: 250_000 });
    expect(p.current).toMatchObject({
      no: 2,
      startsOn: '2026-11-24',
      dueOn: '2026-12-08',
      principal: 2_500_000,
      expected: 125_000,
      withdrawal: null,
    });
    expect(p.rounds[1]).toMatchObject({ no: 1, share: 250_000, withdrawn: 2_500_000 });
    expect(shown.totals).toEqual([
      { currency: 'IDR', out: 2_500_000, earned: 250_000, earnedMonth: 250_000 },
    ]);
  });
});
