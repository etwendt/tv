(() => {
  const TZ = "America/Chicago";
  const KEY = "binge-departures-v1";
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  const todayISO = () =>
    new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
  const dayNum = (iso) => Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10)) / 864e5;
  const fmt = (iso, opts) =>
    new Date(Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10), 12))
      .toLocaleDateString("en-US", { timeZone: "UTC", ...opts });
  const longDate = (iso) => fmt(iso, { weekday: "short", month: "short", day: "numeric", year: "numeric" });

  const load = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } };
  const save = (s) => { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* private mode */ } };

  const calIcon =
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><rect x="3.5" y="5" width="17" height="15" rx="2"/><path d="M3.5 10h17M8 3v4M16 3v4M12 13v5M9.5 15.5h5"/></svg>';

  let state = load();
  let shows = [];
  let today = todayISO();
  let flipped = false;

  function enrich(s) {
    const drops = [...s.drops].sort((a, b) => a.date.localeCompare(b.date));
    const total = drops.reduce((n, d) => n + d.eps, 0);
    const out = drops.filter((d) => d.date <= today).reduce((n, d) => n + d.eps, 0);
    const finale = drops[drops.length - 1].date;
    const nextDrop = drops.find((d) => d.date > today);
    const daysLeft = Math.max(0, dayNum(finale) - dayNum(today));
    return { ...s, total, out, finale, nextDrop, daysLeft, ready: daysLeft === 0 };
  }

  function flapsFor(row, text) {
    const wrap = row.querySelector(".flaps");
    wrap.textContent = "";
    [...text].forEach((ch) => {
      const f = document.createElement("span");
      f.className = "flap";
      f.dataset.final = ch;
      f.textContent = ch;
      wrap.appendChild(f);
    });
    return wrap;
  }

  function spin(wrap) {
    if (reduce) return;
    const pool = wrap.classList.contains("flaps--go") ? "ABCDEFGHIJKLMNOPQRSTUVWXYZ" : "0123456789";
    wrap.querySelectorAll(".flap").forEach((f, i) => {
      let n = 6 + i * 3;
      const tick = () => {
        if (n-- <= 0) { f.textContent = f.dataset.final; f.classList.remove("is-flipping"); return; }
        f.textContent = pool[Math.floor(Math.random() * pool.length)];
        f.classList.remove("is-flipping"); void f.offsetWidth; f.classList.add("is-flipping");
        setTimeout(tick, 70);
      };
      tick();
    });
  }

  function ics(list) {
    const stamp = new Date().toISOString().replace(/[-:]/g, "").replace(/\.\d+/, "");
    const lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Binge Departures//EN", "CALSCALE:GREGORIAN"];
    list.forEach((s) => {
      const d = s.finale.replace(/-/g, "");
      const next = new Date(Date.UTC(+s.finale.slice(0, 4), +s.finale.slice(5, 7) - 1, +s.finale.slice(8, 10) + 1))
        .toISOString().slice(0, 10).replace(/-/g, "");
      lines.push(
        "BEGIN:VEVENT",
        `UID:${s.slug}-s${s.season}@tv.ericwendt.com`,
        `DTSTAMP:${stamp}`,
        `DTSTART;VALUE=DATE:${d}`,
        `DTEND;VALUE=DATE:${next}`,
        `SUMMARY:${s.title} S${s.season} is binge-ready`,
        `DESCRIPTION:Finale drops today on ${s.network}. All ${s.total} episodes are out.`,
        "BEGIN:VALARM", "TRIGGER:PT9H", "ACTION:DISPLAY", `DESCRIPTION:${s.title} is ready to binge`, "END:VALARM",
        "END:VEVENT"
      );
    });
    lines.push("END:VCALENDAR");
    return lines.join("\r\n");
  }

  function download(name, text) {
    const url = URL.createObjectURL(new Blob([text], { type: "text/calendar" }));
    const a = Object.assign(document.createElement("a"), { href: url, download: name });
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function buildRow(s, i) {
    const row = document.getElementById("row-tpl").content.firstElementChild.cloneNode(true);
    const status = state[s.slug] || "queued";
    row.style.setProperty("--i", i);
    if (s.ready) row.classList.add("is-ready");
    if (status === "done") row.classList.add("is-done");

    const wrap = s.ready ? flapsFor(row, "GO") : flapsFor(row, String(s.daysLeft).padStart(2, "0"));
    if (s.ready) wrap.classList.add("flaps--go");

    row.querySelector(".show__title").textContent = s.title;
    const meta = row.querySelector(".show__meta");
    meta.append(`Season ${s.season} · ${s.network}`);
    if (s.note) { const b = document.createElement("strong"); b.textContent = ` · ${s.note}`; meta.append(b); }
    if (s.rt) {
      const a = document.createElement("a");
      a.className = "score";
      a.href = s.rt.url; a.target = "_blank"; a.rel = "noopener";
      a.setAttribute("aria-label", `Rotten Tomatoes: critics ${s.rt.critics} percent, audience ${s.rt.audience} percent (opens in a new tab)`);
      a.innerHTML = `<span class="score__k">Critics</span> <b>${s.rt.critics}%</b><span class="score__k">Audience</span> <b>${s.rt.audience}%</b>`;
      row.querySelector(".show").appendChild(a);
    }

    const t = row.querySelector(".finale time");
    t.dateTime = s.finale;
    t.textContent = longDate(s.finale);

    const pips = row.querySelector(".pips");
    for (let n = 0; n < s.total; n++) {
      const p = document.createElement("span");
      p.className = "pip" + (n < s.out ? " is-out" : "");
      pips.appendChild(p);
    }
    row.querySelector(".eps__count").textContent = `${s.out} of ${s.total} out`;

    const fs = row.querySelector(".status");
    fs.querySelector("legend").textContent = `Your status for ${s.title}`;
    fs.querySelectorAll("input").forEach((inp) => {
      inp.name = `status-${s.slug}`;
      inp.checked = inp.value === status;
      inp.addEventListener("change", () => {
        state[s.slug] = inp.value; save(state); render({ keepFocus: `status-${s.slug}`, value: inp.value });
      });
    });

    const cal = row.querySelector(".cal");
    cal.innerHTML = calIcon;
    cal.setAttribute("aria-label", `Add ${s.title} finale to my calendar`);
    cal.title = "Add finale to calendar";
    cal.addEventListener("click", () => download(`${s.slug}-finale.ics`, ics([s])));

    // Accessible summary of the flap readout
    const sr = document.createElement("span");
    sr.className = "sr-only";
    sr.textContent = s.ready ? "Ready to binge now. " : `${s.daysLeft} days until binge-ready. `;
    row.querySelector(".show").prepend(sr);
    return { row, wrap };
  }

  function render(opts = {}) {
    today = todayISO();
    const all = shows.map(enrich);
    const done = all.filter((s) => state[s.slug] === "done");
    const live = all.filter((s) => state[s.slug] !== "done");
    const now = live.filter((s) => s.ready).sort((a, b) => b.finale.localeCompare(a.finale));
    const sched = live.filter((s) => !s.ready).sort((a, b) => a.finale.localeCompare(b.finale));

    const fill = (id, list) => {
      const ol = document.getElementById(id);
      ol.textContent = "";
      const wraps = [];
      list.forEach((s, i) => { const { row, wrap } = buildRow(s, i); ol.appendChild(row); wraps.push(wrap); });
      return wraps;
    };
    const w1 = fill("list-now", now);
    const w2 = fill("list-sched", sched);
    fill("list-done", done.sort((a, b) => a.finale.localeCompare(b.finale)));

    document.getElementById("empty-now").hidden = now.length > 0;
    document.getElementById("empty-sched").hidden = sched.length > 0;
    document.getElementById("done-count").textContent = done.length ? `(${done.length})` : "";
    document.getElementById("toggle-done").hidden = done.length === 0;
    document.getElementById("empty-done").hidden = done.length > 0;
    if (!done.length) { const t = document.getElementById("toggle-done"); document.getElementById("list-done").hidden = true; t.setAttribute("aria-expanded", "false"); t.textContent = "Show finished"; }

    const nextShow = document.getElementById("next-show");
    const nextWhen = document.getElementById("next-when");
    if (sched.length) {
      const n = sched[0];
      nextShow.textContent = n.title;
      nextWhen.textContent = n.daysLeft === 1 ? "Boards tomorrow" : `Boards in ${n.daysLeft} days · ${fmt(n.finale, { month: "short", day: "numeric" })}`;
    } else {
      nextShow.textContent = "All clear";
      nextWhen.textContent = "Everything on the board is out.";
    }

    if (!flipped) { [...w1, ...w2].forEach(spin); flipped = true; setTimeout(() => document.getElementById("board").classList.add("is-settled"), 1200); }

    if (opts.keepFocus) {
      const el = document.querySelector(`input[name="${opts.keepFocus}"][value="${opts.value}"]`);
      if (el) el.focus();
    }
  }

  const toggle = document.getElementById("toggle-done");
  toggle.addEventListener("click", () => {
    const list = document.getElementById("list-done");
    const open = toggle.getAttribute("aria-expanded") === "true";
    list.hidden = open;
    toggle.setAttribute("aria-expanded", String(!open));
    toggle.textContent = open ? "Show finished" : "Hide finished";
  });

  document.getElementById("cal-all").addEventListener("click", () => {
    const upcoming = shows.map(enrich).filter((s) => !s.ready);
    download("binge-finales.ics", ics(upcoming.length ? upcoming : shows.map(enrich)));
  });

  // Ambient motion: TV flicker (CSS) and popcorn on the baggage carousel (JS)
  const MKEY = "binge-departures-motion";
  const motionBtn = document.getElementById("motion-toggle");
  let motionOn = !reduce;
  try { const v = localStorage.getItem(MKEY); if (v) motionOn = v === "on"; } catch {}
  const applyMotion = () => {
    document.documentElement.classList.toggle("motion-off", !motionOn);
    motionBtn.setAttribute("aria-pressed", String(!motionOn));
    motionBtn.textContent = motionOn ? "Pause motion" : "Play motion";
  };
  motionBtn.addEventListener("click", () => {
    motionOn = !motionOn; applyMotion();
    try { localStorage.setItem(MKEY, motionOn ? "on" : "off"); } catch {}
    if (motionOn) requestAnimationFrame(loop);
  });
  applyMotion();

  const PTS = [[92,229],[145,244],[210,247],[270,241],[325,231],[380,215],[430,194],[470,170],[495,145],[507,120],[505,97],[490,78],[465,62],[440,50],[410,44],[380,47],[345,54],[300,61],[242,72],[205,81],[150,102],[100,134],[65,175],[65,205]];
  // Catmull-Rom sample into an even-speed track
  const track = [];
  for (let i = 0; i < PTS.length; i++) {
    const p0 = PTS[(i - 1 + PTS.length) % PTS.length], p1 = PTS[i], p2 = PTS[(i + 1) % PTS.length], p3 = PTS[(i + 2) % PTS.length];
    for (let t = 0; t < 1; t += 0.05) {
      const t2 = t * t, t3 = t2 * t;
      const f = (a, b, c, d) => 0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
      track.push([f(p0[0], p1[0], p2[0], p3[0]), f(p0[1], p1[1], p2[1], p3[1])]);
    }
  }
  const dist = [0];
  for (let i = 1; i <= track.length; i++) { const a = track[i - 1], b = track[i % track.length]; dist.push(dist[i - 1] + Math.hypot(b[0] - a[0], b[1] - a[1])); }
  const total = dist[dist.length - 1];
  const pc = document.getElementById("popcorn"), back = document.getElementById("pc-back"), front = document.getElementById("pc-front");
  const LOOP_MS = 20000;
  let phase = 4 / PTS.length, last = 0;
  function place(u) {
    const target = u * total; let i = 1;
    while (dist[i] < target) i++;
    const k = (target - dist[i - 1]) / (dist[i] - dist[i - 1]);
    const a = track[i - 1], b = track[i % track.length];
    const x = a[0] + (b[0] - a[0]) * k, y = a[1] + (b[1] - a[1]) * k;
    const sc = 0.88 + 0.36 * Math.min(1, Math.max(0, (y - 44) / 203));
    pc.setAttribute("transform", `translate(${x.toFixed(1)} ${y.toFixed(1)}) scale(${sc.toFixed(3)})`);
    const behind = y < 190 - (x - 65) * 0.181;
    const want = behind ? back : front;
    if (pc.parentNode !== want) want.appendChild(pc);
  }
  function loop(ts) {
    if (!motionOn) { last = 0; return; }
    if (last) phase = (phase + (ts - last) / LOOP_MS) % 1;
    last = ts; place(phase);
    requestAnimationFrame(loop);
  }
  place(phase);
  if (motionOn) requestAnimationFrame(loop);

  fetch("shows.json", { cache: "no-cache" })
    .then((r) => r.json())
    .then((data) => {
      shows = data.shows;
      document.getElementById("updated").textContent = fmt(data.updated, { month: "long", day: "numeric", year: "numeric" });
      if (data.scoresUpdated) document.getElementById("scores-updated").textContent = fmt(data.scoresUpdated, { month: "short", day: "numeric" });
      render();
      // Roll the board over at midnight if the tab stays open
      setInterval(() => { if (todayISO() !== today) render(); }, 60000);
    })
    .catch(() => {
      document.getElementById("empty-sched").hidden = false;
      document.getElementById("empty-sched").textContent = "Couldn't load the board. Refresh to try again.";
    });
})();
