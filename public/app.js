import { MEMBERS as M, UNIT as U, PREPAID_DEC as PRE, BASE_BALANCE as BASE, DEFAULT_DUES, DEFAULT_PAYEE, DAYS, SCHEDULE as SCH, BANKS } from "./members.js";
import { firebaseConfig } from "./firebase-config.js";

const SDK = "https://www.gstatic.com/firebasejs/10.12.2";
const $ = (id) => document.getElementById(id);
const won = (n) => Math.abs(n).toLocaleString("ko-KR");
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const ms = (t) => (t && typeof t.toMillis === "function" ? t.toMillis() : Number(t) || 0);

const S = { D: DEFAULT_DUES, payee: { ...DEFAULT_PAYEE }, sel: null, skip: {}, fb: null, user: null, admin: false, mine: null, subs: {}, ledger: {}, editing: null, unsubs: [] };

const FB_PLACEHOLDER = !firebaseConfig.apiKey || firebaseConfig.apiKey.startsWith("YOUR");
const UA = navigator.userAgent;
const IN_APP = /KAKAOTALK|Instagram|FBAN|FBAV|Line\/|NAVER\(inapp|DaumApps|everytimeApp|; wv\)/i.test(UA);
function authMsg(text, err) {
  const el = $("authmsg"); if (!el) return;
  el.hidden = !text; el.className = "authmsg" + (err ? " err" : ""); el.textContent = text || "";
  if (text) el.scrollIntoView({ behavior: "smooth", block: "nearest" });
}
const AUTH_ERR = {
  "auth/unauthorized-domain": `이 주소(${location.hostname})가 Firebase 승인된 도메인에 없어요. Firebase 콘솔 → Authentication → 설정 → 승인된 도메인에 "${location.hostname}"을 추가해 주세요.`,
  "auth/operation-not-allowed": "Google 로그인이 꺼져 있어요. Firebase 콘솔 → Authentication → 로그인 방법에서 Google을 사용 설정해 주세요.",
  "auth/popup-closed-by-user": "로그인 창이 닫혔어요. 다시 눌러 주세요.",
  "auth/cancelled-popup-request": "로그인 창이 이미 열려 있어요. 열린 창에서 계정을 선택해 주세요.",
  "auth/network-request-failed": "네트워크 오류예요. 잠시 후 다시 시도해 주세요.",
  "auth/internal-error": "로그인 중 오류가 났어요. 크롬이나 사파리에서 다시 열어 주세요.",
  "auth/web-storage-unsupported": "이 브라우저 설정에서는 로그인이 안 돼요. 크롬이나 사파리로 열어 주세요.",
  "auth/invalid-api-key": "firebase-config.js의 apiKey가 올바르지 않아요.",
  "auth/configuration-not-found": "Firebase 로그인 기능이 아직 켜져 있지 않아요. Firebase 콘솔 → Authentication → 시작하기 → 로그인 방법에서 Google(지원 이메일 선택)과 익명을 사용 설정해 주세요.",
  "auth/admin-restricted-operation": "익명 로그인이 꺼져 있어요. Firebase 콘솔 → Authentication → 로그인 방법에서 익명을 사용 설정해 주세요.",
};
const authErrText = (err) => AUTH_ERR[err?.code] || `로그인하지 못했어요 (${err?.code || err?.message || "알 수 없는 오류"})`;

/* ---------- 계산 ---------- */
function calc(m, skip) {
  const L = [];
  const mon = (paid, a, b, label) => {
    const days = [a, b].filter((i) => (paid ? !m.att[i] : m.att[i])).map((i) => DAYS[i]);
    if (!days.length) return;
    if (paid) L.push({ t: `${label} 미참 환급`, s: `${days.join(", ")} 불참`, v: -U * days.length });
    else L.push({ t: `${label} 미납 참석분`, s: `${label} 회비 미납 · ${days.join(", ")} 참석`, v: U * days.length });
  };
  L.push({ t: "12월 회비", s: "12/9 · 12/23 수료 만찬", v: S.D });
  if (m.dec) L.push({ t: "12월 회비 선납 완료", s: "이미 낸 금액 차감", v: -PRE });
  mon(m.oct, 0, 1, "10월"); mon(m.nov, 2, 3, "11월");
  if (skip) L.push({ t: "12/9 미참 환급", s: "12/9 불참 예정 · 12/23 수료 만찬은 참석", v: -U });
  return { L, net: L.reduce((a, x) => a + x.v, 0) };
}
const skipOf = (m) => S.skip[m.id] ?? S.ledger[m.id]?.skip ?? S.subs[m.id]?.skip ?? (S.mine?.memberId === m.id ? S.mine.skip : undefined) ?? false;
const kind = (n) => (n > 0 ? "pay" : n < 0 ? "get" : "zero");
const dotc = { pay: "var(--blue)", get: "var(--orange)", zero: "var(--faint)" };

/* ---------- 회원 화면 ---------- */
function renderNames() {
  const q = $("q").value.trim();
  $("names").innerHTML = M.filter((m) => !q || m.name.includes(q)).map((m) => {
    const k = kind(calc(m, skipOf(m)).net);
    return `<button data-id="${m.id}" aria-pressed="${S.sel === m.id}">${esc(m.name)}<i style="background:${S.sel === m.id ? "#fff" : dotc[k]}"></i></button>`;
  }).join("") || '<p class="empty">일치하는 이름이 없어요.</p>';
}

function renderSched(m) {
  $("sched").innerHTML = `<div class="hd"><h2 class="H">${m ? esc(m.name) + " 님 참석 기록" : "전체 모임 일정"}</h2><span>${m ? `참석 ${m.att.filter(Boolean).length}회 / 4회` : "전체모임 4회 + 워크샵 2회"}</span></div>` +
    SCH.map(([w, d, tag, i]) => {
      if (i === -2) return `<div class="sch fin"><span class="w">${w}</span><span class="d">${d}</span><span class="pill dark">${tag}</span></div>`;
      const past = i >= 0;
      let right = tag ? `<span class="pill ${past ? "gray" : "tint"}">${tag}</span>` : "";
      if (m && past) right = m.att[i] ? '<span class="pill tint">참석</span>' : '<span class="pill gray">불참</span>';
      if (m && i === -1 && skipOf(m)) right = '<span class="pill gray">불참 예정</span>';
      return `<div class="sch ${past && !m ? "past" : ""}"><span class="w">${w}</span><span class="d" style="${m && past && !m.att[i] ? "color:var(--faint)" : ""}">${d}</span>${right}</div>`;
    }).join("");
}

function renderRes() {
  const el = $("res"), m = M.find((x) => x.id === S.sel);
  renderSched(m);
  if (!m) {
    const r = M.map((x) => calc(x, skipOf(x)).net);
    el.innerHTML = `<section class="card"><p class="who">이름을 고르면 정산 금액이 나와요</p>
      <div class="note"><span>↻</span><span>28명 중 입금 ${r.filter((n) => n > 0).length}명 · 돌려받음 ${r.filter((n) => n < 0).length}명 · 주고받을 돈 없음 ${r.filter((n) => n === 0).length}명</span></div></section>`;
    return;
  }
  const skip = skipOf(m), { L, net } = calc(m, skip), k = kind(net);
  const label = k === "pay" ? "님이 입금할 금액" : k === "get" ? "님이 돌려받을 금액" : "님은 주고받을 돈이 없어요";
  const months = [["10월", m.oct], ["11월", m.nov], ["12월", m.dec]].map(([l, p]) => `<span class="pill ${p ? "blue" : "gray"}">${l}</span>`).join("");
  const note = k === "get" ? "미참 환급이 12월 회비보다 많아서 차액을 돌려드려요" : k === "pay" ? "미참 환급을 12월 회비에서 뺀 금액이에요" : "미참 환급과 12월 회비가 딱 맞아요";
  el.innerHTML = `<section class="card">
    <p class="who">${esc(m.name)} ${label}</p>
    <div class="amount"><div class="v H num ${k === "pay" ? "" : k}">${won(net)}원</div><div class="months" title="회비 납부 현황">${months}</div></div>
    <div class="note ${k === "get" ? "or" : ""}"><span>↻</span><span>${note}</span></div>
    <div class="lines">${L.map((x) => `<div class="ln"><div>${x.t}<small>${x.s}</small></div><div class="a num ${x.v > 0 ? "p" : "m"}">${x.v > 0 ? "+" : "−"}${won(x.v)}</div></div>`).join("")}
      <div class="ln t"><div>${k === "get" ? "돌려받을 금액" : k === "pay" ? "입금할 금액" : "합계"}</div><div class="num">${won(net)}원</div></div></div>
    <label class="toggle"><input type="checkbox" id="skip" ${skip ? "checked" : ""}> <span>12/9 모임에 참석하지 않을 예정이에요<small style="display:block;color:var(--soft);font-size:13px">12/23 수료 만찬은 모두 참석하는 것으로 계산해요</small></span></label>
  </section>${k === "pay" ? payCard(m) : k === "get" ? acctCard(m, net) : ""}`;
}

function payCard(m) {
  const p = S.payee || {};
  return `<section class="acct"><div class="row"><span>모임 계좌</span><span class="pill blue">${esc(p.bank || "계좌")}</span></div>
    <div class="big H num">${esc(p.number || "총무에게 문의")}</div>
    <div class="meta">예금주 <b>${esc(p.holder || "-")}</b> &nbsp; 입금자명은 <b>${esc(m.name)}</b>으로</div>
    <div class="btns"><button class="btn" id="copyPay">계좌번호 복사</button></div><div class="msg" id="pmsg"></div></section>`;
}
function acctCard(m, net) {
  const can = !!S.fb;
  const v = S.ledger[m.id]?.number ? S.ledger[m.id] : S.subs[m.id] || (S.mine?.memberId === m.id ? S.mine : {}) || {};
  return `<section class="acct"><div class="row"><span>돌려받을 계좌</span><span class="pill blue num">${won(net)}원</span></div>
    <div class="g2"><label>은행<select id="bank"><option value="">선택</option>${BANKS.map((b) => `<option ${v.bank === b ? "selected" : ""}>${b}</option>`).join("")}</select></label>
    <label>예금주<input id="holder" maxlength="20" value="${esc(v.holder || m.name)}"></label></div>
    <label>계좌번호<input id="acct" inputmode="numeric" maxlength="30" placeholder="숫자와 - 만 입력" value="${esc(v.number || "")}"></label>
    <div class="btns">${can ? '<button class="btn" id="save">계좌 저장</button>' : ""}<button class="btn ${can ? "line" : ""}" id="copyAcct">카톡용 문구 복사</button></div>
    <div class="msg ${S.flash?.id === m.id ? S.flash.cls : ""}" id="amsg">${S.flash?.id === m.id ? esc(S.flash.text) : can ? (v.number ? "저장된 계좌가 있어요. 바꾸려면 다시 저장하세요." : "저장한 계좌는 총무에게만 보여요.") : "지금은 저장할 수 없어요. 문구를 복사해 총무에게 카톡으로 보내 주세요."}</div></section>`;
}

async function copy(text, el) {
  try { await navigator.clipboard.writeText(text); el.classList.remove("err"); el.classList.add("ok"); el.textContent = "복사했어요. 카톡에 붙여넣기 하세요."; }
  catch (e) { el.textContent = "복사가 막혀 있어요. 아래 문구를 길게 눌러 복사하세요."; const t = document.createElement("textarea"); t.value = text; el.append(t); t.select(); }
}
const readForm = () => ({ bank: $("bank").value, number: $("acct").value.replace(/[^\d-]/g, "").slice(0, 30), holder: $("holder").value.trim().slice(0, 20) });

$("q").addEventListener("input", renderNames);
$("names").addEventListener("click", (e) => {
  const b = e.target.closest("button[data-id]"); if (!b) return;
  S.sel = b.dataset.id; S.flash = null; renderNames(); renderRes();
  $("res").scrollIntoView({ behavior: "smooth", block: "start" });
});
$("res").addEventListener("change", (e) => { if (e.target.id === "skip") { S.skip[S.sel] = e.target.checked; renderNames(); renderRes(); renderAdmin(); } });
$("res").addEventListener("click", async (e) => {
  const m = M.find((x) => x.id === S.sel); if (!m) return;
  if (e.target.id === "copyPay") { const p = S.payee || {}; copy(`${p.bank} ${p.number} (${p.holder})`, $("pmsg")); }
  const msg = $("amsg");
  if (e.target.id === "copyAcct") {
    const f = readForm(), { net } = calc(m, skipOf(m));
    copy(`[3교시 12월 정산 환급계좌]\n이름: ${m.name}\n돌려받을 금액: ${won(net)}원\n은행: ${f.bank || "-"}\n계좌번호: ${f.number || "-"}\n예금주: ${f.holder || "-"}${skipOf(m) ? "\n12/9 모임 불참 예정" : ""}`, msg);
  }
  if (e.target.id === "save") {
    const f = readForm();
    if (!f.bank || !/^[0-9-]{8,30}$/.test(f.number) || f.number.replace(/\D/g, "").length < 8) { msg.className = "msg err"; msg.textContent = "은행과 계좌번호를 확인해 주세요."; return; }
    if (!f.holder) { msg.className = "msg err"; msg.textContent = "예금주를 입력해 주세요."; return; }
    e.target.disabled = true;
    try {
      const { auth, db, fs, au } = S.fb;
      if (!auth.currentUser) await au.signInAnonymously(auth);
      const uid = auth.currentUser.uid;
      const data = { memberId: m.id, ...f, skip: !!skipOf(m), at: fs.serverTimestamp() };
      await fs.setDoc(fs.doc(db, "accounts", uid), data);
      S.mine = { ...data, at: Date.now() };
      S.flash = { id: m.id, cls: "ok", text: "저장했어요. 총무가 확인 후 송금해요." }; renderRes();
    } catch (err) {
      console.error(err);
      S.flash = { id: m.id, cls: "err", text: "저장하지 못했어요. 카톡용 문구를 복사해 총무에게 보내 주세요." }; renderRes();
    } finally { if (e.target.isConnected) e.target.disabled = false; }
  }
});

/* ---------- 총무 화면 ---------- */
function rows() {
  return M.map((m) => {
    const skip = skipOf(m), { net } = calc(m, skip), led = S.ledger[m.id] || {}, sub = S.subs[m.id];
    const acc = led.number ? { ...led, src: "총무 입력" } : sub ? { ...sub, src: "본인 입력" } : null;
    return { m, net, skip, acc, done: !!led.done };
  });
}
function renderAdmin() {
  const el = $("admin");
  if (!S.admin) { el.hidden = true; el.innerHTML = ""; return; }
  el.hidden = false;
  const R = rows(), inn = R.filter((r) => r.net > 0), out = R.filter((r) => r.net < 0);
  const sIn = inn.reduce((a, r) => a + r.net, 0), sOut = -out.reduce((a, r) => a + r.net, 0), p = S.payee || {};
  const focus = document.activeElement?.id;
  el.innerHTML = `<section class="card"><div class="top" style="margin-bottom:16px"><span class="brand">총무 화면</span><span class="pill dark">${esc(S.user?.email || "")}</span></div>
  <div class="kpis"><div><small>받을 돈 · ${inn.length}명</small><b class="H num" style="color:var(--blue)">+${won(sIn)}</b></div><div><small>돌려줄 돈 · ${out.length}명</small><b class="H num" style="color:var(--orange)">−${won(sOut)}</b></div>
   <div><small>현재 잔액 (반납 전)</small><b class="H num">${won(BASE)}</b></div><div><small>정산 후 예상 잔액</small><b class="H num">${won(BASE + sIn - sOut)}</b></div></div>
  <div class="set"><label>12월 회비(원)<input id="sD" inputmode="numeric" value="${S.D}"></label>
    <label>입금 은행<select id="sB">${BANKS.map((b) => `<option ${p.bank === b ? "selected" : ""}>${b}</option>`).join("")}</select></label>
    <label>계좌번호<input id="sN" inputmode="numeric" value="${esc(p.number || "")}"></label><label>예금주<input id="sH" value="${esc(p.holder || "")}"></label></div>
  <div class="btns"><button class="btn" id="sSave">설정 저장</button><button class="btn line" id="cpOut">송금 목록 복사</button><button class="btn line" id="cpIn">입금 요청 목록 복사</button><button class="btn line" id="logout">로그아웃</button></div><div class="amsg" id="smsg"></div>
  <div class="scroll"><table class="adm"><thead><tr><th>이름</th><th style="text-align:right">결과</th><th>12/9</th><th>돌려줄 계좌</th><th>처리</th><th></th></tr></thead><tbody>
  ${R.map((r) => {
    const ed = S.editing === r.m.id, a = r.acc;
    return `<tr class="${r.done ? "done" : ""}"><td>${esc(r.m.name)}</td>
    <td class="n num ${r.net > 0 ? "p" : r.net < 0 ? "m" : ""}">${r.net > 0 ? "입금 +" : r.net < 0 ? "환급 −" : ""}${won(r.net)}</td>
    <td>${r.skip ? '<span class="pill gray">12/9 불참</span>' : ""}</td>
    <td>${ed ? `<div class="g2"><select id="eB"><option value="">은행</option>${BANKS.map((b) => `<option ${a && a.bank === b ? "selected" : ""}>${b}</option>`).join("")}</select><input id="eN" placeholder="계좌번호" value="${esc(a?.number || "")}"></div><input id="eH" placeholder="예금주" value="${esc(a?.holder || r.m.name)}" style="margin-top:6px"><label class="toggle"><input type="checkbox" id="eS" ${r.skip ? "checked" : ""}>12/9 불참</label>`
      : a ? `${esc(a.bank)} ${esc(a.number)} <small style="color:var(--soft)">${esc(a.holder)} · ${a.src}</small>` : r.net < 0 ? '<span style="color:var(--faint)">미수집</span>' : ""}</td>
    <td>${r.net !== 0 ? `<label class="toggle"><input type="checkbox" data-done="${r.m.id}" ${r.done ? "checked" : ""}>${r.net > 0 ? "입금 확인" : "송금 완료"}</label>` : ""}</td>
    <td>${ed ? `<button data-esave="${r.m.id}">저장</button> <button data-ecancel>취소</button>` : `<button data-edit="${r.m.id}">${r.net < 0 ? "계좌 입력" : "편집"}</button>`}</td></tr>`;
  }).join("")}
  </tbody></table></div></section>`;
  if (focus && $(focus) && S.editing) $(focus).focus();
}
async function saveLedger(id, patch) {
  const { db, fs } = S.fb;
  await fs.setDoc(fs.doc(db, "ledger", id), { ...patch, at: fs.serverTimestamp() }, { merge: true });
}
$("admin").addEventListener("click", async (e) => {
  const t = e.target, smsg = $("smsg");
  try {
    if (t.id === "sSave") {
      const D = parseInt($("sD").value.replace(/\D/g, ""), 10);
      if (!(D >= 0)) { smsg.className = "amsg err"; smsg.textContent = "회비 금액을 확인해 주세요."; return; }
      const { db, fs } = S.fb;
      await fs.setDoc(fs.doc(db, "config", "settings"), { dues: D, payee: { bank: $("sB").value, number: $("sN").value.replace(/[^\d-]/g, ""), holder: $("sH").value.trim() } });
      smsg.className = "amsg ok"; smsg.textContent = "저장했어요. 모든 사람 화면에 반영돼요.";
    }
    if (t.id === "cpOut") copy(rows().filter((r) => r.net < 0 && !r.done).map((r) => `${r.m.name}\t${won(r.net)}원\t${r.acc ? `${r.acc.bank} ${r.acc.number} (${r.acc.holder})` : "계좌 미수집"}`).join("\n") || "남은 송금 없음", smsg);
    if (t.id === "cpIn") { const p = S.payee || {}; copy(`[3교시 12월 회비 정산]\n12월 회비 ${won(S.D)}원에서 10·11월 미참 환급을 뺀 금액이에요.\n입금: ${p.bank} ${p.number} (${p.holder})\n\n` + rows().filter((r) => r.net > 0 && !r.done).map((r) => `${r.m.name} ${won(r.net)}원`).join("\n"), smsg); }
    if (t.id === "logout") { await S.fb.au.signOut(S.fb.auth); }
    if (t.dataset.edit) { S.editing = t.dataset.edit; renderAdmin(); }
    if (t.dataset.ecancel !== undefined) { S.editing = null; renderAdmin(); }
    if (t.dataset.esave) {
      const id = t.dataset.esave; t.disabled = true;
      await saveLedger(id, { bank: $("eB").value, number: $("eN").value.replace(/[^\d-]/g, ""), holder: $("eH").value.trim(), skip: $("eS").checked });
      S.editing = null; renderAdmin();
    }
  } catch (err) { console.error(err); if (smsg) { smsg.className = "amsg err"; smsg.textContent = "저장하지 못했어요: " + (err?.code || "오류"); } }
});
$("admin").addEventListener("change", async (e) => {
  const id = e.target.dataset.done; if (!id) return;
  try { await saveLedger(id, { done: e.target.checked }); } catch (err) { e.target.checked = !e.target.checked; }
});

/* ---------- Firebase 연결 ---------- */
function rerender() { renderNames(); renderRes(); renderAdmin(); }
rerender();

function stopAdmin() { S.unsubs.forEach((u) => u()); S.unsubs = []; S.admin = false; S.subs = {}; S.ledger = {}; }

async function startAdmin() {
  const { db, fs } = S.fb;
  stopAdmin();
  // ledger 를 읽을 수 있으면 총무(firestore.rules 의 관리자 이메일)로 판단
  S.unsubs.push(fs.onSnapshot(fs.collection(db, "ledger"), (q) => {
    const by = {}; q.docs.forEach((d) => { by[d.id] = d.data(); });
    const first = !S.admin;
    S.ledger = by; S.admin = true; rerender();
    if (first) { authMsg("총무로 로그인했어요. 아래에 총무 화면이 열렸어요."); $("admin").scrollIntoView({ behavior: "smooth", block: "start" }); }
    if (S.unsubs.length === 1) {
      S.unsubs.push(fs.onSnapshot(fs.collection(db, "accounts"), (qa) => {
        const sb = {};
        qa.docs.forEach((d) => { const v = d.data(); if (!v?.memberId) return; if (!sb[v.memberId] || ms(v.at) > ms(sb[v.memberId].at)) sb[v.memberId] = v; });
        S.subs = sb; rerender();
      }, (err) => console.error(err)));
    }
  }, (err) => {
    console.error(err); S.admin = false; rerender();
    authMsg(`${S.user?.email || "이 계정"}으로 로그인했지만 총무 데이터를 읽을 수 없어요. ① firestore.rules의 이메일이 이 계정과 같은지, ② 규칙을 배포했는지(firebase deploy --only firestore:rules) 확인해 주세요. (${err?.code || "오류"})`, true);
  }));
}

async function initFirebase() {
  if (FB_PLACEHOLDER) { $("mode").textContent = "계산 전용 모드 (Firebase 설정 전) — 계좌는 카톡 문구로 보내 주세요."; return; }
  try {
    const [app, au, fs] = await Promise.all([import(`${SDK}/firebase-app.js`), import(`${SDK}/firebase-auth.js`), import(`${SDK}/firebase-firestore.js`)]);
    const fapp = app.initializeApp(firebaseConfig);
    const auth = au.getAuth(fapp), db = fs.getFirestore(fapp);
    S.fb = { auth, db, au, fs };
    rerender();

    au.getRedirectResult(auth).catch((err) => { console.error(err); authMsg(authErrText(err), true); });

    fs.onSnapshot(fs.doc(db, "config", "settings"), (s) => {
      const d = s.exists() ? s.data() : null;
      if (d) { if (Number.isFinite(d.dues)) S.D = d.dues; if (d.payee?.number) S.payee = d.payee; }
      rerender();
    }, (err) => console.error(err));

    au.onAuthStateChanged(auth, async (user) => {
      S.user = user;
      $("adminBtn").textContent = user && !user.isAnonymous ? "총무 로그아웃" : "총무 로그인";
      if (user && !user.isAnonymous) startAdmin(); else { stopAdmin(); rerender(); }
      if (user) {
        try { const s = await fs.getDoc(fs.doc(db, "accounts", user.uid)); if (s.exists()) { S.mine = s.data(); rerender(); } } catch (_) { /* 본인 문서 없음 */ }
      }
    });
  } catch (err) {
    console.error(err);
    S.fb = null; S.fbError = err?.code || err?.message || "연결 실패";
    $("mode").textContent = "서버에 연결하지 못했어요 — 계좌는 카톡 문구로 보내 주세요."; rerender();
  }
}

// 총무 로그인 버튼: Firebase 로딩과 상관없이 바로 반응하도록 먼저 연결
$("adminBtn").addEventListener("click", async () => {
  if (FB_PLACEHOLDER) { authMsg("firebase-config.js가 아직 설정 전이라 로그인할 수 없어요.", true); return; }
  if (IN_APP) {
    authMsg("카카오톡 같은 앱 안의 브라우저에서는 Google이 로그인을 막아요. 크롬이나 사파리(기본 브라우저)로 열어 주세요.", true);
    if (/KAKAOTALK/i.test(UA)) location.href = "kakaotalk://web/openExternal?url=" + encodeURIComponent(location.href);
    return;
  }
  if (!S.fb) { authMsg(S.fbError ? `서버에 연결하지 못했어요 (${S.fbError}). 새로고침 후 다시 시도해 주세요.` : "서버에 연결하는 중이에요. 잠시 후 다시 눌러 주세요.", !!S.fbError); return; }
  const { auth, au } = S.fb;
  if (S.user && !S.user.isAnonymous) { await au.signOut(auth); authMsg("로그아웃했어요."); return; }
  const provider = new au.GoogleAuthProvider();
  provider.setCustomParameters({ prompt: "select_account" });
  authMsg("Google 로그인 창을 여는 중이에요…");
  try {
    await au.signInWithPopup(auth, provider);
    authMsg("로그인했어요. 총무 권한을 확인하는 중이에요…");
  } catch (err) {
    console.error(err);
    if (err?.code === "auth/popup-blocked" || err?.code === "auth/operation-not-supported-in-this-environment") {
      authMsg("팝업이 막혀서 Google 로그인 페이지로 이동해요…");
      try { await au.signInWithRedirect(auth, provider); } catch (e2) { console.error(e2); authMsg(authErrText(e2), true); }
      return;
    }
    authMsg(authErrText(err), true);
  }
});
initFirebase();
