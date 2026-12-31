// Home: what projects pay in an average month, in its own green box under Coming up (Bills' Coming up stays money
// going out). It follows Home's account: All accounts = every project, one account = the projects that pay into it.
// None = no box. A tap opens the Projects tab, which says when each one pays and which are late.
import { formatMoney } from '../../lib/format';
import { everyday, selectedAccount } from '../../lib/state';
import { monthlyOf, paysInto, useProjects } from '../../models/project';
import { CoinStack } from '../../ui/CoinStack';

export function Payouts({ onOpen }: { onOpen: () => void }) {
  const { data } = useProjects();
  const account = everyday().find(a => a.id === selectedAccount.value);
  const paying = (data?.items ?? []).filter(
    p => (!account || paysInto(p) === account.id) && monthlyOf([p]) > 0,
  );
  if (!paying.length) return null;
  const currencies = [...new Set(paying.map(p => p.currency))];
  return (
    <button
      type="button"
      onClick={onOpen}
      className="payouts mx-4 mt-3 flex w-[calc(100%-2rem)] items-center gap-3 rounded-md border-2 p-3 text-left active:opacity-70"
    >
      <CoinStack />
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="truncate text-[14px] uppercase tracking-wide">
          Payouts{account && ` into ${account.name}`}
        </span>
        {currencies.map(c => (
          <b key={c} className="payouts-amount text-[20px] font-bold leading-tight tabular-nums">
            ~+{formatMoney(monthlyOf(paying.filter(p => p.currency === c)), c)} a month
          </b>
        ))}
        <span className="text-[14px]">
          From {paying.length} project{paying.length === 1 ? '' : 's'}, on average
        </span>
      </span>
    </button>
  );
}
