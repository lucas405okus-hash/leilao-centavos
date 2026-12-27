export interface Env {
  DB: D1Database;
  AUCTION_ROOMS: DurableObjectNamespace<AuctionRoom>;
}
type AuctionState = {
  auctionId: string; status: "scheduled" | "live" | "ended";
  scheduledAt: number; startedAt: number | null; endsAt: number | null;
  currentPriceCents: number; bidCount: number; lastBidderId: string | null;
};
const json = (data: unknown, status = 200) =>
  Response.json(data, { status, headers: { "Cache-Control": "no-store" } });

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    if (request.method === "GET" && url.pathname === "/api/health") {
      return json({ ok: true, service: "leilao-centavos-api", stage: "foundation" });
    }
    if (request.method === "GET" && url.pathname === "/api/auctions") {
      const result = await env.DB.prepare(
        "SELECT id, product_id, scheduled_at, status, current_price_cents, bid_count FROM auctions WHERE status != 'cancelled' ORDER BY scheduled_at ASC LIMIT 100"
      ).all();
      return json({ auctions: result.results });
    }
    const match = url.pathname.match(/^\/api\/rooms\/([a-zA-Z0-9_-]+)$/);
    if (match && request.method === "GET") {
      const id = env.AUCTION_ROOMS.idFromName(match[1]);
      return env.AUCTION_ROOMS.get(id).fetch("https://room/state");
    }
    return json({ error: "Not found" }, 404);
  }
};

export class AuctionRoom {
  private state: DurableObjectState;
  constructor(state: DurableObjectState, _env: Env) { this.state = state; }
  async fetch(request: Request): Promise<Response> {
    if (request.method !== "GET" || new URL(request.url).pathname !== "/state") {
      return json({ error: "Not found" }, 404);
    }
    const current = await this.state.storage.get<AuctionState>("auction");
    if (!current) return json({ error: "Sala ainda não inicializada" }, 404);
    return json(current);
  }
  // Alarm persistente; as transições e lances serão ativados após autenticação
  // e débito atômico de carteira estarem implementados e testados.
  async alarm(): Promise<void> {
    const auction = await this.state.storage.get<AuctionState>("auction");
    if (!auction || auction.status === "ended" || auction.endsAt === null) return;
    if (Date.now() >= auction.endsAt) {
      auction.status = "ended";
      await this.state.storage.put("auction", auction);
      return;
    }
    await this.state.storage.setAlarm(auction.endsAt);
  }
}
