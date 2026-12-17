/**
 * Typed event bus — the only way modules talk to each other at runtime.
 *
 * Modules extend the event map through declaration merging:
 *
 *   declare module "@life-os/kernel" {
 *     interface KernelEvents {
 *       "tasks.completed": { taskId: string };
 *     }
 *   }
 */
// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface KernelEvents {
  "entity.created": { entityType: string; id: string };
  "entity.updated": { entityType: string; id: string };
  "entity.deleted": { entityType: string; id: string };
  /**
   * Published by the calendar when time is recorded (its one timer or a manual
   * entry, ADR-0011). Declared here once because several modules listen to it
   * (habits, learning, vocal) and a module cannot import another (AUD-18).
   */
  "calendar.time.tracked": { entryId: string; minutes: number; ref: { type: string; id: string } | null };
}

export type EventName = keyof KernelEvents;
export type EventHandler<E extends EventName> = (
  payload: KernelEvents[E],
) => void | Promise<void>;

export interface EventBus {
  on<E extends EventName>(event: E, handler: EventHandler<E>): () => void;
  emit<E extends EventName>(event: E, payload: KernelEvents[E]): Promise<void>;
}

export function createEventBus(
  onError: (event: string, error: unknown) => void = (event, error) =>
    console.error(`[event-bus] handler for "${event}" failed`, error),
): EventBus {
  const handlers = new Map<string, Set<EventHandler<never>>>();

  return {
    on(event, handler) {
      const set = handlers.get(event) ?? new Set();
      set.add(handler as EventHandler<never>);
      handlers.set(event, set);
      return () => set.delete(handler as EventHandler<never>);
    },

    async emit(event, payload) {
      const set = handlers.get(event);
      if (!set) return;
      // Handlers are isolated: one failing subscriber never breaks the others.
      for (const handler of [...set]) {
        try {
          await (handler as EventHandler<typeof event>)(payload);
        } catch (error) {
          onError(event, error);
        }
      }
    },
  };
}
