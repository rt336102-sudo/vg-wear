const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");

const PORT = Number(process.env.PORT || 3000);
const BASE_URL = (process.env.BASE_URL || `http://localhost:${PORT}`).replace(/\/+$/, "");
const DATA_DIR = path.resolve(process.env.DATA_DIR || "./data");
const DB_FILE = path.join(DATA_DIR, "store.json");
const ADMIN_EMAIL = process.env.ADMIN_EMAIL || "admin@vgwear.com.br";
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || "TroqueEstaSenha123!";
const SESSION_SECRET = process.env.SESSION_SECRET || "dev-only-change-this-session-secret";
const MP_ACCESS_TOKEN = process.env.MP_ACCESS_TOKEN || "";
const MP_WEBHOOK_SECRET = process.env.MP_WEBHOOK_SECRET || "";

fs.mkdirSync(DATA_DIR, { recursive: true });
if (!fs.existsSync(DB_FILE)) {
  fs.writeFileSync(DB_FILE, JSON.stringify({
    settings: {
      storeName: "VG WEAR", tagline: "Estilo não se explica. Se veste.",
      announcement: "MODA MASCULINA • ESTILO EM CADA DETALHE",
      whatsapp: "", instagram: "", tiktok: "",
      shippingText: "Frete a combinar pelo WhatsApp",
      heroTitle: "Seu estilo. Suas regras.",
      heroSubtitle: "Peças selecionadas para quem não abre mão de presença.",
      heroImage: "", currency: "BRL"
    },
    products: [
      {id:"polo-classic",name:"Polo Classic",category:"Polos",description:"Polo versátil para elevar o visual do dia a dia.",price:129.90,compareAt:149.90,sizes:["M","G","GG"],colors:["Preto","Branco"],stock:8,image:"",active:true,featured:true},
      {id:"peruana-premium",name:"Peruana Premium",category:"Peruanas",description:"Textura marcante e caimento confortável.",price:129.90,compareAt:0,sizes:["M","G","GG"],colors:["Preto","Areia"],stock:10,image:"",active:true,featured:true},
      {id:"conjunto-urban",name:"Conjunto Urban",category:"Conjuntos",description:"Conjunto moderno para um look completo.",price:149.90,compareAt:169.90,sizes:["M","G","GG"],colors:["Preto","Cinza"],stock:5,image:"",active:true,featured:true},
      {id:"camiseta-essential",name:"Camiseta Essential",category:"Camisetas",description:"Básica, confortável e fácil de combinar.",price:79.90,compareAt:0,sizes:["M","G","GG"],colors:["Branco","Preto"],stock:12,image:"",active:true,featured:false}
    ],
    orders: []
  }, null, 2));
}
function loadDB(){ try { return JSON.parse(fs.readFileSync(DB_FILE, "utf8")); } catch { return {settings:{},products:[],orders:[]}; } }
function saveDB(db){ fs.writeFileSync(DB_FILE, JSON.stringify(db,null,2)); }
function send(res,status,data,headers={}){ res.writeHead(status,{"Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store",...headers});res.end(JSON.stringify(data)); }
function cookie(req,name){const s=req.headers.cookie||"";const m=s.split(";").map(x=>x.trim()).find(x=>x.startsWith(name+"="));return m?decodeURIComponent(m.slice(name.length+1)):"";}
function sign(value){return crypto.createHmac("sha256",SESSION_SECRET).update(value).digest("hex");}
function sessionToken(){const raw=crypto.randomBytes(32).toString("hex");return raw+"."+sign(raw);}
function validSession(req){const tok=cookie(req,"vg_admin");if(!tok||!tok.includes("."))return false;const [raw,sig]=tok.split(".");const expected=sign(raw);return sig.length===expected.length&&crypto.timingSafeEqual(Buffer.from(sig),Buffer.from(expected));}
function parseBody(req,limit=1_000_000){return new Promise((resolve,reject)=>{let body="";req.on("data",c=>{body+=c;if(body.length>limit){reject(new Error("Corpo muito grande"));req.destroy();}});req.on("end",()=>{try{resolve(body?JSON.parse(body):{});}catch{reject(new Error("JSON inválido"));}});req.on("error",reject);});}
function cleanText(v,max=500){return String(v??"").trim().slice(0,max);}
function money(v){const n=Number(v);return Number.isFinite(n)&&n>=0?Math.round(n*100)/100:NaN;}
function publicProduct(p){const {id,name,category,description,price,compareAt,sizes,colors,stock,image,featured}=p;return {id,name,category,description,price,compareAt,sizes,colors,stock,image,featured};}
function serveStatic(req,res){let pathname=decodeURIComponent(new URL(req.url,BASE_URL).pathname);if(pathname==="/")pathname="/index.html";if(pathname==="/admin")pathname="/admin.html";const file=path.resolve(path.join(__dirname,"public",pathname));if(!file.startsWith(path.resolve(path.join(__dirname,"public"))+path.sep)){res.writeHead(403);return res.end("Proibido");}fs.readFile(file,(err,data)=>{if(err){res.writeHead(404,{"Content-Type":"text/plain; charset=utf-8"});return res.end("Página não encontrada");}const ext=path.extname(file);const types={".html":"text/html; charset=utf-8",".css":"text/css; charset=utf-8",".js":"text/javascript; charset=utf-8",".svg":"image/svg+xml",".png":"image/png",".jpg":"image/jpeg",".webp":"image/webp"};res.writeHead(200,{"Content-Type":types[ext]||"application/octet-stream","X-Content-Type-Options":"nosniff","Referrer-Policy":"strict-origin-when-cross-origin","X-Frame-Options":"DENY"});res.end(data);});}
async function createPreference(order){
  if(!MP_ACCESS_TOKEN) throw new Error("Pagamento online ainda não configurado. Entre em contato com a loja.");
  const items=order.items.map(i=>({title:i.name,quantity:i.quantity,unit_price:i.price,currency_id:"BRL"}));
  const payload={items,external_reference:order.id,notification_url:`${BASE_URL}/api/webhooks/mercadopago`,back_urls:{success:`${BASE_URL}/?payment=success`,pending:`${BASE_URL}/?payment=pending`,failure:`${BASE_URL}/?payment=failure`},auto_return:"approved",metadata:{order_id:order.id}};
  const response=await fetch("https://api.mercadopago.com/checkout/preferences",{method:"POST",headers:{"Authorization":`Bearer ${MP_ACCESS_TOKEN}`,"Content-Type":"application/json"},body:JSON.stringify(payload)});
  const result=await response.json().catch(()=>({}));
  if(!response.ok) throw new Error("Não foi possível iniciar o pagamento. Verifique a configuração do Mercado Pago.");
  return result;
}
async function route(req,res){
  const url=new URL(req.url,BASE_URL), p=url.pathname;
  if(req.method==="GET"&&p==="/api/store"){const db=loadDB();return send(res,200,{settings:db.settings,products:db.products.filter(x=>x.active).map(publicProduct)});}
  if(req.method==="POST"&&p==="/api/admin/login"){
    let b;try{b=await parseBody(req,10000)}catch{return send(res,400,{error:"Dados inválidos"});}
    const email=cleanText(b.email,200).toLowerCase(), password=String(b.password||"");
    const expected=crypto.scryptSync(ADMIN_PASSWORD,"vgwear-login-salt",64);
    const actual=crypto.scryptSync(password,"vgwear-login-salt",64);
    if(email!==ADMIN_EMAIL.toLowerCase()||!crypto.timingSafeEqual(expected,actual))return send(res,401,{error:"E-mail ou senha incorretos"});
    const token=sessionToken();return send(res,200,{ok:true},{ "Set-Cookie":`vg_admin=${encodeURIComponent(token)}; HttpOnly; SameSite=Lax; Path=/; Max-Age=28800${BASE_URL.startsWith("https:")?"; Secure":""}`});
  }
  if(req.method==="POST"&&p==="/api/admin/logout"){return send(res,200,{ok:true},{"Set-Cookie":"vg_admin=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0"});}
  if(p.startsWith("/api/admin/")&&!validSession(req))return send(res,401,{error:"Faça login novamente."});
  if(req.method==="GET"&&p==="/api/admin/data"){return send(res,200,loadDB());}
  if(req.method==="PUT"&&p==="/api/admin/settings"){
    let b;try{b=await parseBody(req)}catch{return send(res,400,{error:"Dados inválidos"});}
    const db=loadDB();for(const k of ["storeName","tagline","announcement","whatsapp","instagram","tiktok","shippingText","heroTitle","heroSubtitle","heroImage"])db.settings[k]=cleanText(b[k],k==="heroImage"?2000:500);saveDB(db);return send(res,200,{ok:true});
  }
  if(req.method==="POST"&&p==="/api/admin/products"){
    let b;try{b=await parseBody(req)}catch{return send(res,400,{error:"Dados inválidos"});}
    const price=money(b.price),compareAt=money(b.compareAt||0),stock=Math.max(0,Math.floor(Number(b.stock)||0));
    if(!cleanText(b.name,120)||!Number.isFinite(price))return send(res,400,{error:"Nome e preço válido são obrigatórios."});
    const db=loadDB();const id=cleanText(b.id,80)||crypto.randomUUID();
    const product={id,name:cleanText(b.name,120),category:cleanText(b.category,80)||"Geral",description:cleanText(b.description,1000),price,compareAt:Number.isFinite(compareAt)?compareAt:0,sizes:Array.isArray(b.sizes)?b.sizes.map(x=>cleanText(x,10)).slice(0,10):["M","G","GG"],colors:Array.isArray(b.colors)?b.colors.map(x=>cleanText(x,30)).slice(0,10):[],stock,image:cleanText(b.image,2000),active:b.active!==false,featured:!!b.featured};
    const idx=db.products.findIndex(x=>x.id===id);if(idx>=0)db.products[idx]=product;else db.products.unshift(product);saveDB(db);return send(res,200,{ok:true,product});
  }
  if(req.method==="DELETE"&&p.startsWith("/api/admin/products/")){const id=decodeURIComponent(p.split("/").pop());const db=loadDB();db.products=db.products.filter(x=>x.id!==id);saveDB(db);return send(res,200,{ok:true});}
  if(req.method==="GET"&&p==="/api/admin/orders"){return send(res,200,{orders:loadDB().orders});}
  if(req.method==="PATCH"&&p.startsWith("/api/admin/orders/")){
    let b;try{b=await parseBody(req,10000)}catch{return send(res,400,{error:"Dados inválidos"});}
    const id=decodeURIComponent(p.split("/").pop()),db=loadDB(),o=db.orders.find(x=>x.id===id);if(!o)return send(res,404,{error:"Pedido não encontrado"});o.status=cleanText(b.status,40);o.updatedAt=new Date().toISOString();saveDB(db);return send(res,200,{ok:true});
  }
  if(req.method==="POST"&&p==="/api/orders"){
    let b;try{b=await parseBody(req)}catch{return send(res,400,{error:"Pedido inválido"});}
    const db=loadDB(),cart=Array.isArray(b.items)?b.items:[];if(!cart.length||cart.length>50)return send(res,400,{error:"Carrinho vazio ou inválido."});
    const items=[];let total=0;
    for(const ci of cart){const prod=db.products.find(x=>x.id===cleanText(ci.id,80)&&x.active);const qty=Math.floor(Number(ci.quantity));if(!prod||!Number.isInteger(qty)||qty<1||qty>20)return send(res,400,{error:"Produto ou quantidade inválida."});if(prod.stock<qty)return send(res,409,{error:`Estoque insuficiente para ${prod.name}.`});items.push({id:prod.id,name:prod.name,price:prod.price,quantity:qty,size:cleanText(ci.size,10),color:cleanText(ci.color,30)});total+=prod.price*qty;}
    const order={id:"VG-"+Date.now().toString(36).toUpperCase()+"-"+crypto.randomBytes(2).toString("hex").toUpperCase(),items,total:Math.round(total*100)/100,customer:{name:cleanText(b.name,120),phone:cleanText(b.phone,30),email:cleanText(b.email,200),address:cleanText(b.address,300)},status:"Aguardando contato",createdAt:new Date().toISOString(),payment:"whatsapp"};
    if(!order.customer.name||!order.customer.phone)return send(res,400,{error:"Informe nome e telefone."});
    db.orders.unshift(order);saveDB(db);return send(res,201,{ok:true,order,whatsapp:db.settings.whatsapp});
  }
  if(req.method==="POST"&&p==="/api/checkout/mercadopago"){
    let b;try{b=await parseBody(req)}catch{return send(res,400,{error:"Pedido inválido"});}
    const db=loadDB(),cart=Array.isArray(b.items)?b.items:[];if(!cart.length)return send(res,400,{error:"Carrinho vazio."});
    const items=[];let total=0;
    for(const ci of cart){const prod=db.products.find(x=>x.id===cleanText(ci.id,80)&&x.active);const qty=Math.floor(Number(ci.quantity));if(!prod||qty<1||qty>20||prod.stock<qty)return send(res,400,{error:"Produto, quantidade ou estoque inválido."});items.push({id:prod.id,name:prod.name,price:prod.price,quantity:qty});total+=prod.price*qty;}
    const order={id:"VG-"+Date.now().toString(36).toUpperCase()+"-"+crypto.randomBytes(2).toString("hex").toUpperCase(),items,total:Math.round(total*100)/100,customer:{name:cleanText(b.name,120),phone:cleanText(b.phone,30),email:cleanText(b.email,200)},status:"Pagamento pendente",createdAt:new Date().toISOString(),payment:"mercadopago"};
    db.orders.unshift(order);saveDB(db);
    try{const pref=await createPreference(order);order.preferenceId=pref.id;saveDB(db);return send(res,200,{init_point:pref.init_point,sandbox_init_point:pref.sandbox_init_point,orderId:order.id});}
    catch(e){order.status="Erro ao iniciar pagamento";saveDB(db);return send(res,503,{error:e.message||"Pagamento indisponível."});}
  }
  if(req.method==="POST"&&p==="/api/webhooks/mercadopago"){
    // A confirmação de pagamento exige validação da assinatura e consulta ao recurso na API.
    // Este endpoint responde rapidamente; configure MP_WEBHOOK_SECRET e valide o formato atual
    // da assinatura da sua conta antes de habilitar vendas em produção.
    if(!MP_ACCESS_TOKEN)return send(res,503,{error:"Pagamento não configurado"});
    let b;try{b=await parseBody(req,100000)}catch{return send(res,400,{error:"Payload inválido"});}
    const paymentId=url.searchParams.get("data.id")||b?.data?.id;
    if(!paymentId)return send(res,200,{received:true});
    if(MP_WEBHOOK_SECRET){
      const xSignature=req.headers["x-signature"]||"",xRequestId=req.headers["x-request-id"]||"";
      const ts=(xSignature.match(/ts=([^,]+)/)||[])[1],v1=(xSignature.match(/v1=([^,]+)/)||[])[1];
      const manifest=`id:${paymentId};request-id:${xRequestId};ts:${ts};`;
      const expected=crypto.createHmac("sha256",MP_WEBHOOK_SECRET).update(manifest).digest("hex");
      if(!ts||!v1||v1.length!==expected.length||!crypto.timingSafeEqual(Buffer.from(v1),Buffer.from(expected)))return send(res,401,{error:"Assinatura inválida"});
    } else return send(res,503,{error:"Configure MP_WEBHOOK_SECRET antes de processar notificações"});
    try{
      const r=await fetch(`https://api.mercadopago.com/v1/payments/${encodeURIComponent(paymentId)}`,{headers:{Authorization:`Bearer ${MP_ACCESS_TOKEN}`}});
      const payment=await r.json();if(!r.ok)return send(res,502,{error:"Não foi possível consultar pagamento"});
      const db=loadDB(),order=db.orders.find(o=>o.id===payment.external_reference);
      if(order&&order.payment==="mercadopago"&&Number(payment.transaction_amount)===Number(order.total)&&payment.status==="approved"){
        order.status="Pago";order.paymentId=String(payment.id);order.paidAt=new Date().toISOString();saveDB(db);
      }else if(order&&payment.status==="rejected"){order.status="Pagamento recusado";saveDB(db);}
      return send(res,200,{received:true});
    }catch{return send(res,500,{error:"Falha ao validar pagamento"});}
  }
  if(req.method==="GET"){return serveStatic(req,res);}
  return send(res,404,{error:"Rota não encontrada"});
}
const server=http.createServer((req,res)=>{route(req,res).catch(err=>{console.error(err);if(!res.headersSent)send(res,500,{error:"Erro interno do servidor"});});});
server.listen(PORT,()=>{console.log(`VG WEAR rodando em ${BASE_URL}`);console.log(`Painel: ${BASE_URL}/admin`);console.log(`Admin: ${ADMIN_EMAIL}`);if(ADMIN_PASSWORD==="TroqueEstaSenha123!")console.warn("ATENÇÃO: altere ADMIN_PASSWORD antes de usar fora do ambiente local.");if(SESSION_SECRET==="dev-only-change-this-session-secret")console.warn("ATENÇÃO: configure SESSION_SECRET.");});
