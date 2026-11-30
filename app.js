/*
 * RadSync
 * © Dr. Shreyasee Karmakar. All rights reserved.
 */

const STORAGE_KEY = "radsync_data_v1";
const ROLE_KEY = "radsync_role";
const REPORT_BY_KEY = "radsync_report_by";
const DEFAULT_TARGET_MIN = 45;
const OVERDUE_AFTER_MIN = 15;

const TYPES = {
  treatment: {
    list: "Treatment", verb: "Treatment", arrived: "Arrived", busy: "On couch",
    doneToday: "Treated today", done: "Treated", arrivalCol: "Arrival Time", hasBladder: true
  },
  simulation: {
    list: "Simulation", verb: "Simulation", arrived: "Arrived", busy: "On couch",
    doneToday: "Simulated today", done: "Simulated", arrivalCol: "Arrival Time", hasBladder: true
  },
  blood: {
    list: "Blood product irradiation", verb: "Irradiation", arrived: "Received", busy: "Irradiating",
    doneToday: "Irradiated today", done: "Irradiated", arrivalCol: "Received Time", hasBladder: false
  }
};
const STATUS_ORDER = { arrived: 0, treating: 1, waiting: 2, done: 3 };

const $ = id => document.getElementById(id);
const form = $("patientForm");
const boards = document.querySelectorAll("tbody[data-type]");

const pad = n => String(n).padStart(2, "0");
const todayKey = () => new Date().toLocaleDateString("en-CA");
const hhmm = ts => { const d = new Date(ts); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };
const fmtDay = key => new Date(`${key}T00:00`).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
const newId = () => (crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`);
const escapeHtml = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const typeOf = p => (TYPES[p.type] ? p.type : "treatment");
const isNewToday = p => p.addedOn === todayKey() && typeOf(p) !== "blood";
const concludesToday = p => p.concludedOn === todayKey();

function fmtDuration(totalSecs) {
  const h = Math.floor(totalSecs / 3600);
  const m = Math.floor((totalSecs % 3600) / 60);
  const s = totalSecs % 60;
  return h ? `${h}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`;
}

function fmtMinutes(mins) {
  if (mins == null) return "—";
  return mins >= 60 ? `${Math.floor(mins / 60)} h ${mins % 60} min` : `${mins} min`;
}

function statusLabel(p) {
  const t = TYPES[typeOf(p)];
  return { waiting: "Not arrived", arrived: t.arrived, treating: t.busy, done: t.doneToday }[p.status];
}

/* ---------- Data ---------- */
function resetDay(data) {
  data.day = todayKey();
  data.patients.forEach(p => {
    p.status = "waiting";
    p.arrivedAt = p.startedAt = p.doneAt = p.waterEnd = null;
  });
}

function load() {
  let data;
  try { data = JSON.parse(localStorage.getItem(STORAGE_KEY)); } catch { data = null; }
  if (!data || !Array.isArray(data.patients)) data = { day: todayKey(), patients: [] };
  if (data.day !== todayKey()) {
    resetDay(data);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  }
  return data;
}

let state = load();
let role = localStorage.getItem(ROLE_KEY) === "technologist" ? "technologist" : "reception";

function save() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  render();
}

const findPatient = el => state.patients.find(p => p.id === el.closest("tr")?.dataset.id);

/* ---------- Rendering ---------- */
function bladderCell(p) {
  if (!p.bladder) return `<span class="muted">—</span>`;
  return `
    <div class="bladder">
      <div class="bladder-inputs">
        <label>Water finished at
          <input type="time" data-act="water" value="${p.waterEnd ? hhmm(p.waterEnd) : ""}" />
        </label>
        <button type="button" class="mini" data-act="waterNow" title="Set to current time">Now</button>
        <label class="target-label">Ready after
          <input type="number" data-act="target" min="5" max="180" value="${p.target}" /> min
        </label>
      </div>
      <div class="timer" data-water="${p.waterEnd || ""}" data-target="${p.target}"
           data-stop="${p.startedAt || ""}" data-verb="${TYPES[typeOf(p)].verb}"></div>
    </div>`;
}

function actionButtons(p) {
  const type = typeOf(p);
  const t = TYPES[type];
  const b = (act, text, cls = "") => `<button type="button" class="btn-act ${cls}" data-act="${act}">${text}</button>`;
  const lastFx = type === "treatment" && (!p.concludedOn || concludesToday(p))
    ? b("lastFx", concludesToday(p) ? "Undo last fraction" : "Last fraction today", "last")
    : "";
  if (role === "reception") {
    const main = p.status === "waiting" ? b("arrive", `Mark ${t.arrived.toLowerCase()}`, "go")
      : p.status === "arrived" ? b("unarrive", "Undo")
      : "";
    return main + b("edit", "Edit") + lastFx + b("remove", "Remove", "danger");
  }
  const main = {
    waiting: `<span class="muted small">Not yet ${t.arrived.toLowerCase()}</span>`,
    arrived: b("start", `Start ${t.verb.toLowerCase()}`, "go"),
    treating: b("done", `${t.verb} done`, "go") + b("unstart", "Back to waiting"),
    done: b("undoDone", "Undo")
  }[p.status];
  return main + lastFx;
}

function nameTags(p) {
  const tags = [];
  if (isNewToday(p)) tags.push(`<span class="tag tag-new">New today</span>`);
  if (concludesToday(p)) tags.push(`<span class="tag tag-last">Last fraction today</span>`);
  else if (p.concludedOn) tags.push(`<span class="tag tag-ended">Course completed ${fmtDay(p.concludedOn)}, please remove</span>`);
  return tags.join("");
}

function row(p, i) {
  const when = {
    waiting: "",
    arrived: `at ${hhmm(p.arrivedAt)}`,
    treating: `since ${hhmm(p.startedAt)}`,
    done: `at ${hhmm(p.doneAt)}`
  }[p.status];
  return `
    <tr class="st-${p.status}${isNewToday(p) ? " is-new" : ""}" data-id="${p.id}">
      <td>${i + 1}</td>
      <td class="name">${escapeHtml(p.name)}${nameTags(p)}</td>
      <td>${escapeHtml(p.uhid)}</td>
      <td>${p.age}</td>
      <td>${escapeHtml(p.gender)}</td>
      <td><span class="badge b-${p.status}">${statusLabel(p)}</span><span class="time">${when}</span></td>
      ${TYPES[typeOf(p)].hasBladder ? `<td>${bladderCell(p)}</td>` : ""}
      <td>${actionButtons(p)}</td>
    </tr>`;
}

function renderSummary() {
  const c = { waiting: 0, arrived: 0, treating: 0, done: 0 };
  state.patients.forEach(p => c[p.status]++);
  const count = type => state.patients.filter(p => typeOf(p) === type).length;
  const tiles = [
    ["total", count("treatment"), "On treatment"],
    ["sim", count("simulation"), "Simulation"],
    ["blood", count("blood"), "Blood products"],
    ["new", state.patients.filter(isNewToday).length, "New today"],
    ["arrived", c.arrived, "Arrived, waiting"],
    ["treating", c.treating, "On couch / irradiating"],
    ["done", c.done, "Completed today"],
    ["waiting", c.waiting, "Not arrived yet"]
  ];
  $("summary").innerHTML = tiles.map(([k, n, label]) => `<div class="stat s-${k}"><b>${n}</b><span>${label}</span></div>`).join("");
  document.title = c.arrived ? `(${c.arrived}) RadSync` : "RadSync";
}

const EMPTY_TEXT = {
  treatment: "No patients on treatment yet. Reception can add them using the form above.",
  simulation: "No simulation patients yet. Reception can add them using the form above (choose List: Simulation).",
  blood: "No blood products yet. Reception can add them using the form above (choose List: Blood product irradiation)."
};

function render() {
  document.body.className = `role-${role}`;
  document.querySelectorAll("[data-role]").forEach(b => b.classList.toggle("active", b.dataset.role === role));

  const q = $("search").value.trim().toLowerCase();
  boards.forEach(tbody => {
    const type = tbody.dataset.type;
    const all = state.patients.filter(p => typeOf(p) === type);
    const list = all.filter(p => !q || p.name.toLowerCase().includes(q) || p.uhid.toLowerCase().includes(q));
    if (role === "technologist") {
      list.sort((a, b) => STATUS_ORDER[a.status] - STATUS_ORDER[b.status]
        || (a.arrivedAt || 0) - (b.arrivedAt || 0)
        || a.name.localeCompare(b.name));
    } else {
      list.sort((a, b) => a.name.localeCompare(b.name));
    }
    $(`count-${type}`).textContent = `(${all.length})`;
    const cols = TYPES[type].hasBladder ? 8 : 7;
    const empty = all.length ? "No patient matches your search." : EMPTY_TEXT[type];
    tbody.innerHTML = list.length ? list.map(row).join("") : `<tr><td colspan="${cols}" class="empty">${empty}</td></tr>`;
  });

  renderSummary();
  tick();
}

/* ---------- Clock & bladder timers (every second) ---------- */
function tick() {
  const now = new Date();
  $("clockTime").textContent = now.toLocaleTimeString("en-GB");
  $("clockDate").textContent = now.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "short", year: "numeric" });

  if (state.day !== todayKey()) { resetDay(state); save(); return; }

  document.querySelectorAll(".timer").forEach(el => {
    const water = Number(el.dataset.water);
    const targetSecs = Number(el.dataset.target) * 60;
    if (!water) {
      el.className = "timer t-none";
      el.textContent = "Enter the time the patient finished drinking water";
      return;
    }
    const stop = Number(el.dataset.stop);
    const secs = Math.floor(((stop || now) - water) / 1000);
    if (stop) {
      el.className = "timer t-stopped";
      el.innerHTML = `<span class="elapsed">${fmtDuration(Math.max(0, secs))}</span><span class="tlabel">${el.dataset.verb} started at ${hhmm(stop)}</span>`;
      return;
    }
    if (secs < 0) {
      el.className = "timer t-drinking";
      el.textContent = `Still drinking, finishes in ${fmtDuration(-secs)}`;
      return;
    }
    let cls, label;
    if (secs < targetSecs) {
      cls = "filling";
      label = `Filling, ready in ${fmtDuration(targetSecs - secs)}`;
    } else if (secs < targetSecs + OVERDUE_AFTER_MIN * 60) {
      cls = "ready";
      label = "Bladder ready";
    } else {
      cls = "over";
      label = "Over time, check patient comfort";
    }
    const pct = Math.min(100, (secs / targetSecs) * 100);
    el.className = `timer t-${cls}`;
    el.innerHTML = `<span class="elapsed">${fmtDuration(secs)}</span><span class="tlabel">${label}</span><span class="bar"><span style="width:${pct}%"></span></span>`;
  });
}

/* ---------- Board actions ---------- */
function onBoardClick(e) {
  const btn = e.target.closest("button[data-act]");
  if (!btn) return;
  const p = findPatient(btn);
  if (!p) return;
  const now = Date.now();
  switch (btn.dataset.act) {
    case "arrive":   p.status = "arrived";  p.arrivedAt = now; break;
    case "unarrive": p.status = "waiting";  p.arrivedAt = null; break;
    case "start":    p.status = "treating"; p.startedAt = now; break;
    case "unstart":  p.status = "arrived";  p.startedAt = null; break;
    case "done":     p.status = "done";     p.doneAt = now; break;
    case "undoDone": p.status = "treating"; p.doneAt = null; break;
    case "waterNow": p.waterEnd = now; break;
    case "lastFx":   p.concludedOn = concludesToday(p) ? null : todayKey(); break;
    case "edit":     startEdit(p); return;
    case "remove":
      if (!confirm(`Remove ${p.name} (UHID ${p.uhid}) from the ${TYPES[typeOf(p)].list.toLowerCase()} list?`)) return;
      state.patients = state.patients.filter(x => x !== p);
      break;
    default: return;
  }
  save();
}

function onBoardChange(e) {
  const el = e.target;
  const p = findPatient(el);
  if (!p) return;
  if (el.dataset.act === "water") {
    if (!el.value) {
      p.waterEnd = null;
    } else {
      const [h, m] = el.value.split(":").map(Number);
      const d = new Date();
      d.setHours(h, m, 0, 0);
      p.waterEnd = d.getTime();
    }
  } else if (el.dataset.act === "target") {
    const v = parseInt(el.value, 10);
    p.target = v > 0 ? v : DEFAULT_TARGET_MIN;
  } else {
    return;
  }
  save();
}

boards.forEach(tbody => {
  tbody.addEventListener("click", onBoardClick);
  tbody.addEventListener("change", onBoardChange);
});

/* ---------- Add / edit patient ---------- */
function syncBladderOption() {
  const allowed = TYPES[form.elements.ptype.value].hasBladder;
  form.elements.bladder.disabled = !allowed;
  if (!allowed) form.elements.bladder.checked = false;
}
form.elements.ptype.addEventListener("change", syncBladderOption);

function startEdit(p) {
  const f = form.elements;
  f.editId.value = p.id;
  f.ptype.value = typeOf(p);
  f.pname.value = p.name;
  f.uhid.value = p.uhid;
  f.age.value = p.age;
  f.gender.value = p.gender;
  f.bladder.checked = p.bladder;
  syncBladderOption();
  $("formTitle").textContent = `Edit patient: ${p.name}`;
  $("submitBtn").textContent = "Save changes";
  $("cancelEdit").hidden = false;
  $("addCard").scrollIntoView({ behavior: "smooth" });
  f.pname.focus();
}

function endEdit() {
  form.reset();
  form.elements.editId.value = "";
  syncBladderOption();
  $("formTitle").textContent = "Add patient";
  $("submitBtn").textContent = "Add patient";
  $("cancelEdit").hidden = true;
}

form.addEventListener("submit", e => {
  e.preventDefault();
  const f = form.elements;
  const editId = f.editId.value;
  const type = f.ptype.value;
  const data = {
    type,
    name: f.pname.value.trim(),
    uhid: f.uhid.value.trim(),
    age: parseInt(f.age.value, 10),
    gender: f.gender.value,
    bladder: TYPES[type].hasBladder && f.bladder.checked
  };
  const dup = state.patients.find(p => p.id !== editId && typeOf(p) === type
    && p.uhid.toLowerCase() === data.uhid.toLowerCase());
  if (dup) { alert(`UHID ${data.uhid} is already on the ${TYPES[type].list.toLowerCase()} list (${dup.name}).`); return; }

  if (editId) {
    const p = state.patients.find(x => x.id === editId);
    Object.assign(p, data);
    if (type !== "treatment") p.concludedOn = null;
  } else {
    state.patients.push({
      id: newId(), ...data, addedOn: todayKey(), concludedOn: null,
      status: "waiting", arrivedAt: null, startedAt: null, doneAt: null,
      waterEnd: null, target: DEFAULT_TARGET_MIN
    });
  }
  endEdit();
  save();
});

$("cancelEdit").addEventListener("click", endEdit);

/* ---------- Toolbar ---------- */
document.querySelectorAll("[data-role]").forEach(b => b.addEventListener("click", () => {
  role = b.dataset.role;
  localStorage.setItem(ROLE_KEY, role);
  endEdit();
  render();
}));

$("search").addEventListener("input", render);

$("newDayBtn").addEventListener("click", () => {
  if (!confirm("Start a new day?\nAll patients will be set back to 'Not arrived' and bladder times will be cleared. The patient lists are kept.")) return;
  resetDay(state);
  save();
});

/* ---------- Backup & restore of the patient list ---------- */
const BACKUP_COLUMNS = ["List", "Name", "UHID", "Age", "Gender", "Bladder Protocol", "Bladder Ready After (min)", "Added On", "Course Completed On"];
const csvCell = v => `"${String(v ?? "").replace(/"/g, '""')}"`;

$("backupBtn").addEventListener("click", () => {
  const rows = state.patients.map(p => [
    TYPES[typeOf(p)].list, p.name, p.uhid, p.age, p.gender, p.bladder ? "Yes" : "No", p.target,
    p.addedOn || "", p.concludedOn || ""
  ]);
  const csv = [BACKUP_COLUMNS, ...rows].map(r => r.map(csvCell).join(",")).join("\r\n");
  const blob = new Blob(["\ufeff" + csv], { type: "text/csv;charset=utf-8" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `RadSync_patient_list_${todayKey()}.csv`;
  a.click();
  URL.revokeObjectURL(a.href);
});

function parseCsv(text) {
  const rows = [];
  let row = [], cell = "", quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c !== '"') cell += c;
      else if (text[i + 1] === '"') { cell += '"'; i++; }
      else quoted = false;
    } else if (c === '"') {
      quoted = true;
    } else if (c === ",") {
      row.push(cell); cell = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(cell); rows.push(row); row = []; cell = "";
    } else {
      cell += c;
    }
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows.filter(r => r.some(v => v.trim()));
}

function patientsFromCsv(text) {
  const [header = [], ...rows] = parseCsv(text.replace(/^\ufeff/, ""));
  const col = name => header.findIndex(h => h.trim().toLowerCase() === name.toLowerCase());
  const [iList, iName, iUhid, iAge, iGender, iBladder, iTarget, iAdded, iConcluded] = BACKUP_COLUMNS.map(col);
  if (iName < 0 || iUhid < 0) return null;
  const get = (r, i) => (i >= 0 && r[i] != null ? r[i].trim() : "");
  const dateOrNull = v => (/^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null);
  return rows.map(r => {
    const list = get(r, iList);
    const type = /blood/i.test(list) ? "blood" : /sim/i.test(list) ? "simulation" : "treatment";
    return {
      type,
      name: get(r, iName),
      uhid: get(r, iUhid),
      age: parseInt(get(r, iAge), 10) || "",
      gender: get(r, iGender),
      bladder: TYPES[type].hasBladder && /^y/i.test(get(r, iBladder)),
      target: parseInt(get(r, iTarget), 10) || DEFAULT_TARGET_MIN,
      addedOn: dateOrNull(get(r, iAdded)),
      concludedOn: dateOrNull(get(r, iConcluded))
    };
  }).filter(p => p.name && p.uhid);
}

function patientsFromJson(text) {
  const data = JSON.parse(text);
  return data.app === "RadSync" && Array.isArray(data.patients) ? data.patients : null;
}

$("restoreBtn").addEventListener("click", () => $("restoreFile").click());

$("restoreFile").addEventListener("change", async e => {
  const file = e.target.files[0];
  e.target.value = "";
  if (!file) return;
  let patients;
  try {
    const text = await file.text();
    patients = /\.json$/i.test(file.name) ? patientsFromJson(text) : patientsFromCsv(text);
  } catch { patients = null; }
  if (!patients) { alert("This file is not a RadSync backup."); return; }
  if (!confirm(`Restore ${patients.length} patient(s) from this backup?\nThe current list on this computer will be replaced.`)) return;
  state = {
    day: todayKey(),
    patients: patients.map(p => ({
      ...p, id: p.id || newId(), target: p.target || DEFAULT_TARGET_MIN,
      status: "waiting", arrivedAt: null, startedAt: null, doneAt: null, waterEnd: null
    }))
  };
  save();
});

/* ---------- Daily report (technologist) ---------- */
const minutesBetween = (from, to) => (from && to ? Math.round((to - from) / 60000) : null);
const timeOrDash = ts => (ts ? hhmm(ts) : "—");
const average = nums => (nums.length ? Math.round(nums.reduce((a, b) => a + b, 0) / nums.length) : null);

function reportBladder(p) {
  if (!p.bladder) return "—";
  if (!p.waterEnd) return "Water time not recorded";
  const atStart = minutesBetween(p.waterEnd, p.startedAt);
  return atStart == null
    ? `Water finished ${hhmm(p.waterEnd)}`
    : `Water finished ${hhmm(p.waterEnd)}; ${atStart} min before ${TYPES[typeOf(p)].verb.toLowerCase()}`;
}

function reportStatus(p) {
  const t = TYPES[typeOf(p)];
  const base = { arrived: `${t.arrived}, not started`, treating: `${t.busy}, not completed`, done: t.done }[p.status];
  const notes = [];
  if (isNewToday(p)) notes.push("New patient");
  if (concludesToday(p)) notes.push("Last fraction");
  return notes.length ? `${base}<br><b>${notes.join(", ")}</b>` : base;
}

function seenTable(title, type, patients) {
  const t = TYPES[type];
  const cols = t.hasBladder ? 11 : 10;
  const rows = patients.length ? patients.map((p, i) => `<tr${isNewToday(p) ? ' class="is-new"' : ""}>
      <td>${i + 1}</td>
      <td>${escapeHtml(p.name)}</td>
      <td>${escapeHtml(p.uhid)}</td>
      <td>${p.age} / ${escapeHtml(p.gender)}</td>
      <td>${timeOrDash(p.arrivedAt)}</td>
      <td>${timeOrDash(p.startedAt)}</td>
      <td>${timeOrDash(p.doneAt)}</td>
      <td>${fmtMinutes(minutesBetween(p.arrivedAt, p.startedAt))}</td>
      <td><b>${p.doneAt ? fmtMinutes(minutesBetween(p.arrivedAt, p.doneAt)) : "Not completed"}</b></td>
      ${t.hasBladder ? `<td>${reportBladder(p)}</td>` : ""}
      <td>${reportStatus(p)}</td>
    </tr>`).join("") : `<tr><td colspan="${cols}" class="empty">None today.</td></tr>`;
  return `
    <h3>${title}</h3>
    <table class="report-table">
      <thead>
        <tr>
          <th>#</th><th>Name</th><th>UHID</th><th>Age / Gender</th>
          <th>${t.arrivalCol}</th><th>${t.verb} Started</th><th>${t.verb} Completed</th>
          <th>Waiting Time</th><th>Total Time In Department</th>
          ${t.hasBladder ? "<th>Bladder Protocol</th>" : ""}<th>Status</th>
        </tr>
      </thead>
      <tbody>${rows}</tbody>
    </table>`;
}

function simpleTable(title, patients, emptyText) {
  const rows = patients.length ? patients.map((p, i) => `<tr>
      <td>${i + 1}</td>
      <td>${escapeHtml(p.name)}</td>
      <td>${escapeHtml(p.uhid)}</td>
      <td>${p.age} / ${escapeHtml(p.gender)}</td>
      <td>${TYPES[typeOf(p)].list}</td>
    </tr>`).join("") : `<tr><td colspan="5" class="empty">${emptyText}</td></tr>`;
  return `
    <h3>${title}</h3>
    <table class="report-table">
      <thead><tr><th>#</th><th>Name</th><th>UHID</th><th>Age / Gender</th><th>List</th></tr></thead>
      <tbody>${rows}</tbody>
    </table>`;
}

function buildReport() {
  const now = new Date();
  const ofType = type => state.patients.filter(p => typeOf(p) === type);
  const byArrival = (a, b) => (a.arrivedAt || 0) - (b.arrivedAt || 0);
  const byName = (a, b) => a.name.localeCompare(b.name);
  const seenOf = type => ofType(type).filter(p => p.status !== "waiting").sort(byArrival);
  const seenTx = seenOf("treatment");
  const seenSim = seenOf("simulation");
  const seenBlood = seenOf("blood");
  const patientsSeen = [...seenTx, ...seenSim];
  const newStarted = seenTx.filter(isNewToday);
  const concluding = ofType("treatment").filter(concludesToday).sort(byName);
  const missed = state.patients.filter(p => p.status === "waiting")
    .sort((a, b) => typeOf(a).localeCompare(typeOf(b)) || byName(a, b));

  $("reportMeta").textContent =
    `${getHospital()?.name || ""} · ${now.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric" })} · Generated at ${hhmm(now)}`;

  $("reportSummary").innerHTML = [
    [ofType("treatment").length, "Patients On Treatment"],
    [seenTx.filter(p => p.status === "done").length, "Treated"],
    [newStarted.length, "New Patients Started", "new"],
    [concluding.length, "Patients Concluding Treatment", "last"],
    [ofType("simulation").length, "Simulation Patients"],
    [seenSim.filter(p => p.status === "done").length, "Simulated"],
    [seenBlood.filter(p => p.status === "done").length, "Blood Products Irradiated"],
    [missed.length, "Absent"],
    [fmtMinutes(average(patientsSeen.map(p => minutesBetween(p.arrivedAt, p.startedAt)).filter(m => m != null))), "Average Waiting Time"],
    [fmtMinutes(average(patientsSeen.map(p => minutesBetween(p.arrivedAt, p.doneAt)).filter(m => m != null))), "Average Time In Department"]
  ].map(([n, label, cls = ""]) => `<div class="${cls}"><b>${n}</b><span>${label}</span></div>`).join("");

  $("reportContent").innerHTML =
    seenTable("Treatment Patients Who Arrived Today", "treatment", seenTx) +
    simpleTable("New Patients Started Today", newStarted, "No new patients today.") +
    simpleTable("Patients Concluding Treatment Today", concluding, "No patients concluded treatment today.") +
    seenTable("Simulation Patients Who Arrived Today", "simulation", seenSim) +
    seenTable("Blood Products Received Today", "blood", seenBlood) +
    simpleTable("Absent Patients", missed, "No patients absent today.");

  $("reportBy").value = localStorage.getItem(REPORT_BY_KEY) || "";
  $("report").hidden = false;
  $("report").scrollIntoView({ behavior: "smooth" });
}

$("reportBtn").addEventListener("click", buildReport);
$("printReport").addEventListener("click", () => window.print());
$("closeReport").addEventListener("click", () => { $("report").hidden = true; });
$("reportBy").addEventListener("input", e => localStorage.setItem(REPORT_BY_KEY, e.target.value));

/* ---------- Hospital login ---------- */
const HOSPITAL_KEY = "radsync_hospital";
const SESSION_KEY = "radsync_unlocked";
const GATE_FORMS = ["setupForm", "loginForm", "settingsForm"];

const getHospital = () => { try { return JSON.parse(localStorage.getItem(HOSPITAL_KEY)); } catch { return null; } };
const newSalt = () => [...crypto.getRandomValues(new Uint8Array(16))].map(b => b.toString(16).padStart(2, "0")).join("");

async function hashPassword(password, salt) {
  const bytes = new TextEncoder().encode(`${salt}:${password}`);
  if (crypto.subtle) {
    const digest = await crypto.subtle.digest("SHA-256", bytes);
    return [...new Uint8Array(digest)].map(b => b.toString(16).padStart(2, "0")).join("");
  }
  let h = 2166136261;
  for (const b of bytes) h = Math.imul(h ^ b, 16777619);
  return (h >>> 0).toString(16);
}

const checkPassword = async password => {
  const h = getHospital();
  return h && (await hashPassword(password, h.salt)) === h.hash;
};

async function saveHospital(name, password) {
  const h = getHospital() || {};
  h.name = name;
  if (password) {
    h.salt = newSalt();
    h.hash = await hashPassword(password, h.salt);
  }
  localStorage.setItem(HOSPITAL_KEY, JSON.stringify(h));
  applyHospital();
}

function applyHospital() {
  $("hospitalLabel").textContent = getHospital()?.name || "";
}

function showGate(mode) {
  GATE_FORMS.forEach(id => {
    const f = $(id);
    f.hidden = id !== `${mode}Form`;
    f.reset();
    f.querySelector(".gate-error").hidden = true;
  });
  if (mode === "login") $("loginHospital").textContent = getHospital().name;
  if (mode === "settings") $("settingsForm").elements.hospital.value = getHospital().name;
  document.documentElement.classList.toggle("locked", mode !== "settings");
  $("gate").hidden = false;
  $(`${mode}Form`).querySelector("input").focus();
}

function hideGate() {
  $("gate").hidden = true;
  document.documentElement.classList.remove("locked");
}

function gateError(formEl, message) {
  const el = formEl.querySelector(".gate-error");
  el.textContent = message;
  el.hidden = false;
}

$("setupForm").addEventListener("submit", async e => {
  e.preventDefault();
  const f = e.target.elements;
  if (f.pw.value !== f.pw2.value) return gateError(e.target, "The two passwords do not match.");
  await saveHospital(f.hospital.value.trim(), f.pw.value);
  sessionStorage.setItem(SESSION_KEY, "1");
  hideGate();
});

$("loginForm").addEventListener("submit", async e => {
  e.preventDefault();
  if (!(await checkPassword(e.target.elements.pw.value))) {
    e.target.elements.pw.value = "";
    return gateError(e.target, "Incorrect password. Please try again.");
  }
  sessionStorage.setItem(SESSION_KEY, "1");
  hideGate();
});

$("settingsForm").addEventListener("submit", async e => {
  e.preventDefault();
  const f = e.target.elements;
  if (!(await checkPassword(f.current.value))) return gateError(e.target, "Current password is incorrect.");
  if (f.pw.value !== f.pw2.value) return gateError(e.target, "The two new passwords do not match.");
  await saveHospital(f.hospital.value.trim(), f.pw.value);
  hideGate();
  alert("Hospital settings saved.");
});

$("settingsCancel").addEventListener("click", hideGate);
$("settingsBtn").addEventListener("click", () => showGate("settings"));

$("lockBtn").addEventListener("click", () => {
  sessionStorage.removeItem(SESSION_KEY);
  $("report").hidden = true;
  showGate("login");
});

$("forgotBtn").addEventListener("click", () => {
  if (!confirm("Forgot the password?\n\nThe only way to continue is to reset RadSync on this computer. This permanently deletes the patient list stored here.\nYou can load it again afterwards with 'Restore list' if you have a backup file.")) return;
  if (!confirm("Are you sure? This cannot be undone.")) return;
  Object.keys(localStorage).filter(k => k.startsWith("radsync_")).forEach(k => localStorage.removeItem(k));
  sessionStorage.removeItem(SESSION_KEY);
  state = load();
  render();
  applyHospital();
  showGate("setup");
});

/* ---------- Live sync between open windows on this computer ---------- */
function chime() {
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    [660, 880].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.frequency.value = freq;
      osc.connect(gain);
      gain.connect(ctx.destination);
      const t = ctx.currentTime + i * 0.2;
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.exponentialRampToValueAtTime(0.25, t + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.3);
      osc.start(t);
      osc.stop(t + 0.35);
    });
  } catch { /* sound not available */ }
}

window.addEventListener("storage", e => {
  if (e.key === HOSPITAL_KEY) { applyHospital(); return; }
  if (e.key !== STORAGE_KEY) return;
  const arrivedBefore = new Set(state.patients.filter(p => p.status === "arrived").map(p => p.id));
  state = load();
  const newArrival = state.patients.some(p => p.status === "arrived" && !arrivedBefore.has(p.id));
  if (role === "technologist" && newArrival) chime();
  render();
});

document.querySelectorAll(".year").forEach(el => { el.textContent = new Date().getFullYear(); });
render();
setInterval(tick, 1000);

applyHospital();
if (!getHospital()) showGate("setup");
else if (!sessionStorage.getItem(SESSION_KEY)) showGate("login");
