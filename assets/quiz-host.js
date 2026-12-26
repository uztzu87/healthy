/*
 * Cocina, Sabor y Movimiento · big screen and controls for whoever runs the survey.
 */
(function () {
  "use strict";

  var POLL_MS = 1500;
  var STORE = "quiz-host-key";
  var el = Quiz.el;
  var login = document.getElementById("login");
  var input = document.getElementById("key");
  var stage = document.getElementById("stage");
  var controls = document.getElementById("controls");
  var alertBox = document.getElementById("alert");
  var next = document.getElementById("next");
  var back = document.getElementById("back");
  var reset = document.getElementById("reset");
  var key = "";
  var view = null;
  var busy = false;
  var sequence = 0;
  var shown = "";
  var joinUrl = window.location.origin + "/quiz/";

  try { key = window.sessionStorage.getItem(STORE) || ""; } catch (e) { /* asks again */ }

  function call(body) {
    return Quiz.request("host", {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Quiz-Key": encodeURIComponent(key) },
      body: JSON.stringify(body)
    });
  }

  function showAlert(text) {
    if (alertBox.textContent !== text) alertBox.textContent = text;
    alertBox.hidden = !text;
  }

  function signOut() {
    key = "";
    view = null;
    shown = "";
    try { window.sessionStorage.removeItem(STORE); } catch (e) { /* nothing stored */ }
    login.hidden = false;
    stage.hidden = controls.hidden = true;
    input.value = "";
    input.focus();
  }

  /* Only the newest request may draw, so a slow poll never undoes a click. */
  function run(body) {
    var id = ++sequence;
    return call(body).then(function (result) {
      if (id !== sequence) return;
      view = result;
      showAlert("");
      login.hidden = true;
      stage.hidden = controls.hidden = false;
      render();
    }).catch(function (error) {
      if (id !== sequence) return;
      showAlert(Quiz.message(error));
      if (error.code === "wrong_key") signOut();
    });
  }

  function act(body) {
    if (busy) return;
    busy = true;
    setBusy();
    run(body).finally(function () { busy = false; setBusy(); });
  }

  function setBusy() {
    [next, back, reset].forEach(function (button) { button.setAttribute("aria-disabled", String(busy)); });
  }

  function forward() {
    if (!view || view.step > view.totalSteps) return;
    if (view.question && !view.revealed) act({ action: "go", step: view.step, revealed: true });
    else act({ action: "go", step: view.step + 1, revealed: false });
  }

  function backward() {
    if (!view || view.step === 0) return;
    if (view.revealed) act({ action: "go", step: view.step, revealed: false });
    else act({ action: "go", step: view.step - 1, revealed: view.step > 1 });
  }

  function qr() {
    var code = qrcode(0, "M");
    code.addData(joinUrl);
    code.make();
    var holder = el("div", "qs-qr");
    holder.innerHTML = code.createSvgTag({ cellSize: 8, margin: 32, scalable: true });
    var svg = holder.firstElementChild;
    svg.setAttribute("role", "img");
    svg.setAttribute("aria-label", "Código QR para entrar al quiz");
    return holder;
  }

  function join() {
    return el("div", "qs-join", [qr(), el("p", "qs-url", joinUrl.replace(/^https?:\/\//, "").replace(/\/$/, ""))]);
  }

  function render() {
    next.hidden = view.step > view.totalSteps;
    back.hidden = view.step === 0;
    next.textContent = view.step === 0 ? "Empezar"
      : view.question && !view.revealed ? "Mostrar resultados"
      : view.step === view.totalSteps ? "Terminar" : "Siguiente pregunta";

    var position = [view.round, view.step, view.revealed].join("|");
    var signature = position + (view.revealed ? JSON.stringify(view.counts) : "");
    var counter = stage.querySelector(".qs-votes");
    if (signature === shown) {
      if (counter) counter.textContent = Quiz.plural(view.votes, "respuesta", "respuestas");
      return;
    }
    shown = signature;

    if (view.step === 0) {
      stage.className = "qs-stage qs-stage--split";
      stage.replaceChildren(
        el("div", "", [el("h1", "", "Saca tu celular"), el("p", "qs-lead", "Escanea el código para responder cuatro preguntas rápidas. No pide tu nombre ni instalar nada.")]),
        join()
      );
    } else if (!view.question) {
      stage.className = "qs-stage";
      stage.replaceChildren(el("h1", "", "Gracias por participar"), el("p", "qs-lead", "Ahora sí, empezamos la charla."));
    } else {
      var main = el("div", "", [el("p", "eyebrow", "Pregunta " + view.step + " de " + view.totalSteps), el("h1", "", view.question.text)]);
      if (view.revealed) {
        main.appendChild(Quiz.results(view));
        if (!view.counts) main.appendChild(el("p", "qs-lead", "Hay menos de 5 respuestas: no mostramos el detalle para cuidar la privacidad."));
        main.appendChild(el("p", "qz-note", view.note));
        stage.className = "qs-stage";
        stage.replaceChildren(main);
      } else {
        var list = el("ol", "qs-options");
        view.question.options.forEach(function (text) { list.appendChild(el("li", "", text)); });
        main.appendChild(list);
        main.appendChild(el("p", "qs-votes", Quiz.plural(view.votes, "respuesta", "respuestas")));
        stage.className = "qs-stage qs-stage--split";
        stage.replaceChildren(main, join());
      }
    }
  }

  login.addEventListener("submit", function (event) {
    event.preventDefault();
    key = input.value.trim();
    if (!key) return;
    run({ action: "status" }).then(function () {
      if (!view) return;
      try { window.sessionStorage.setItem(STORE, key); } catch (e) { /* asks again after reload */ }
      next.focus();
    });
  });

  next.addEventListener("click", forward);
  back.addEventListener("click", backward);
  reset.addEventListener("click", function () {
    if (window.confirm("¿Empezar de cero? Los votos actuales dejarán de contar.")) act({ action: "reset" });
  });

  // Presenter remotes send Page Down / Page Up.
  document.addEventListener("keydown", function (event) {
    if (!view || event.repeat || event.ctrlKey || event.metaKey || event.altKey) return;
    if (event.key === "ArrowRight" || event.key === "PageDown") { event.preventDefault(); forward(); }
    if (event.key === "ArrowLeft" || event.key === "PageUp") { event.preventDefault(); backward(); }
  });

  window.setInterval(function () {
    if (view && !busy && document.visibilityState === "visible") run({ action: "status" });
  }, POLL_MS);

  if (key) run({ action: "status" });
})();
