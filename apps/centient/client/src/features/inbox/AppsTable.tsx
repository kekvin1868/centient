// Connect iPhone's "pick your apps" step: the person's own list (made in step 1 or Settings) in a pixel frame, to read
// from while picking the same apps in Shortcuts.
import { useQuery } from '@tanstack/react-query';
import { catalog, nameOf } from '../../lib/state';
import { appName, inboxQueries } from '../../models/inbox';
import { AppTile } from './AppList';

export function AppsTable() {
  const { data: apps } = useQuery(inboxQueries.apps());
  if (!apps) return null;
  if (!apps.length)
    return (
      <p className="apps-table p-3 text-[15px]">No apps yet. Go back to step 1 to add them.</p>
    );
  return (
    <div className="apps-table">
      <table className="w-full text-left text-[15px]">
        <caption>
          <span className="flex items-center justify-between gap-3">
            <span>Pick these</span>
            <span className="num">{apps.length}</span>
          </span>
        </caption>
        <thead className="sr-only">
          <tr>
            <th scope="col">App</th>
            <th scope="col">Goes to</th>
          </tr>
        </thead>
        <tbody>
          {apps.map((a, i) => (
            <tr key={a.app}>
              <td className="py-2 pl-3">
                <span className="flex items-center gap-2.5">
                  <AppTile name={appName(a.app)} at={i} />
                  <span className="break-words font-bold">{appName(a.app)}</span>
                </span>
              </td>
              <td className="pr-3 text-right text-[14px]">
                {a.accountId ? (
                  `→ ${nameOf(catalog.value.accounts, a.accountId)}`
                ) : (
                  <i className="whitespace-nowrap text-muted [font-synthesis:style]">
                    No account yet
                  </i>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
