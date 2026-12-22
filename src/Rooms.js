import { HOTEL_NAME } from "./brand";
import { useState, useEffect } from "react";

/* ───────────── Helpers dates / prix ───────────── */
export const pad = (n) => String(n).padStart(2, "0");
export const dstr = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const parseD = (s) => { const [y, m, d] = s.slice(0, 10).split("-").map(Number); return new Date(y, m - 1, d); };
export const addDays = (s, n) => { const d = parseD(s); d.setDate(d.getDate() + n); return dstr(d); };
export const diffDays = (a, b) => Math.round((parseD(a) - parseD(b)) / 86400000);
export const todayStr = () => dstr(new Date());
export const nowLocal = () => { const n = new Date(); return `${dstr(n)}T${pad(n.getHours())}:${pad(n.getMinutes())}`; };

export const DEFAULT_SETTINGS = { checkIn: "14:00", checkOut: "12:00", breakfastPrice: 0, hotelName: "", hotelInfo: "" };
export const STATUS = {
  reserved:  { label: "Réservée",  color: "#818cf8" },
  in:        { label: "Arrivé",    color: "#4ade80" },
  done:      { label: "Terminée",  color: "#64748b" },
  cancelled: { label: "Annulée",   color: "#ef4444" },
};
export const canHour = (r) => !!r && (r.hourly !== undefined ? !!r.hourly : (r.priceHour || 0) > 0);
export const NEXT = { reserved: "in", in: "done" };
const ICON = { reserved: "🕒", in: "🛎", done: "🏁", cancelled: "✕" };
const PAY_MODES = ["Espèces", "Mobile money", "Carte", "Virement"];

/* Paiements d'une réservation : liste datée { id, date: "YYYY-MM-DD", amount, mode, by }.
   Anciennes réservations (un seul montant « paid ») : converties à la volée en un paiement daté de la création. */
export const paymentsOf = (b) => {
  if (Array.isArray(b.payments)) return b.payments;
  return (b.paid || 0) > 0 ? [{ id: "legacy", date: String(b.createdAt || b.start || todayStr()).slice(0, 10), amount: b.paid, mode: b.payMode || "Espèces", by: b.by || "", legacy: true }] : [];
};
export const sumPayments = (arr) => arr.reduce((s, p) => s + (+p.amount || 0), 0);
/** Paiements reçus pendant un mois (« YYYY-MM »), toutes réservations confondues */
export const paymentsInMonth = (bookings, month) =>
  bookings.flatMap((b) => paymentsOf(b).filter((p) => String(p.date).startsWith(month)).map((p) => ({ ...p, b })));
/** Patch « encaisser le reste » */
/** Date d'encaissement par défaut : début du séjour si on est avant, fin du séjour si on est après, sinon aujourd'hui */
export const defaultPayDate = (start, end) => {
  const t = todayStr(), sd = String(start || "").slice(0, 10), ed = String(end || "").slice(0, 10);
  if (sd && t < sd) return sd;
  if (ed && t > ed) return ed;
  return t;
};
export const payRest = (cur, who) => {
  const rest = Math.max(0, (cur.total || 0) - (cur.paid || 0));
  if (rest <= 0) return {};
  const pays = [...paymentsOf(cur), { id: Date.now(), date: defaultPayDate(cur.start, cur.end), amount: rest, mode: cur.payMode || "Espèces", by: who || "" }];
  return { payments: pays, paid: sumPayments(pays) };
};
const money = (n) => Number(n || 0).toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + " FCFA";
const fmtDay = (s) => parseD(s).toLocaleDateString("fr-FR", { day: "2-digit", month: "short" });
const hhmm = (iso) => iso.slice(11, 16);

export function buildTimes(f, st) {
  if (f.kind === "hour") {
    const [h, m] = f.time.split(":").map(Number);
    const e = parseD(f.date);
    e.setHours(h + (+f.hours || 1), m);
    return { start: `${f.date}T${f.time}`, end: `${dstr(e)}T${pad(e.getHours())}:${pad(e.getMinutes())}` };
  }
  return { start: `${f.date}T${st.checkIn}`, end: `${addDays(f.date, +f.nights || 1)}T${st.checkOut}` };
}
export function autoTotal(f, room, st) {
  if (!room) return 0;
  if (f.kind === "hour") return (+f.hours || 0) * (room.priceHour || 0);
  const n = +f.nights || 0;
  return n * (room.priceNight || 0) + (f.breakfast ? n * (+f.persons || 1) * (st.breakfastPrice || 0) : 0);
}
export function findConflict(bookings, cand) {
  return bookings.find((o) => o.id !== cand.id && o.roomId === cand.roomId && o.status !== "cancelled" && cand.start < o.end && cand.end > o.start);
}
/** Nombre de nuits occupées dans un mois "YYYY-MM" */
export function nightsInMonth(bookings, month) {
  let c = 0;
  bookings.forEach((b) => {
    if (b.status === "cancelled" || b.kind !== "night") return;
    for (let i = 0; i < (b.nights || 0); i++) if (addDays(b.date, i).startsWith(month)) c++;
  });
  return c;
}

/* ───────────── Planning ───────────── */
const CW = 84, LW = 150, RH = 64;

export function PlanningView({ rooms, settings, bookings, isAdmin, onConfig, onNew, onEdit, onDay, onAdvance, onPay, onDelete, canDelete, onClean, toast }) {
  const N = 14;
  const [start, setStart] = useState(() => addDays(todayStr(), -1));
  const [q, setQ] = useState("");
  const [showUnpaid, setShowUnpaid] = useState(true);
  const days = Array.from({ length: N }, (_, i) => addDays(start, i));
  const active = rooms.filter((r) => r.active !== false);
  const today = todayStr();
  const now = nowLocal();
  const winEnd = addDays(start, N);
  const live = bookings.filter((b) => b.status !== "cancelled");

  const inHouse = live.filter((b) => b.kind === "night" ? b.start <= now && now < b.end : b.start <= now && now < b.end);
  const toClean = cleaningPending(bookings, rooms, today, now);
  const unpaid = bookings.filter((b) => b.status !== "cancelled" && (b.total || 0) - (b.paid || 0) > 0).sort((a, b) => a.start.localeCompare(b.start));
  const unpaidTotal = unpaid.reduce((s, b) => s + (b.total - (b.paid || 0)), 0);
  const overdueN = unpaid.filter((b) => b.end.slice(0, 10) < today).length;
  const arrivals = live.filter((b) => b.start.slice(0, 10) === today);
  const departures = live.filter((b) => b.kind === "night" && b.end.slice(0, 10) === today);
  const listRows = bookings
    .filter((b) => b.start.slice(0, 10) < winEnd && b.end.slice(0, 10) >= start)
    .sort((a, b) => a.start.localeCompare(b.start));

  return (
    <div className="fade-up">
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 24, flexWrap: "wrap", gap: 12 }}>
        <div>
          <h1 style={{ fontSize: 26, fontWeight: 800, letterSpacing: "-.5px", marginBottom: 4 }}>Chambres</h1>
          <p style={{ color: "var(--hb-tx4)", fontSize: 14 }}>{active.length} chambre(s) · arrivée {settings.checkIn} · départ {settings.checkOut}</p>
        </div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          {isAdmin && <button className="btn" style={{ background: "var(--hb-line)", color: "var(--hb-tx2)", border: "1px solid var(--hb-line2)", padding: "10px 16px", fontSize: 13 }} onClick={onConfig}>⚙️ Chambres & tarifs</button>}
          {active.length > 0 && <button className="btn" style={{ background: "var(--hb-line)", color: "var(--hb-tx2)", border: "1px solid var(--hb-line2)", padding: "10px 16px", fontSize: 13 }}
            onClick={() => { if (!printPlanning(rooms, bookings, settings, addDays(start, 1))) toast && toast("Autorise les pop-ups pour imprimer", "err"); }}>🖨 Imprimer la semaine</button>}
          {active.length > 0 && <button className="btn" style={{ background: "linear-gradient(135deg,#4f46e5,#7c3aed)", color: "#fff", padding: "11px 22px", fontSize: 14, boxShadow: "0 4px 20px rgba(99,102,241,.3)" }} onClick={() => onNew({})}>+ Réservation</button>}
        </div>
      </div>

      {active.length === 0 ? (
        <div className="card" style={{ padding: 48, textAlign: "center" }}>
          <div style={{ fontSize: 46, marginBottom: 10 }}>🛏️</div>
          <p style={{ color: "var(--hb-tx4)", marginBottom: 16 }}>{isAdmin ? "Aucune chambre pour l'instant. Ajoute tes chambres et leurs tarifs." : "Aucune chambre configurée : demande à l'administrateur."}</p>
          {isAdmin && <button className="btn" style={{ background: "linear-gradient(135deg,#4f46e5,#7c3aed)", color: "#fff", padding: "11px 22px", fontSize: 14 }} onClick={onConfig}>Configurer les chambres</button>}
        </div>
      ) : (<>
        <div className="three-col" style={{ display: "grid", gridTemplateColumns: "repeat(3,1fr)", gap: 14, marginBottom: 20 }}>
          {[["Occupées maintenant", `${new Set(inHouse.map((b) => b.roomId)).size} / ${active.length}`, "#4ade80"], ["Arrivées aujourd'hui", arrivals.length, "#818cf8"], ["Départs aujourd'hui", departures.length, "#fb923c"]].map(([l, v, c]) => (
            <div key={l} className="stat" style={{ padding: 16, "--c": c }}>
              <div style={{ fontSize: 10, color: "var(--hb-tx5)", fontWeight: 700, letterSpacing: 1, marginBottom: 8 }}>{l.toUpperCase()}</div>
              <div style={{ fontSize: 22, fontWeight: 800, color: c }}>{v}</div>
            </div>
          ))}
        </div>

        {/* Restes à payer */}
        {unpaid.length > 0 && (
          <div className="card" style={{ padding: "12px 16px", marginBottom: 16, border: "1px solid rgba(251,146,60,.35)" }}>
            <div onClick={() => setShowUnpaid((v) => !v)} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", cursor: "pointer", gap: 10, flexWrap: "wrap" }}>
              <b style={{ color: "#fb923c", fontSize: 13 }}>💸 Restes à payer ({unpaid.length}) · {money(unpaidTotal)}{overdueN > 0 && <span style={{ color: "#ef4444" }}> · {overdueN} séjour{overdueN > 1 ? "s" : ""} terminé{overdueN > 1 ? "s" : ""} non soldé{overdueN > 1 ? "s" : ""}</span>}</b>
              <span style={{ fontSize: 11, color: "var(--hb-tx4)" }}>{showUnpaid ? "▲ masquer" : "▼ afficher"}</span>
            </div>
            {showUnpaid && (
              <div style={{ marginTop: 8, maxHeight: 300, overflowY: "auto" }}>
                {unpaid.map((b) => {
                  const rest = Math.max(0, (b.total || 0) - (b.paid || 0)), over = b.end.slice(0, 10) < today;
                  return (
                    <div key={b.id} onClick={() => onEdit(b)} style={{ display: "flex", alignItems: "center", gap: 10, padding: "8px 2px", borderTop: "1px solid var(--hb-line)", cursor: "pointer", flexWrap: "wrap" }}>
                      <span style={{ width: 128, fontSize: 12, color: "var(--hb-tx4)", fontWeight: 700 }}>{fmtDay(b.start)} → {fmtDay(b.end)}</span>
                      <b style={{ width: 54, fontSize: 13 }}>{rooms.find((r) => r.id === b.roomId)?.name || b.roomName}</b>
                      <span style={{ flex: 1, minWidth: 110, fontSize: 13 }}>{b.guest}{b.phone ? <span style={{ color: "var(--hb-tx4)" }}> · {b.phone}</span> : null}</span>
                      {over && <span className="pill" style={{ background: "rgba(239,68,68,.15)", color: "#ef4444" }}>terminé</span>}
                      <b style={{ color: "#fb923c", minWidth: 110, textAlign: "right", fontSize: 13 }}>{money(rest)}</b>
                      <button className="btn" onClick={(e) => { e.stopPropagation(); onPay(b); }} style={{ background: "rgba(74,222,128,.1)", color: "#4ade80", border: "1px solid rgba(74,222,128,.35)", padding: "5px 10px", fontSize: 12 }}>💰 Encaisser</button>
                    </div>);
                })}
              </div>)}
          </div>)}

        {/* Ménage */}
        {toClean.length > 0 && (
          <div className="card" style={{ padding: "12px 16px", marginBottom: 16, display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", border: "1px solid rgba(245,158,11,.4)" }}>
            <b style={{ color: "#f59e0b", fontSize: 13 }}>🧹 À nettoyer</b>
            {toClean.map(({ room, ids }) => (
              <button key={room.id} className="btn" title="Marquer cette chambre comme propre" onClick={() => onClean(ids, room.name)}
                style={{ background: "rgba(245,158,11,.12)", color: "#f59e0b", border: "1px solid rgba(245,158,11,.4)", padding: "6px 12px", fontSize: 13 }}>{room.name} ✓ propre</button>))}
          </div>)}

        {/* Aujourd'hui : arrivées / départs / en séjour */}
        {(arrivals.length > 0 || departures.length > 0) && (
          <div className="card" style={{ padding: 16, marginBottom: 16 }}>
            {[["🛎 Arrivées du jour", arrivals, "#818cf8", "start"], ["🧳 Départs du jour", departures, "#fb923c", "end"]].map(([title, list, col, k]) => list.length > 0 && (
              <div key={title} style={{ marginBottom: 10 }}>
                <div style={{ fontSize: 11, fontWeight: 800, letterSpacing: 1, color: col, marginBottom: 6 }}>{title.toUpperCase()}</div>
                {list.sort((a, b) => a[k].localeCompare(b[k])).map((b) => {
                  const rest = Math.max(0, (b.total || 0) - (b.paid || 0)), st = STATUS[b.status] || STATUS.reserved;
                  return (
                    <div key={b.id} onClick={() => onEdit(b)} style={{ display: "flex", alignItems: "center", gap: 10, padding: "8px 4px", borderTop: "1px solid color-mix(in srgb, var(--hb-line) 25%, transparent)", cursor: "pointer", flexWrap: "wrap" }}>
                      <b style={{ width: 48, fontSize: 13, color: col }}>{hhmm(b[k])}</b>
                      <b style={{ width: 64, fontSize: 13 }}>{rooms.find((r) => r.id === b.roomId)?.name || b.roomName}</b>
                      <span style={{ flex: 1, minWidth: 110, fontSize: 13 }}>{b.guest}{b.phone ? <span style={{ color: "var(--hb-tx4)" }}> · {b.phone}</span> : null}</span>
                      <span className="pill" style={{ background: `${st.color}20`, color: st.color }}>{st.label}</span>
                      <span style={{ fontSize: 12, color: rest > 0 ? "#fb923c" : "#4ade80", minWidth: 90, textAlign: "right" }}>{rest > 0 ? `reste ${money(rest)}` : "payé ✓"}</span>
                      {rest > 0 && b.status !== "cancelled" && <button className="btn" onClick={(e) => { e.stopPropagation(); onPay(b); }} style={{ background: "rgba(74,222,128,.1)", color: "#4ade80", border: "1px solid rgba(74,222,128,.35)", padding: "5px 10px", fontSize: 12 }}>💰</button>}
                    </div>);
                })}
              </div>))}
          </div>)}

        {/* Recherche client */}
        <div style={{ marginBottom: 14 }}>
          <input className="input" placeholder="🔍 Chercher un client (nom, téléphone, chambre)…" value={q} onChange={(e) => setQ(e.target.value)} style={{ maxWidth: 420 }} />
          {q.trim().length >= 2 && (() => {
            const t = q.trim().toLowerCase(), digits = t.replace(/\D/g, "");
            const res = bookings.filter((b) => (b.guest || "").toLowerCase().includes(t) || (b.roomName || "").toLowerCase().includes(t)
              || (digits.length >= 3 && (b.phone || "").replace(/\D/g, "").includes(digits))).sort((a, b) => b.start.localeCompare(a.start)).slice(0, 15);
            return (
              <div className="card" style={{ marginTop: 8, overflow: "hidden" }}>
                {res.length === 0 ? <div style={{ padding: 16, color: "var(--hb-tx4)", fontSize: 13 }}>Aucun résultat</div> : res.map((b, i) => {
                  const st = STATUS[b.status] || STATUS.reserved, rest = Math.max(0, (b.total || 0) - (b.paid || 0));
                  return (
                    <div key={b.id} onClick={() => onEdit(b)} style={{ display: "flex", gap: 10, alignItems: "center", padding: "10px 14px", borderTop: i ? "1px solid color-mix(in srgb, var(--hb-line) 25%, transparent)" : "none", cursor: "pointer", flexWrap: "wrap" }}>
                      <span style={{ width: 62, fontSize: 12, color: "#64748b", fontWeight: 700 }}>{fmtDay(b.start)}</span>
                      <b style={{ width: 60, fontSize: 13 }}>{rooms.find((r) => r.id === b.roomId)?.name || b.roomName}</b>
                      <span style={{ flex: 1, minWidth: 120, fontSize: 13 }}>{b.guest}{b.phone ? <span style={{ color: "var(--hb-tx4)" }}> · {b.phone}</span> : null}</span>
                      <span className="pill" style={{ background: `${st.color}20`, color: st.color }}>{st.label}</span>
                      <span style={{ fontSize: 12, color: rest > 0 ? "#fb923c" : "#4ade80" }}>{rest > 0 ? `reste ${money(rest)}` : "payé ✓"}</span>
                      <button className="btn" onClick={(e) => { e.stopPropagation(); setStart(addDays(b.start.slice(0, 10), -1)); setQ(""); }} style={{ background: "var(--hb-line)", color: "#818cf8", border: "1px solid var(--hb-line2)", padding: "4px 10px", fontSize: 11 }}>📅 Voir</button>
                    </div>);
                })}
              </div>);
          })()}
        </div>

        {/* Navigation dates */}
        <div style={{ display: "flex", gap: 8, alignItems: "center", marginBottom: 14, flexWrap: "wrap" }}>
          <button className="btn" style={{ background: "var(--hb-line)", color: "var(--hb-tx2)", border: "1px solid var(--hb-line2)", width: 34, height: 34, fontSize: 16, padding: 0 }} onClick={() => setStart(addDays(start, -7))}>‹</button>
          <input type="date" className="input" value={start} onChange={(e) => e.target.value && setStart(e.target.value)} style={{ width: 160 }} />
          <button className="btn" style={{ background: "var(--hb-line)", color: "var(--hb-tx2)", border: "1px solid var(--hb-line2)", width: 34, height: 34, fontSize: 16, padding: 0 }} onClick={() => setStart(addDays(start, 7))}>›</button>
          <button className="btn" style={{ background: "var(--hb-line)", color: "#818cf8", border: "1px solid var(--hb-line2)", padding: "8px 14px", fontSize: 12 }} onClick={() => setStart(addDays(todayStr(), -1))}>Aujourd'hui</button>
          <div style={{ marginLeft: "auto", display: "flex", gap: 12, fontSize: 11, color: "#64748b", flexWrap: "wrap" }}>
            {["reserved", "in", "done"].map((k) => <span key={k}><span style={{ display: "inline-block", width: 10, height: 10, borderRadius: 3, background: STATUS[k].color, marginRight: 5 }} />{STATUS[k].label}</span>)}
            <span>⏱ = passage à l'heure</span>
          </div>
        </div>

        {/* Grille */}
        <div className="card" style={{ overflowX: "auto" }}>
          <div style={{ minWidth: LW + N * CW }}>
            <div style={{ display: "flex", borderBottom: "1px solid var(--hb-line)", background: "var(--hb-bg)" }}>
              <div style={{ width: LW, flexShrink: 0, position: "sticky", left: 0, zIndex: 3, background: "var(--hb-bg)", padding: "10px 14px", fontSize: 10, fontWeight: 700, letterSpacing: 1, color: "var(--hb-tx4)" }}>CHAMBRE</div>
              {days.map((d) => {
                const dt = parseD(d), isT = d === today, we = dt.getDay() === 0 || dt.getDay() === 6;
                return (
                  <div key={d} style={{ width: CW, flexShrink: 0, textAlign: "center", padding: "7px 0", borderLeft: "1px solid color-mix(in srgb, var(--hb-line) 38%, transparent)", background: isT ? "rgba(129,140,248,.15)" : we ? "rgba(255,255,255,.02)" : "transparent" }}>
                    <div style={{ fontSize: 10, color: isT ? "#a5b4fc" : "var(--hb-tx4)", fontWeight: 700, textTransform: "uppercase" }}>{dt.toLocaleDateString("fr-FR", { weekday: "short" })}</div>
                    <div style={{ fontSize: 15, fontWeight: 800, color: isT ? "#fff" : "var(--hb-tx2)" }}>{dt.getDate()}</div>
                    <div style={{ fontSize: 9, color: "var(--hb-tx5)" }}>{dt.toLocaleDateString("fr-FR", { month: "short" })}</div>
                  </div>
                );
              })}
            </div>

            {active.map((r) => {
              const rb = live.filter((b) => b.roomId === r.id);
              return (
                <div key={r.id} style={{ display: "flex", borderBottom: "1px solid var(--hb-line2)" }}>
                  <div style={{ width: LW, flexShrink: 0, position: "sticky", left: 0, zIndex: 3, background: "var(--hb-card)", padding: "8px 14px", display: "flex", flexDirection: "column", justifyContent: "center", height: RH }}>
                    <div style={{ fontWeight: 800, fontSize: 14 }}>{r.name}</div>
                    <div style={{ fontSize: 10, color: "var(--hb-tx4)" }}>{r.type || "Chambre"} · {money(r.priceNight).replace(",00", "")}</div>
                    {toClean.some((x) => x.room.id === r.id) && <div style={{ fontSize: 10, color: "#f59e0b", fontWeight: 800 }}>🧹 à nettoyer</div>}
                    {canHour(r) && <div title="Passage à l'heure possible" style={{ fontSize: 10, color: "#fb923c", fontWeight: 700 }}>⏱ à l'heure · {money(r.priceHour).replace(",00", "")}/h</div>}
                  </div>
                  <div style={{ position: "relative", width: N * CW, height: RH, flexShrink: 0, display: "flex" }}>
                    {days.map((d) => {
                      const hrs = rb.filter((b) => b.kind === "hour" && b.start.slice(0, 10) === d);
                      return (
                        <div key={d} className="pl-cell" onClick={() => onNew({ roomId: r.id, date: d })}
                          style={{ width: CW, height: RH, flexShrink: 0, borderLeft: "1px solid var(--hb-line2)", background: d === today ? "rgba(129,140,248,.08)" : ([0, 6].includes(parseD(d).getDay()) ? "rgba(255,255,255,.015)" : "transparent"), cursor: "pointer", position: "relative" }}>
                          {hrs.length > 0 && (
                            <div onClick={(e) => { e.stopPropagation(); onDay(r.id, d); }} title={hrs.map((b) => `${hhmm(b.start)}–${hhmm(b.end)} ${b.guest}`).join("\n")}
                              style={{ position: "absolute", left: 3, right: 3, bottom: 3, height: 17, borderRadius: 6, background: "rgba(251,146,60,.2)", border: "1px solid rgba(251,146,60,.5)", color: "#fb923c", fontSize: 10, fontWeight: 800, display: "flex", alignItems: "center", justifyContent: "center", zIndex: 2 }}>
                              ⏱ {hrs.length > 1 ? `×${hrs.length}` : `${hhmm(hrs[0].start).replace(":00", "h")}`}
                            </div>
                          )}
                        </div>
                      );
                    })}
                    {rb.filter((b) => b.kind === "night").map((b) => {
                      const a = diffDays(b.start.slice(0, 10), start), z = diffDays(b.end.slice(0, 10), start);
                      if (a >= N || z <= 0) return null;
                      const left = Math.max(a, 0) * CW, right = Math.min(z, N) * CW;
                      const col = STATUS[b.status]?.color || "#818cf8";
                      const rest = (b.total || 0) - (b.paid || 0);
                      return (
                        <div key={b.id} style={{ position: "absolute", left: left + 2, width: right - left - 4, top: 6, height: RH - 12, zIndex: 2 }}>
                          <div className="bk-bar" onClick={() => onEdit(b)} title={`${b.guest} · ${b.nights} nuit(s) · ${rest > 0 ? "reste " + money(rest) : "payé"}`}
                            style={{ position: "absolute", inset: 0, borderRadius: 12, background: `linear-gradient(135deg,${col}55,${col}30)`, border: `1.5px solid ${col}`, color: "#fff", cursor: "pointer", padding: "0 8px 0 14px", display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, overflow: "hidden", whiteSpace: "nowrap", boxShadow: `0 4px 14px -6px ${col}` }}>
                            <div style={{ minWidth: 0, flex: 1 }}>
                              <div style={{ fontSize: 13, fontWeight: 800, overflow: "hidden", textOverflow: "ellipsis" }}>{b.guest}</div>
                              <div style={{ fontSize: 10, opacity: .85, overflow: "hidden", textOverflow: "ellipsis" }}>
                                {b.nights} nuit{b.nights > 1 ? "s" : ""}{b.breakfast ? " · 🍳" : ""}{rest <= 0 && b.total > 0 ? " · ✓ payé" : rest > 0 ? " · reste à payer" : ""}
                              </div>
                            </div>
                            <div style={{ display: "flex", flexDirection: "column", gap: 3, flexShrink: 0 }}>
                              <button onClick={(e) => { e.stopPropagation(); onAdvance(b); }} title={NEXT[b.status] ? `${STATUS[b.status].label} → passer à « ${STATUS[NEXT[b.status]].label} »` : STATUS[b.status].label}
                                style={{ width: 22, height: 18, borderRadius: 6, border: `1.5px solid ${col}`, background: "rgba(0,0,0,.3)", color: "#fff", fontSize: 10, cursor: NEXT[b.status] ? "pointer" : "default", display: "flex", alignItems: "center", justifyContent: "center", padding: 0 }}>{ICON[b.status]}</button>
                              {rest > 0 && right - left >= 150 && <button onClick={(e) => { e.stopPropagation(); onPay(b); }} title={`Encaisser le reste (${money(rest)})`}
                                style={{ width: 22, height: 18, borderRadius: 6, border: "1.5px solid #4ade80", background: "rgba(74,222,128,.2)", color: "#fff", fontSize: 10, cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center", padding: 0 }}>💰</button>}
                            </div>
                          </div>
                          {canDelete && <button onClick={(e) => { e.stopPropagation(); onDelete(b.id); }} title="Supprimer la réservation"
                            style={{ position: "absolute", top: -7, left: -7, width: 16, height: 16, borderRadius: "50%", border: "1.5px solid var(--hb-bg)", background: "rgba(239,68,68,.9)", color: "#fff", fontSize: 9, fontWeight: 800, lineHeight: 1, cursor: "pointer", padding: 0, zIndex: 3 }}>✕</button>}
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
        <p style={{ fontSize: 12, color: "var(--hb-tx4)", margin: "10px 2px 24px" }}>Touche une case libre pour créer une réservation, ou un bloc pour la modifier. Fais défiler la grille sur le côté pour voir les autres jours.</p>

        {/* Liste */}
        <h2 style={{ fontWeight: 700, fontSize: 15, marginBottom: 12 }}>Réservations de la période ({listRows.length})</h2>
        {listRows.length === 0 ? <div className="card" style={{ padding: 36, textAlign: "center", color: "var(--hb-tx5)" }}>Aucune réservation sur ces dates</div> : (
          <div className="card" style={{ overflow: "hidden" }}>
            {listRows.map((b, i) => {
              const st = STATUS[b.status] || STATUS.reserved, rest = (b.total || 0) - (b.paid || 0);
              return (
                <div key={b.id} onClick={() => onEdit(b)} style={{ display: "flex", gap: 12, alignItems: "center", padding: "12px 16px", borderTop: i ? "1px solid color-mix(in srgb, var(--hb-line) 25%, transparent)" : "none", flexWrap: "wrap", cursor: "pointer", opacity: b.status === "cancelled" ? .5 : 1 }}>
                  <div style={{ width: 70, fontWeight: 800, fontSize: 14 }}>{rooms.find((r) => r.id === b.roomId)?.name || b.roomName}</div>
                  <div style={{ flex: 1, minWidth: 150 }}>
                    <div style={{ fontWeight: 700, fontSize: 13 }}>{b.guest}{b.breakfast ? " 🍳" : ""}</div>
                    <div style={{ fontSize: 12, color: "var(--hb-tx4)" }}>
                      {b.kind === "hour" ? `${fmtDay(b.start)} · ${hhmm(b.start)}–${hhmm(b.end)} (${b.hours}h)` : `${fmtDay(b.start)} → ${fmtDay(b.end)} · ${b.nights} nuit(s)`} · {b.persons} pers.
                    </div>
                  </div>
                  <span className="pill" style={{ background: `${st.color}20`, color: st.color }}>{st.label}</span>
                  {NEXT[b.status] && <button className="btn" onClick={(e) => { e.stopPropagation(); onAdvance(b); }} style={{ background: "var(--hb-line)", color: STATUS[NEXT[b.status]].color, border: `1px solid ${STATUS[NEXT[b.status]].color}60`, padding: "6px 12px", fontSize: 12 }}>→ {STATUS[NEXT[b.status]].label}</button>}
                  {rest > 0 && b.status !== "cancelled" && <button className="btn" onClick={(e) => { e.stopPropagation(); onPay(b); }} style={{ background: "rgba(74,222,128,.1)", color: "#4ade80", border: "1px solid rgba(74,222,128,.35)", padding: "6px 12px", fontSize: 12 }}>💰 Encaisser</button>}
                  {canDelete && <button className="icon-btn" title="Supprimer" style={{ color: "#ef4444" }} onClick={(e) => { e.stopPropagation(); onDelete(b.id); }}>✕</button>}
                  <div style={{ textAlign: "right", minWidth: 120 }}>
                    <div style={{ fontWeight: 800, color: "#4ade80" }}>{money(b.total)}</div>
                    <div style={{ fontSize: 11, color: rest > 0 ? "#fb923c" : "var(--hb-tx4)" }}>{rest > 0 ? `reste ${money(rest)}` : "payé ✓"}</div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </>)}
    </div>
  );
}

/* ───────────── Liste d'un jour pour une chambre ───────────── */
export function DayModal({ day, rooms, bookings, onEdit, onNew, onClose, onAdvance }) {
  const room = rooms.find((r) => r.id === day.roomId);
  const rows = bookings.filter((b) => b.roomId === day.roomId && b.status !== "cancelled" && b.start.slice(0, 10) <= day.date && b.end.slice(0, 10) >= day.date)
    .sort((a, b) => a.start.localeCompare(b.start));
  return (
    <div className="modal-bg" onClick={onClose}>
      <div className="card m-in modal-card" style={{ padding: 28, width: 440, maxWidth: "100%" }} onClick={(e) => e.stopPropagation()}>
        <h2 style={{ fontWeight: 800, fontSize: 18, marginBottom: 4 }}>{room?.name || "Chambre"} — {parseD(day.date).toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" })}</h2>
        <div style={{ display: "grid", gap: 8, margin: "16px 0" }}>
          {rows.length === 0 && <div style={{ color: "var(--hb-tx4)", fontSize: 13 }}>Rien de prévu ce jour.</div>}
          {rows.map((b) => (
            <div key={b.id} onClick={() => onEdit(b)} style={{ background: "var(--hb-input)", border: "1px solid var(--hb-line)", borderRadius: 12, padding: "11px 14px", cursor: "pointer", display: "flex", justifyContent: "space-between", gap: 10 }}>
              <div><div style={{ fontWeight: 700, fontSize: 14 }}>{b.guest}</div>
                <div style={{ fontSize: 12, color: "var(--hb-tx4)" }}>{b.kind === "hour" ? `⏱ ${hhmm(b.start)}–${hhmm(b.end)}` : `🌙 ${fmtDay(b.start)} → ${fmtDay(b.end)}`}</div></div>
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <div style={{ fontWeight: 800, color: "#4ade80" }}>{money(b.total)}</div>
                <button onClick={(e) => { e.stopPropagation(); onAdvance(b); }} title={NEXT[b.status] ? `Passer à « ${STATUS[NEXT[b.status]].label} »` : STATUS[b.status].label}
                  style={{ width: 32, height: 32, borderRadius: 9, border: `1.5px solid ${STATUS[b.status].color}`, background: "rgba(0,0,0,.25)", color: "#fff", fontSize: 15, cursor: NEXT[b.status] ? "pointer" : "default", padding: 0 }}>{ICON[b.status]}</button>
              </div>
            </div>
          ))}
        </div>
        <div style={{ display: "flex", gap: 10 }}>
          <button className="btn" style={{ flex: 1, background: "var(--hb-line)", color: "#64748b", padding: 12, border: "1px solid var(--hb-line2)" }} onClick={onClose}>Fermer</button>
          <button className="btn" style={{ flex: 2, background: "linear-gradient(135deg,#4f46e5,#7c3aed)", color: "#fff", padding: 12 }} onClick={() => onNew({ roomId: day.roomId, date: day.date })}>+ Nouvelle réservation</button>
        </div>
      </div>
    </div>
  );
}

/* ───────────── Fenêtre de réservation ───────────── */
export function BookingModal({ draft, rooms, settings, canDelete, onSave, onDelete, onClose, toast }) {
  const active = rooms.filter((r) => r.active !== false || r.id === draft.roomId);
  const [f, setF] = useState(() => ({
    id: draft.id || null,
    roomId: draft.roomId || active[0]?.id,
    kind: draft.kind || "night",
    date: draft.date || todayStr(),
    time: draft.time || "15:00",
    nights: draft.nights || 1,
    hours: draft.hours || 1,
    persons: draft.persons || 1,
    breakfast: !!draft.breakfast,
    guest: draft.guest || "",
    phone: draft.phone || "",
    totalManual: draft.manualTotal != null ? String(draft.manualTotal) : "",
    status: draft.status || "reserved",
    note: draft.note || "",
  }));
  const [busy, setBusy] = useState(false);
  const [pays, setPays] = useState(() => paymentsOf(draft));
  const [np, setNp] = useState({ amount: "", mode: draft.payMode || "Espèces", date: defaultPayDate(draft.start, draft.end) });
  const [npTouched, setNpTouched] = useState(false);
  const set = (k, v) => setF((x) => ({ ...x, [k]: v }));
  const room = rooms.find((r) => r.id === f.roomId);
  const auto = autoTotal(f, room, settings);
  const total = f.totalManual !== "" && !isNaN(+f.totalManual) ? +f.totalManual : auto;
  const pendingPay = +np.amount > 0 ? [{ id: Date.now(), date: np.date || todayStr(), amount: +np.amount, mode: np.mode }] : [];
  const allPays = [...pays, ...pendingPay];
  const paid = sumPayments(allPays);
  const t = f.date ? buildTimes(f, settings) : null;
  useEffect(() => {
    if (!npTouched && t) setNp((x) => ({ ...x, date: defaultPayDate(t.start, t.end) }));
    // eslint-disable-next-line
  }, [t && t.start, t && t.end, npTouched]);
  const L = (txt) => <label className="lbl">{txt}</label>;

  const save = async () => {
    if (!room) return toast("Choisis une chambre", "err");
    if (f.kind === "hour" && !canHour(room)) return toast("Cette chambre n'est pas proposée à l'heure", "err");
    if (!f.guest.trim()) return toast("Nom du client requis", "err");
    if (!f.date) return toast("Date requise", "err");
    if (f.kind === "night" && (+f.nights < 1)) return toast("Au moins 1 nuit", "err");
    if (f.kind === "hour" && (+f.hours < 1 || !f.time)) return toast("Heure et durée requises", "err");
    setBusy(true);
    const { start, end } = buildTimes(f, settings);
    const b = {
      id: f.id || Date.now(), roomId: room.id, roomName: room.name, kind: f.kind, date: f.date, time: f.kind === "hour" ? f.time : null,
      nights: f.kind === "night" ? +f.nights : 0, hours: f.kind === "hour" ? +f.hours : 0, start, end,
      persons: +f.persons || 1, breakfast: f.kind === "night" && f.breakfast, guest: f.guest.trim(), phone: f.phone.trim(),
      total, paid, payments: allPays, payMode: allPays.length ? allPays[allPays.length - 1].mode : np.mode, status: f.status, note: f.note.trim(),
      createdAt: draft.createdAt, by: draft.by,
    };
    const err = await onSave(b);
    setBusy(false);
    if (err) toast(err, "err"); else onClose();
  };

  return (
    <div className="modal-bg" onClick={onClose}>
      <div className="card m-in modal-card" style={{ padding: 30, width: 520, maxWidth: "100%", maxHeight: "92vh", overflowY: "auto" }} onClick={(e) => e.stopPropagation()}>
        <h2 style={{ fontWeight: 800, fontSize: 20, marginBottom: 18 }}>{f.id ? "Modifier la réservation" : "Nouvelle réservation"}</h2>
        <div style={{ display: "grid", gap: 14 }}>
          <div style={{ display: "grid", gridTemplateColumns: "minmax(0,1fr) minmax(0,1fr)", gap: 12 }}>
            <div>{L("CHAMBRE")}<select className="input" value={f.roomId} onChange={(e) => { const id = +e.target.value || e.target.value; const r2 = rooms.find((x) => x.id === id); setF((x) => ({ ...x, roomId: id, kind: x.kind === "hour" && !canHour(r2) ? "night" : x.kind })); }}>
              {active.map((r) => <option key={r.id} value={r.id}>{r.name}{r.type ? ` — ${r.type}` : ""}{canHour(r) ? "  ⏱" : ""}</option>)}</select></div>
            <div>{L("TYPE")}<div style={{ display: "flex", background: "var(--hb-card)", border: "1px solid var(--hb-line)", borderRadius: 10, padding: 3 }}>
              {[["night", "🌙 Nuitée"], ["hour", "⏱ À l'heure"]].map(([k, lb]) => {
                const off = k === "hour" && !canHour(room);
                return <button key={k} type="button" className="btn" disabled={off} onClick={() => set("kind", k)} title={off ? "Passage à l'heure non proposé pour cette chambre" : ""}
                  style={{ flex: 1, padding: "8px 6px", fontSize: 13, borderRadius: 8, background: f.kind === k ? "linear-gradient(135deg,#4f46e5,#7c3aed)" : "transparent", color: f.kind === k ? "#fff" : "#64748b", opacity: off ? .35 : 1, cursor: off ? "not-allowed" : "pointer" }}>{lb}</button>;
              })}
            </div>
            {!canHour(room) && <div style={{ fontSize: 11, color: "var(--hb-tx4)", marginTop: 5 }}>⏱ À l'heure : non proposé pour cette chambre</div>}</div>
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "minmax(0,1fr) minmax(0,1fr)", gap: 12 }}>
            <div>{L(f.kind === "night" ? "ARRIVÉE (DATE)" : "DATE")}<input className="input" type="date" value={f.date} onChange={(e) => set("date", e.target.value)} /></div>
            {f.kind === "night"
              ? <div>{L("NOMBRE DE NUITS")}<input className="input" type="number" min="1" value={f.nights} onChange={(e) => set("nights", e.target.value)} /></div>
              : <div>{L("HEURE DE DÉBUT")}<input className="input" type="time" value={f.time} onChange={(e) => set("time", e.target.value)} /></div>}
            {f.kind === "hour" && <div>{L("DURÉE (HEURES)")}<input className="input" type="number" min="1" value={f.hours} onChange={(e) => set("hours", e.target.value)} /></div>}
            <div>{L("PERSONNES")}<input className="input" type="number" min="1" value={f.persons} onChange={(e) => set("persons", e.target.value)} /></div>
          </div>

          {t && <div style={{ fontSize: 12, color: "#818cf8", background: "rgba(129,140,248,.08)", border: "1px solid rgba(129,140,248,.2)", borderRadius: 10, padding: "8px 12px" }}>
            Du {fmtDay(t.start)} {hhmm(t.start)} au {fmtDay(t.end)} {hhmm(t.end)}
          </div>}

          {f.kind === "night" && (
            <label style={{ display: "flex", alignItems: "center", gap: 10, fontSize: 14, cursor: "pointer", background: "var(--hb-input)", border: "1px solid var(--hb-line2)", borderRadius: 10, padding: "11px 14px" }}>
              <input type="checkbox" checked={f.breakfast} onChange={(e) => set("breakfast", e.target.checked)} style={{ width: 18, height: 18 }} />
              🍳 Petit-déjeuner <span style={{ color: "var(--hb-tx4)", fontSize: 12 }}>({money(settings.breakfastPrice)} / pers. / jour)</span>
            </label>)}

          <div style={{ display: "grid", gridTemplateColumns: "minmax(0,1fr) minmax(0,1fr)", gap: 12 }}>
            <div>{L("CLIENT")}<input className="input" value={f.guest} onChange={(e) => set("guest", e.target.value)} placeholder="Nom" /></div>
            <div>{L("TÉLÉPHONE")}<input className="input" type="tel" value={f.phone} onChange={(e) => set("phone", e.target.value)} placeholder="Optionnel" /></div>
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "minmax(0,1fr) minmax(0,1fr)", gap: 12 }}>
            <div>{L("PRIX TOTAL (FCFA)")}<input className="input no-arrows" type="number" min="0" value={f.totalManual} onChange={(e) => set("totalManual", e.target.value)} placeholder={`${auto} (auto)`} style={{ color: f.totalManual !== "" ? "#f59e0b" : "var(--hb-tx)" }} /></div>
            <div>{L("STATUT")}<select className="input" value={f.status} onChange={(e) => set("status", e.target.value)}>{Object.entries(STATUS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</select></div>
          </div>
          <div style={{ background: "var(--hb-input)", border: "1px solid var(--hb-line2)", borderRadius: 12, padding: 12 }}>
            {L("PAIEMENTS REÇUS")}
            {pays.length === 0 && <div style={{ fontSize: 12, color: "var(--hb-tx4)", padding: "2px 0 8px" }}>Aucun paiement pour l'instant</div>}
            {pays.map((p, i) => (
              <div key={p.id} style={{ display: "flex", gap: 8, alignItems: "center", padding: "6px 0", borderBottom: "1px solid color-mix(in srgb, var(--hb-line) 25%, transparent)", fontSize: 13 }}>
                <input type="date" className="input" title="Modifier la date de ce paiement" value={String(p.date).slice(0, 10)} onChange={(e) => e.target.value && setPays((l) => l.map((x, j) => (j === i ? { ...x, date: e.target.value, legacy: undefined } : x)))} style={{ width: 138, padding: "4px 8px", fontSize: 12, flexShrink: 0 }} />
                <b style={{ color: "#4ade80", flex: 1 }}>{money(p.amount)}</b>
                <span style={{ color: "var(--hb-tx2)", fontSize: 12 }}>{p.mode}</span>
                <button type="button" className="icon-btn" title="Retirer ce paiement" style={{ color: "#ef4444" }} onClick={() => setPays((l) => l.filter((_, j) => j !== i))}>✕</button>
              </div>))}
            <div style={{ display: "grid", gridTemplateColumns: "minmax(0,1fr) minmax(0,1fr)", gap: 8, marginTop: 10 }}>
              <input className="input no-arrows" type="number" min="0" placeholder="Montant reçu (FCFA)" value={np.amount} onChange={(e) => setNp((x) => ({ ...x, amount: e.target.value }))} />
              <select className="input" value={np.mode} onChange={(e) => setNp((x) => ({ ...x, mode: e.target.value }))}>{PAY_MODES.map((m) => <option key={m}>{m}</option>)}</select>
              <input className="input" type="date" title="Date à laquelle l'argent a été reçu" value={np.date} onChange={(e) => { setNpTouched(true); setNp((x) => ({ ...x, date: e.target.value })); }} />
              {total - sumPayments(pays) > 0 && <button type="button" className="btn" style={{ background: "rgba(74,222,128,.1)", color: "#4ade80", border: "1px solid rgba(74,222,128,.3)", fontSize: 12 }} onClick={() => setNp((x) => ({ ...x, amount: String(total - sumPayments(pays)) }))}>= le reste</button>}
            </div>
            {pays.length > 0 && <button type="button" className="btn" style={{ marginTop: 8, background: "var(--hb-line)", color: "var(--hb-tx2)", border: "1px solid var(--hb-line2)", padding: "6px 10px", fontSize: 11 }} onClick={() => setPays((l) => l.map((x) => ({ ...x, date: f.date, legacy: undefined })))}>📅 Dater tous les paiements au jour d'arrivée ({fmtDay(f.date)})</button>}
            <div style={{ fontSize: 11, color: "var(--hb-tx4)", marginTop: 6 }}>Le montant saisi est enregistré avec la date choisie quand tu valides la réservation.</div>
          </div>
          <div>{L("NOTE")}<input className="input" value={f.note} onChange={(e) => set("note", e.target.value)} placeholder="Optionnel" /></div>

          <div style={{ background: "rgba(74,222,128,.07)", border: "1px solid rgba(74,222,128,.2)", borderRadius: 12, padding: "12px 16px", display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 6 }}>
            <span style={{ color: "#64748b", fontSize: 13 }}>Total{f.totalManual !== "" ? " (prix modifié)" : ""}</span>
            <span style={{ fontWeight: 800, fontSize: 20, color: "#4ade80" }}>{money(total)}</span>
            <span style={{ width: "100%", textAlign: "right", fontSize: 12, color: total - paid > 0 ? "#fb923c" : "#4ade80" }}>{total - paid > 0 ? `Reste à payer : ${money(total - paid)}` : "Payé en totalité ✓"}</span>
          </div>
        </div>

        <div style={{ display: "flex", gap: 10, marginTop: 22, flexWrap: "wrap" }}>
          <button className="btn" style={{ flex: 1, background: "var(--hb-line)", color: "#64748b", padding: 13, border: "1px solid var(--hb-line2)" }} onClick={onClose}>Fermer</button>
          {f.id && canDelete && <button className="btn" style={{ background: "rgba(239,68,68,.08)", color: "#ef4444", border: "1px solid rgba(239,68,68,.2)", padding: "13px 16px" }} onClick={() => onDelete(f.id)}>🗑</button>}
          <button className="btn" disabled={busy} style={{ flex: 2, background: "linear-gradient(135deg,#4f46e5,#7c3aed)", color: "#fff", padding: 13, fontSize: 15, opacity: busy ? .6 : 1 }} onClick={save}>{busy ? "⏳…" : "✓ Enregistrer"}</button>
        </div>
      </div>
    </div>
  );
}

/* ───────────── Chambres & tarifs (admin) ───────────── */
export function RoomsConfigModal({ rooms, settings, bookings, onSave, onClose, toast }) {
  const [list, setList] = useState(() => rooms.map((r) => ({ ...r })));
  const [st, setSt] = useState({ ...DEFAULT_SETTINGS, ...settings });
  const upd = (i, k, v) => setList((l) => l.map((r, j) => j === i ? { ...r, [k]: v } : r));
  const add = () => setList((l) => [...l, { id: Date.now(), name: "", type: "Standard", capacity: 2, priceNight: "", priceHour: "", hourly: false, active: true }]);
  const used = (id) => bookings.some((b) => b.roomId === id);
  const del = (i) => {
    const r = list[i];
    if (used(r.id)) return toast("Cette chambre a des réservations : désactive-la plutôt.", "err");
    setList((l) => l.filter((_, j) => j !== i));
  };
  const save = () => {
    if (list.some((r) => !String(r.name).trim())) return toast("Donne un nom ou un numéro à chaque chambre", "err");
    if (new Set(list.map((r) => String(r.name).trim().toLowerCase())).size !== list.length) return toast("Deux chambres ont le même nom", "err");
    const noPrice = list.find((r) => canHour(r) && !(+r.priceHour > 0));
    if (noPrice) return toast(`Indique le prix par heure de ${noPrice.name} (ou décoche « à l'heure »)`, "err");
    onSave(list.map((r) => ({ ...r, name: String(r.name).trim(), capacity: +r.capacity || 1, priceNight: +r.priceNight || 0, hourly: canHour(r), priceHour: canHour(r) ? (+r.priceHour || 0) : 0 })),
      { checkIn: st.checkIn || "14:00", checkOut: st.checkOut || "12:00", breakfastPrice: +st.breakfastPrice || 0, hotelName: (st.hotelName || "").trim(), hotelInfo: (st.hotelInfo || "").trim() });
  };
  return (
    <div className="modal-bg" onClick={onClose}>
      <div className="card m-in modal-card" style={{ padding: 30, width: 640, maxWidth: "100%", maxHeight: "90vh", overflowY: "auto" }} onClick={(e) => e.stopPropagation()}>
        <h2 style={{ fontWeight: 800, fontSize: 20, marginBottom: 6 }}>⚙️ Chambres & tarifs</h2>
        <p style={{ color: "var(--hb-tx4)", fontSize: 13, marginBottom: 20 }}>Horaires et petit-déjeuner s'appliquent à toutes les nuitées. Les réservations déjà créées gardent leurs horaires.</p>

        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(150px,1fr))", gap: 12, marginBottom: 22 }}>
          <div><label className="lbl">HEURE D'ARRIVÉE</label><input className="input" type="time" value={st.checkIn} onChange={(e) => setSt({ ...st, checkIn: e.target.value })} /></div>
          <div><label className="lbl">HEURE DE DÉPART</label><input className="input" type="time" value={st.checkOut} onChange={(e) => setSt({ ...st, checkOut: e.target.value })} /></div>
          <div><label className="lbl">PETIT-DÉJ (FCFA / PERS. / JOUR)</label><input className="input no-arrows" type="number" min="0" value={st.breakfastPrice} onChange={(e) => setSt({ ...st, breakfastPrice: e.target.value })} /></div>
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(220px,1fr))", gap: 12, marginBottom: 22 }}>
          <div><label className="lbl">NOM DE L'HÔTEL (SUR LES REÇUS)</label><input className="input" placeholder={HOTEL_NAME} value={st.hotelName || ""} onChange={(e) => setSt({ ...st, hotelName: e.target.value })} /></div>
          <div><label className="lbl">ADRESSE / TÉL. (SUR LES REÇUS)</label><input className="input" placeholder="Ex: Lomé · +228 90 00 00 00" value={st.hotelInfo || ""} onChange={(e) => setSt({ ...st, hotelInfo: e.target.value })} /></div>
        </div>

        <div style={{ display: "grid", gap: 10, marginBottom: 14 }}>
          {list.length === 0 && <div style={{ color: "var(--hb-tx4)", fontSize: 13 }}>Aucune chambre. Ajoute la première :</div>}
          {list.map((r, i) => (
            <div key={r.id} style={{ background: "var(--hb-input)", border: "1px solid var(--hb-line)", borderRadius: 14, padding: 14, opacity: r.active === false ? .6 : 1 }}>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(110px,1fr))", gap: 10, alignItems: "end" }}>
                <div style={{ gridColumn: "1 / -1" }}><label className="lbl">NOM OU NUMÉRO DE LA CHAMBRE</label>
                  <input className="input" value={r.name} placeholder="Ex : 101, Chambre bleue, Suite 2…" onChange={(e) => upd(i, "name", e.target.value)} style={{ fontWeight: 700, fontSize: 15, borderColor: String(r.name).trim() ? "var(--hb-line2)" : "#f59e0b" }} /></div>
                <div><label className="lbl">TYPE</label><input className="input" list="room-types" value={r.type || ""} onChange={(e) => upd(i, "type", e.target.value)} /></div>
                <div><label className="lbl">PERS. MAX</label><input className="input no-arrows" type="number" min="1" value={r.capacity} onChange={(e) => upd(i, "capacity", e.target.value)} /></div>
                <div><label className="lbl">PRIX / NUIT</label><input className="input no-arrows" type="number" min="0" value={r.priceNight} onChange={(e) => upd(i, "priceNight", e.target.value)} /></div>
                {canHour(r) && <div><label className="lbl">PRIX / HEURE</label><input className="input no-arrows" type="number" min="0" value={r.priceHour} onChange={(e) => upd(i, "priceHour", e.target.value)} style={{ color: "#fb923c" }} /></div>}
              </div>
              <label style={{ display: "flex", alignItems: "center", gap: 10, fontSize: 13, cursor: "pointer", marginTop: 12, background: canHour(r) ? "rgba(251,146,60,.08)" : "transparent", border: `1px solid ${canHour(r) ? "rgba(251,146,60,.35)" : "var(--hb-line2)"}`, borderRadius: 10, padding: "9px 12px", color: canHour(r) ? "#fb923c" : "var(--hb-tx2)", fontWeight: 600 }}>
                <input type="checkbox" checked={canHour(r)} onChange={(e) => upd(i, "hourly", e.target.checked)} style={{ width: 18, height: 18 }} />
                ⏱ Passage à l'heure autorisé pour cette chambre
              </label>
              <div style={{ display: "flex", justifyContent: "space-between", marginTop: 10, alignItems: "center" }}>
                <label style={{ fontSize: 13, color: "var(--hb-tx2)", cursor: "pointer", display: "flex", gap: 8, alignItems: "center" }}>
                  <input type="checkbox" checked={r.active !== false} onChange={(e) => upd(i, "active", e.target.checked)} /> Active (visible dans le planning)
                </label>
                <button className="icon-btn" style={{ color: "#ef4444" }} onClick={() => del(i)} title="Supprimer">🗑</button>
              </div>
            </div>
          ))}
        </div>
        <datalist id="room-types"><option>Standard</option><option>Confort</option><option>Suite</option><option>Familiale</option></datalist>
        <button className="btn" style={{ width: "100%", background: "var(--hb-line)", color: "#818cf8", border: "1px dashed #3730a3", padding: 12 }} onClick={add}>+ Ajouter une chambre</button>

        <div style={{ display: "flex", gap: 10, marginTop: 22 }}>
          <button className="btn" style={{ flex: 1, background: "var(--hb-line)", color: "#64748b", padding: 13, border: "1px solid var(--hb-line2)" }} onClick={onClose}>Annuler</button>
          <button className="btn" style={{ flex: 2, background: "linear-gradient(135deg,#4f46e5,#7c3aed)", color: "#fff", padding: 13, fontSize: 15 }} onClick={save}>✓ Enregistrer</button>
        </div>
      </div>
    </div>
  );
}

/* ───────────── Ménage : chambres à nettoyer ───────────── */
/** Chambres dont un séjour est « Terminé » depuis moins de 24 h et pas encore marqué propre */
export const cleaningPending = (bookings, rooms, today, now) => {
  const occ = new Set(bookings.filter((b) => b.status !== "cancelled" && b.status !== "done" && b.start <= now && now < b.end).map((b) => b.roomId));
  const since = `${addDays(today, -1)}T00:00`;
  return rooms.filter((r) => r.active !== false && !occ.has(r.id)).map((r) => ({
    room: r, ids: bookings.filter((b) => b.roomId === r.id && b.status === "done" && !b.cleaned && b.end >= since).map((b) => b.id),
  })).filter((x) => x.ids.length);
};

/** Prolonger un séjour de n nuits : nouvelle date de départ + prix de la nuit ajoutée */
export const extendPatch = (cur, room, settings, n = 1) => {
  if (cur.kind !== "night") return {};
  const add = autoTotal({ ...cur, nights: n }, room, settings);
  return { nights: (cur.nights || 1) + n, end: `${addDays(cur.end.slice(0, 10), n)}${cur.end.slice(10)}`, total: (cur.total || 0) + add };
};

/** Planning imprimable (7 jours) pour le ménage et la réception */
export function printPlanning(rooms, bookings, settings, startDate, nDays = 7) {
  const w = window.open("", "_blank");
  if (!w) return false;
  const days = Array.from({ length: nDays }, (_, i) => addDays(startDate, i));
  const act = rooms.filter((r) => r.active !== false), live = bookings.filter((b) => b.status !== "cancelled");
  const dl = (d) => parseD(d).toLocaleDateString("fr-FR", { weekday: "short", day: "2-digit", month: "2-digit" });
  const cell = (r, d) => {
    const out = [];
    live.filter((b) => b.roomId === r.id).forEach((b) => {
      const sd = b.start.slice(0, 10), ed = b.end.slice(0, 10);
      if (b.kind === "hour") { if (sd === d) out.push(`<div class="h">⏱ ${hhmm(b.start)}–${hhmm(b.end)} ${esc(b.guest)}</div>`); return; }
      if (sd <= d && d < ed) out.push(`<div class="o">${sd === d ? "▶ arr. " + hhmm(b.start) + " " : ""}<b>${esc(b.guest)}</b>${sd === d ? ` (${b.nights}n${b.breakfast ? ", 🍳" : ""})` : ""}</div>`);
      else if (d === ed) out.push(`<div class="d">◀ dép. ${hhmm(b.end)} ${esc(b.guest)}</div>`);
    });
    return out.join("") || "";
  };
  const todo = cleaningPending(bookings, rooms, todayStr(), nowLocal()).map((x) => x.room.name);
  w.document.write(`<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>Planning</title><style>
@page{size:A4 landscape;margin:10mm}body{font-family:Arial,Helvetica,sans-serif;color:#111;margin:14px}
h1{font-size:18px;margin:0 0 2px}.sub{color:#555;font-size:12px;margin-bottom:10px}
table{width:100%;border-collapse:collapse;table-layout:fixed;font-size:11px}th,td{border:1px solid #999;padding:4px;vertical-align:top}
th{background:#eee;font-size:11px}td.r{width:84px;font-weight:700;background:#f6f6f6}td{height:46px}
.o{background:#dbeafe;border-radius:3px;padding:1px 3px;margin-bottom:2px}.d{color:#c2410c;margin-bottom:2px}.h{background:#ffedd5;border-radius:3px;padding:1px 3px;margin-bottom:2px}
.np{margin-top:14px;text-align:center}@media print{.np{display:none}}
</style></head><body>
<h1>${esc(settings.hotelName || HOTEL_NAME)} — Planning des chambres</h1>
<div class="sub">Du ${esc(dl(days[0]))} au ${esc(dl(days[nDays - 1]))} · arrivée ${esc(settings.checkIn)} · départ ${esc(settings.checkOut)}${todo.length ? " · 🧹 À nettoyer : " + esc(todo.join(", ")) : ""}</div>
<table><tr><th style="width:84px">Chambre</th>${days.map((d) => `<th>${esc(dl(d))}</th>`).join("")}</tr>
${act.map((r) => `<tr><td class="r">${esc(r.name)}</td>${days.map((d) => `<td>${cell(r, d)}</td>`).join("")}</tr>`).join("")}</table>
<div class="np"><button onclick="window.print()" style="font-size:15px;padding:10px 22px">🖨 Imprimer / Enregistrer en PDF</button></div>
<script>setTimeout(function(){window.print()},400)</script></body></html>`);
  w.document.close();
  return true;
}

/* ───────────── Reçu / facture imprimable ───────────── */
const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
export function printReceipt(b, room, settings) {
  const w = window.open("", "_blank");
  if (!w) return false;
  const roomName = room?.name || b.roomName, pays = paymentsOf(b), paid = sumPayments(pays), total = b.total || 0, rest = Math.max(0, total - paid);
  const bf = b.kind === "night" && b.breakfast ? (b.persons || 1) * (b.nights || 1) * (settings.breakfastPrice || 0) : 0;
  const lodging = bf > 0 && bf <= total ? total - bf : total;
  const fd = (iso) => parseD(iso).toLocaleDateString("fr-FR", { weekday: "short", day: "2-digit", month: "long", year: "numeric" });
  const rows = [[b.kind === "hour" ? `Chambre ${roomName} — ${b.hours} h (${hhmm(b.start)}–${hhmm(b.end)})` : `Chambre ${roomName} — ${b.nights} nuit${b.nights > 1 ? "s" : ""}`, lodging]];
  if (bf > 0 && bf <= total) rows.push([`Petit-déjeuner — ${b.persons || 1} pers. × ${b.nights} jour(s)`, bf]);
  const m = (n) => money(n).replace(/\u00a0/g, " ");
  const no = `R-${String(b.start).slice(0, 10).replace(/-/g, "")}-${String(b.id).slice(-4)}`;
  w.document.write(`<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>Reçu ${esc(no)}</title>
<style>
body{font-family:Arial,Helvetica,sans-serif;color:#111;max-width:680px;margin:30px auto;padding:0 20px}
h1{font-size:22px;margin:0}.sub{color:#555;font-size:13px;margin-top:4px;white-space:pre-line}
.top{display:flex;justify-content:space-between;align-items:flex-start;border-bottom:2px solid #111;padding-bottom:14px;margin-bottom:18px}
.meta{text-align:right;font-size:13px;color:#333}.meta b{font-size:16px;display:block}
table{width:100%;border-collapse:collapse;margin:14px 0;font-size:14px}th{text-align:left;font-size:11px;letter-spacing:.8px;color:#666;border-bottom:1px solid #999;padding:6px 0}
td{padding:8px 0;border-bottom:1px solid #ddd}td.r,th.r{text-align:right}
.tot td{font-weight:700;font-size:15px;border-bottom:none}.box{border:1px solid #bbb;border-radius:8px;padding:12px 14px;font-size:14px;margin-top:10px}
.stamp{display:inline-block;border:3px solid ${rest > 0 ? "#c2410c" : "#15803d"};color:${rest > 0 ? "#c2410c" : "#15803d"};font-weight:800;letter-spacing:2px;padding:4px 14px;border-radius:6px;transform:rotate(-6deg);margin-top:12px}
.foot{margin-top:36px;font-size:12px;color:#666;text-align:center}.np{margin-top:20px;text-align:center}
@media print{.np{display:none}body{margin:0 auto}}
</style></head><body>
<div class="top"><div><h1>${esc(settings.hotelName || HOTEL_NAME)}</h1><div class="sub">${esc(settings.hotelInfo || "")}</div></div>
<div class="meta"><b>REÇU ${esc(no)}</b>Émis le ${new Date().toLocaleDateString("fr-FR")}</div></div>
<div style="font-size:14px;line-height:1.7">
<b>Client :</b> ${esc(b.guest)}${b.phone ? " — " + esc(b.phone) : ""}<br>
<b>Chambre :</b> ${esc(roomName)} · ${b.persons || 1} pers.<br>
<b>Arrivée :</b> ${esc(fd(b.start))} à ${hhmm(b.start)}<br>
<b>Départ :</b> ${esc(fd(b.end))} à ${hhmm(b.end)}</div>
<table><tr><th>DÉSIGNATION</th><th class="r">MONTANT</th></tr>
${rows.map(([l, v]) => `<tr><td>${esc(l)}</td><td class="r">${esc(m(v))}</td></tr>`).join("")}
<tr class="tot"><td>TOTAL</td><td class="r">${esc(m(total))}</td></tr></table>
${pays.length ? `<table><tr><th>PAIEMENTS REÇUS</th><th>MODE</th><th class="r">MONTANT</th></tr>${pays.map((p) => `<tr><td>${esc(parseD(p.date).toLocaleDateString("fr-FR"))}</td><td>${esc(p.mode)}</td><td class="r">${esc(m(p.amount))}</td></tr>`).join("")}</table>` : ""}
<div class="box">Total payé : <b>${esc(m(paid))}</b> &nbsp;·&nbsp; ${rest > 0 ? `Reste à payer : <b>${esc(m(rest))}</b>` : "<b>Soldé</b>"}</div>
<div class="stamp">${rest > 0 ? "ACOMPTE" : "PAYÉ"}</div>
<div class="foot">Merci de votre confiance${" — " + esc(settings.hotelName || HOTEL_NAME)}</div>
<div class="np"><button onclick="window.print()" style="font-size:15px;padding:10px 22px">🖨 Imprimer / Enregistrer en PDF</button></div>
<script>setTimeout(function(){window.print()},400)</script></body></html>`);
  w.document.close();
  return true;
}

/* ───────────── Actions rapides sur une réservation ───────────── */
export function QuickModal({ b, rooms, settings, onPatch, onEdit, onClose, onDelete, canDelete, onDuplicate, toast }) {
  const roomName = rooms.find((r) => r.id === b.roomId)?.name || b.roomName;
  const st = STATUS[b.status] || STATUS.reserved;
  const rest = Math.max(0, (b.total || 0) - (b.paid || 0));
  const acts = [["reserved", "↩ Réservée"], ["in", "🛎 Arrivé(e)"], ["done", "🏁 Terminée"], ["cancelled", "❌ Annuler"]];
  return (
    <div className="modal-bg" onClick={onClose}>
      <div className="card m-in modal-card" style={{ padding: 28, width: 420, maxWidth: "100%" }} onClick={(e) => e.stopPropagation()}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 10, marginBottom: 6 }}>
          <div>
            <div style={{ fontWeight: 800, fontSize: 20 }}>{roomName} — {b.guest}</div>
            <div style={{ fontSize: 13, color: "var(--hb-tx4)", marginTop: 3 }}>
              {b.kind === "hour" ? `⏱ ${fmtDay(b.start)} · ${hhmm(b.start)}–${hhmm(b.end)} (${b.hours}h)` : `🌙 ${fmtDay(b.start)} ${hhmm(b.start)} → ${fmtDay(b.end)} ${hhmm(b.end)} · ${b.nights} nuit(s)`}{b.breakfast ? " · 🍳" : ""}
            </div>
            {b.phone && <div style={{ fontSize: 12, color: "#64748b", marginTop: 2 }}>📞 {b.phone}</div>}
          </div>
          <span className="pill" style={{ background: `${st.color}20`, color: st.color, flexShrink: 0 }}>{st.label}</span>
        </div>
        <div style={{ display: "flex", justifyContent: "space-between", background: "var(--hb-input)", border: "1px solid var(--hb-line)", borderRadius: 12, padding: "11px 14px", margin: "14px 0", fontSize: 13 }}>
          <span>Total <b style={{ color: "#4ade80" }}>{money(b.total)}</b></span>
          <span>Payé <b>{money(b.paid)}</b></span>
          <span style={{ color: rest > 0 ? "#fb923c" : "#4ade80" }}>{rest > 0 ? `Reste ${money(rest)}` : "Soldé ✓"}</span>
        </div>
        {paymentsOf(b).length > 0 && (
          <div style={{ fontSize: 12, color: "#64748b", marginBottom: 12 }}>
            {paymentsOf(b).map((p, i) => <div key={p.id || i} style={{ display: "flex", justifyContent: "space-between", padding: "2px 2px" }}><span>{fmtDay(p.date)} · {p.mode}</span><b style={{ color: "#4ade80" }}>{money(p.amount)}</b></div>)}
          </div>)}
        <label className="lbl">CHANGER LE STATUT</label>
        <div style={{ display: "grid", gridTemplateColumns: "minmax(0,1fr) minmax(0,1fr)", gap: 8, marginBottom: 12 }}>
          {acts.map(([k, lb]) => {
            const cur = b.status === k, col = STATUS[k].color;
            return <button key={k} className="btn" disabled={cur} onClick={() => onPatch(b.id, { status: k }, `${roomName} : ${STATUS[k].label.toLowerCase()}`)}
              style={{ padding: "13px 6px", fontSize: 14, background: cur ? `${col}30` : "var(--hb-line)", color: cur ? col : "var(--hb-tx)", border: `1.5px solid ${cur ? col : "var(--hb-line2)"}`, opacity: cur ? 1 : .95 }}>{lb}{cur ? " ✓" : ""}</button>;
          })}
        </div>
        {rest > 0 && b.status !== "cancelled" && (
          <button className="btn" style={{ width: "100%", background: "rgba(74,222,128,.1)", color: "#4ade80", border: "1.5px solid rgba(74,222,128,.35)", padding: 13, fontSize: 14, marginBottom: 12 }}
            onClick={() => onPatch(b.id, (cur, who) => payRest(cur, who), `${roomName} : solde encaissé`)}>💰 Encaisser le reste ({money(rest)})</button>)}
        <div style={{ display: "flex", gap: 10 }}>
          <button className="btn" style={{ flex: 1, background: "var(--hb-line)", color: "#64748b", padding: 12, border: "1px solid var(--hb-line2)" }} onClick={onClose}>Fermer</button>
          <button className="btn" style={{ flex: 2, background: "linear-gradient(135deg,#4f46e5,#7c3aed)", color: "#fff", padding: 12 }} onClick={() => onEdit(b)}>✏️ Modifier les détails</button>
        </div>
        <div style={{ display: "flex", gap: 8, marginTop: 10 }}>
          {b.kind === "night" && b.status !== "cancelled" && <button className="btn" style={{ flex: 1, background: "var(--hb-line)", color: "var(--hb-tx)", border: "1px solid var(--hb-line2)", padding: 11, fontSize: 13 }}
            onClick={() => onPatch(b.id, (cur) => extendPatch(cur, rooms.find((r) => r.id === cur.roomId), settings || {}, 1), `${roomName} : séjour prolongé d'1 nuit`)}>➕ Prolonger d'1 nuit</button>}
          <button className="btn" style={{ flex: 1, background: "var(--hb-line)", color: "var(--hb-tx)", border: "1px solid var(--hb-line2)", padding: 11, fontSize: 13 }} onClick={() => onDuplicate(b)}>📋 Dupliquer</button>
        </div>
        <button className="btn" style={{ width: "100%", marginTop: 10, background: "var(--hb-line)", color: "var(--hb-tx)", border: "1px solid var(--hb-line2)", padding: 11, fontSize: 13 }}
          onClick={() => { if (!printReceipt(b, rooms.find((r) => r.id === b.roomId), settings || {})) toast && toast("Autorise les pop-ups pour imprimer le reçu", "err"); }}>🧾 Reçu / facture (imprimer ou PDF)</button>
        {canDelete && <button className="btn" style={{ width: "100%", marginTop: 10, background: "rgba(239,68,68,.08)", color: "#ef4444", border: "1px solid rgba(239,68,68,.25)", padding: 11, fontSize: 13 }} onClick={() => onDelete(b.id)}>🗑 Supprimer définitivement cette réservation</button>}
      </div>
    </div>
  );
}

/* ───────────── Ventes chambres du mois (admin) ───────────── */
const MOIS_FR = ["Janvier", "Février", "Mars", "Avril", "Mai", "Juin", "Juillet", "Août", "Septembre", "Octobre", "Novembre", "Décembre"];

export function RoomSalesView({ rooms, bookings, onQuick, toast }) {
  const [month, setMonth] = useState(() => todayStr().slice(0, 7));
  const [y, m] = month.split("-").map(Number);
  const dim = new Date(y, m, 0).getDate();
  const shift = (n) => { const d = new Date(y, m - 1 + n, 1); setMonth(`${d.getFullYear()}-${pad(d.getMonth() + 1)}`); };

  const live = bookings.filter((b) => b.status !== "cancelled" && b.start.startsWith(month)).sort((a, b) => a.start.localeCompare(b.start));
  const cancelled = bookings.filter((b) => b.status === "cancelled" && b.start.startsWith(month)).length;
  const sum = (arr, f) => arr.reduce((s, x) => s + (f(x) || 0), 0);
  const pays = paymentsInMonth(bookings, month).sort((a, b) => String(a.date).localeCompare(String(b.date)));
  const ca = sum(live, (b) => b.total), paid = sum(pays, (p) => p.amount), paidLive = sum(live, (b) => b.paid), rest = sum(live, (b) => Math.max(0, (b.total || 0) - (b.paid || 0)));
  const nightB = live.filter((b) => b.kind === "night"), hourB = live.filter((b) => b.kind === "hour");
  const activeRooms = rooms.filter((r) => r.active !== false);
  const nightsOcc = nightsInMonth(bookings, month);
  const occ = activeRooms.length ? Math.round(nightsOcc / (activeRooms.length * dim) * 100) : null;
  const perRoom = rooms.map((r) => {
    const rb = live.filter((b) => b.roomId === r.id);
    return { r, n: rb.length, paid: sum(pays.filter((p) => p.b.roomId === r.id), (p) => p.amount), nights: sum(rb.filter((b) => b.kind === "night"), (b) => b.nights), hours: sum(rb.filter((b) => b.kind === "hour"), (b) => b.hours), ca: sum(rb, (b) => b.total),
      occ: Math.round(nightsInMonth(bookings.filter((b) => b.roomId === r.id), month) / dim * 100) };
  }).filter((x) => x.n > 0 || x.r.active !== false).sort((a, b) => b.ca - a.ca);
  const byMode = {};
  pays.forEach((p) => { byMode[p.mode || "—"] = (byMode[p.mode || "—"] || 0) + (+p.amount || 0); });

  const exportCsv = () => {
    if (!live.length) return toast("Rien à exporter", "err");
    const esc = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const num = (n) => String(Math.round((n || 0) * 100) / 100).replace(".", ",");
    const head = ["Arrivée", "Départ", "Chambre", "Client", "Téléphone", "Type", "Nuits", "Heures", "Personnes", "Petit-déj", "Total", "Payé (cumul)", "Reste", "Paiements", "Statut", "Saisi par"];
    const rows = live.map((b) => [b.start.replace("T", " "), b.end.replace("T", " "), rooms.find((r) => r.id === b.roomId)?.name || b.roomName, b.guest, b.phone || "", b.kind === "hour" ? "À l'heure" : "Nuitée",
      b.nights || "", b.hours || "", b.persons, b.breakfast ? "oui" : "non", num(b.total), num(b.paid), num(Math.max(0, b.total - b.paid)), paymentsOf(b).map((p) => `${p.date} ${p.mode} ${p.amount}`).join(" + "), (STATUS[b.status] || STATUS.reserved).label, b.by || ""]);
    const csv = "\uFEFF" + [head, ...rows].map((r) => r.map(esc).join(";")).join("\r\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a"); a.href = url; a.download = `hotelbar_chambres_${month}.csv`;
    document.body.appendChild(a); a.click(); a.remove(); URL.revokeObjectURL(url);
    toast(`✓ ${rows.length} réservation(s) exportée(s)`);
  };

  const nb = { background: "var(--hb-line)", color: "var(--hb-tx2)", border: "1px solid var(--hb-line2)", width: 32, height: 32, fontSize: 16, padding: 0 };
  return (
    <div className="fade-up">
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 24, flexWrap: "wrap", gap: 12 }}>
        <div>
          <h1 style={{ fontSize: 26, fontWeight: 800, letterSpacing: "-.5px", marginBottom: 4 }}>Ventes chambres</h1>
          <p style={{ color: "var(--hb-tx4)", fontSize: 14 }}>Séparé du bar · classé par mois d'arrivée · le CA du dashboard = montant encaissé</p>
        </div>
        <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
          <button className="btn" style={nb} onClick={() => shift(-1)}>‹</button>
          <div style={{ background: "var(--hb-card)", border: "1px solid var(--hb-line2)", borderRadius: 10, padding: "7px 16px", fontWeight: 700, fontSize: 14, minWidth: 150, textAlign: "center" }}>{MOIS_FR[m - 1]} {y}</div>
          <button className="btn" style={nb} onClick={() => shift(1)}>›</button>
          <button className="btn" style={{ background: "var(--hb-line)", color: "#4ade80", border: "1px solid var(--hb-line2)", padding: "8px 14px", fontSize: 12, marginLeft: 4 }} onClick={exportCsv}>⬇ CSV du mois</button>
        </div>
      </div>

      <div className="kpi-grid" style={{ display: "grid", gridTemplateColumns: "repeat(4,1fr)", gap: 14, marginBottom: 14 }}>
        {[["Encaissé", money(paid), "#2dd4bf", `${pays.length} paiement(s) reçu(s) ce mois`],
          ["Facturé (total des résa)", money(ca), "#4ade80", ca > 0 ? `${Math.round(paidLive / ca * 100)}% des séjours déjà encaissé` : "—"],
          ["Reste à encaisser", money(rest), rest > 0 ? "#fb923c" : "#4ade80", rest > 0 ? "à relancer" : "Tout est soldé ✓"],
          ["Occupation", occ == null ? "—" : `${occ}%`, "#a78bfa", `${nightsOcc} nuit(s) sur ${activeRooms.length * dim}`]].map(([l, v, c, sub]) => (
          <div key={l} className="stat" style={{ padding: 16, "--c": c }}>
            <div style={{ fontSize: 10, color: "var(--hb-tx5)", fontWeight: 700, letterSpacing: 1, marginBottom: 8 }}>{l.toUpperCase()}</div>
            <div style={{ fontSize: 21, fontWeight: 800, color: c, marginBottom: 3 }}>{v}</div>
            <div style={{ fontSize: 12, color: "var(--hb-tx4)" }}>{sub}</div>
          </div>))}
      </div>
      <div className="kpi-grid" style={{ display: "grid", gridTemplateColumns: "repeat(4,1fr)", gap: 14, marginBottom: 22 }}>
        {[["Nuitées", `${nightB.length} résa · ${sum(nightB, (b) => b.nights)} nuits`, "#818cf8"],
          ["Passages à l'heure", `${hourB.length} · ${sum(hourB, (b) => b.hours)} h`, "#fb923c"],
          ["Avec petit-déj", `${live.filter((b) => b.breakfast).length} séjour(s)`, "#f472b6"],
          ["Panier moyen", live.length ? money(ca / live.length) : "—", "#38bdf8"]].map(([l, v, c]) => (
          <div key={l} className="stat" style={{ padding: 14, "--c": c }}>
            <div style={{ fontSize: 10, color: "var(--hb-tx5)", fontWeight: 700, letterSpacing: 1, marginBottom: 6 }}>{l.toUpperCase()}</div>
            <div style={{ fontSize: 15, fontWeight: 800, color: c }}>{v}</div>
          </div>))}
      </div>

      <div className="two-col" style={{ display: "grid", gridTemplateColumns: "1.6fr 1fr", gap: 18, marginBottom: 22 }}>
        <div className="card" style={{ padding: 20, overflowX: "auto" }}>
          <h2 style={{ fontWeight: 700, fontSize: 14, marginBottom: 14 }}>🛏️ Par chambre</h2>
          <table style={{ width: "100%", borderCollapse: "collapse", minWidth: 520 }}>
            <thead><tr style={{ borderBottom: "1px solid var(--hb-line)" }}>
              {["Chambre", "Résa", "Nuits", "Heures", "Occup.", "Facturé", "Encaissé"].map((h) => <th key={h} style={{ padding: "8px 8px", textAlign: h === "Chambre" ? "left" : "right", fontSize: 10, color: "var(--hb-tx4)", letterSpacing: .8 }}>{h.toUpperCase()}</th>)}
            </tr></thead>
            <tbody>
              {perRoom.length === 0 && <tr><td colSpan={7} style={{ padding: 20, textAlign: "center", color: "var(--hb-tx5)", fontSize: 13 }}>Aucune chambre</td></tr>}
              {perRoom.map(({ r, n, nights, hours, ca: rca, paid: rpaid, occ: ro }) => (
                <tr key={r.id} style={{ borderBottom: "1px solid color-mix(in srgb, var(--hb-line) 19%, transparent)", opacity: r.active === false ? .55 : 1 }}>
                  <td style={{ padding: "10px 8px", fontWeight: 700, fontSize: 13 }}>{r.name}{canHour(r) ? " ⏱" : ""}</td>
                  <td style={{ padding: "10px 8px", textAlign: "right", fontSize: 13 }}>{n}</td>
                  <td style={{ padding: "10px 8px", textAlign: "right", fontSize: 13 }}>{nights}</td>
                  <td style={{ padding: "10px 8px", textAlign: "right", fontSize: 13 }}>{hours || "—"}</td>
                  <td style={{ padding: "10px 8px", textAlign: "right", fontSize: 13, color: "#a78bfa" }}>{ro}%</td>
                  <td style={{ padding: "10px 8px", textAlign: "right", fontSize: 13, color: "#64748b" }}>{money(rca)}</td>
                  <td style={{ padding: "10px 8px", textAlign: "right", fontWeight: 800, color: "#2dd4bf", fontSize: 13 }}>{money(rpaid)}</td>
                </tr>))}
            </tbody>
          </table>
        </div>
        <div className="card" style={{ padding: 20 }}>
          <h2 style={{ fontWeight: 700, fontSize: 14, marginBottom: 14 }}>💳 Encaissements par mode</h2>
          {Object.keys(byMode).length === 0 ? <p style={{ color: "var(--hb-tx5)", fontSize: 13 }}>Aucun paiement enregistré ce mois</p>
            : Object.entries(byMode).sort((a, b) => b[1] - a[1]).map(([k, v]) => (
              <div key={k} style={{ display: "flex", justifyContent: "space-between", padding: "9px 0", borderBottom: "1px solid color-mix(in srgb, var(--hb-line) 19%, transparent)", fontSize: 13 }}>
                <span>{k}</span><b style={{ color: "#4ade80" }}>{money(v)}</b>
              </div>))}
        </div>
      </div>

      <h2 style={{ fontWeight: 700, fontSize: 15, marginBottom: 12 }}>💵 Paiements reçus ce mois ({pays.length})</h2>
      {pays.length === 0 ? <div className="card" style={{ padding: 22, textAlign: "center", color: "var(--hb-tx5)", marginBottom: 22 }}>Aucun paiement ce mois</div> : (
        <div className="card" style={{ overflow: "hidden", marginBottom: 22 }}>
          {pays.map((p, i) => (
            <div key={`${p.b.id}_${p.id}_${i}`} onClick={() => onQuick(p.b)} style={{ display: "flex", gap: 12, alignItems: "center", padding: "11px 14px", borderTop: i ? "1px solid var(--hb-line)" : "none", cursor: "pointer" }}>
              <div style={{ width: 46, flexShrink: 0, fontSize: 12, color: "var(--hb-tx4)", fontWeight: 700, lineHeight: 1.25 }}>{fmtDay(p.date)}</div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: 14, fontWeight: 700, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{p.b.guest}</div>
                <div style={{ fontSize: 11, color: "var(--hb-tx4)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{rooms.find((r) => r.id === p.b.roomId)?.name || p.b.roomName} · séjour du {fmtDay(p.b.start)}{p.b.status === "cancelled" ? " (annulé)" : ""}</div>
              </div>
              <div style={{ textAlign: "right", flexShrink: 0 }}>
                <div style={{ color: "#2dd4bf", fontWeight: 800, fontSize: 14, whiteSpace: "nowrap" }}>{money(p.amount)}</div>
                <div style={{ fontSize: 11, color: "var(--hb-tx2)" }}>{p.mode}</div>
              </div>
            </div>))}
        </div>)}

      <h2 style={{ fontWeight: 700, fontSize: 15, marginBottom: 12 }}>Réservations du mois ({live.length})</h2>
      {live.length === 0 ? <div className="card" style={{ padding: 36, textAlign: "center", color: "var(--hb-tx5)" }}>Aucune réservation ce mois</div> : (
        <div className="card" style={{ overflow: "hidden" }}>
          {live.map((b, i) => {
            const st = STATUS[b.status] || STATUS.reserved, r2 = Math.max(0, (b.total || 0) - (b.paid || 0));
            return (
              <div key={b.id} onClick={() => onQuick(b)} style={{ display: "flex", gap: 12, alignItems: "center", padding: "12px 16px", borderTop: i ? "1px solid color-mix(in srgb, var(--hb-line) 25%, transparent)" : "none", flexWrap: "wrap", cursor: "pointer" }}>
                <div style={{ width: 60, fontSize: 12, color: "#64748b", fontWeight: 700 }}>{fmtDay(b.start)}</div>
                <div style={{ width: 70, fontWeight: 800, fontSize: 14 }}>{rooms.find((r) => r.id === b.roomId)?.name || b.roomName}</div>
                <div style={{ flex: 1, minWidth: 140 }}>
                  <div style={{ fontWeight: 700, fontSize: 13 }}>{b.guest}{b.breakfast ? " 🍳" : ""}</div>
                  <div style={{ fontSize: 12, color: "var(--hb-tx4)" }}>{b.kind === "hour" ? `⏱ ${b.hours}h` : `🌙 ${b.nights} nuit(s)`} · {paymentsOf(b).length ? [...new Set(paymentsOf(b).map((p) => p.mode))].join(", ") : "—"}</div>
                </div>
                <span className="pill" style={{ background: `${st.color}20`, color: st.color }}>{st.label}</span>
                <div style={{ textAlign: "right", minWidth: 120 }}>
                  <div style={{ fontWeight: 800, color: "#2dd4bf" }}>{money(b.total)}</div>
                  <div style={{ fontSize: 11, color: r2 > 0 ? "#fb923c" : "var(--hb-tx4)" }}>{r2 > 0 ? `reste ${money(r2)}` : "payé ✓"}</div>
                </div>
              </div>);
          })}
        </div>)}
    </div>
  );
}
