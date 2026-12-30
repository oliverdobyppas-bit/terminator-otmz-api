// TERMINATOR OTMZ License API — Node.js 18+
const express=require('express'), fs=require('fs'), path=require('path'), crypto=require('crypto');
const app=express();

// Permite que o painel HTML local se conecte à API
app.use((req,res,next)=>{
  res.setHeader('Access-Control-Allow-Origin','*');
  res.setHeader('Access-Control-Allow-Headers','Content-Type, Authorization');
  res.setHeader('Access-Control-Allow-Methods','GET, POST, PATCH, DELETE, OPTIONS');
  if(req.method==='OPTIONS') return res.sendStatus(204);
  next();
});

app.use(express.json({limit:'32kb'}));
app.use(express.static(path.join(__dirname,'public')));
const PORT=process.env.PORT||3000, ADMIN_TOKEN=process.env.ADMIN_TOKEN||'MUDE-ESTA-SENHA-ADMIN';
const DB=path.join(__dirname,'licenses.json');
function load(){try{return JSON.parse(fs.readFileSync(DB,'utf8'))}catch{return []}}
function save(a){fs.writeFileSync(DB,JSON.stringify(a,null,2))}
function auth(req,res,next){if(req.headers.authorization!=='Bearer '+ADMIN_TOKEN)return res.status(401).json({error:'Acesso administrativo negado'});next()}
function state(x){if(x.blocked)return 'blocked';if(!x.activatedAt)return 'pending';return Date.now()>=Date.parse(x.expiresAt)?'expired':'active'}
function key(){return 'OTMZ-'+crypto.randomBytes(10).toString('hex').toUpperCase().match(/.{1,4}/g).join('-')}
app.get('/api/health',(req,res)=>res.json({online:true,service:'TERMINATOR OTMZ License API'}));
app.post('/api/validate',(req,res)=>{let a=load(),x=a.find(z=>z.key===String(req.body.key||'').trim().toUpperCase());if(!x)return res.status(403).json({valid:false,message:'KEY NÃO ENCONTRADA'});if(x.blocked)return res.status(403).json({valid:false,message:'KEY BLOQUEADA PELO ADMIN'});if(!x.activatedAt){x.activatedAt=new Date().toISOString();x.expiresAt=new Date(Date.now()+x.days*86400000).toISOString();save(a)}if(Date.now()>=Date.parse(x.expiresAt))return res.status(403).json({valid:false,message:'KEY EXPIRADA'});res.json({valid:true,plan:x.days,expiresAt:x.expiresAt})});
app.get('/api/licenses',auth,(req,res)=>res.json(load().map(x=>({...x,status:state(x)}))));
app.post('/api/licenses',auth,(req,res)=>{let days=Number(req.body.days);if(![7,30,365].includes(days))return res.status(400).json({error:'Plano inválido'});let now=req.body.start==='now'?new Date().toISOString():null;let x={id:crypto.randomUUID(),client:String(req.body.client||'').slice(0,60),days,key:key(),createdAt:new Date().toISOString(),activatedAt:now,expiresAt:now?new Date(Date.now()+days*86400000).toISOString():null,blocked:false};let a=load();a.unshift(x);save(a);res.json(x)});
app.patch('/api/licenses/:id',(req,res)=>{});
app.patch('/api/licenses/:id/block',auth,(req,res)=>{let a=load(),x=a.find(z=>z.id===req.params.id);if(!x)return res.status(404).json({error:'Key não encontrada'});x.blocked=!!req.body.blocked;save(a);res.json(x)});
app.patch('/api/licenses/:id/renew',auth,(req,res)=>{let a=load(),x=a.find(z=>z.id===req.params.id);if(!x)return res.status(404).json({error:'Key não encontrada'});let b=x.expiresAt&&Date.parse(x.expiresAt)>Date.now()?Date.parse(x.expiresAt):Date.now();x.expiresAt=new Date(b+x.days*86400000).toISOString();x.activatedAt=x.activatedAt||new Date().toISOString();x.blocked=false;save(a);res.json(x)});
app.delete('/api/licenses/:id',auth,(req,res)=>{let a=load(),n=a.filter(z=>z.id!==req.params.id);if(n.length===a.length)return res.status(404).json({error:'Key não encontrada'});save(n);res.json({ok:true})});
app.listen(PORT,()=>console.log('TERMINATOR OTMZ API online na porta '+PORT));
