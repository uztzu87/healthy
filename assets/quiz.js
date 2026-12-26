/*
 * Cocina, Sabor y Movimiento · live survey on the phone.
 * Each question gets its own random id, so answers from one person cannot be linked together.
 */
(function () {
  "use strict";

  var POLL_MS = 2000;
  var STORE = "quiz-votes";
  var el = Quiz.el;
  var stage = document.getElementById("stage");
  var alertBox = document.getElementById("alert");
  var announce = document.getElementById("announce");
  var view = null;
  var shown = "";
  var sending = false;
  var polling = false;
  var voteFailed = false;
  var saved = load();

  function load() {
    try { return JSON.parse(window.localStorage.getItem(STORE)) || {}; } catch (e) { return {}; }
  }
  function store() {
    try { window.localStorage.setItem(STORE, JSON.stringify(saved)); } catch (e) { /* private mode: memory only */ }
  }

  function vote() {
    if (saved.round !== view.round) saved = { round: view.round, votes: {} };
    if (!saved.votes[view.step]) {
      var bytes = window.crypto.getRandomValues(new Uint8Array(16));
      saved.votes[view.step] = {
        voter: Array.prototype.map.call(bytes, function (b) { return ("0" + b.toString(16)).slice(-2); }).join(""),
        option: null
      };
    }
    return saved.votes[view.step];
  }

  function showAlert(text) {
    if (alertBox.textContent !== text) alertBox.textContent = text;
    alertBox.hidden = !text;
  }

  function choose(option) {
    if (sending) return;
    var mine = vote();
    var target = view;
    sending = true;
    paint(option);
    Quiz.request("vote", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ round: target.round, step: target.step, option: option, voter: mine.voter })
    }).then(function () {
      mine.option = option;
      store();
      voteFailed = false;
      showAlert("");
      announce.textContent = "Respuesta enviada: " + target.question.options[option];
    }).catch(function (error) {
      voteFailed = true;
      showAlert(error.code === "closed"
        ? "Esta pregunta ya se cerró."
        : error.code ? Quiz.message(error) : "No se pudo enviar tu respuesta. Tócala otra vez.");
    }).finally(function () {
      sending = false;
      if (view === target || (view.round === target.round && view.step === target.step && !view.revealed)) paint();
    });
  }

  /* Updates the selected button in place, so focus and scroll are kept. */
  function paint(pending) {
    var chosen = pending === undefined ? vote().option : pending;
    stage.querySelectorAll(".qz-option").forEach(function (button, i) {
      button.setAttribute("aria-pressed", String(i === chosen));
      button.setAttribute("aria-disabled", String(sending));
    });
    var hint = stage.querySelector(".qz-hint");
    if (hint) {
      hint.textContent = sending ? "Enviando"
        : chosen === null ? "Toca una respuesta."
        : "Respuesta enviada. Puedes cambiarla hasta que se cierre la pregunta.";
    }
  }

  function render() {
    var key = [view.round, view.step, view.revealed, view.revealed ? JSON.stringify(view.counts) : ""].join("|");
    if (key === shown) return;
    shown = key;
    announce.textContent = "";
    var children;

    if (view.step === 0) {
      children = [el("h1", "", "Ya estás dentro"), el("p", "qz-lead", "La primera pregunta aparecerá aquí. Deja esta página abierta.")];
    } else if (!view.question) {
      children = [el("h1", "", "Gracias por participar"), el("p", "qz-lead", "Ahora viene la charla. Mira la pantalla grande.")];
    } else {
      children = [el("p", "eyebrow", "Pregunta " + view.step + " de " + view.totalSteps), el("h1", "", view.question.text)];
      if (view.revealed) {
        children.push(Quiz.results(view, vote().option));
        if (!view.counts) children.push(el("p", "qz-hint", "Hay pocas respuestas: no mostramos el detalle para cuidar la privacidad."));
        children.push(el("p", "qz-note", view.note));
      } else {
        if (view.question.sensitive) children.push(el("p", "qz-lead", "Es anónimo. En pantalla solo se verán los totales."));
        var options = el("div", "qz-options");
        view.question.options.forEach(function (text, i) {
          var button = el("button", "qz-option", text);
          button.type = "button";
          button.addEventListener("click", function () { choose(i); });
          options.appendChild(button);
        });
        children.push(options, el("p", "qz-hint"));
      }
    }
    stage.replaceChildren.apply(stage, children);
    if (view.question && !view.revealed) paint();
    announce.textContent = stage.querySelector("h1").textContent;
    window.scrollTo(0, 0);
  }

  function poll() {
    if (polling || document.visibilityState === "hidden") return;
    polling = true;
    Quiz.request("state").then(function (next) {
      var moved = !view || next.round !== view.round || next.step !== view.step || next.revealed !== view.revealed;
      view = next;
      if (moved) voteFailed = false;
      // A failed vote keeps its message until the question changes.
      if (moved || !voteFailed) showAlert("");
      render();
    }).catch(function (error) {
      showAlert(Quiz.message(error));
    }).finally(function () { polling = false; });
  }

  poll();
  window.setInterval(poll, POLL_MS);
  document.addEventListener("visibilitychange", poll);
})();
