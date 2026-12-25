import assert from "node:assert/strict";
import {Client} from "@modelcontextprotocol/sdk/client/index.js";
import {StreamableHTTPClientTransport} from "@modelcontextprotocol/sdk/client/streamableHttp.js";
const base = process.argv[2] || "https://twiggy-chi.vercel.app";
let token;
async function api(path,body) {
  const response = await fetch(base+path, {
    method:body?"POST":"GET",
    headers:{"Content-Type":"application/json",...(token?{Authorization:"Bearer "+token}:{})},
    body:JSON.stringify(body)
  });
  console.log(path,response.status);
  assert(response.ok);
  return response.text();
}
assert.match(await api("/"),/Twiggy/i);
for(const file of ["/assets/app.js","/assets/app.css","/style.css"]) assert((await api(file)).length>500);
token=JSON.parse(await api("/api/eval/token",{city:"Bengaluru",diet:"veg",allergens:["peanut"],budget:500})).token;
const client=new Client({name:"live-check",version:"1"});
await client.connect(new StreamableHTTPClientTransport(new URL(base+"/mcp"),{requestInit:{headers:{Authorization:"Bearer "+token}}}));
const call=async(name,args={})=>{
  const out=await client.callTool({name,arguments:args});
  console.log(name,out.isError?out.content[0].text:"ok");
  return out.structuredContent;
};
try {
  assert.equal((await client.listTools()).tools.length,8);
  assert.match(await api("/api/chat",{text:"Order spicy paneer under 400"}),/preview_order/);
  assert((await call("view_cart")).total>0);
  const {confirmation_id}=await call("preview_order");
  const results=await Promise.all([1,2].map(()=>call("place_order",{confirmation_id})));
  assert.equal(results.filter(x=>x?.order).length,1);
  const {orders}=JSON.parse(await api("/api/me"));
  assert.equal(orders.length,1);
  const order={order_id:orders[0].order_id};
  assert(await call("track_order",order));
  assert(await call("cancel_order",order));
  await api("/api/logout",{});
} finally {await client.close();}
