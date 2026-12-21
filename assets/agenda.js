/*
 * Cocina, Sabor y Movimiento · live agenda.
 * Marks the current block in Lima time. ?now=2026-12-26T17:40 overrides the clock for testing.
 */
(function () {
  "use strict";

  var EVENT = { y: 2026, m: 12, d: 26, start: 15 * 60 + 30, end: 19 * 60, startLabel: "3:30 pm" };
  var statusEl = document.getElementById("status");
  var statusText = document.getElementById("status-text");
  var items = Array.prototype.slice.call(document.querySelectorAll("#agenda .item"));
  if (!statusEl || !statusText || !items.length) return;

  function toMinutes(hhmm) {
    var p = hhmm.split(":");
    return parseInt(p[0], 10) * 60 + parseInt(p[1], 10);
  }

  function limaNow() {
    var override = new URLSearchParams(window.location.search).get("now");
    var m = override && /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(override);
    if (m) return { y: +m[1], mo: +m[2], d: +m[3], mins: +m[4] * 60 + +m[5] };
    var parts = {};
    new Intl.DateTimeFormat("en-CA", {
      timeZone: "America/Lima",
      year: "numeric", month: "2-digit", day: "2-digit",
      hour: "2-digit", minute: "2-digit", hourCycle: "h23"
    }).formatToParts(new Date()).forEach(function (p) { parts[p.type] = p.value; });
    return { y: +parts.year, mo: +parts.month, d: +parts.day, mins: (+parts.hour % 24) * 60 + +parts.minute };
  }

  function dayDiff(now) {
    return Math.round((Date.UTC(EVENT.y, EVENT.m - 1, EVENT.d) - Date.UTC(now.y, now.mo - 1, now.d)) / 86400000);
  }

  // Only touch the live region when the text changes, so screen readers
  // do not repeat the same announcement on every tick.
  function setStatus(text, live) {
    if (statusText.textContent !== text) statusText.textContent = text;
    statusEl.classList.toggle("is-live", live);
  }

  function render() {
    var now = limaNow();
    var diff = dayDiff(now);
    var during = diff === 0 && now.mins >= EVENT.start && now.mins < EVENT.end;
    var current = null;

    items.forEach(function (li) {
      var isPast = during && now.mins >= toMinutes(li.dataset.end);
      var isNow = during && !isPast && now.mins >= toMinutes(li.dataset.start);
      li.classList.toggle("is-past", isPast);
      li.classList.toggle("is-now", isNow);
      if (isNow) {
        li.setAttribute("aria-current", "time");
        current = li;
      } else {
        li.removeAttribute("aria-current");
      }
    });

    if (diff > 1) setStatus("Faltan " + diff + " días", false);
    else if (diff === 1) setStatus("Es mañana, a las " + EVENT.startLabel, false);
    else if (diff === 0 && now.mins < EVENT.start) setStatus("Hoy a las " + EVENT.startLabel, false);
    else if (during) setStatus(current ? "En vivo: " + current.querySelector("h3").textContent : "En vivo", true);
    else setStatus("Gracias por venir", false);
  }

  render();
  window.setInterval(render, 30000);
  // Phones pause timers in background tabs: refresh as soon as the page is visible again.
  document.addEventListener("visibilitychange", function () {
    if (document.visibilityState === "visible") render();
  });

  // Printed agendas show every answer; the screen keeps the ones the reader opened.
  var myths = Array.prototype.slice.call(document.querySelectorAll(".myth"));
  var openBeforePrint = [];
  window.addEventListener("beforeprint", function () {
    openBeforePrint = myths.map(function (d) { return d.open; });
    myths.forEach(function (d) { d.open = true; });
  });
  window.addEventListener("afterprint", function () {
    myths.forEach(function (d, i) { d.open = !!openBeforePrint[i]; });
  });
})();
