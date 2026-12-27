export interface Env {
  DB: D1Database;
  AUCTION_ROOMS: DurableObjectNamespace<AuctionRoom>;
  ADMIN_BOOTSTRAP_KEY: string;
  SESSION_SECRET: string;\n  ASSETS: Fetcher;
}
type User = { id: string; email: string; role: "admin" | "participant" };
type AuctionState = {
  auctionId: string; status: "scheduled" | "live" | "ended";
  scheduledAt: number; startedAt: number | null; endsAt: number | null;
  currentPriceCents: number; bidCount: number; lastBidderId: string | null;
};
const json = (data: unknown, status = 200, headers: HeadersInit = {}) =>
  Response.json(data, { status, headers: { "Cache-Control": "no-store", ...headers } });
const encoder = new TextEncoder();
const hex = (bytes: ArrayBuffer) => [...new Uint8Array(bytes)].map(x => x.toString(16).padStart(2,"0")).join("");
const randomId = () => crypto.randomUUID();
async function digest(value: string): Promise<string> {
  return hex(await crypto.subtle.digest("SHA-256", encoder.encode(value)));
}
async function passwordHash(password: string, salt = crypto.randomUUID()): Promise<string> {
  const key = await crypto.subtle.importKey("raw", encoder.encode(password), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name:"PBKDF2", salt:encoder.encode(salt), iterations:210000, hash:"SHA-256" }, key, 256);
  return `pbkdf2:${salt}:${hex(bits)}`;
}
async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [scheme,salt,expected] = stored.split(":");
  if (scheme !== "pbkdf2" || !salt || !expected) return false;
  const actual = await passwordHash(password,salt);
  return actual === `pbkdf2:${salt}:${expected}`;
}
function cookie(request: Request, name: string): string | null {
  const raw = request.headers.get("Cookie") || "";
  const item = raw.split(";").map(x=>x.trim()).find(x=>x.startsWith(name+"="));
  return item ? decodeURIComponent(item.slice(name.length+1)) : null;
}
async function currentUser(request: Request, env: Env): Promise<User | null> {
  const token = cookie(request,"lc_session");
  if (!token) return null;
  const tokenHash = await digest(token);
  const row = await env.DB.prepare(
    "SELECT users.id, users.email, users.role FROM sessions JOIN users ON users.id=sessions.user_id WHERE sessions.token_hash=? AND sessions.expires_at>?"
  ).bind(tokenHash,Math.floor(Date.now()/1000)).first<User>();
  return row || null;
}
function sessionCookie(token: string, maxAge: number) {
  return `lc_session=${encodeURIComponent(token)}; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=${maxAge}`;
}
async function body(request: Request): Promise<Record<string,unknown> | null> {
  try { const value = await request.json(); return value && typeof value === "object" ? value as Record<string,unknown> : null; }
  catch { return null; }
}
function validEmail(value: unknown): value is string {
  return typeof value === "string" && value.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}
async function createSession(env: Env, user: User): Promise<string> {
  const token = `${randomId()}.${randomId()}`;
  await env.DB.prepare("INSERT INTO sessions(token_hash,user_id,expires_at) VALUES(?,?,?)")
    .bind(await digest(token),user.id,Math.floor(Date.now()/1000)+60*60*24*7).run();
  return token;
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    if (request.method === "GET" && url.pathname === "/api/health")
      return json({ok:true,service:"leilao-centavos-api",stage:"auth-admin-foundation"});

    if (request.method === "POST" && url.pathname === "/api/auth/register") {
      const data = await body(request);
      if (!data || !validEmail(data.email) || typeof data.password !== "string" || data.password.length < 10 || data.password.length > 128)
        return json({error:"Informe um e-mail válido e senha de 10 a 128 caracteres."},400);
      const email = data.email.toLowerCase().trim();
      const id = randomId();
      try {
        await env.DB.batch([
          env.DB.prepare("INSERT INTO users(id,email,password_hash,role) VALUES(?,?,?,'participant')").bind(id,email,await passwordHash(data.password)),
          env.DB.prepare("INSERT INTO wallets(user_id,balance_cents) VALUES(?,0)").bind(id)
        ]);
      } catch { return json({error:"Não foi possível criar a conta. O e-mail pode já estar cadastrado."},409); }
      const user: User = {id,email,role:"participant"};
      const token = await createSession(env,user);
      return json({user},201,{"Set-Cookie":sessionCookie(token,60*60*24*7)});
    }

    if (request.method === "POST" && url.pathname === "/api/auth/login") {
      const data = await body(request);
      if (!data || !validEmail(data.email) || typeof data.password !== "string") return json({error:"Credenciais inválidas."},400);
      const userRow = await env.DB.prepare("SELECT id,email,role,password_hash FROM users WHERE email=?")
        .bind(data.email.toLowerCase().trim()).first<User & {password_hash:string}>();
      if (!userRow || !await verifyPassword(data.password,userRow.password_hash)) return json({error:"E-mail ou senha incorretos."},401);
      const user: User = {id:userRow.id,email:userRow.email,role:userRow.role};
      const token = await createSession(env,user);
      return json({user},200,{"Set-Cookie":sessionCookie(token,60*60*24*7)});
    }

    if (request.method === "POST" && url.pathname === "/api/auth/logout") {
      const token = cookie(request,"lc_session");
      if (token) await env.DB.prepare("DELETE FROM sessions WHERE token_hash=?").bind(await digest(token)).run();
      return json({ok:true},200,{"Set-Cookie":"lc_session=; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=0"});
    }

    if (request.method === "GET" && url.pathname === "/api/auth/me") {
      const user = await currentUser(request,env);
      if (!user) return json({user:null});
      const wallet = await env.DB.prepare("SELECT balance_cents FROM wallets WHERE user_id=?").bind(user.id).first<{balance_cents:number}>();
      return json({user,wallet:{balance_cents:wallet?.balance_cents ?? 0}});
    }

    // Criação única do administrador: exige segredo configurado como Worker Secret.
    if (request.method === "POST" && url.pathname === "/api/admin/bootstrap") {
      const data = await body(request);
      const supplied = request.headers.get("X-Admin-Bootstrap-Key") || "";
      if (!env.ADMIN_BOOTSTRAP_KEY || supplied.length !== env.ADMIN_BOOTSTRAP_KEY.length ||
          !(await digest(supplied) === await digest(env.ADMIN_BOOTSTRAP_KEY))) return json({error:"Não autorizado."},401);
      if (!data || !validEmail(data.email) || typeof data.password !== "string" || data.password.length < 14 || data.password.length > 128)
        return json({error:"Use e-mail válido e senha de administrador com pelo menos 14 caracteres."},400);
      const count = await env.DB.prepare("SELECT COUNT(*) AS total FROM users WHERE role='admin'").first<{total:number}>();
      if ((count?.total ?? 0) > 0) return json({error:"O administrador inicial já foi criado."},409);
      const id=randomId(), email=data.email.toLowerCase().trim();
      try {
        await env.DB.batch([
          env.DB.prepare("INSERT INTO users(id,email,password_hash,role) VALUES(?,?,?,'admin')").bind(id,email,await passwordHash(data.password)),
          env.DB.prepare("INSERT INTO wallets(user_id,balance_cents) VALUES(?,0)").bind(id)
        ]);
      } catch { return json({error:"Não foi possível criar o administrador."},409); }
      const user:User={id,email,role:"admin"};
      const token=await createSession(env,user);
      return json({user},201,{"Set-Cookie":sessionCookie(token,60*60*24*7)});
    }

    if (request.method === "POST" && url.pathname === "/api/admin/products") {
      const user=await currentUser(request,env);
      if (!user || user.role!=="admin") return json({error:"Acesso restrito ao administrador."},403);
      const data=await body(request);
      if (!data || typeof data.title!=="string" || data.title.trim().length<2 || data.title.length>140 ||
          (data.description!==undefined && (typeof data.description!=="string" || data.description.length>5000)))
        return json({error:"Título ou descrição inválidos."},400);
      const id=randomId();
      await env.DB.prepare("INSERT INTO products(id,title,description) VALUES(?,?,?)")
        .bind(id,data.title.trim(),typeof data.description==="string"?data.description:"").run();
      return json({product:{id,title:data.title.trim()}},201);
    }

    if (request.method === "POST" && url.pathname === "/api/admin/auctions") {
      const user=await currentUser(request,env);
      if (!user || user.role!=="admin") return json({error:"Acesso restrito ao administrador."},403);
      const data=await body(request);
      if (!data || typeof data.productId!=="string" || typeof data.scheduledAt!=="string" ||
          !Number.isFinite(Date.parse(data.scheduledAt)) || Date.parse(data.scheduledAt)<=Date.now())
        return json({error:"Informe produto e data futura válida."},400);
      const product=await env.DB.prepare("SELECT id FROM products WHERE id=? AND active=1").bind(data.productId).first();
      if (!product) return json({error:"Produto não encontrado ou inativo."},404);
      const id=randomId();
      await env.DB.prepare("INSERT INTO auctions(id,product_id,scheduled_at) VALUES(?,?,?)")
        .bind(id,data.productId,new Date(data.scheduledAt).toISOString()).run();
      return json({auction:{id,productId:data.productId,scheduledAt:new Date(data.scheduledAt).toISOString(),status:"scheduled"}},201);
    }

    if (request.method === "GET" && url.pathname === "/api/admin/products") {
      const user=await currentUser(request,env);
      if (!user || user.role!=="admin") return json({error:"Acesso restrito ao administrador."},403);
      const result=await env.DB.prepare("SELECT id,title,description,active,created_at FROM products ORDER BY created_at DESC LIMIT 200").all();
      return json({products:result.results});
    }

    if (request.method === "GET" && url.pathname === "/api/auctions") {
      const result=await env.DB.prepare("SELECT a.id,a.product_id,p.title,a.scheduled_at,a.status,a.current_price_cents,a.bid_count FROM auctions a JOIN products p ON p.id=a.product_id WHERE a.status!='cancelled' ORDER BY a.scheduled_at ASC LIMIT 100").all();
      return json({auctions:result.results});
    }
    const roomMatch=url.pathname.match(/^\/api\/rooms\/([a-zA-Z0-9_-]+)$/);
    if (roomMatch && request.method==="GET") {
      const id=env.AUCTION_ROOMS.idFromName(roomMatch[1]);
      return env.AUCTION_ROOMS.get(id).fetch("https://room/state");
    }
    return env.ASSETS.fetch(request);
  }
};

export class AuctionRoom {
  private state: DurableObjectState;
  constructor(state: DurableObjectState,_env:Env){this.state=state;}
  async fetch(request:Request):Promise<Response>{
    if(request.method!=="GET" || new URL(request.url).pathname!=="/state") return json({error:"Not found"},404);
    const current=await this.state.storage.get<AuctionState>("auction");
    if(!current) return json({error:"Sala ainda não inicializada"},404);
    return json(current);
  }
  async alarm():Promise<void>{
    const auction=await this.state.storage.get<AuctionState>("auction");
    if(!auction || auction.status==="ended" || auction.endsAt===null) return;
    if(Date.now()>=auction.endsAt){auction.status="ended";await this.state.storage.put("auction",auction);return;}
    await this.state.storage.setAlarm(auction.endsAt);
  }
}
