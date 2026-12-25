/**
 * POS-11 / PERF-GAP-01: a local estimate of checkout latency over a slow database link.
 *
 * Runs createSale against a dedicated local benchmark database through a TCP proxy that adds a
 * fixed round-trip delay, so the cost of each database round trip shows up as it would over a
 * network. It is an estimate only: the real p95 check needs a staging server next to its
 * database (TSK-015).
 *
 * Usage, from apps/web, against a migrated database whose name starts with amburax_bench:
 *   BENCH_DATABASE_URL=postgresql://user:pw@127.0.0.1:5434/amburax_bench npx tsx scripts/bench/checkout-latency.ts
 * Options (env): BENCH_RTTS="0,2,20,35" (ms), BENCH_SALES=60 (checkouts per round-trip level).
 *
 * The script empties the benchmark database first, so it refuses any other database name.
 */
import net from "node:net";

const target = new URL(process.env.BENCH_DATABASE_URL ?? "");
const dbName = target.pathname.replace(/^\//, "");
if (!dbName.startsWith("amburax_bench") || !["127.0.0.1", "localhost"].includes(target.hostname)) {
  console.error("BENCH_DATABASE_URL must name a local database whose name starts with amburax_bench.");
  process.exit(2);
}
const rtts = (process.env.BENCH_RTTS ?? "0,2,20,35").split(",").map(Number);
const salesPerLevel = Number(process.env.BENCH_SALES ?? 60);

// --- a TCP proxy that delays every chunk by half the round trip, in each direction, in order ----
let halfRttMs = 0;
// Messages sent to the database: one per round trip, since each query waits for its answer.
let trips = 0;
// Windows timers have about 15 ms resolution, so setTimeout cannot model a 2 ms link. Chunks wait
// in one queue that a setImmediate loop flushes on a high-resolution clock (it spins one core while
// anything is queued, which is acceptable for a benchmark).
const queue: { due: number; to: net.Socket; chunk: Buffer | null }[] = [];
let pumping = false;
function pump() {
  const now = performance.now();
  while (queue.length && queue[0]!.due <= now) {
    const item = queue.shift()!;
    if (item.chunk) item.to.write(item.chunk); else item.to.end();
  }
  if (queue.length) setImmediate(pump); else pumping = false;
}
function enqueue(to: net.Socket, chunk: Buffer | null) {
  // Due times only grow, so the queue stays ordered and each direction keeps its byte order.
  queue.push({ due: performance.now() + halfRttMs, to, chunk });
  if (!pumping) { pumping = true; setImmediate(pump); }
}
function delayedPipe(from: net.Socket, to: net.Socket, countTrips = false) {
  from.on("data", (chunk) => {
    if (countTrips) trips++;
    if (halfRttMs === 0 && !queue.length) { to.write(chunk); return; }
    enqueue(to, chunk);
  });
  from.on("end", () => enqueue(to, null));
  from.on("error", () => to.destroy());
}
const proxy = net.createServer((client) => {
  const upstream = net.connect(Number(target.port || 5432), target.hostname);
  // No Nagle buffering: small query packets must leave at once, or the proxy adds its own delay.
  client.setNoDelay(true);
  upstream.setNoDelay(true);
  delayedPipe(client, upstream, true);
  delayedPipe(upstream, client);
});
await new Promise<void>((resolve) => proxy.listen(0, "127.0.0.1", resolve));
const proxyPort = (proxy.address() as net.AddressInfo).port;
const viaProxy = new URL(target.toString());
viaProxy.hostname = "127.0.0.1";
viaProxy.port = String(proxyPort);
// BENCH_DIRECT=1 skips the proxy, to see what the proxy itself costs.
const dbUrl = process.env.BENCH_DIRECT === "1" ? target.toString() : viaProxy.toString();
process.env.DATABASE_URL = dbUrl;
process.env.DATABASE_URL_UNPOOLED = dbUrl;

// Imported only now, so every client connects through the proxy.
const { db, resetDatabase, seedTwoTenants, seedCommerce, IDS, COMMERCE_IDS } = await import("../../src/test-integration/db");
const { createSale } = await import("../../src/server/sales/saleService");

await resetDatabase();
await seedTwoTenants();
await seedCommerce();
const base = await db.productVariant.findUniqueOrThrow({ where: { id: COMMERCE_IDS.variantA1 } });
const { id: _id, sku: _sku, createdAt: _c, updatedAt: _u, ...copy } = base as typeof base & { createdAt?: Date; updatedAt?: Date };
const variantIds: string[] = [COMMERCE_IDS.variantA1, COMMERCE_IDS.variantA2];
for (const n of [3, 4]) {
  const v = await db.productVariant.create({ data: { ...copy, id: `v-bench-${n}`, sku: `BENCH-${n}`, barcode: null } as never });
  variantIds.push(v.id);
}
for (const variantId of variantIds) {
  await db.stockLevel.upsert({
    where: { storeId_variantId: { storeId: IDS.storeA, variantId } },
    update: { quantity: 1_000_000 },
    create: { tenantId: IDS.tenantA, storeId: IDS.storeA, variantId, quantity: 1_000_000 },
  });
}

let n = 0;
const tripCounts: number[] = [];
async function checkout(): Promise<number> {
  trips = 0;
  const started = performance.now();
  const result = await createSale({
    tenantId: IDS.tenantA,
    storeId: IDS.storeA,
    cashierUserId: IDS.ownerA,
    idempotencyKey: `bench-${process.pid}-${++n}`,
    lines: variantIds.map((variantId) => ({ variantId, quantity: 1 })),
    payment: { method: "CASH" },
    correlationId: "bench",
  } as Parameters<typeof createSale>[0]);
  if (result.status !== "ok") throw new Error(`checkout failed: ${result.status}`);
  tripCounts.push(trips);
  return performance.now() - started;
}

const pct = (sorted: number[], p: number) => sorted[Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1)]!;
for (let i = 0; i < 5; i++) await checkout(); // warm the pool and the code paths

console.log(`4-line basket, ${salesPerLevel} sequential checkouts per level, local Docker database through a delay proxy`);
console.log("RTT ms | p50 ms | p95 ms | p99 ms | max ms | DB round trips");
for (const rtt of rtts) {
  halfRttMs = rtt / 2;
  await checkout(); // one at the new delay before timing
  const times: number[] = [];
  tripCounts.length = 0;
  for (let i = 0; i < salesPerLevel; i++) times.push(await checkout());
  times.sort((a, b) => a - b);
  console.log([rtt, pct(times, 50), pct(times, 95), pct(times, 99), times[times.length - 1]!, Math.round(tripCounts.reduce((a, b) => a + b, 0) / tripCounts.length)].map((x) => String(Math.round(x)).padStart(6)).join(" | "));
}

halfRttMs = 0;
await resetDatabase();
await db.$disconnect();
proxy.close();
process.exit(0);
