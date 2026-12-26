/*
 * Cocina, Sabor y Movimiento · live survey, shared by the phone and the big screen.
 */
window.Quiz = (function () {
  "use strict";

  var MESSAGES = {
    storage_not_configured: "El quiz aún no está configurado: falta conectar la base de datos.",
    host_key_not_configured: "El quiz aún no está configurado: falta la clave en Vercel.",
    host_key_too_short: "La clave guardada en Vercel es muy corta: necesita 8 caracteres o más.",
    wrong_key: "Esa clave no es correcta.",
    too_many_votes: "Esta pregunta ya recibió el máximo de respuestas."
  };

  function request(path, options) {
    var controller = new AbortController();
    var timer = window.setTimeout(function () { controller.abort(); }, 8000);
    return fetch("/api/quiz/" + path, Object.assign({ signal: controller.signal }, options))
      .then(function (response) {
        return response.json().catch(function () { return {}; }).then(function (data) {
          if (response.ok) return data;
          var error = new Error(data.error || "http_" + response.status);
          error.code = data.error;
          throw error;
        });
      })
      .finally(function () { window.clearTimeout(timer); });
  }

  function message(error) {
    return MESSAGES[error.code] || "Hay un problema de conexión. Seguimos intentando.";
  }

  /* el("p", "class", "text" | [children]) */
  function el(tag, className, content) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (Array.isArray(content)) content.forEach(function (child) { if (child) node.appendChild(child); });
    else if (content != null) node.textContent = content;
    return node;
  }

  function plural(n, one, many) { return n + " " + (n === 1 ? one : many); }

  /* Result bars. `mine` is the option chosen on this phone, if any. */
  function results(view, mine) {
    var max = view.counts ? Math.max.apply(null, view.counts.concat(1)) : 1;
    var list = el("ol", "qz-results");
    view.question.options.forEach(function (text, i) {
      var right = view.correct === i;
      var tags = [];
      if (right) tags.push("Correcta");
      if (mine === i) tags.push("Tu respuesta");
      var count = view.counts ? view.counts[i] : null;
      var bar = el("span", "qz-bar");
      bar.style.width = (count === null ? 0 : count / max * 100) + "%";
      list.appendChild(el("li", "qz-result" + (right ? " is-right" : ""), [
        bar,
        el("span", "qz-result-text", [el("span", "", text), tags.length ? el("b", "", tags.join(" · ")) : null]),
        count === null ? null : el("span", "qz-count", String(count))
      ]));
    });
    return list;
  }

  return { request: request, message: message, el: el, plural: plural, results: results };
})();
