/* Izdvoji (Spisak v34, 30.12.2026.): nađe glavni predmet, obriše pozadinu, blago izoštri, stavi na beo kvadrat. Sve na telefonu.
   Poruka {id, slika: Blob} → {id, ok:1, blob} | {id, nema:1} (predmet nije nađen) | {id, greska}; {proc} dok se alat preuzima. */
import * as ort from './ort.mjs';
const N = 320, GR = [.12, .3]; let izmereno = null;
let _s = null;
async function fajl(ime, javi){
  const r = await fetch(new URL('./'+ime, import.meta.url)); if(!r.ok || !r.body) throw new Error('MREZA');
  const [a, b] = [r.body.getReader(), []]; for(;;){ const { done, value } = await a.read(); if(done) break; b.push(value); javi(value.length); }
  return new Uint8Array(await new Response(new Blob(b).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
}
function sesija(){
  if(_s) return _s;
  _s = (async ()=>{
    const UK = 8.2e6; let n = 0, p = -1; const javi = k=>{ n += k; const q = Math.min(99, Math.floor(n/UK*100)); if(q !== p){ p = q; postMessage({ proc:q }); } };
    let w, m; try{ [w, m] = await Promise.all([fajl('ort.wasm.gz', javi), fajl('model.onnx.gz', javi)]); }catch(e){ throw new Error('MREZA'); }
    ort.env.wasm.numThreads = 1; ort.env.wasm.wasmBinary = w; ort.env.logLevel = 'error';
    return ort.InferenceSession.create(m, { executionProviders:['wasm'] });
  })();
  _s.catch(()=>{ _s = null; }); return _s;
}
function platno(w, h){ const c = new OffscreenCanvas(w, h), x = c.getContext('2d', { willReadFrequently:true }); x.imageSmoothingQuality = 'high'; return [c, x]; }
/* prosek u kvadratu (2r+1), klizni zbir */
function prosek(a, w, h, r){
  const t = new Float32Array(w*h), o = new Float32Array(w*h);
  for(let y = 0; y < h; y++){ let s = 0, n = 0; const k = y*w; for(let x = 0; x < Math.min(r, w); x++){ s += a[k+x]; n++; } for(let x = 0; x < w; x++){ if(x+r < w){ s += a[k+x+r]; n++; } if(x-r-1 >= 0){ s -= a[k+x-r-1]; n--; } t[k+x] = s/n; } }
  for(let x = 0; x < w; x++){ let s = 0, n = 0; for(let y = 0; y < Math.min(r, h); y++){ s += t[y*w+x]; n++; } for(let y = 0; y < h; y++){ if(y+r < h){ s += t[(y+r)*w+x]; n++; } if(y-r-1 >= 0){ s -= t[(y-r-1)*w+x]; n--; } o[y*w+x] = s/n; } }
  return o;
}
/* veće celine maske (i dva proizvoda jedan pored drugog); sitne mrlje otpadaju */
function celine(M){
  const L = new Int32Array(N*N), V = [0], st = []; let br = 0;
  for(let i = 0; i < N*N; i++){ if(L[i] || M[i] <= .5) continue; br++; let v = 0; st.push(i); L[i] = br;
    while(st.length){ const j = st.pop(), x = j%N; v++; for(const q of [x ? j-1 : -1, x < N-1 ? j+1 : -1, j-N, j+N]) if(q >= 0 && q < N*N && !L[q] && M[q] > .5){ L[q] = br; st.push(q); } } V.push(v); }
  const max = Math.max(...V), d = new Uint8Array(N*N), R = 5; let zb = 0;
  for(let i = 0; i < N*N; i++) if(L[i] && V[L[i]] >= max*.25){ zb++; const x = i%N, y = (i-x)/N; for(let b = Math.max(0,y-R); b <= Math.min(N-1,y+R); b++) for(let a = Math.max(0,x-R); a <= Math.min(N-1,x+R); a++) d[b*N+a] = 1; }
  for(let i = 0; i < N*N; i++) if(!d[i]) M[i] = 0; return zb/(N*N);
}
async function izdvoji(blob){
  const s = await sesija(); postMessage({ proc:100 });
  const bm = await createImageBitmap(blob), W = bm.width, H = bm.height;
  const [, x1] = platno(N, N); x1.drawImage(bm, 0, 0, N, N); const p = x1.getImageData(0, 0, N, N).data; let mx = 1; for(let i = 0; i < p.length; i++) if(i%4 < 3 && p[i] > mx) mx = p[i];
  const u = new Float32Array(3*N*N), S = [.485,.456,.406], D = [.229,.224,.225]; for(let i = 0; i < N*N; i++) for(let k = 0; k < 3; k++) u[k*N*N+i] = (p[i*4+k]/mx - S[k])/D[k];
  const r = await s.run({ [s.inputNames[0]]: new ort.Tensor('float32', u, [1,3,N,N]) }), M = Float32Array.from(r[s.outputNames[0]].data.subarray(0, N*N));
  let lo = 1, hi = 0; for(const v of M){ if(v < lo) lo = v; if(v > hi) hi = v; } if(hi < .5) return null; for(let i = 0; i < M.length; i++) M[i] = (M[i]-lo)/(hi-lo);
  const deo = celine(M); if(deo < .012 || deo > .94) return null;
  /* maska → polovina veličine, ivica se poravna po samoj slici (vođeni filter) */
  const k = Math.min(1, 800/Math.max(W, H)), w = Math.round(W*k), h = Math.round(H*k), n = w*h;
  const [c0, x0] = platno(N, N), im = x0.createImageData(N, N); for(let i = 0; i < N*N; i++){ im.data[i*4] = M[i]*255; im.data[i*4+3] = 255; } x0.putImageData(im, 0, 0);
  const [, x2] = platno(w, h); x2.drawImage(c0, 0, 0, w, h); const md = x2.getImageData(0, 0, w, h).data; x2.drawImage(bm, 0, 0, w, h); const g8 = x2.getImageData(0, 0, w, h).data;
  const g = new Float32Array(n), a = new Float32Array(n), gg = new Float32Array(n), ga = new Float32Array(n); for(let i = 0; i < n; i++){ g[i] = (.299*g8[i*4]+.587*g8[i*4+1]+.114*g8[i*4+2])/255; a[i] = md[i*4]/255; gg[i] = g[i]*g[i]; ga[i] = g[i]*a[i]; }
  const R = 6, mg = prosek(g,w,h,R), ma = prosek(a,w,h,R), mgg = prosek(gg,w,h,R), mga = prosek(ga,w,h,R), A = new Float32Array(n), B = new Float32Array(n);
  for(let i = 0; i < n; i++){ A[i] = (mga[i]-mg[i]*ma[i])/(mgg[i]-mg[i]*mg[i]+1e-3); B[i] = ma[i]-A[i]*mg[i]; } const mA = prosek(A,w,h,R), mB = prosek(B,w,h,R);
  let X0 = w, Y0 = h, X1 = -1, Y1 = -1; const mi = x2.createImageData(w, h);
  for(let i = 0; i < n; i++){ const q = Math.min(1, Math.max(0, (mA[i]*g[i]+mB[i]-.35)/.45)); mi.data[i*4+3] = q*255; if(q > .5){ const x = i%w, y = (i-x)/w; if(x < X0) X0 = x; if(x > X1) X1 = x; if(y < Y0) Y0 = y; if(y > Y1) Y1 = y; } }
  if(X1 < 0) return null; x2.putImageData(mi, 0, 0);
  /* isečak → izoštravanje → providno po maski → beo kvadrat, da se predmet vidi ceo i na maloj pločici */
  const rub = Math.round(.03*Math.max(X1-X0, Y1-Y0)); X0 = Math.max(0, X0-rub); Y0 = Math.max(0, Y0-rub); X1 = Math.min(w, X1+1+rub); Y1 = Math.min(h, Y1+1+rub);
  const cw = Math.round((X1-X0)/k), ch = Math.round((Y1-Y0)/k), [c3, x3] = platno(cw, ch); x3.drawImage(bm, X0/k, Y0/k, cw, ch, 0, 0, cw, ch); bm.close();
  const id = x3.getImageData(0, 0, cw, ch), px = id.data, r1 = Math.max(1, Math.round(Math.max(W, H)/800)); 
  /* koliko je mutno: sitni detalji prema krupnijim (oštra ~.5+, razmazana ispod ~.3) → mutna se izoštri jače i šire, oštra jedva */
  const G = new Float32Array(cw*ch); for(let i = 0; i < G.length; i++) G[i] = .299*px[i*4]+.587*px[i*4+1]+.114*px[i*4+2];
  const e1 = prosek(G,cw,ch,1), e4 = prosek(G,cw,ch,4*r1); let s1 = 0, s4 = 0; for(let i = 0; i < G.length; i++){ s1 += Math.abs(G[i]-e1[i]); s4 += Math.abs(G[i]-e4[i]); }
  const ostro = s1/Math.max(1, s4), mut = Math.min(1, Math.max(0, (GR[1]-ostro)/(GR[1]-GR[0]))), jac = .35+1.25*mut, rr = mut > .5 ? r1+1 : r1; izmereno = { ostro, jac };
  for(let q = 0; q < 3; q++){ const f = new Float32Array(cw*ch); for(let i = 0; i < f.length; i++) f[i] = px[i*4+q]; const b = prosek(prosek(f,cw,ch,rr),cw,ch,rr); for(let i = 0; i < f.length; i++){ const z = f[i]-b[i]; if(z > 2 || z < -2) px[i*4+q] = f[i]+jac*z; } }
  x3.putImageData(id, 0, 0); x3.globalCompositeOperation = 'destination-in'; x3.drawImage(x2.canvas, X0, Y0, X1-X0, Y1-Y0, 0, 0, cw, ch);
  const v = Math.round(Math.max(cw, ch)*1.04), [c4, x4] = platno(v, v); x4.fillStyle = '#fff'; x4.fillRect(0, 0, v, v); x4.drawImage(c3, Math.round((v-cw)/2), Math.round((v-ch)/2));
  return c4.convertToBlob({ type:'image/webp', quality:.88 });
}
let red = Promise.resolve();
onmessage = e=>{ const { id, slika } = e.data; red = red.then(async ()=>{ try{ const b = await izdvoji(slika); postMessage(b ? { id, ok:1, blob:b, izmereno } : { id, nema:1 }); }catch(x){ postMessage({ id, greska:String(x && x.message || x) }); } }); };
