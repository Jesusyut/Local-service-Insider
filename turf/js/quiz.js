"use strict";
(() => {
  const app = document.querySelector("#app"),
    params = new URLSearchParams(location.search),
    state = { meta_event_id: crypto.randomUUID() },
    consent =
      "By checking this box I agree to receive calls and texts about my project, including automated texts, from Local Insider and its installation partner at the number provided. Consent is not a condition of purchase. Msg & data rates may apply. Reply STOP to opt out.";
  let step = -1,
    busy = false;
  const area = (params.get("area") || "")
    .replace(/[^a-zA-Z ]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 40);
  if (area)
    document.querySelector("#headline").textContent =
      `What turf actually costs in ${area}.`;
  const questions = [
    [
      "yard_size",
      "How much yard are we talking?",
      [
        ["small", "Small", "Under 500 sq ft"],
        ["medium", "Medium", "500–1,500 sq ft"],
        ["large", "Large", "1,500+ sq ft"],
        ["unsure", "Not sure", "We can figure it out"],
      ],
    ],
    [
      "current_surface",
      "What’s there now?",
      [
        ["grass", "Grass"],
        ["dirt_rock", "Dirt or rock"],
        ["pavers_concrete", "Pavers or concrete"],
        ["mixed", "Mixed"],
      ],
    ],
    [
      "project_scope",
      "What do you have in mind?",
      [
        ["turf", "Turf only"],
        ["turf_hardscape", "Turf + pavers or hardscape"],
        ["putting_green", "Putting green"],
        ["pet_area", "Pet or dog area"],
      ],
    ],
    [
      "timeline",
      "When would you like to start?",
      [
        ["asap", "ASAP"],
        ["one_three_months", "1–3 months"],
        ["three_plus_months", "3+ months"],
        ["just_pricing", "Just pricing"],
      ],
    ],
  ];
  const legal = () =>
    [
      ["PRIVACY_URL", "Privacy"],
      ["TERMS_URL", "Terms"],
    ]
      .filter(([k]) => /^https:\/\//.test(window.TURF_CONFIG?.[k] || ""))
      .map(
        ([k, label]) =>
          `<a href="${esc(window.TURF_CONFIG[k])}" target="_blank" rel="noopener">${label}</a>`,
      )
      .join(" · ");
  const esc = (s) =>
    String(s ?? "").replace(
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
  function field(name, label, type = "text", attrs = "") {
    return `<label>${label}<input name="${name}" type="${type}" value="${esc(state[name])}" ${attrs}></label>`;
  }
  function save() {
    app
      .querySelectorAll("input")
      .forEach(
        (el) =>
          (state[el.name] = el.type === "checkbox" ? el.checked : el.value),
      );
  }
  function render() {
    app.innerHTML = `<div class="step-meta"><button class="back" id="back" aria-label="Previous question">← Back</button><span>Question ${step + 1} of 6</span></div><progress max="6" value="${step + 1}" aria-label="Quiz progress"></progress><form id="quiz"><p class="eyebrow">Your project / ${String(step + 1).padStart(2, "0")}</p><h1>${step < 4 ? questions[step][1] : step === 4 ? "Where is the project?" : "Who should we reach out to?"}</h1>${step < 4 ? `<div class="choices">${questions[step][2].map(([value, label, sub]) => `<button type="button" class="choice ${state[questions[step][0]] === value ? "selected" : ""}" data-value="${value}"><strong>${label}</strong>${sub ? `<small>${sub}</small>` : ""}<span aria-hidden="true">↗</span></button>`).join("")}</div>` : step === 4 ? field("zip", "ZIP code", "text", 'required inputmode="numeric" autocomplete="postal-code" pattern="[0-9]{5}" minlength="5" maxlength="5"') + "<button>Continue →</button>" : `<div class="fields">${field("first_name", "First name", "text", 'required autocomplete="given-name" maxlength="80"')}${field("last_name", "Last name", "text", 'required autocomplete="family-name" maxlength="80"')}${field("mobile", "Mobile, including country code", "tel", 'required autocomplete="tel" maxlength="40"')}${field("email", "Email (optional)", "email", 'autocomplete="email" maxlength="254"')}</div><label class="consent"><input type="checkbox" name="consent" required ${state.consent ? "checked" : ""}><span>${consent}</span></label><button id="submit">See estimate appointments →</button>`}<p class="fine">${legal()}</p><p role="alert" id="error"></p></form>`;
    document.querySelector("#back").onclick = () => {
      save();
      if (step > 0) {
        step--;
        render();
      } else location.reload();
    };
    app.querySelectorAll("[data-value]").forEach(
      (b) =>
        (b.onclick = () => {
          state[questions[step][0]] = b.dataset.value;
          step++;
          render();
        }),
    );
    document.querySelector("#quiz").onsubmit = async (e) => {
      e.preventDefault();
      save();
      if (step === 4) {
        if (!/^\d{5}$/.test(state.zip)) return;
        step++;
        render();
        return;
      }
      if (step !== 5 || busy) return;
      busy = true;
      document.querySelector("#submit").disabled = true;
      try {
        const base = window.TURF_CONFIG?.API_BASE_URL;
        if (!base) throw Error("API not configured");
        const cookie = (n) =>
          document.cookie
            .split("; ")
            .find((c) => c.startsWith(n + "="))
            ?.slice(n.length + 1) || "";
        const body = {
          ...state,
          consent_text: consent,
          consent_version: "v1",
          area,
          contact_timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
        };
        for (const [k, v] of params) if (k.startsWith("utm_")) body[k] = v;
        body.fbclid = params.get("fbclid") || "";
        body.fbp = cookie("_fbp");
        body.fbc =
          cookie("_fbc") ||
          (body.fbclid ? `fb.1.${Date.now()}.${body.fbclid}` : "");
        const r = await fetch(base.replace(/\/$/, "") + "/api/leads", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        });
        const data = await r.json();
        if (!r.ok) throw Error(data.error);
        if (!data.duplicate && typeof window.fbq === "function")
          window.fbq("track", "Lead", {}, { eventID: state.meta_event_id });
        location.assign(
          "/turf/book.html?t=" + encodeURIComponent(data.booking_token),
        );
      } catch {
        document.querySelector("#error").textContent =
          "Something went wrong, try again";
        busy = false;
        document.querySelector("#submit").disabled = false;
      }
    };
    app.querySelector("h1").setAttribute("tabindex", "-1");
    app.querySelector("h1").focus();
  }
  document.querySelector("#start").onclick = () => {
    step = 0;
    render();
  };
  if (/^\d+$/.test(window.TURF_CONFIG?.META_PIXEL_ID || "")) {
    const pixel = window.TURF_CONFIG.META_PIXEL_ID;
    if (!window.fbq) {
      window.fbq = function () {
        window.fbq.callMethod
          ? window.fbq.callMethod.apply(window.fbq, arguments)
          : window.fbq.queue.push(arguments);
      };
      window.fbq.queue = [];
      window.fbq.push = window.fbq;
      window._fbq = window.fbq;
    }
    window.fbq.loaded = true;
    window.fbq.version = "2.0";
    const script = document.createElement("script");
    script.src = "https://connect.facebook.net/en_US/fbevents.js";
    script.async = true;
    document.head.append(script);
    window.fbq("init", pixel);
    window.fbq("track", "PageView");
  }
})();
