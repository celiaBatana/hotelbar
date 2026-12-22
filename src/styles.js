const CSS = `
:root{--hb-bg:#0f0f17;--hb-bg2:#0d0d1a;--hb-card:#16162a;--hb-input:#1a1a2e;--hb-line:#1e1e35;--hb-line2:#2d2d45;--hb-tx:#e2e8f0;--hb-tx2:#94a3b8;--hb-tx4:#475569;--hb-tx5:#334155}
html.light{--hb-bg:#f1f5f9;--hb-bg2:#ffffff;--hb-card:#ffffff;--hb-input:#f8fafc;--hb-line:#e2e8f0;--hb-line2:#cbd5e1;--hb-tx:#0f172a;--hb-tx2:#475569;--hb-tx4:#64748b;--hb-tx5:#94a3b8;color-scheme:light}
html.light body{background:var(--hb-bg)!important}
html.light .card,html.light .stat,html.light .prod-card{box-shadow:0 1px 3px rgba(15,23,42,.08),0 8px 24px -16px rgba(15,23,42,.15)}
html.light .modal-bg{background:rgba(15,23,42,.45)}
html.light .toast{box-shadow:0 8px 24px rgba(15,23,42,.25)}
html.light .sb-btn:hover{color:var(--hb-tx)}
html.light [style*="color: rgb(74, 222, 128)"]{color:#15803d!important}
html.light [style*="color: rgb(129, 140, 248)"]{color:#4f46e5!important}
html.light [style*="color: rgb(251, 191, 36)"]{color:#b45309!important}
html.light [style*="color: rgb(245, 158, 11)"]{color:#b45309!important}
html.light [style*="color: rgb(251, 146, 60)"]{color:#c2410c!important}
html.light [style*="color: rgb(45, 212, 191)"]{color:#0f766e!important}
html.light [style*="color: rgb(56, 189, 248)"]{color:#0369a1!important}
html.light [style*="color: rgb(167, 139, 250)"]{color:#6d28d9!important}
html.light [style*="color: rgb(244, 114, 182)"]{color:#be185d!important}
html.light .main-area h1{background:none!important;-webkit-text-fill-color:var(--hb-tx)!important;color:var(--hb-tx)}
html.light .banner-ca{background:linear-gradient(135deg,#e0e7ff,#ffffff 60%)!important;border-color:#c7d2fe!important}
html.light .bk-bar{color:var(--hb-tx)!important}
html.light .sb-btn.active,html.light .btn[style*="gradient"]{color:#fff!important}
.sb-user{position:sticky;bottom:-24px;background:var(--hb-bg2);padding:10px 0 24px;margin-bottom:-24px;border-top:1px solid var(--hb-line);z-index:2}
.sidebar::-webkit-scrollbar{width:0}
.nav-group{display:flex;align-items:center;justify-content:space-between;width:100%;background:none;border:none;cursor:pointer;font-family:inherit;font-size:10px;font-weight:800;letter-spacing:1.5px;color:var(--hb-tx5);padding:14px 16px 4px;text-align:left}
.nav-group:hover{color:var(--hb-tx2)}
*{box-sizing:border-box;margin:0;padding:0}
::-webkit-scrollbar{width:5px}::-webkit-scrollbar-track{background:var(--hb-bg)}::-webkit-scrollbar-thumb{background:var(--hb-line2);border-radius:4px}
.btn{cursor:pointer;border:none;font-family:inherit;font-weight:600;border-radius:10px;transition:all .18s;display:inline-flex;align-items:center;justify-content:center;gap:6px}
.btn:hover{filter:brightness(1.12);transform:translateY(-1px)}.btn:active{transform:translateY(0);filter:brightness(.95)}
.input{background:var(--hb-input);border:1.5px solid var(--hb-line2);border-radius:10px;color:var(--hb-tx);font-family:inherit;padding:11px 14px;width:100%;min-width:0;box-sizing:border-box;outline:none;font-size:14px;transition:border .15s}
.input:focus{border-color:#818cf8}select.input option{background:var(--hb-input)}
.card{background:var(--hb-card);border:1px solid var(--hb-line);border-radius:16px}
.pill{display:inline-flex;align-items:center;gap:5px;padding:3px 10px;border-radius:20px;font-size:11px;font-weight:700;letter-spacing:.4px}
.sb-btn{cursor:pointer;background:none;border:none;font-family:inherit;width:100%;text-align:left;padding:11px 16px;border-radius:12px;font-size:14px;font-weight:600;color:#64748b;transition:all .15s;display:flex;align-items:center;gap:10px}
.sb-btn:hover{background:var(--hb-line);color:var(--hb-tx)}.sb-btn.active{background:linear-gradient(135deg,#312e81,#4c1d95);color:#fff;box-shadow:0 4px 20px rgba(99,102,241,.25)}
@keyframes fadeUp{from{opacity:0;transform:translateY(16px)}to{opacity:1;transform:translateY(0)}}.fade-up{animation:fadeUp .3s ease}
@keyframes mIn{from{opacity:0;transform:scale(.95) translateY(8px)}to{opacity:1;transform:scale(1) translateY(0)}}.m-in{animation:mIn .22s ease}
.modal-bg{position:fixed;inset:0;background:rgba(0,0,0,.65);backdrop-filter:blur(8px);z-index:100;display:flex;align-items:center;justify-content:center;padding:16px}
@keyframes tIn{from{opacity:0;transform:translateX(60px)}to{opacity:1;transform:translateX(0)}}
.toast{animation:tIn .25s ease;position:fixed;bottom:28px;right:28px;z-index:999;padding:13px 20px;border-radius:12px;font-weight:600;font-size:14px;max-width:300px;box-shadow:0 8px 32px rgba(0,0,0,.5);display:flex;align-items:center;gap:8px}
.prog-track{height:5px;border-radius:3px;background:var(--hb-line);overflow:hidden}.prog-fill{height:100%;border-radius:3px;transition:width .5s ease}
.prod-card{background:var(--hb-card);border:1.5px solid var(--hb-line);border-radius:16px;padding:20px;transition:all .2s;position:relative;overflow:hidden}
.prod-card:hover{border-color:#312e81;transform:translateY(-2px);box-shadow:0 8px 32px rgba(0,0,0,.4)}
.tab{cursor:pointer;padding:8px 16px;border-radius:8px;font-size:13px;font-weight:600;border:none;font-family:inherit;transition:all .15s}
.stat{background:var(--hb-card);border:1px solid var(--hb-line);border-radius:18px;padding:22px;transition:border-color .2s}.stat:hover{border-color:#312e81}
.icon-btn{cursor:pointer;border:none;background:none;font-size:15px;padding:6px 8px;border-radius:8px;transition:background .15s;color:#64748b}.icon-btn:hover{background:var(--hb-line);color:var(--hb-tx)}
.tbl-in{background:var(--hb-input);border:1.5px solid var(--hb-line2);border-radius:8px;color:var(--hb-tx);font-family:inherit;padding:6px 4px;text-align:center;font-size:14px;outline:none;width:58px;transition:border .15s}
.tbl-in:focus{border-color:#818cf8}
.no-arrows::-webkit-outer-spin-button,.no-arrows::-webkit-inner-spin-button{-webkit-appearance:none;margin:0}
.no-arrows{-moz-appearance:textfield}
.sm-btn{cursor:pointer;border:1px solid var(--hb-line2);background:var(--hb-line);color:var(--hb-tx);border-radius:6px;width:26px;height:26px;font-size:14px;display:flex;align-items:center;justify-content:center;transition:all .15s;flex-shrink:0}
.sm-btn:hover{background:var(--hb-line2)}
      
.only-m{display:none!important}
.topbar-m{display:none}
.drawer-bg{display:none}
.login-wrap{min-height:100vh;display:flex;align-items:center;justify-content:center;padding:20px;background:radial-gradient(1200px 600px at 20% -10%,#241f5c55,transparent),radial-gradient(900px 500px at 100% 110%,#4c1d9533,transparent),var(--hb-bg)}
.lbl{font-size:11px;color:var(--hb-tx4);display:block;margin-bottom:6px;font-weight:700;letter-spacing:.8px}
.role-pill{display:inline-block;padding:2px 9px;border-radius:20px;font-size:10px;font-weight:800;letter-spacing:.6px}
.sb-user{padding:10px 8px;border-top:1px solid var(--hb-line)}
@media(max-width:860px){
  .app-shell{flex-direction:column}
  .sidebar{position:fixed!important;top:0!important;bottom:0;left:0;height:100dvh!important;width:272px!important;max-width:84vw;transform:translateX(-105%);transition:transform .25s ease;z-index:80;overflow-y:auto;box-shadow:none}
  .sidebar.open{transform:translateX(0);box-shadow:0 0 60px rgba(0,0,0,.7)}
  .drawer-bg{display:block;position:fixed;inset:0;background:rgba(0,0,0,.6);backdrop-filter:blur(3px);z-index:70}
  .sb-btn{padding:13px 16px;font-size:15px}
  .main-area{padding:18px 14px 40px!important}
  .kpi-grid{grid-template-columns:repeat(2,1fr)!important;gap:12px!important}
  .two-col{grid-template-columns:1fr!important}
  .three-col{grid-template-columns:1fr!important}
  .topbar-m{display:flex;align-items:center;justify-content:space-between;gap:10px;margin:-4px 0 18px}
  .toast{left:12px;right:12px;bottom:20px;max-width:none}
  .card.modal-card{padding:22px!important}
}
}

/* ── Raffinements visuels ── */
body{font-variant-numeric:tabular-nums;-webkit-font-smoothing:antialiased}
.main-area>div{max-width:1280px;margin-left:auto;margin-right:auto}
.card{box-shadow:inset 0 1px 0 rgba(255,255,255,.04),0 14px 34px -22px rgba(0,0,0,.8);background:linear-gradient(180deg,var(--hb-card),var(--hb-card))}
.stat{position:relative;overflow:hidden;background:linear-gradient(180deg,var(--hb-card),var(--hb-card))}
.stat::before{content:"";position:absolute;left:0;right:0;top:0;height:3px;background:var(--c,#312e81)}
.stat::after{content:"";position:absolute;right:-40px;top:-40px;width:120px;height:120px;border-radius:50%;background:var(--c,#312e81);opacity:.08;filter:blur(6px);pointer-events:none}
.stat:hover{transform:translateY(-2px);transition:all .2s}
.prod-card{background:linear-gradient(180deg,var(--hb-card),var(--hb-card))}
.prod-card::before{content:"";position:absolute;left:0;top:18px;bottom:18px;width:3px;border-radius:0 3px 3px 0;background:var(--c,#312e81)}
.sb-btn{position:relative}
.sb-btn.active::before{content:"";position:absolute;left:-12px;top:10px;bottom:10px;width:3px;border-radius:0 3px 3px 0;background:#a5b4fc}
.sb-btn.only-m,.sb-btn.active{white-space:nowrap}
.tbl-wrap thead tr{position:sticky;top:0;z-index:2;background:var(--hb-bg)}
.tbl-wrap tbody tr{transition:background .15s}.tbl-wrap tbody tr:hover{background:rgba(129,140,248,.06)!important}
button:focus-visible,.input:focus-visible,.tbl-in:focus-visible{outline:2px solid #818cf8;outline-offset:2px}
.input::placeholder,.tbl-in::placeholder{color:var(--hb-tx5)}
.tab:hover{filter:brightness(1.2)}
.modal-bg{background:rgba(5,5,12,.72)}
.modal-bg>.card{box-shadow:0 30px 80px -20px rgba(0,0,0,.9),0 0 0 1px rgba(129,140,248,.12)}
.main-area h1{background:linear-gradient(90deg,#fff,#a5b4fc);-webkit-background-clip:text;background-clip:text;-webkit-text-fill-color:transparent}
.pl-cell:hover{background:rgba(129,140,248,.1)!important}
@media(min-width:861px){.sb-btn{padding:9px 14px}}
`;
export default CSS;
