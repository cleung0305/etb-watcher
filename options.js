const $ = (id) => document.getElementById(id);
let routes = [];
function draw() {
  $("routes").replaceChildren();
  routes.forEach((r, i) => {
    const row = document.createElement("div");
    row.className = "route";
    row.innerHTML = `<strong>Priority ${i + 1}</strong> <label>Base <input class="origin" maxlength="3" value="${r.origin || ""}"></label> <label>Final RON <input class="destination" maxlength="3" value="${r.destination || ""}"></label> <label>Max earlier RONs <select class="stops"><option value="0">0</option><option value="1">1</option><option value="2">2</option></select></label> <button class="secondary up">↑</button> <button class="secondary down">↓</button> <button class="secondary remove">Remove</button>`;
    row.querySelector(".stops").value = String(r.maxStopovers);
    for (const field of ["origin", "destination"])
      row.querySelector("." + field).oninput = (e) => {
        routes[i][field] = e.target.value
          .toUpperCase()
          .replace(/[^A-Z]/g, "")
          .slice(0, 3);
      };
    row.querySelector(".stops").onchange = (e) =>
      (routes[i].maxStopovers = Number(e.target.value));
    row.querySelector(".up").onclick = () => {
      if (i) {
        [routes[i - 1], routes[i]] = [routes[i], routes[i - 1]];
        draw();
      }
    };
    row.querySelector(".down").onclick = () => {
      if (i < routes.length - 1) {
        [routes[i + 1], routes[i]] = [routes[i], routes[i + 1]];
        draw();
      }
    };
    row.querySelector(".remove").onclick = () => {
      routes.splice(i, 1);
      draw();
    };
    $("routes").append(row);
  });
}
$("add").onclick = () => {
  routes.push({ origin: "JFK", destination: "HND", maxStopovers: 0 });
  draw();
};
$("save").onclick = async () => {
  if (
    !routes.length ||
    routes.some(
      (r) => !/^[A-Z]{3}$/.test(r.origin) || !/^[A-Z]{3}$/.test(r.destination),
    )
  ) {
    $("feedback").textContent =
      "Enter valid three-letter airports for each route.";
    return;
  }
  const intervalSeconds = Number($("interval").value);
  if (
    !Number.isFinite(intervalSeconds) ||
    intervalSeconds < 0.1 ||
    intervalSeconds > 3600
  ) {
    $("feedback").textContent = "Interval must be 0.1–3600 seconds.";
    return;
  }
  await chrome.storage.local.set({
    routes,
    intervalSeconds,
    autoAccept: $("auto").checked,
    filtersConfigured: false,
  });
  $("feedback").textContent =
    "Saved. Restart monitoring to apply new settings.";
};
(async () => {
  const s = await chrome.storage.local.get([
    "routes",
    "intervalSeconds",
    "autoAccept",
  ]);
  routes = s.routes || [{ origin: "JFK", destination: "HND", maxStopovers: 0 }];
  $("interval").value = s.intervalSeconds || 15;
  $("auto").checked = !!s.autoAccept;
  draw();
})();
