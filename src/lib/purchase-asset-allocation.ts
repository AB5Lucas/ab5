import { allocatePurchase, STOCK_REASON, type Direction, type PClient, type PWork } from "./purchases";

/** Future installments reuse the latest movement of their own destination, even when the current allocation is empty. */
export async function resolvePurchaseAssetAllocation(
  month: string, amount: number, cc: string, clients: PClient[], works: PWork[],
  direction: Direction, getHours: (month: string) => Promise<Map<string, number>>,
) {
  let hours = await getHours(month);
  let allocation = allocatePurchase(cc, amount, clients, works, hours, direction);
  const [year = 0, monthNumber = 1] = month.split("-").map(Number);
  for (let back = 1; back <= 12 && !direction.work_id
    && (allocation.parts.length > 0 || allocation.reason === STOCK_REASON)
    && !allocation.parts.some((part) => (hours.get(part.work_id) ?? 0) > 0); back++) {
    const previous = new Date(Date.UTC(year, monthNumber - 1 - back, 1)).toISOString().slice(0, 7);
    hours = await getHours(previous);
    allocation = allocatePurchase(cc, amount, clients, works, hours, direction);
  }
  return { allocation, hours };
}