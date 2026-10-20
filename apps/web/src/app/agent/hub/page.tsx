import type { DispatchDto, DispatchListItem, HubDto } from '@railivo/shared';
import type { Metadata } from 'next';
import { Card, EmptyState } from '@/components/ui';
import { adminFetch } from '@/lib/admin';
import { formatDay } from '@/lib/dates';
import { count } from '@/lib/text';
import { MakeHubLoad, ReceiveAtHub } from './hub-forms';

export const metadata: Metadata = { title: 'Hub' };

/** For loading agents: what is coming to their hub, what is there, and putting it on trains. */
export default async function AgentHubPage() {
  const [hubs, list] = await Promise.all([
    adminFetch<HubDto[]>('/agent/hub'),
    adminFetch<DispatchListItem[]>('/agent/hub/dispatches'),
  ]);
  const open = list.filter((d) => d.status === 'SENT' || d.status === 'RECEIVED');
  const dispatches = await Promise.all(
    open.map((d) => adminFetch<DispatchDto>(`/agent/hub/dispatches/${d.id}`)),
  );

  if (!hubs.length) {
    return (
      <EmptyState title="You are not a loading agent for any hub">
        The office adds you to a hub (for example Ahmedabad) when you load bilties sent from other
        stations.
      </EmptyState>
    );
  }

  return (
    <div className="space-y-8">
      {hubs.map((hub) => {
        const mine = dispatches.filter((d) => d.hub.id === hub.id);
        const coming = mine
          .map((d) => ({ d, items: d.items.filter((i) => !i.receivedAt) }))
          .filter((x) => x.items.length);
        const atHub = mine.flatMap((d) => d.items.filter((i) => i.receivedAt && !i.load));
        return (
          <section key={hub.id} className="space-y-4">
            <div>
              <h1 className="text-xl font-semibold text-slate-900">{hub.name} hub</h1>
              <p className="text-sm text-slate-500">
                Loads from {hub.stations.map((s) => s.code).join(', ')} ·{' '}
                {count(hub.onTheWay, 'bilty', 'bilties')} on the way · {hub.atHub} here
              </p>
            </div>

            <div className="space-y-3">
              <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-500">
                Coming to you
              </h2>
              {coming.length === 0 ? (
                <p className="text-sm text-slate-500">Nothing on the way right now.</p>
              ) : (
                coming.map(({ d, items }) => (
                  <Card key={d.id} className="space-y-3 p-4">
                    <div>
                      <p className="font-mono text-sm font-semibold text-slate-900">{d.number}</p>
                      <p className="text-sm text-slate-600">
                        Sent {formatDay(d.sentOn)}
                        {d.vehicleNumber ? ` · ${d.vehicleNumber}` : ''}
                        {d.driverMobile ? (
                          <>
                            {' · '}
                            <a href={`tel:${d.driverMobile}`} className="text-brand-700">
                              Call driver
                            </a>
                          </>
                        ) : null}
                      </p>
                    </div>
                    <ReceiveAtHub dispatchId={d.id} items={items} />
                  </Card>
                ))
              )}
            </div>

            <div className="space-y-3">
              <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-500">
                At the hub · put on a train
              </h2>
              {atHub.length === 0 ? (
                <p className="text-sm text-slate-500">Nothing waiting for a train.</p>
              ) : (
                <Card className="p-4">
                  <MakeHubLoad hubId={hub.id} stations={hub.stations} items={atHub} />
                </Card>
              )}
            </div>
          </section>
        );
      })}
    </div>
  );
}
