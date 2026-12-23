/* Login, salvamento na nuvem (Supabase), fotos e ligação com o Muse */
(()=>{
const URL_SB='https://lvqajzrywtsmbyrmhvkx.supabase.co',KEY='sb_publishable_hD00XnbCpxPV_NpuLyABMA_188cGHi-',sb=supabase.createClient(URL_SB,KEY,{auth:{storageKey:'planner-sessao'}});
const $=s=>document.querySelector(s);let uid=null,abre;const pronto=new Promise(r=>abre=r);
const falha=e=>{const x=new Error(e?.message||'falha');x.code='unavailable';return x};

/* Documentos: cópia em memória; a gravação mais nova sempre vence */
const cache=new Map(),meu=new Map();let cb=null,lendo=false,dnv=false;
const T=x=>Date.parse(x)||0,avisa=()=>cb?.({metadata:{fromCache:false},docs:[...cache].map(([id,d])=>({id,data:()=>d}))});
const aplica=r=>{if(T(r.atualizado_em)<(meu.get(r.id)||0))return;cache.set(r.id,r.data)};
async function ler(){if(lendo){dnv=true;return}lendo=true;try{do{dnv=false;const L=[];for(let i=0;;i+=1000){const{data,error}=await sb.from('planner_docs').select('id,data,atualizado_em').eq('user_id',uid).order('id').range(i,i+999);if(error)throw error;L.push(...data);if(data.length<1000)break}
  const ids=new Set(L.map(r=>r.id)),ini=Date.now()-15000;for(const id of[...cache.keys()])if(!ids.has(id)&&(meu.get(id)||0)<ini)cache.delete(id);L.forEach(aplica);avisa()}while(dnv)}catch(e){console.warn('leitura',e?.message);setTimeout(()=>navigator.onLine&&ler(),10000)}finally{lendo=false}}
const db={collection:()=>({doc:id=>({
  async set(data){const t=Date.now();meu.set(id,t);cache.set(id,data);const{error}=await sb.from('planner_docs').upsert({user_id:uid,id,data,atualizado_em:new Date(t).toISOString()});if(error)throw falha(error)},
  async delete(){meu.set(id,Date.now());cache.delete(id);const{error}=await sb.from('planner_docs').delete().eq('user_id',uid).eq('id',id);if(error)throw falha(error)}}),
  onSnapshot(f){cb=f;ler();let w=0;const junta=()=>{clearTimeout(w);w=setTimeout(avisa,250)};
    sb.channel('planner').on('postgres_changes',{event:'*',schema:'public',table:'planner_docs',filter:'user_id=eq.'+uid},p=>{if(p.eventType==='DELETE'){if((meu.get(p.old.id)||0)<Date.now()-15000){cache.delete(p.old.id);junta()}}else if(p.new?.data){aplica(p.new);junta()}else ler()}).subscribe();
    addEventListener('online',ler);document.addEventListener('visibilitychange',()=>document.hidden||ler());return()=>{cb=null}}})};

/* Fotos: pasta privada, endereço temporário */
const fotos=new Map();const assets={async upload(b){const id=crypto.randomUUID(),{error}=await sb.storage.from('planner-fotos').upload(uid+'/'+id,b,{contentType:'image/jpeg'});if(error)throw falha(error);await assina(id);return{id}}};
async function assina(id){const{data,error}=await sb.storage.from('planner-fotos').createSignedUrl(uid+'/'+id,604800);if(error||!data)return false;fotos.set(id,data.signedUrl);return true}
const pedindo=new Set();window.fotoUrl=(id,refaz)=>{if(fotos.has(id))return fotos.get(id);if(uid&&!pedindo.has(id)){pedindo.add(id);assina(id).then(ok=>{ok?refaz():setTimeout(()=>pedindo.delete(id),15000)})}return''};
window.claude={use:async n=>{await pronto;return{db,assets,user:{id:async()=>uid}}[n]||null}};

/* Entrada */
const box=document.createElement('div');box.id='entrada';box.hidden=true;box.innerHTML=`<form id="lg"><h1>Planner</h1><p>Entre para abrir suas páginas.</p><label for="lg-e">E-mail<input id="lg-e" type="email" autocomplete="username" required></label><label for="lg-s">Senha<input id="lg-s" type="password" autocomplete="current-password" required></label><p id="lg-r" role="alert"></p><button class="b">Entrar</button></form>`;document.body.append(box);
const mostra=m=>{box.hidden=false;$('#lg-r').textContent=m||''};
async function entra(u){const{data,error}=await sb.rpc('planner_tem_acesso');if(!error&&data===false){await sb.auth.signOut();return mostra('Este e-mail não tem acesso a este planner.')}if(error&&navigator.onLine&&/jwt|auth/i.test(error.message)){await sb.auth.signOut();return mostra('Sua sessão venceu. Entre de novo.')}uid=u.id;box.hidden=true;abre()}
$('#lg').onsubmit=async e=>{e.preventDefault();e.stopPropagation();const b=$('#lg button');b.disabled=true;$('#lg-r').textContent='';const{data,error}=await sb.auth.signInWithPassword({email:$('#lg-e').value.trim(),password:$('#lg-s').value});b.disabled=false;if(error)return mostra(/invalid/i.test(error.message)?'E-mail ou senha incorretos.':navigator.onLine?'Não consegui entrar agora. Tente de novo em instantes.':'Você está sem internet.');$('#lg-s').value='';entra(data.user)};
sb.auth.getSession().then(({data})=>data.session?entra(data.session.user):mostra());
sb.auth.onAuthStateChange((ev)=>{if(ev==='SIGNED_OUT'&&uid)mostra('Sua sessão terminou. Entre de novo.')});
window.sair=async()=>{uid=null;await sb.auth.signOut({scope:'local'});try{localStorage.removeItem('meu-planner-v1')}catch{}location.replace('/')};

/* Muse */
const MCP=URL_SB+'/functions/v1/planner-muse',PED=`Crie um conector personalizado chamado Planner, usando o servidor MCP em ${MCP} (HTTP, por POST). A autenticação é pelo cabeçalho Authorization: Bearer seguido da minha chave. Peça a chave pelo campo seguro de credenciais, nunca na conversa. Depois liste as ferramentas, teste só a consulta (listar_itens) e salve como habilidade "Planner". A partir daí, quando eu pedir para mandar algo ao planner, separe em itens com tipo, área e data e use adicionar_itens.`;
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';'),dia=s=>new Date(s).toLocaleDateString('pt-BR',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'});
window.telaMuse=async(D,nova)=>{const{data,error}=await sb.from('planner_chaves').select('id,nome,criado_em,ultimo_uso').order('criado_em');
D.innerHTML=`<div class="head"><h2>Ligar ao Muse</h2><button class="o" data-a="close">Fechar</button></div><div class="mz"><h3>1. Crie sua chave</h3>${nova?`<p>Copie agora. Ela não aparece de novo.</p><code id="mk">${esc(nova)}</code><button class="b" data-cp="mk">Copiar chave</button>`:'<p>A chave deixa o Muse guardar e consultar itens no seu planner. Ele não consegue apagar nada.</p><button class="b" id="mn">Criar chave</button>'}<h3>2. Cole este pedido no Muse</h3><code id="mp">${esc(PED)}</code><button class="o" data-cp="mp">Copiar pedido</button><p>O Muse vai pedir a chave num campo próprio. Não cole a chave na conversa.</p><h3>Chaves ativas</h3>${error?'<p>Não consegui carregar. Confira a internet.</p>':data.map(c=>`<div class="mr"><span>${esc(c.nome)}, criada em ${dia(c.criado_em)}<br><small>${c.ultimo_uso?'Último uso: '+dia(c.ultimo_uso):'Ainda não usada'}</small></span><button class="o" data-off="${esc(c.id)}">Desligar</button></div>`).join('')||'<p>Nenhuma.</p>'}</div>`;if(!D.open)D.showModal();
D.querySelectorAll('[data-cp]').forEach(b=>b.onclick=async()=>{try{await navigator.clipboard.writeText($('#'+b.dataset.cp).textContent);b.textContent='Copiado'}catch{const r=document.createRange();r.selectNodeContents($('#'+b.dataset.cp));getSelection().removeAllRanges();getSelection().addRange(r);b.textContent='Selecionado, copie'}});
D.querySelectorAll('[data-off]').forEach(b=>b.onclick=async()=>{b.disabled=true;await sb.from('planner_chaves').delete().eq('id',b.dataset.off);telaMuse(D)});
const n=$('#mn');if(n)n.onclick=async()=>{n.disabled=true;const k='pln_'+btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(33)))).replace(/\+/g,'-').replace(/\//g,'_'),h=[...new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(k)))].map(x=>x.toString(16).padStart(2,'0')).join('');const{error}=await sb.from('planner_chaves').insert({nome:'Muse',hash:h});if(error){n.disabled=false;n.textContent='Não deu certo, tente de novo';return}telaMuse(D,k)}};
if('serviceWorker'in navigator)navigator.serviceWorker.register('/sw.js');
})();
