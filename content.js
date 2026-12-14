(() => {
  if (window.__etbWatcherRunning) return;
  window.__etbWatcherRunning = true;
  let active = true,
    busy = false,
    configuredDestinations = null,
    logoutNotified = false,
    lastMatch = "",
    stopRequested = false;

  // Safari in-page audible alert. A page interaction may be required to unlock audio.
  let audioContext = null,
    audioTimer = null,
    alertPanel = null,
    alertMode = null;
  function audioStatus(text) {
    const label = alertPanel?.querySelector("[data-etb-sound-status]");
    if (label) label.textContent = text;
  }
  function tone() {
    if (!audioContext || audioContext.state !== "running") return;
    const t = audioContext.currentTime;
    const notes = alertMode === "submitted" ? [523, 659, 784] : [880, 660, 880];
    for (const [i, freq] of notes.entries()) {
      const osc = audioContext.createOscillator(),
        gain = audioContext.createGain();
      const begin = t + i * 0.22;
      osc.type = "sine";
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.0001, begin);
      gain.gain.exponentialRampToValueAtTime(0.15, begin + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, begin + 0.18);
      osc.connect(gain);
      gain.connect(audioContext.destination);
      osc.start(begin);
      osc.stop(begin + 0.19);
    }
  }
  function startToneLoop() {
    if (audioTimer || audioContext?.state !== "running") return;
    tone();
    audioTimer = setInterval(tone, 1800);
    audioStatus("Repeating alert sound is playing.");
  }
  function startAudio() {
    try {
      if (!audioContext) {
        const Ctor = window.AudioContext || window.webkitAudioContext;
        if (!Ctor) throw Error("Web Audio unavailable");
        audioContext = new Ctor();
        audioContext.onstatechange = () => {
          if (audioContext?.state === "running") startToneLoop();
        };
      }
      if (audioContext.state === "running") {
        startToneLoop();
        return;
      }
      audioStatus(
        "Safari blocked autoplay. Click Enable sound to start the tone.",
      );
      Promise.resolve(audioContext.resume())
        .then(() => {
          if (audioContext?.state === "running") startToneLoop();
          else audioStatus("Click Enable sound to allow playback.");
        })
        .catch((e) => audioStatus("Sound error: " + e.message));
    } catch (e) {
      audioStatus("Sound error: " + e.message);
    }
  }
  function silenceAudio() {
    clearInterval(audioTimer);
    audioTimer = null;
    const ctx = audioContext;
    audioContext = null;
    if (ctx) {
      ctx.onstatechange = null;
      ctx.close().catch(() => {});
    }
    alertPanel?.remove();
    alertPanel = null;
  }
  async function acknowledgeAlert() {
    try {
      const result = await chrome.runtime.sendMessage({ type: "ALERT_ACK" });
      if (result?.ok === false)
        throw Error(result.error || "Failed to acknowledge");
      silenceAudio();
    } catch (e) {
      audioStatus("Could not silence notifications: " + e.message);
    }
  }
  function showInPageAlert(mode, summary) {
    alertMode = mode;
    if (!alertPanel) {
      alertPanel = document.createElement("section");
      alertPanel.id = "etb-watcher-alert";
      Object.assign(alertPanel.style, {
        position: "fixed",
        top: "16px",
        right: "16px",
        zIndex: "2147483647",
        width: "340px",
        padding: "18px",
        background: "#142237",
        color: "#fff",
        border: "2px solid #ffcb62",
        borderRadius: "12px",
        boxShadow: "0 10px 40px rgba(0,0,0,.5)",
        fontFamily: "system-ui,sans-serif",
        fontSize: "14px",
        lineHeight: "1.5",
      });
      const heading = document.createElement("strong");
      heading.style.cssText = "display:block;font-size:17px;margin-bottom:8px";
      heading.textContent = "ETB Route Watcher — attention";
      const description = document.createElement("div");
      description.dataset.etbSummary = "";
      description.style.cssText = "overflow-wrap:anywhere;margin-bottom:10px";
      const note = document.createElement("div");
      note.dataset.etbSoundStatus = "";
      note.style.cssText = "margin-bottom:12px;color:#ffda92";
      const controls = document.createElement("div");
      controls.style.cssText = "display:flex;gap:8px;flex-wrap:wrap";
      const enable = document.createElement("button");
      enable.type = "button";
      enable.textContent = "Enable sound";
      const silence = document.createElement("button");
      silence.type = "button";
      silence.textContent = "Acknowledge & silence";
      for (const button of [enable, silence]) {
        button.style.cssText =
          "padding:9px 12px;border-radius:6px;border:0;background:#fff;color:#142237;cursor:pointer;font-weight:600";
      }
      enable.addEventListener("click", startAudio);
      silence.addEventListener("click", acknowledgeAlert);
      controls.append(enable, silence);
      alertPanel.append(heading, description, note, controls);
      document.documentElement.append(alertPanel);
    }
    alertPanel.querySelector("[data-etb-summary]").textContent =
      summary +
      (mode === "submitted"
        ? " — Final Accept clicked; verify the outcome on ETB."
        : " — Final Accept has NOT been clicked. Check ETB.");
    audioStatus("Attempting automatic playback…");
    startAudio();
  }
  chrome.storage.onChanged.addListener((changes) => {
    if (changes.alertActive?.newValue === false) silenceAudio();
  });
  const delay = (ms) => new Promise((r) => setTimeout(r, ms));
  const norm = (s) => (s || "").trim().toUpperCase();
  const visible = (e) =>
    !!e && !!(e.offsetWidth || e.offsetHeight || e.getClientRects().length);
  const message = async (type, rest = {}) => {
    try {
      const response = await chrome.runtime.sendMessage({ type, ...rest });
      if (response?.ok === false)
        throw Error(response.error || "Background rejected " + type);
      return response;
    } catch (e) {
      if (type === "ALERT_START") {
        await chrome.storage.local.set({
          status:
            "Alert failed: " +
            String(e?.message || e) +
            " — manually open extension alert page",
        });
        throw e;
      }
      return null;
    }
  };
  const status = (s) => message("STATUS", { status: s });
  const notify = (title, messageText) =>
    message("NOTIFY", { title, message: messageText });
  const getSettings = () =>
    chrome.storage.local.get([
      "enabled",
      "tabId",
      "routes",
      "intervalSeconds",
      "autoAccept",
      "stoppedAfterAccept",
      "siteOrigin",
    ]);
  const waitFor = async (fn, timeout = 5000) => {
    const end = Date.now() + timeout;
    while (Date.now() < end) {
      if (!active || stopRequested) throw Error("Stopped");
      const v = fn();
      if (v) return v;
      await delay(150);
    }
    throw Error("Timed out waiting for ETB element");
  };
  // SVG elements do not consistently expose HTMLElement.click(). ETB's expand arrow
  // is an SVG, so dispatch a bubbling mouse click for non-HTML elements.
  const click = (el) => {
    if (!el || !visible(el)) throw Error("Control missing or hidden");
    if (typeof el.click === "function") {
      el.click();
      return;
    }
    el.dispatchEvent(
      new MouseEvent("click", {
        bubbles: true,
        cancelable: true,
        view: window,
      }),
    );
  };
  const toggle = (input, desired) => {
    if (input.checked !== desired) click(input);
  };
  const menuButton = (label) =>
    [...document.querySelectorAll("button.dropdown-toggle")].find((b) =>
      norm(b.textContent).includes(norm(label)),
    );
  const selectedDestinations = (routes) => [
    ...new Set(routes.map((r) => norm(r.destination))),
  ];
  const destinationKey = (routes) => selectedDestinations(routes).sort().join(",");
  const looksLoggedOut = () => {
    const text = (document.body?.innerText || "").slice(0, 5000).toLowerCase();
    return (
      !document.querySelector("#buttonSearch") &&
      /(sign in|log in|session expired|session timed out|session timeout)/i.test(
        text,
      )
    );
  };
  async function setPostTypes() {
    const trigger = await waitFor(() => menuButton("Post Types"));
    if (!visible(document.querySelector("#ptDROP"))) click(trigger);
    await waitFor(
      () =>
        visible(document.querySelector("#ptDROP")) &&
        document.querySelector("#ptDROP"),
    );
    for (const input of document.querySelectorAll('input[id^="pt"]'))
      toggle(input, input.id === "ptDROP");
    if (trigger.getAttribute("aria-expanded") === "true") click(trigger);
  }
  // RON is dynamically added through More Filters. The menu entry disappears once added.
  const ronTrigger = () =>
    document.querySelector("#search-ron-dropdown__BV_toggle_") ||
    [...document.querySelectorAll("button.dropdown-toggle")].find(
      (b) =>
        norm(b.textContent).includes("RON") &&
        !norm(b.textContent).includes("MORE FILTERS"),
    );
  async function setRON(routes) {
    let trigger = ronTrigger();
    if (!trigger) {
      const more = await waitFor(() => menuButton("More Filters"));
      if (more.getAttribute("aria-expanded") !== "true") click(more);
      const option = await waitFor(() => {
        const el = document.querySelector("#ListRON");
        return el && visible(el) ? el : null;
      }, 6000);
      click(option);
      trigger = await waitFor(() => ronTrigger(), 6000);
    }
    if (trigger.getAttribute("aria-expanded") !== "true") click(trigger);
    const menu = await waitFor(() => {
      const el = document.querySelector("#ron-btn-menu");
      return el && visible(el) ? el : null;
    }, 6000);
    const wanted = new Set(selectedDestinations(routes));
    if (!wanted.size) throw Error("No RON destinations configured");
    const all = menu.querySelector("#ronAll");
    if (!all) throw Error("RON All checkbox missing");
    // ETB uses Vue click handlers. Use genuine checkbox clicks, not input.checked assignment.
    if (all.checked) {
      click(all);
      await delay(200);
    }
    if (all.checked) throw Error("Could not uncheck RON All");
    // Clear any previously selected airports, then check only the configured destinations.
    const inputs = [
      ...menu.querySelectorAll('input[type="checkbox"][id^="ron"]'),
    ].filter((el) => el.id !== "ronAll");
    for (const input of inputs) {
      if (input.checked && !wanted.has(norm(input.value))) {
        click(input);
        await delay(35);
      }
    }
    for (const airport of wanted) {
      const input = menu.querySelector(`input[id="ron${airport}"]`);
      if (!input) throw Error(`RON ${airport} is not available`);
      if (!input.checked) {
        click(input);
        await delay(100);
      }
    }
    await delay(200);
    const selected = [
      ...menu.querySelectorAll('input[type="checkbox"][id^="ron"]'),
    ]
      .filter((el) => el.id !== "ronAll" && el.checked)
      .map((el) => norm(el.value));
    if (
      all.checked ||
      selected.length !== wanted.size ||
      selected.some((x) => !wanted.has(x))
    )
      throw Error(
        `RON selection mismatch: expected ${[...wanted].join(", ")}, got ${selected.join(", ")}`,
      );
    if (trigger.getAttribute("aria-expanded") === "true") click(trigger);
  }
  async function configure(routes) {
    status("Configuring filters");
    await setPostTypes();
    // Date = Any is expected to be the default. Abort rather than silently change an unknown date UI.
    await setRON(routes);
    configuredDestinations = destinationKey(routes);
    status("Filters configured; monitoring");
  }
  // ETB's collapsed header and expanded action row are siblings, not .trade-details children.
  // Only use desktop fields where possible to avoid double-reading mobile/desktop copies.
  function parsePost(header) {
    const tradeId = header.getAttribute("tradeid");
    const item = header.closest(".trade-details-item") || header.parentElement;
    const action = [
      ...document.querySelectorAll(".tradedetail-action-row[tradeid]"),
    ].find((el) => el.getAttribute("tradeid") === tradeId);
    const root = action || item;
    const rawType = norm(
      header.querySelector(".type-value")?.textContent ||
        header.querySelector(".type-value-mobile")?.textContent,
    );
    const type = rawType === "DRP" ? "DROP" : rawType;
    const base = norm(
      root?.querySelector(
        ".event-detail-container.desktop-only .detail-col-1 .report-details b",
      )?.textContent ||
        root?.querySelector(".base-info.mobile-only b")?.textContent ||
        root?.querySelector(".detail-col-1 .report-details b")?.textContent,
    );
    const ronContainer = [
      ...(root?.querySelectorAll(".ron-equip-details") || []),
    ].find(
      (el) => norm(el.querySelector(".ron-equip-label")?.textContent) === "RON",
    );
    const mobileRon = [
      ...(root?.querySelectorAll(".seq-header-details-panel .text") || []),
    ].find((el) => norm(el.querySelector(".label")?.textContent) === "RON");
    const ron = norm(
      ronContainer?.querySelector("b")?.textContent ||
        mobileRon?.querySelector(".seq-header-details-font")?.textContent,
    );
    // ETB marks layovers with "-" or "/". Only airport codes count as stops.
    const airports = ron.split(/[/-]/).map(norm).filter(Boolean);
    return {
      header,
      item,
      tradeId,
      type,
      base,
      ron,
      airports,
      sequence: root?.querySelector(".sequence-number")?.textContent.trim(),
    };
  }
  // Explicit match diagnostics: no silent rejection of an otherwise visible Drop.
  function evaluate(post, route) {
    const origin = norm(route?.origin);
    const destination = norm(route?.destination);
    const maxStopovers = Number(route?.maxStopovers);
    const airports = Array.isArray(post.airports) ? post.airports : [];
    const finalRon = airports.length ? airports[airports.length - 1] : "";
    const earlierStops = Math.max(0, airports.length - 1);
    const reasons = [];
    if (!post.tradeId) reasons.push("missing trade ID");
    if (post.type !== "DROP")
      reasons.push(`post type ${post.type || "(empty)"} is not Drop`);
    if (post.base !== origin)
      reasons.push(`base ${post.base || "(empty)"} != ${origin}`);
    if (!airports.length) reasons.push("RON not parsed");
    else if (finalRon !== destination)
      reasons.push(`final RON ${finalRon} != ${destination}`);
    if (!Number.isInteger(maxStopovers) || maxStopovers < 0)
      reasons.push(`invalid max stopovers: ${route?.maxStopovers}`);
    else if (earlierStops > maxStopovers)
      reasons.push(`${earlierStops} earlier RONs > allowed ${maxStopovers}`);
    return {
      matched: reasons.length === 0,
      reasons,
      origin,
      destination,
      finalRon,
      earlierStops,
      maxStopovers,
    };
  }
  const match = (post, route) => evaluate(post, route).matched;
  const noResults = () =>
    [
      ...document.querySelectorAll(".error-display-container .error-message"),
    ].some(
      (el) =>
        visible(el) &&
        /there are no results found matching the selected filter criteria/i.test(
          el.textContent || "",
        ),
    );
  // Expanded details are NOT present in a collapsed header. Expand visible Drop rows
  // before parsing; never click an Accept button during discovery and never scroll.
  async function scanAll() {
    await waitFor(
      () => noResults() || document.querySelector(".list-infinite"),
      12000,
    );
    if (noResults())
      return { posts: [], failures: [], renderedCount: 0, empty: true };
    const headers = [
      ...document.querySelectorAll(
        ".list-infinite .tradedetail-container[tradeid]",
      ),
    ];
    const found = new Map();
    const failures = [];
    for (const header of headers) {
      if (!active || stopRequested) break;
      const id = header.getAttribute("tradeid");
      if (!id || found.has(id)) continue;
      const rawType = norm(
        header.querySelector(".type-value")?.textContent ||
          header.querySelector(".type-value-mobile")?.textContent,
      );
      if (rawType !== "DROP" && rawType !== "DRP") continue;
      try {
        let action = [
          ...document.querySelectorAll(".tradedetail-action-row[tradeid]"),
        ].find((el) => el.getAttribute("tradeid") === id);
        if (!action) {
          const expand = header.querySelector(
            '.tradedetail-col-type svg[title="Expand"]',
          );
          if (!expand) throw Error("No Expand icon and no expanded details");
          click(expand);
          action = await waitFor(
            () =>
              [
                ...document.querySelectorAll(
                  ".tradedetail-action-row[tradeid]",
                ),
              ].find((el) => el.getAttribute("tradeid") === id),
            2500,
          );
        }
        const post = parsePost(header);
        if (!post.base || !post.airports.length)
          throw Error(
            `Base/RON missing (base=${post.base || "?"}, ron=${post.ron || "?"})`,
          );
        found.set(id, post);
      } catch (e) {
        failures.push(`${id}: ${e.message}`);
      }
    }
    const posts = [...found.values()];
    return { posts, failures, renderedCount: headers.length };
  }
  async function findRow(id) {
    const header = [
      ...document.querySelectorAll(
        ".list-infinite .tradedetail-container[tradeid]",
      ),
    ].find((el) => el.getAttribute("tradeid") === id);
    if (!header)
      throw Error(
        "Matching result is no longer rendered; no acceptance attempted",
      );
    return header;
  }
  async function actOn(post, route, autoAccept) {
    const row = await findRow(post.tradeId);
    const again = parsePost(row);
    if (!match(again, route)) throw Error("Post changed before acceptance");
    const expand = row.querySelector(
      '.tradedetail-col-type svg[title="Expand"]',
    );
    if (expand) click(expand);
    const first = await waitFor(
      () =>
        [...document.querySelectorAll(".tradedetail-action-row[tradeid]")]
          .filter((el) => el.getAttribute("tradeid") === post.tradeId)
          .flatMap((el) => [
            ...el.querySelectorAll(".tradedetail-action-bar button"),
          ])
          .find(
            (b) =>
              norm(b.textContent) === "ACCEPT" && visible(b) && !b.disabled,
          ),
      4000,
    );
    click(first);
    const modal = await waitFor(
      () =>
        [...document.querySelectorAll("h3")].find(
          (h) => norm(h.textContent) === "ARE YOU SURE?",
        )?.parentElement,
      5000,
    );
    const warning = norm(modal.textContent);
    if (
      !warning.includes("ANY CHANGES MADE TO YOUR SCHEDULE") ||
      !warning.includes("FINAL")
    )
      throw Error("Unexpected confirmation modal; final Accept not clicked");
    // The modal can render before its confirmation button is enabled.
    const readyButton = () =>
      [...modal.querySelectorAll("button")].find(
        (el) => norm(el.textContent) === "ACCEPT" && visible(el) && !el.disabled,
      );
    let finalAccept;
    if (autoAccept) {
      const deadline = Date.now() + 4000;
      while (active && modal.isConnected && Date.now() < deadline) {
        finalAccept = readyButton();
        if (finalAccept) break;
        await delay(100);
      }
    }
    if (!active || stopRequested) return;
    const latest = await getSettings();
    if (!active || !latest.enabled) return;
    const stillAllowed = autoAccept && latest.autoAccept &&
      latest.routes?.some((r) => match(again, r));
    // Persist the one-shot stop before a click that may navigate away.
    await chrome.storage.local.set({
      enabled: false,
      status: "Stopped at confirmation; verify on ETB",
    });
    if (!active || stopRequested) return;
    active = false;
    stopRequested = true;
    const summary = `${route.origin} → ${route.destination}; RON ${post.ron}; trade ${post.tradeId}`;
    const submit = !!(stillAllowed && finalAccept && finalAccept === readyButton() &&
      norm(modal.textContent) === warning);
    if (submit) click(finalAccept);
    const mode = submit ? "submitted" : "manual";
    // Dispatch before yielding to a potential page navigation.
    const alertStarted = message("ALERT_START", { mode, summary });
    showInPageAlert(mode, summary);
    await chrome.storage.local.set({
      stoppedAfterAccept: submit,
      status: submit
        ? `Final Accept submission attempted: ${summary} — verify on ETB`
        : `${autoAccept ? "Auto Accept unavailable or settings changed" : "Manual confirmation"}: final Accept not clicked. Check ETB. ${summary}`,
    });
    await alertStarted;
  }
  async function refresh() {
    const button = await waitFor(
      () => document.querySelector("#buttonSearch"),
      6000,
    );
    click(button);
    // Give ETB a moment to update its search state, then accept either
    // rendered results or its explicit empty-results message.
    await delay(350);
    await waitFor(
      () => noResults() || document.querySelector(".list-infinite"),
      12000,
    );
  }
  async function loop() {
    while (active) {
      const s = await getSettings();
      if (!s.enabled || s.stoppedAfterAccept) {
        active = false;
        break;
      }
      if (looksLoggedOut()) {
        configuredDestinations = null;
        if (!logoutNotified) {
          notify("ETB session ended", "Sign in manually to resume monitoring.");
          logoutNotified = true;
        }
        status("Paused: sign in manually");
        await delay(3000);
        continue;
      }
      if (!document.querySelector("#buttonSearch")) {
        status("Waiting for ETB search page");
        await delay(3000);
        continue;
      }
      logoutNotified = false;
      if (busy) {
        await delay(1000);
        continue;
      }
      busy = true;
      try {
        if (configuredDestinations !== destinationKey(s.routes || [])) {
          configuredDestinations = null;
          await configure(s.routes || []);
        }
        await refresh();
        const { posts, failures, renderedCount, empty } = await scanAll();
        if (empty) {
          status(
            "No results for current filters; retrying at the next interval",
          );
        } else {
          const routes = s.routes || [];
          let best = null;
          for (let i = 0; i < routes.length; i++) {
            const route = routes[i];
            const firstMatch = posts.find((post) => match(post, route));
            if (firstMatch) {
              best = { post: firstMatch, route };
              break;
            }
          }
          if (best) await actOn(best.post, best.route, !!s.autoAccept);
          else {
            const sample = posts
              .slice(0, 3)
              .map((p) => `${p.tradeId} ${p.base}/${p.ron}`)
              .join("; ");
            status(
              `No match: parsed ${posts.length}/${renderedCount} rows${failures.length ? `, ${failures.length} errors (first: ${failures[0]})` : ""}${sample ? `; seen ${sample}` : ""}.`,
            );
          }
        }
      } catch (e) {
        if (active) {
          status(`Paused/error: ${e.message}`);
          notify("ETB watcher needs attention", e.message);
        }
      } finally {
        busy = false;
      }
      if (active) {
        const interval = Number(s.intervalSeconds);
        const intervalMs = Number.isFinite(interval) && interval >= 0.1 ? interval * 1000 : 15000;

        await delay(intervalMs);
      }
    }
    window.__etbWatcherRunning = false;
  }
  chrome.runtime.onMessage.addListener((m) => {
    if (m.type === "STOP") {
      active = false;
      stopRequested = true;
    }
  });
  loop();
})();
