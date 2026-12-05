/**
 * Work that one tab does for all of them (P-10).
 *
 * Every open tab of the app syncs the same queue, from the same device's
 * storage: on start, on reconnecting, on coming back to the tab. Two tabs at
 * once sent the same changes twice — the server's idempotency kept the data
 * right, at twice the requests — and a tab that failed put the other's
 * changes back in the queue while they were still on their way.
 *
 * Runs `work` holding the named lock if no other tab holds it, and says
 * whether it ran: a tab that finds the lock taken leaves the work to the tab
 * doing it, which is doing the same thing. Without the Web Locks API (a
 * browser too old for it) every tab runs it, as before.
 */
export async function inOneTabAtATime(name: string, work: () => Promise<void>): Promise<boolean> {
  const locks = globalThis.navigator?.locks;
  if (locks === undefined) {
    await work();
    return true;
  }
  return locks.request(name, { ifAvailable: true }, async (lock) => {
    if (lock === null) return false;
    await work();
    return true;
  });
}
