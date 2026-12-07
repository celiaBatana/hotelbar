import { initializeApp, getApps } from "firebase/app";
import {
  getFirestore, initializeFirestore, persistentLocalCache, persistentMultipleTabManager,
  doc, getDoc, setDoc, onSnapshot, collection, getDocs, deleteDoc, writeBatch, increment,
} from "firebase/firestore";
import {
  getAuth, onAuthStateChanged, signInWithEmailAndPassword, createUserWithEmailAndPassword,
  signOut, sendPasswordResetEmail,
} from "firebase/auth";

const firebaseConfig = {
  apiKey: "AIzaSyDBVuYPQCbXNo6Z12Ml2zcWwFiG2sz34YI",
  authDomain: "hotelbar-df17e.firebaseapp.com",
  projectId: "hotelbar-df17e",
  storageBucket: "hotelbar-df17e.firebasestorage.app",
  messagingSenderId: "929058001004",
  appId: "1:929058001004:web:746801cdfbfa709ecf8849",
  measurementId: "G-4XRW4E7LEB"
};

const app  = initializeApp(firebaseConfig);
// Cache local persistant : évite de relire tout l'historique à chaque ouverture (moins de lectures Firestore)
let db;
try { db = initializeFirestore(app, { localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }) }); }
catch { db = getFirestore(app); }
const auth = getAuth(app);

// ── Données du bar ───────────────────────────────────────────────────────────

// Gestionnaire d'erreurs d'écriture (affiché à l'écran par l'application)
let writeErrorHandler = null;
export const onWriteError = (fn) => { writeErrorHandler = fn; };
const reportWriteError = (e) => {
  console.error("écriture refusée", e);
  if (writeErrorHandler) writeErrorHandler(e && e.code === "permission-denied"
    ? "Enregistrement refusé par Firestore (règles / droits)"
    : "Enregistrement impossible, vérifie ta connexion");
};

/** Hors-ligne : l'écriture est mise en file d'attente par Firestore et envoyée au retour du réseau.
    On n'attend la confirmation du serveur que 2 s, pour ne jamais bloquer l'écran. */
const settle = (p) => Promise.race([p.catch((e) => { reportWriteError(e); }), new Promise((r) => setTimeout(r, 2000))]);

// ── Stockage « un document par élément » ─────────────────────────────────────
// Produits, ventes et réservations sont chacun dans leur propre document (collections hb_*).
// Les autres données (catégories, dépenses, chambres…) restent dans de petits documents « hotelbar/… ».
const LISTS = { products: "hb_products", sales: "hb_sales", bookings: "hb_bookings" };
let listMode = false;                 // true quand la migration est faite
const stores = {};                    // name -> Map(clé -> {json, item})
const ready = {};                     // name -> true quand le magasin est synchronisé
const keyOf = (it) => String(it.id);
const clean = (it) => JSON.parse(JSON.stringify(it));
const stable = (v) => JSON.stringify(v, (k, x) => (x && typeof x === "object" && !Array.isArray(x))
  ? Object.keys(x).sort().reduce((o, kk) => { o[kk] = x[kk]; return o; }, {}) : x);
const sortItems = (arr) => arr.sort((a, b) => {
  const na = typeof a.id === "number", nb = typeof b.id === "number";
  if (na && nb) return a.id - b.id;
  return String(a.createdAt || a.id).localeCompare(String(b.createdAt || b.id));
});
const storeOf = (name) => (stores[name] = stores[name] || new Map());
const fillStore = (name, docs) => {
  const m = new Map();
  docs.forEach((d) => { const it = d.data(); m.set(String(d.id), { json: stable(it), item: it }); });
  stores[name] = m; ready[name] = true;
  return sortItems([...m.values()].map((x) => x.item));
};

export const isListMode = () => listMode;

/** Détermine le mode de stockage ; l'admin déclenche la migration si besoin. */
export async function initStorage(isAdmin) {
  let done = false, known = false;
  try { const s = await getDoc(doc(db, "hotelbar_meta", "migration")); done = s.exists() && !!s.data().done; known = true; } catch {}
  // Sans réseau au démarrage : on réutilise le dernier mode connu de cet appareil
  try { if (known) localStorage.setItem("hb_listmode", done ? "1" : "0"); else done = localStorage.getItem("hb_listmode") === "1"; } catch {}
  let migrationError = null;
  if (!done && isAdmin) {
    try { await migrateToCollections(); done = true; }
    catch (e) { console.error("migration", e); migrationError = e; }
  }
  listMode = done;
  return { listMode, migrationError };
}

async function migrateToCollections() {
  for (const [name, coll] of Object.entries(LISTS)) {
    const snap = await getDoc(doc(db, "hotelbar", name));
    const arr = snap.exists() && Array.isArray(snap.data().value) ? snap.data().value : [];
    for (let i = 0; i < arr.length; i += 400) {
      const batch = writeBatch(db);
      arr.slice(i, i + 400).forEach((it) => batch.set(doc(db, coll, keyOf(it)), clean(it)));
      await batch.commit();
    }
  }
  await setDoc(doc(db, "hotelbar_meta", "migration"), { done: true, at: new Date().toISOString() });
}

/** Lit une donnée (liste → depuis le magasin synchronisé, sinon document classique) */
export async function dbGet(name) {
  try {
    if (listMode && LISTS[name]) {
      if (ready[name]) return sortItems([...storeOf(name).values()].map((x) => x.item));
      const snap = await getDocs(collection(db, LISTS[name]));
      return fillStore(name, snap.docs);
    }
    const snap = await getDoc(doc(db, "hotelbar", name));
    return snap.exists() ? snap.data().value : null;
  } catch { return null; }
}

/** Écrit une donnée. Pour une liste : seuls les éléments modifiés / ajoutés / retirés sont écrits. */
export async function dbSet(name, value) {
  try {
    if (listMode && LISTS[name]) {
      const coll = LISTS[name], st = storeOf(name);
      const next = new Map(value.map((it) => [keyOf(it), it]));
      const ops = [];
      next.forEach((it, k) => {
        const c = clean(it), json = stable(c), old = st.get(k);
        if (old && old.json === json) return;
        let useIncr = null;
        if (name === "products" && old) {
          const rest = (o) => { const { stock, sold, ...r } = o; return stable(r); };
          if (rest(old.item) === rest(c)) {
            useIncr = {};
            if (c.stock !== old.item.stock) useIncr.stock = increment((c.stock || 0) - (old.item.stock || 0));
            if (c.sold !== old.item.sold) useIncr.sold = increment((c.sold || 0) - (old.item.sold || 0));
          }
        }
        ops.push({ k, c, json, incr: useIncr, isNew: !old });
      });
      const removed = [...st.keys()].filter((k) => !next.has(k));
      const all = [
        ...ops.map((o) => ({ ref: doc(db, coll, o.k), incr: o.incr, c: o.c })),
        ...removed.map((k) => ({ ref: doc(db, coll, k), del: true })),
      ];
      for (let i = 0; i < all.length; i += 400) {
        const batch = writeBatch(db);
        all.slice(i, i + 400).forEach((o) => { if (o.del) batch.delete(o.ref); else if (o.incr) batch.update(o.ref, o.incr); else batch.set(o.ref, o.c); });
        await settle(batch.commit());
      }
      ops.forEach((o) => st.set(o.k, { json: o.json, item: o.c }));
      removed.forEach((k) => st.delete(k));
      return;
    }
    await settle(setDoc(doc(db, "hotelbar", name), { value }));
  } catch (e) { reportWriteError(e); }
}

/** Écoute en temps réel → appelle cb(data) à chaque changement */
export function dbListen(name, cb) {
  if (listMode && LISTS[name]) {
    return onSnapshot(
      collection(db, LISTS[name]),
      (snap) => cb(fillStore(name, snap.docs)),
      (err) => console.error("dbListen error", name, err)
    );
  }
  return onSnapshot(
    doc(db, "hotelbar", name),
    (snap) => { if (snap.exists()) cb(snap.data().value); },
    (err) => console.error("dbListen error", name, err)
  );
}

/** Sauvegarde complète (admin) : toutes les données du bar + chambres */
export async function exportAll() {
  const names = ["products", "sales", "categories", "reappros", "journal", "depenses", "pertes", "rooms", "roomSettings", "bookings"];
  const out = {};
  for (const n of names) {
    if (listMode && LISTS[n]) {
      const snap = await getDocs(collection(db, LISTS[n]));
      out[n] = sortItems(snap.docs.map((d) => d.data()));
    } else {
      const s = await getDoc(doc(db, "hotelbar", n));
      out[n] = s.exists() ? s.data().value : null;
    }
  }
  return out;
}

// ── Authentification ─────────────────────────────────────────────────────────

let pending = null; // création de compte en cours (évite la "course" avec onAuthStateChanged)
export const waitPending = () => pending || Promise.resolve();

export const watchAuth = (cb) => onAuthStateChanged(auth, cb);
export const login  = (email, pw) => signInWithEmailAndPassword(auth, email.trim(), pw);
export const logout = () => signOut(auth);
export const resetPassword = (email) => sendPasswordResetEmail(auth, email.trim());

/** Profil (nom + rôle) d'un utilisateur, ou null s'il n'a pas d'accès */
export async function getProfile(uid) {
  try {
    const snap = await getDoc(doc(db, "hotelbar_users", uid));
    return snap.exists() ? snap.data() : null;
  } catch { return null; }
}

/** true si le compte administrateur a déjà été créé */
export async function isSetupDone() {
  try {
    const snap = await getDoc(doc(db, "hotelbar_meta", "setup"));
    return snap.exists();
  } catch { return true; }
}

/** Première utilisation : crée le compte administrateur (une seule fois) */
export function setupAdmin(name, email, password) {
  const p = (async () => {
    const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
    const batch = writeBatch(db);
    batch.set(doc(db, "hotelbar_users", cred.user.uid), {
      name: name.trim(), email: email.trim(), role: "admin", createdAt: new Date().toISOString(),
    });
    batch.set(doc(db, "hotelbar_meta", "setup"), { by: cred.user.uid, at: new Date().toISOString() });
    await batch.commit();
  })();
  pending = p;
  p.catch(() => {}).finally(() => { if (pending === p) pending = null; });
  return p;
}

// ── Gestion des utilisateurs (admin uniquement) ──────────────────────────────

/** Crée un compte sans déconnecter l'admin (utilise une 2e instance Firebase) */
export async function createUserAccount({ name, email, password, role }) {
  const secondary = getApps().find((a) => a.name === "secondary") || initializeApp(firebaseConfig, "secondary");
  const sAuth = getAuth(secondary);
  const cred = await createUserWithEmailAndPassword(sAuth, email.trim(), password);
  await signOut(sAuth);
  await setDoc(doc(db, "hotelbar_users", cred.user.uid), {
    name: name.trim(), email: email.trim(), role, createdAt: new Date().toISOString(),
  });
}

export async function listUsers() {
  const snap = await getDocs(collection(db, "hotelbar_users"));
  return snap.docs.map((d) => ({ uid: d.id, ...d.data() }));
}

export const setUserRole = (uid, data) => setDoc(doc(db, "hotelbar_users", uid), data);
export const removeUser  = (uid) => deleteDoc(doc(db, "hotelbar_users", uid));
