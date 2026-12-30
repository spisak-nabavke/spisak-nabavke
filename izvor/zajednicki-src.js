/* ZAJEDNIČKI SPISAK — veza sa bazom (Firebase). Jedino mesto koje zna za Firebase; aplikacija zove samo window.ZB.
   U testovima window.ZB zamenjuje lažna baza (testovi/nab-v29.py), pa ovde nema pravila rada — samo upis, čitanje i prijava.
   Šema: spiskovi/{sid} {naziv, vlasnik, clanovi:{uid:ime}, poziv} · /stavke/{id} · /slike/{id} {naziv, ts, d}
         pozivnice/{t} {sid, naziv, vlasnik, ime, istice, ko}. Pravila pristupa: firestore.rules. */
import { initializeApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider, signInWithPopup, signOut, onAuthStateChanged } from 'firebase/auth';
import { getFirestore, doc, collection, setDoc, updateDoc, deleteDoc, getDoc, getDocFromServer, getDocsFromServer, onSnapshot, runTransaction, deleteField, Timestamp, FieldPath, disableNetwork, enableNetwork } from 'firebase/firestore';
import qrcode from 'qrcode-generator';

let auth, db;
const S = (sid)=>doc(db, 'spiskovi', sid), ST = (sid)=>collection(db, 'spiskovi', sid, 'stavke'), SL = (sid)=>collection(db, 'spiskovi', sid, 'slike'), P = (t)=>doc(db, 'pozivnice', t);
const osoba = (u)=> u ? { uid: u.uid, ime: String(u.displayName || u.email || '').trim().split(/[\s@]/)[0], mail: u.email || '' } : null;
const mapa = (q)=>{ const m = {}; q.forEach(d=>{ m[d.id] = d.data(); }); return m; };
const slucajno = (n)=>{ const a = crypto.getRandomValues(new Uint8Array(n)); return [...a].map(x=>'abcdefghijkmnpqrstuvwxyz23456789'[x % 32]).join(''); };

window.ZB = {
  pokreni(cfg){ const app = initializeApp(cfg); auth = getAuth(app); auth.languageCode = 'sr'; db = getFirestore(app); },
  /* v36: veza ume da ostane zaglavljena kad telefon danima drži aplikaciju u pozadini; ugasi i upali = nova veza, neposlati upisi ostaju u redu */
  async obnovi(){ await disableNetwork(db); await enableNetwork(db); },
  naKorisnika(cb){ return onAuthStateChanged(auth, u=>cb(osoba(u))); },
  async prijava(){ const g = new GoogleAuthProvider(); g.setCustomParameters({ prompt: 'select_account' }); return osoba((await signInWithPopup(auth, g)).user); },
  odjava(){ return signOut(auth); },

  async napravi(naziv, ja){ const sid = slucajno(20); await setDoc(S(sid), { naziv, vlasnik: ja.uid, clanovi: { [ja.uid]: ja.ime }, poziv: '' }); return sid; },
  naziv(sid, n){ return updateDoc(S(sid), { naziv: n }); },
  /* naSpisak(podaci), naStavke(mapa) — samo stanje koje je server potvrdio; naGresku(kod) */
  prati(sid, naSpisak, naStavke, naGresku){
    const g = (e)=>naGresku(e && e.code || String(e));
    const a = onSnapshot(S(sid), { includeMetadataChanges: true }, d=>{ if(d.metadata.fromCache || d.metadata.hasPendingWrites) return; if(d.exists()) naSpisak(d.data()); else naGresku('not-found'); }, g);
    const b = onSnapshot(ST(sid), { includeMetadataChanges: true }, q=>{ if(q.metadata.fromCache || q.metadata.hasPendingWrites) return; naStavke(mapa(q)); }, g);
    return ()=>{ a(); b(); };
  },
  async stavkeSada(sid){ return mapa(await getDocsFromServer(ST(sid))); },
  nova(sid, id, polja){ return setDoc(doc(ST(sid), id), polja); },
  izmeni(sid, id, polja){ const p = {}; for(const k in polja) p[k] = polja[k] === null ? deleteField() : polja[k]; return updateDoc(doc(ST(sid), id), p); },
  brisi(sid, id){ return deleteDoc(doc(ST(sid), id)); },
  slikaGore(sid, id, z){ return setDoc(doc(SL(sid), id), z); },
  async slikaDole(sid, id){ const d = await getDoc(doc(SL(sid), id)); return d.exists() ? d.data() : null; },
  slikaBrisi(sid, id){ return deleteDoc(doc(SL(sid), id)); },

  async pozovi(sid, naziv, ja, dana){ const t = slucajno(24);
    await setDoc(P(t), { sid, naziv, vlasnik: ja.uid, ime: ja.ime, istice: dana ? Timestamp.fromMillis(Date.now() + dana*86400000) : null, ko: null }); return t; },
  async pozivSlobodan(t){ const d = await getDocFromServer(P(t)); if(!d.exists()) return false; const x = d.data(); return !x.ko && (!x.istice || x.istice.toMillis() > Date.now()); },
  pozivBrisi(t){ return deleteDoc(P(t)); },
  /* jednokratno: pozivnica i članstvo se upisuju zajedno ili nikako. Greške: 'nema' | 'iskoriscen' | 'istekao' */
  async prihvati(t, ja){
    const d = await getDocFromServer(P(t)); if(!d.exists()) throw new Error('nema');
    const x = d.data(); if(x.ko && x.ko !== ja.uid) throw new Error('iskoriscen');
    if(!x.ko){
      if(x.istice && x.istice.toMillis() <= Date.now()) throw new Error('istekao');
      await runTransaction(db, async tx=>{ const p = await tx.get(P(t)); if(!p.exists()) throw new Error('nema'); if(p.data().ko) throw new Error('iskoriscen');
        tx.update(P(t), { ko: ja.uid }); tx.update(S(x.sid), new FieldPath('clanovi', ja.uid), ja.ime, 'poziv', t); });
    }
    let s; try{ s = await getDocFromServer(S(x.sid)); }catch(e){ throw new Error('iskoriscen'); }   /* već prihvaćena pa uklonjen */
    if(!s.exists()) throw new Error('nema'); return Object.assign({ sid: x.sid }, s.data());
  },
  ukloni(sid, uid){ return updateDoc(S(sid), new FieldPath('clanovi', uid), deleteField()); },
  async ukini(sid){ for(const c of [ST(sid), SL(sid)]){ const q = await getDocsFromServer(c); await Promise.all(q.docs.map(d=>deleteDoc(d.ref))); } await deleteDoc(S(sid)); },
  qr(tekst){ const q = qrcode(0, 'M'); q.addData(tekst); q.make(); return q.createSvgTag({ cellSize: 6, margin: 12, scalable: true }); }
};
