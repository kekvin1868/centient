// What the other tabs and sheets show first and Home has not asked for yet, fetched while the phone is idle, so their
// first tap has data to paint. Same queries as those screens (a different key would only fetch twice). Loaded after
// Home's first paint (App).
import { selectedAccount } from '../lib/state';
import { budgetQueries } from '../models/budget';
import { entryQueries } from '../models/entry';
import { inboxQueries } from '../models/inbox';
import { queryClient } from '../models/query';
import { recurringQueries } from '../models/recurring';
import { reportQueries } from '../models/report';

export function fetchAhead() {
  const every = { account: selectedAccount.value, type: '', from: '', to: '' };
  void queryClient.prefetchQuery(recurringQueries.found()); // Bills
  void queryClient.prefetchQuery(inboxQueries.list());
  void queryClient.prefetchInfiniteQuery(entryQueries.list(every, 50)); // All activity
  // Insights opens on this cycle, in the currency the server picks; its savings rate needs that currency.
  const insights = reportQueries.insights({ period: 'cycle' });
  void queryClient.prefetchQuery(insights).then(() => {
    const currency = queryClient.getQueryData(insights.queryKey)?.currency;
    if (currency)
      void queryClient.prefetchQuery(budgetQueries.savings({ period: 'cycle', currency }));
  });
}
