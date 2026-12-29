/**
 * WebView admission barrier for native queue epochs. A queue item may arrive
 * before its play request has finished artwork resolution, so do not call
 * native enqueueNext until the matching native play admission is acknowledged.
 */
type Waiter = {
  finish: (ticket: number | null) => void;
  timer: ReturnType<typeof setTimeout>;
};
type Slot = {
  epoch: string;
  ticket: number;
  admitted: boolean;
  waiters: Set<Waiter>;
};

export class NativeQueueAdmission {
  private current: Slot | null = null;
  private future: Slot | null = null;
  private readonly retired = new Set<string>();
  private serial = 0;

  constructor(private readonly timeoutMs = 12_000, private readonly maxWaiters = 64) {}

  private makeSlot(epoch: string): Slot {
    return { epoch, ticket: ++this.serial, admitted: false, waiters: new Set() };
  }

  private settle(slot: Slot, ticket: number | null): void {
    const waiters = [...slot.waiters];
    slot.waiters.clear();
    for (const waiter of waiters) {
      clearTimeout(waiter.timer);
      waiter.finish(ticket);
    }
  }

  private retire(slot: Slot): void {
    this.settle(slot, null);
    this.retired.add(slot.epoch);
    if (this.retired.size > 64) this.retired.delete(this.retired.values().next().value!);
  }

  begin(epoch: string): number {
    const adopted = this.future?.epoch === epoch ? this.future : null;
    if (this.future && this.future !== adopted) this.retire(this.future);
    this.future = null;
    if (this.current?.epoch === epoch) {
      // A seamless play in the same queue supersedes the play ticket, not its queue.
      this.current.ticket = ++this.serial;
      this.current.admitted = false;
      return this.current.ticket;
    }
    if (this.current) this.retire(this.current);
    this.retired.delete(epoch);
    this.current = adopted ?? this.makeSlot(epoch);
    this.current.ticket = ++this.serial;
    return this.current.ticket;
  }

  isCurrent(epoch: string, ticket: number): boolean {
    return this.current?.epoch === epoch && this.current.ticket === ticket;
  }

  acknowledged(epoch: string, ticket: number, ok: boolean): void {
    if (!this.isCurrent(epoch, ticket)) return;
    const slot = this.current!;
    if (!ok) {
      this.retire(slot);
      this.current = null;
      return;
    }
    slot.admitted = true;
    this.settle(slot, ticket);
  }

  /** Adopt a surviving native committed queue after WebView reconstruction only. */
  adoptCommitted(epoch: string): void {
    if (this.current || this.retired.has(epoch) ||
        (this.future && this.future.epoch !== epoch)) return;
    const ticket = this.begin(epoch);
    this.acknowledged(epoch, ticket, true);
  }

  canAdopt(epoch: string): boolean {
    return !this.current && !this.retired.has(epoch) &&
      (!this.future || this.future.epoch === epoch);
  }

  wait(epoch: string): Promise<number | null> {
    if (!epoch || this.retired.has(epoch)) return Promise.resolve(null);
    let slot = this.current?.epoch === epoch ? this.current : this.future;
    if (slot && slot.epoch !== epoch) return Promise.resolve(null);
    if (!slot) {
      this.future = this.makeSlot(epoch);
      slot = this.future;
    }
    const waitingSlot = slot;
    if (waitingSlot.admitted) return Promise.resolve(waitingSlot.ticket);
    const count = (this.current?.waiters.size ?? 0) + (this.future?.waiters.size ?? 0);
    if (count >= this.maxWaiters) return Promise.resolve(null);
    return new Promise((finish) => {
      const waiter: Waiter = {
        finish,
        timer: setTimeout(() => {
          waitingSlot.waiters.delete(waiter);
          if (this.future === waitingSlot && waitingSlot.waiters.size === 0) this.future = null;
          finish(null);
        }, this.timeoutMs),
      };
      waitingSlot.waiters.add(waiter);
    });
  }

  isAdmitted(epoch: string, ticket: number): boolean {
    return this.isCurrent(epoch, ticket) && this.current!.admitted;
  }

  invalidate(): void {
    if (this.current) this.retire(this.current);
    if (this.future) this.retire(this.future);
    this.current = null;
    this.future = null;
  }
}
