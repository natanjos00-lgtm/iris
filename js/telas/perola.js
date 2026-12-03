"use strict";
/* ÍRIS · a pérola: a presença dela no Início. Uma esfera de vidro com mármore em volume, desenhada ao vivo
   (refração, reflexo, película iridescente e a luz que ela concentra no chão). Gira devagar em repouso,
   acelera quando pensa, acende quando fala. Tocar nela é o mesmo que tocar no núcleo antigo: ela fala do seu dia. */

const perola = (() => {
  const FS = `precision highp float;
uniform vec2 res;uniform vec2 ctr;uniform float rad;uniform float t;uniform float lvl;uniform float spin;uniform vec2 gaze;
float h(vec3 p){p=fract(p*.3183099+.1);p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
float n3(vec3 x){vec3 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);
 return mix(mix(mix(h(i),h(i+vec3(1,0,0)),f.x),mix(h(i+vec3(0,1,0)),h(i+vec3(1,1,0)),f.x),f.y),mix(mix(h(i+vec3(0,0,1)),h(i+vec3(1,0,1)),f.x),mix(h(i+vec3(0,1,1)),h(i+vec3(1,1,1)),f.x),f.y),f.z);}
float fbm3(vec3 p){return .5*n3(p)+.25*n3(p*2.03+1.7)+.125*n3(p*4.1+3.3);}
vec3 pal(float x){return vec3(.93,.72,.74)+vec3(.09,.16,.17)*cos(6.2831*(x+vec3(0.,.12,.30)));}
mat3 rY(float a){float c=cos(a),s=sin(a);return mat3(c,0,-s,0,1,0,s,0,c);}
mat3 rX(float a){float c=cos(a),s=sin(a);return mat3(1,0,0,0,c,s,0,-s,c);}
mat3 rZ(float a){float c=cos(a),s=sin(a);return mat3(c,s,0,-s,c,0,0,0,1);}
vec3 env(vec3 r){vec3 c=mix(vec3(.98,.86,.80),vec3(.80,.76,.90),smoothstep(-.4,.7,r.y));
 c+=vec3(1.)*pow(max(dot(r,normalize(vec3(-.55,.65,.55))),0.),90.)*2.2;
 c+=vec3(1.,.97,.95)*smoothstep(.55,.75,r.x)*smoothstep(.45,.1,abs(r.y-.1))*.55;
 c+=vec3(1.,.85,.7)*smoothstep(-.3,-.8,r.y)*.35;return c;}
vec2 sph(vec3 ro,vec3 rd){float b=dot(ro,rd),c=dot(ro,ro)-1.,d=b*b-c;if(d<0.)return vec2(-1.);d=sqrt(d);return vec2(-b-d,-b+d);}
float field(vec3 p,out float w){
 vec3 q=p+.55*vec3(fbm3(p*1.1+vec3(0,0,t*.06)),fbm3(p*1.1+vec3(5.2,1.3,t*.05)),fbm3(p*1.1+vec3(2.1,7.7,-t*.04)))-.27;
 float d=dot(q,normalize(vec3(.25,1.,.2)))*2.6+fbm3(q*1.6)*1.4;w=pow(abs(sin(d*4.2)),24.);return d;}
void main(){
 vec2 uv=(gl_FragCoord.xy-ctr)/rad;float D=4.2,ta=1./sqrt(D*D-1.);
 vec3 ro=vec3(0.,0.,D),rd=normalize(vec3(uv*ta,-1.));
 vec4 o=vec4(0.);
 if(rd.y<0.){float tf=(-1.-ro.y)/rd.y;vec2 xz=(ro+rd*tf).xz;
  float cau=exp(-dot(xz-vec2(0.,.15),xz-vec2(0.,.15))*2.2)*smoothstep(1.5,0.,length(xz));
  float sh=1.-smoothstep(0.,1.,length(xz*vec2(1.,1.6))/1.1);
  float ga=clamp(cau*(.5+lvl*.5),0.,1.),sa=sh*.12;
  o=vec4(vec3(1.,.84,.70)*ga,ga+sa*(1.-ga));}
 vec2 hit=sph(ro,rd);
 if(hit.x>0.){
  float edge=1.-smoothstep(.985,1.,length(uv));
  vec3 p=ro+rd*hit.x,n=normalize(p);float cosT=max(dot(-rd,n),0.);
  float F=.04+.96*pow(1.-cosT,5.);
  vec3 film=mix(vec3(1.,.9,.92),.5+.5*cos(6.2831*(vec3(1.,1.18,1.36)*(1.6*cosT+.35)+t*.03)),.6);
  vec3 refl=env(reflect(rd,n))*mix(vec3(1.),film,.55);
  vec3 r2=refract(rd,n,1./1.45);float L=max(sph(p+r2*.001,r2).y,0.);
  mat3 M=rX(gaze.y*.35+.2)*rY(spin+gaze.x*.5)*rZ(.3);
  vec3 acc=vec3(0.);float tr=1.;
  for(int i=0;i<24;i++){float s=(float(i)+.5)/24.*L;vec3 q=M*(p+r2*s);float w;float d=field(q,w);
   float dens=(.55+.45*sin(d*2.1))*.12*(1.+lvl*.4);
   vec3 c=pal(d*.32+.15);c=mix(c,vec3(.78,.66,.92),smoothstep(.6,1.,sin(d*.9+1.3))*.35);
   c=mix(c,vec3(1.,.97,.96),w*.85);c*=1.+(.35+lvl*.6)*exp(-dot(q,q)*1.6);
   acc+=tr*dens*c;tr*=1.-dens;}
  vec3 pe=p+r2*L,ne=-normalize(pe);
  vec3 back=vec3(env(refract(r2,ne,1.43)).r,env(refract(r2,ne,1.45)).g,env(refract(r2,ne,1.47)).b);
  vec3 c=mix(acc+tr*back*vec3(1.,.93,.95),refl,F);
  c+=vec3(1.)*pow(max(dot(reflect(rd,n),normalize(vec3(-.55,.65,.55))),0.),220.)*1.6;
  c+=film*pow(1.-cosT,3.)*.18;c=c/(1.+c*.18);
  o=mix(o,vec4(c,1.),edge);}
 gl_FragColor=o;
}`;
  let cv = null, gl = null, U = {}, state = "idle", lvl = 0, spin = 0, gaze = { x: 0, y: 0 }, gazeT = { x: 0, y: 0 }, t0 = performance.now(), last = t0, raf = 0, ok = false;
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;

  function init(){
    cv = $("perolaCv"); if (!cv) return;
    try {
      gl = cv.getContext("webgl", { premultipliedAlpha: true, alpha: true, antialias: true });
      if (!gl) throw 0;
      const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; };
      const prog = gl.createProgram();
      gl.attachShader(prog, sh(gl.VERTEX_SHADER, "attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}")); gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FS));
      gl.linkProgram(prog); gl.useProgram(prog);
      const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
      const loc = gl.getAttribLocation(prog, "a"); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
      for (const k of ["res", "ctr", "rad", "t", "lvl", "spin", "gaze"]) U[k] = gl.getUniformLocation(prog, k);
      ok = true;
    } catch (e) { ok = false; cv.closest(".pe")?.classList.add("pe-fallback"); }
    cv.addEventListener("click", () => { try { coreTalk(); } catch {} });
    cv.addEventListener("keydown", e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); try { coreTalk(); } catch {} } });
    addEventListener("pointermove", e => { const r = cv.getBoundingClientRect(); if (!r.width) return; const dx = e.clientX - (r.left + r.width / 2), dy = e.clientY - (r.top + r.height / 2), d = Math.hypot(dx, dy) || 1, k = Math.min(1, d / 600) * .7; gazeT = { x: dx / d * k, y: -dy / d * k }; }, { passive: true });
    document.addEventListener("visibilitychange", wake);
    wake();
  }
  const visible = () => cv && !document.hidden && current === "inicio" && cv.offsetParent !== null;
  function wake(){ if (!raf && visible()) { last = performance.now(); raf = requestAnimationFrame(frame); } }
  function voice(t){ return state === "speak" ? .45 + .45 * Math.abs(Math.sin(t * 8)) * Math.abs(Math.sin(t * 2.6 + 1)) : state === "listen" ? .3 + .35 * Math.abs(Math.sin(t * 4.6)) : state === "think" ? .15 : 0; }
  function frame(now){
    raf = 0; if (!visible()) return;
    const t = (now - t0) / 1000, dt = Math.min(.05, (now - last) / 1000); last = now;
    lvl += (voice(t) - lvl) * .12; gaze.x += (gazeT.x - gaze.x) * .05; gaze.y += (gazeT.y - gaze.y) * .05;
    spin += dt * (state === "think" ? 1.4 : state === "speak" ? .35 : .12);
    if (ok) {
      const d = Math.min(devicePixelRatio || 1, 2), r = cv.getBoundingClientRect(), W = Math.round(r.width * d), H = Math.round(r.height * d);
      if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; }
      gl.viewport(0, 0, W, H); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
      const rad = Math.min(W * .36, H * .34) * (1 + lvl * .03 + (state === "listen" ? .02 * Math.sin(t * 5) : 0));
      gl.uniform2f(U.res, W, H); gl.uniform2f(U.ctr, W / 2, H * .58 + Math.sin(t * 1.1) * 3 * d); gl.uniform1f(U.rad, rad);
      gl.uniform1f(U.t, t); gl.uniform1f(U.lvl, lvl); gl.uniform1f(U.spin, spin); gl.uniform2f(U.gaze, gaze.x, gaze.y);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
    if (reduce) setTimeout(() => { if (!raf) raf = requestAnimationFrame(frame); }, 1000);
    else raf = requestAnimationFrame(frame);
  }
  function setState(m){ state = m === "speak" || m === "listen" || m === "think" ? m : "idle"; wake(); }
  return { init, setState, wake };
})();

/* a pérola acompanha a voz: o mesmo setCore que já existia agora também move a esfera */
(function(){
  try { const orig = setCore; setCore = function(m){ orig(m); try { perola.setState(m); } catch {} }; } catch {}
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", () => perola.init()); else perola.init();
  addEventListener("hashchange", () => setTimeout(() => perola.wake(), 50));
})();

/* a frase dela embaixo da pérola, escrita letra a letra */
let peSayTimer = 0, peSaid = "";
function perolaDizer(texto){
  const el = $("peSay"); if (!el || texto === peSaid) return; peSaid = texto;
  clearTimeout(peSayTimer); el.textContent = ""; let i = 0;
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (reduce) { el.textContent = texto; return; }
  try { perola.setState("speak"); } catch {}
  const step = () => { el.textContent = texto.slice(0, ++i); if (i < texto.length) peSayTimer = setTimeout(step, 24); else peSayTimer = setTimeout(() => { try { if (typeof coreMode === "undefined" || coreMode === "idle") perola.setState("idle"); } catch {} }, 600); };
  step();
}
