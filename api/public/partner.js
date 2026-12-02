"use strict";
(async () => {
  const app = document.querySelector("#app"),
    error = document.querySelector("#error");
  let token = sessionStorage.getItem("turf-partner") || "",
    data;
  const esc = (v) =>
    String(v ?? "").replace(
      /[&<>"']/g,
      (c) =>
        ({
          "&": "&amp;",
          "<": "&lt;",
          ">": "&gt;",
          '"': "&quot;",
          "'": "&#39;",
        })[c],
    );
  const dollars = (c) =>
    new Intl.NumberFormat(undefined, {
      style: "currency",
      currency: "USD",
    }).format(Number(c || 0) / 100);
  async function api(path, body, method) {
    const r = await fetch("/yard-api/api/partner" + path, {
      method: method || (body ? "POST" : "GET"),
      headers: {
        "Content-Type": "application/json",
        ...(token ? { Authorization: "Bearer " + token } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    const d = await r.json();
    if (!r.ok) throw Error(d.error || "Request failed");
    return d;
  }
  function login() {
    app.innerHTML =
      '<p class="eyebrow">Your partner desk</p><h1>Welcome back.</h1><form id="login"><label>Partner email<input type="email" name="email" required autocomplete="email"></label><button>Email me a sign-in link</button></form><p id="status" role="status"></p>';
    document.querySelector("#login").onsubmit = async (e) => {
      e.preventDefault();
      try {
        const d = await api(
          "/login",
          Object.fromEntries(new FormData(e.target)),
        );
        document.querySelector("#status").textContent = d.message;
      } catch (err) {
        error.textContent = err.message;
      }
    };
  }
  function appointment(a) {
    const when = new Intl.DateTimeFormat(undefined, {
      timeZone: data.partner.timezone,
      dateStyle: "medium",
      timeStyle: "short",
    }).format(new Date(a.starts_at));
    return `<article class="card" id="appointment-${esc(a.id)}"><h3>${esc(a.first_name)} ${esc(a.last_name)}</h3><p>${esc(when)} · ${esc(a.status)}</p><p>${esc(a.install_address)}</p><a href="tel:${esc(a.phone_e164)}">Call</a> · <a href="sms:${esc(a.phone_e164)}">Text</a><div class="actions"><button data-id="${a.id}" data-status="showed">Showed</button><button data-id="${a.id}" data-status="no_show">No-show</button></div><form class="outcome" data-id="${a.id}"><label>Outcome<select name="result"><option value="sold" ${a.result === "sold" ? "selected" : ""}>Sold</option><option value="lost" ${a.result === "lost" ? "selected" : ""}>Lost</option></select></label><label>Sold job value (USD)<input name="value" type="number" step="0.01" min="0.01" value="${a.job_value_cents ? Number(a.job_value_cents) / 100 : ""}"></label><label>Deposit paid date (optional)<input name="deposit_paid_at" type="date" value="${a.deposit_paid_at ? new Date(a.deposit_paid_at).toISOString().slice(0, 10) : ""}"></label><label>Lost reason<select name="lost_reason"><option value="">Choose a reason</option>${[
      ["price", "Price"],
      ["went_with_someone_else", "Went with someone else"],
      ["not_ready", "Not ready"],
      ["bad_lead", "Bad lead"],
      ["other", "Other"],
    ]
      .map(
        ([v, l]) =>
          `<option value="${v}" ${a.lost_reason === v ? "selected" : ""}>${l}</option>`,
      )
      .join(
        "",
      )}</select></label><button>Save outcome</button></form></article>`;
  }
  async function load() {
    data = await api("/data");
    const future = data.appointments.filter(
        (a) =>
          ["booked", "rescheduled"].includes(a.status) &&
          +new Date(a.starts_at) >= Date.now(),
      ),
      past = data.appointments.filter((a) => !future.includes(a));
    app.innerHTML = `<p class="eyebrow">${esc(data.partner.business_name)}</p><h1>Your project desk.</h1><nav><a href="#leads">New leads</a><a href="#upcoming">Upcoming</a><a href="#past">Past appointments</a><a href="#hours">Availability</a><button id="logout">Sign out</button></nav><section class="card"><h2>This month</h2><p>Commission: ${esc(data.partner.commission_pct)}% · Per-show fee: ${dollars(data.partner.per_show_fee_cents)}</p><div class="metrics">${data.ledger.map((l) => `<div>${esc(l.kind.replaceAll("_", " "))}<strong>${dollars(l.earned)} earned</strong>${dollars(l.owed)} unpaid</div>`).join("") || "<p>No earnings recorded yet.</p>"}</div></section><section id="leads"><h2>New leads</h2>${data.leads.map((l) => `<article class="card" id="lead-${l.id}"><h3>${esc(l.first_name)} ${esc(l.last_name)}</h3><p>ZIP ${esc(l.zip)} · ${esc(l.yard_size)} · ${esc(l.current_surface)} · ${esc(l.project_scope)} · ${esc(l.timeline)}</p><a href="tel:${esc(l.phone_e164)}">Call ${esc(l.phone_e164)}</a> · <a href="sms:${esc(l.phone_e164)}">Text</a></article>`).join("") || "<p>No new leads.</p>"}</section><section id="upcoming"><h2>Upcoming appointments</h2>${future.map(appointment).join("") || "<p>No upcoming appointments.</p>"}</section><section id="past"><h2>Past appointments</h2>${past.map(appointment).join("") || "<p>No past appointments.</p>"}</section><section class="card" id="hours"><h2>Availability</h2><p>All hours and blackout dates use ${esc(data.partner.timezone)}.</p><form id="availability"><div id="windows"></div><button type="button" id="add-window">Add weekly window</button><div id="blackouts"></div><button type="button" id="add-blackout">Add blackout</button><button>Save availability</button></form></section>`;
    document.querySelector("#logout").onclick = () => {
      sessionStorage.removeItem("turf-partner");
      token = "";
      login();
    };
    app.querySelectorAll("[data-status]").forEach(
      (b) =>
        (b.onclick = async () => {
          try {
            await api("/appointments/" + b.dataset.id + "/outcome", {
              status: b.dataset.status,
            });
            await load();
          } catch (err) {
            error.textContent = err.message;
          }
        }),
    );
    app.querySelectorAll(".outcome").forEach(
      (f) =>
        (f.onsubmit = async (e) => {
          e.preventDefault();
          const b = Object.fromEntries(new FormData(f));
          if (b.result === "sold" && (!b.value || Number(b.value) <= 0)) {
            error.textContent = "Enter the sold job value.";
            return;
          }
          b.job_value_cents = Math.round(Number(b.value) * 100);
          try {
            await api("/appointments/" + f.dataset.id + "/outcome", b);
            await load();
          } catch (err) {
            error.textContent = err.message;
          }
        }),
    );
    const win = (w) => {
      const div = document.createElement("div");
      div.className = "window card";
      div.innerHTML = `<label>Day<select name="weekday">${["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"].map((d, i) => `<option value="${i}" ${w.weekday === i ? "selected" : ""}>${d}</option>`).join("")}</select></label><label>From<input type="time" name="start_time" required value="${esc(w.start_time?.slice(0, 5) || "09:00")}"></label><label>Until<input type="time" name="end_time" required value="${esc(w.end_time?.slice(0, 5) || "17:00")}"></label><button type="button">Remove window</button>`;
      div.querySelector("button").onclick = () => div.remove();
      document.querySelector("#windows").append(div);
    };
    const local = (t) => {
      if (!t) return "";
      const f = new Intl.DateTimeFormat("sv-SE", {
        timeZone: data.partner.timezone,
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
        hour12: false,
      });
      return f.format(new Date(t)).replace(" ", "T");
    };
    const block = (b) => {
      const div = document.createElement("div");
      div.className = "blackout card";
      div.innerHTML = `<label>Blackout starts<input type="datetime-local" name="starts_at" value="${local(b.starts_at)}" required></label><label>Blackout ends<input type="datetime-local" name="ends_at" value="${local(b.ends_at)}" required></label><button type="button">Remove blackout</button>`;
      div.querySelector("button").onclick = () => div.remove();
      document.querySelector("#blackouts").append(div);
    };
    data.availability.forEach(win);
    data.blackouts.forEach(block);
    document.querySelector("#add-window").onclick = () => win({ weekday: 1 });
    document.querySelector("#add-blackout").onclick = () => block({});
    document.querySelector("#availability").onsubmit = async (e) => {
      e.preventDefault();
      const read = (selector) =>
        [...app.querySelectorAll(selector)].map((el) =>
          Object.fromEntries(
            [...el.querySelectorAll("input,select")].map((i) => [
              i.name,
              i.name === "weekday" ? Number(i.value) : i.value,
            ]),
          ),
        );
      try {
        await api(
          "/availability",
          { windows: read(".window"), blackouts: read(".blackout") },
          "PUT",
        );
        await load();
      } catch (err) {
        error.textContent = err.message;
      }
    };
  }
  try {
    const magic = new URLSearchParams(location.hash.slice(1)).get("magic");
    if (magic) {
      history.replaceState(null, "", location.pathname);
      token = (await api("/session", { token: magic })).token;
      sessionStorage.setItem("turf-partner", token);
    }
    if (token) await load();
    else login();
  } catch (err) {
    error.textContent = err.message;
    login();
  }
})();
