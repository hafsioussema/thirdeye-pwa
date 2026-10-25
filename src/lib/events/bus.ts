export const EventName = {
  JOB_PUBLISHED: 'job.published',
  APPLICATION_RECEIVED: 'application.received',
  AGENT_HIRED: 'agent.hired',
  CONTRACT_SIGNED: 'contract.signed',
  RATING_SUBMITTED: 'rating.submitted',
  TIER_UPGRADED: 'tier.upgraded',
  REPUTATION_UPDATED: 'reputation.updated',
} as const;

export type EventName = (typeof EventName)[keyof typeof EventName];
export type EventPayloads = Record<EventName, unknown>;
type EventHandler<Name extends EventName> = (payload: EventPayloads[Name]) => void;

const handlers = new Map<EventName, Set<EventHandler<EventName>>>();

/**
 * Stable synchronous boundary for domain events. The implementation can later be
 * replaced by Redis Streams without changing event names or their callers.
 */
export function on<Name extends EventName>(name: Name, handler: EventHandler<Name>) {
  const registered = handlers.get(name) ?? new Set<EventHandler<EventName>>();
  registered.add(handler as EventHandler<EventName>);
  handlers.set(name, registered);
  return () => registered.delete(handler as EventHandler<EventName>);
}

export function emit<Name extends EventName>(name: Name, payload: EventPayloads[Name]) {
  for (const handler of [...(handlers.get(name) ?? [])]) {
    try {
      handler(payload);
    } catch (error) {
      console.error('Event handler failed', { name, error });
    }
  }
}
