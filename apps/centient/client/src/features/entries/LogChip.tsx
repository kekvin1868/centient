// One card under the log box: what was understood, a question when something is missing (amount, account,
// what was charged), and a flick up to log it.
import { eachOf } from './planForm';
import { ArrowFatUp } from '../../ui/icons';
import { Button, List } from 'konsta/react';
import { animate, useMotionValue, useTransform } from 'motion/react';
import * as m from 'motion/react-m';
import { useState } from 'react';
import { formatMoney } from '../../lib/format';
import { categoryEmoji, placeOf, titleCase } from '../../lib/labels';
import { reducedMotion, useDragGuard } from '../../lib/motion';
import { catalog, everyday, nameOf, startPocket } from '../../lib/state';
import { AmountField } from '../../ui/AmountField';
import { Chip } from './Chip';
import { PlaceLine } from './PlaceLine';
import { chipView, type Form, type LogItem } from './form';
import { onDemand } from '../../ui/onDemand';

const plan = () => import('./ChipPlan');
const Pips = onDemand(() => plan().then(m => m.Pips));
const PickCard = onDemand(() => plan().then(m => m.PickCard));
const AskEach = onDemand(() => plan().then(m => m.AskEach));

export function LogChip({
  item,
  today,
  onChange,
  onOpen,
  onLog,
}: {
  item: LogItem;
  today: string;
  onChange: (i: LogItem) => void;
  onOpen: () => void;
  onLog: () => Promise<boolean>;
}) {
  const [charged, setCharged] = useState<number | null>(null);
  const cat = catalog.value;
  const f = item.form;
  const v = chipView(item);
  const category = nameOf(cat.categories, f.categoryId);
  const title =
    f.type === 'TRANSFER'
      ? `${nameOf(cat.accounts, f.accountId) || '?'} → ${nameOf(cat.accounts, f.toAccountId) || '?'}`
      : (f.merchant ? titleCase(f.merchant) : category) ||
        (f.type === 'INCOME' ? 'Received' : 'Spent');
  const sub =
    v.state === 'incomplete'
      ? v.missing
      : [
          f.type === 'TRANSFER' ? 'Moved' : f.merchant ? category : '',
          f.split ? `split with ${f.split}` : '',
          f.fee ? `admin fee ${formatMoney(f.fee)}` : '',
          f.date !== today ? f.date : '',
        ]
          .filter(Boolean)
          .join(' · ');
  const currency = cat.accounts.find(a => a.id === f.accountId)?.currency_code ?? 'IDR';
  const set = (patch: Partial<LogItem>, form: Partial<Form> = {}) =>
    onChange({ ...item, ...patch, form: { ...f, ...form } });

  // Flick a ready card up to log it: past 70px (or a quick flick) it flies off; otherwise it springs back.
  const y = useMotionValue(0);
  const opacity = useTransform(y, [-160, 0], [0, 1]);
  const { dragged, guard } = useDragGuard('y');
  const ready = v.state === 'ready';
  const fling = async () => {
    const off = reducedMotion() ? { duration: 0 } : { duration: 0.22 };
    await animate(y, -260, off);
    if (!(await onLog())) animate(y, 0, { type: 'spring', stiffness: 500, damping: 30 });
  };

  return (
    <m.div
      style={{ y, opacity }}
      drag={ready ? 'y' : false}
      dragConstraints={{ bottom: 0 }}
      dragElastic={{ bottom: 0.05 }}
      dragMomentum={false}
      {...guard}
      onDragEnd={(_, info) => {
        if (info.offset.y < -70 || info.velocity.y < -500) fling();
        else animate(y, 0, { type: 'spring', stiffness: 500, damping: 30 });
      }}
    >
      <Chip
        state={v.state}
        emoji={categoryEmoji(category, f.type)}
        title={title}
        sub={sub}
        place={
          v.state !== 'incomplete' &&
          f.type !== 'TRANSFER' &&
          f.accountId && <PlaceLine place={placeOf(cat, f.accountId, f.envelopeId)} />
        }
        amount={f.amount ? formatMoney(f.amount, currency) : undefined}
        question={v.state === 'ask' ? v.question : undefined}
        onOpen={() => {
          if (!dragged.current) onOpen();
        }}
        plan={
          f.plan && f.amount ? (
            <span className="mt-1 block">
              <span className="num block text-[14px] font-bold text-primary">
                {`${f.plan.count}× · ${formatMoney(eachOf(f.amount, f.plan), currency)}/mo`}
              </span>
              <Pips count={f.plan.count} />
            </span>
          ) : undefined
        }
        hint={
          ready ? (
            <span className="flex items-center gap-1 [animation:nudge_1.4s_ease-in-out_infinite]">
              <ArrowFatUp size={12} weight="fill" aria-hidden="true" />
              Flick
            </span>
          ) : undefined
        }
      >
        {v.state === 'ask' &&
          v.ask === 'amount' &&
          item.candidates.map(c => (
            <Button
              key={c}
              small
              rounded
              inline
              tonal={c !== f.amount}
              onClick={() => set({ askAmount: false }, { amount: c })}
            >
              {formatMoney(c, currency)}
            </Button>
          ))}
        {v.state === 'ask' &&
          v.ask === 'account' &&
          everyday()
            .slice(0, 4)
            .map(a => (
              <Button
                key={a.id}
                small
                rounded
                inline
                tonal
                onClick={() => set({}, { accountId: a.id, envelopeId: startPocket(a.id) })}
              >
                {a.name}
              </Button>
            ))}
        {v.state === 'ask' && v.ask === 'card' && (
          <PickCard onPick={accountId => set({}, { accountId, envelopeId: null })} />
        )}
        {v.state === 'ask' && v.ask === 'each' && f.plan && (
          <AskEach
            plan={f.plan}
            onOk={each => set({ askEach: false }, { plan: { ...f.plan!, each } })}
          />
        )}
        {v.state === 'ask' && v.ask === 'charged' && (
          <div className="flex w-full items-end gap-2">
            <List strong inset className="!m-0 flex-1">
              <AmountField label="Charged" value={charged} onChange={setCharged} />
            </List>
            <Button
              rounded
              inline
              disabled={!charged}
              onClick={() => set({ askCharged: false }, { amount: charged })}
            >
              OK
            </Button>
          </div>
        )}
      </Chip>
    </m.div>
  );
}
