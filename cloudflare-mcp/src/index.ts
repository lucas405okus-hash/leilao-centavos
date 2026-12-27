interface Env {
  CLOUDFLARE_API_TOKEN: string;
  MCP_ACCESS_TOKEN: string;
  CLOUDFLARE_ACCOUNT_ID?: string;
}
type JsonRpc = { jsonrpc?: string; id?: string|number|null; method?: string; params?: Record<string, unknown> };
const headers = { "content-type":"application/json; charset=utf-8", "cache-control":"no-store" };
function rpc(id: JsonRpc["id"], result: unknown) {
  return Response.json({jsonrpc:"2.0",id,result},{headers});
}
function rpcError(id: JsonRpc["id"], code:number, message:string) {
  return Response.json({jsonrpc:"2.0",id,error:{code,message}},{headers});
}
async function cf(env:Env,path:string) {
  const response=await fetch("https://api.cloudflare.com/client/v4"+path,{
    headers:{Authorization:"Bearer "+env.CLOUDFLARE_API_TOKEN,Accept:"application/json"}
  });
  const data=await response.json() as {success?:boolean;result?:unknown;errors?:Array<{message?:string}>};
  if(!response.ok || !data.success) throw new Error(data.errors?.map(x=>x.message).join("; ") || "Cloudflare API request failed");
  return data.result;
}
const tools=[
 {name:"cloudflare_list_accounts",description:"List Cloudflare accounts visible to the configured API token. Read-only.",inputSchema:{type:"object",properties:{},additionalProperties:false}},
 {name:"cloudflare_list_workers",description:"List Workers scripts in the configured Cloudflare account. Read-only.",inputSchema:{type:"object",properties:{},additionalProperties:false}},
 {name:"cloudflare_list_d1_databases",description:"List D1 databases in the configured Cloudflare account. Read-only.",inputSchema:{type:"object",properties:{},additionalProperties:false}}
];
export default {
 async fetch(request:Request,env:Env):Promise<Response> {
  if(request.method==="GET") return new Response("Cloudflare MCP connector is running. Use MCP Streamable HTTP POST.",{status:200});
  if(request.method!=="POST") return new Response("Method Not Allowed",{status:405,headers:{Allow:"GET, POST"}});
  const auth=request.headers.get("authorization")||"";
  if(!env.MCP_ACCESS_TOKEN || auth!=="Bearer "+env.MCP_ACCESS_TOKEN) return new Response("Unauthorized",{status:401});
  let message:JsonRpc;
  try { message=await request.json() as JsonRpc; } catch { return rpcError(null,-32700,"Parse error"); }
  const id=message.id ?? null;
  if(message.jsonrpc!=="2.0" || typeof message.method!=="string") return rpcError(id,-32600,"Invalid Request");
  if(message.method==="initialize") return rpc(id,{protocolVersion:"2025-03-26",capabilities:{tools:{}},serverInfo:{name:"cloudflare-account-mcp",version:"0.1.0"}});
  if(message.method==="notifications/initialized" || message.method==="notifications/cancelled") return new Response(null,{status:202});
  if(message.method==="ping") return rpc(id,{});
  if(message.method==="tools/list") return rpc(id,{tools});
  if(message.method!=="tools/call") return rpcError(id,-32601,"Method not found");
  const params=message.params||{};
  const name=params.name;
  try {
   let result:unknown;
   if(name==="cloudflare_list_accounts") result=await cf(env,"/accounts");
   else if(name==="cloudflare_list_workers") {
    if(!env.CLOUDFLARE_ACCOUNT_ID) throw new Error("Configure CLOUDFLARE_ACCOUNT_ID secret/variable first.");
    result=await cf(env,`/accounts/${env.CLOUDFLARE_ACCOUNT_ID}/workers/scripts`);
   } else if(name==="cloudflare_list_d1_databases") {
    if(!env.CLOUDFLARE_ACCOUNT_ID) throw new Error("Configure CLOUDFLARE_ACCOUNT_ID secret/variable first.");
    result=await cf(env,`/accounts/${env.CLOUDFLARE_ACCOUNT_ID}/d1/database`);
   } else return rpcError(id,-32602,"Unknown tool");
   return rpc(id,{content:[{type:"text",text:JSON.stringify(result)}]});
  } catch(error) {
   return rpc(id,{isError:true,content:[{type:"text",text:error instanceof Error?error.message:"Unknown Cloudflare error"}]});
  }
 }
};
