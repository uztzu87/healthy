/*
 * Cocina, Sabor y Movimiento · interactive tools.
 * Everything runs in the browser: nothing is stored or sent anywhere.
 */
(function () {
  "use strict";

  /* ------------------------------------------------------------------ *
   * Helpers
   * ------------------------------------------------------------------ */

  var nf = function (max, min) {
    return new Intl.NumberFormat("es-PE", {
      maximumFractionDigits: max,
      minimumFractionDigits: min || 0
    });
  };
  var fmt0 = nf(0);
  var fmt1 = nf(1);
  var fmt1Fixed = nf(1, 1);

  function $(sel, root) { return (root || document).querySelector(sel); }
  function $$(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }

  /** Parses user input such as "1,5", " 12 " or "1.5". Returns null when empty, NaN when invalid. */
  function parseNum(raw) {
    var s = String(raw == null ? "" : raw).trim().replace(/\s+/g, "").replace(",", ".");
    if (s === "") return null;
    if (!/^\d*\.?\d+$|^\d+\.$/.test(s)) return NaN;
    return parseFloat(s);
  }

  function setText(el, text) {
    if (el && el.textContent !== text) el.textContent = text;
  }

  function radioValue(form, name) {
    var el = form.querySelector('input[name="' + name + '"]:checked');
    return el ? el.value : null;
  }

  function showMsg(el, text, kind) {
    if (!text) { el.hidden = true; el.textContent = ""; return; }
    el.textContent = text;
    el.classList.toggle("is-info", kind === "info");
    el.hidden = false;
  }

  /** Reads a numeric field, flags it invalid when out of range, and returns the value or null. */
  function readField(input, min, max) {
    var v = parseNum(input.value);
    var bad = v !== null && (isNaN(v) || v < min || v > max);
    input.setAttribute("aria-invalid", bad ? "true" : "false");
    return bad || v === null ? null : v;
  }

  function clamp(v, lo, hi) { return Math.min(hi, Math.max(lo, v)); }

  /* ------------------------------------------------------------------ *
   * Event status (Lima time). ?now=2026-12-26T17:40 overrides for testing.
   * ------------------------------------------------------------------ */

  function initEventStatus() {
    var box = $("#event-status");
    var text = $("#event-status-text");
    if (!box || !text) return;
    var EVENT = { y: 2026, m: 12, d: 26, start: 16 * 60, end: 19 * 60 + 30 };

    function limaNow() {
      var override = new URLSearchParams(window.location.search).get("now");
      var m = override && /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(override);
      if (m) return { y: +m[1], mo: +m[2], d: +m[3], mins: +m[4] * 60 + +m[5] };
      var p = {};
      new Intl.DateTimeFormat("en-CA", {
        timeZone: "America/Lima", year: "numeric", month: "2-digit", day: "2-digit",
        hour: "2-digit", minute: "2-digit", hourCycle: "h23"
      }).formatToParts(new Date()).forEach(function (x) { p[x.type] = x.value; });
      return { y: +p.year, mo: +p.month, d: +p.day, mins: (+p.hour % 24) * 60 + +p.minute };
    }

    function render() {
      var now = limaNow();
      var diff = Math.round((Date.UTC(EVENT.y, EVENT.m - 1, EVENT.d) - Date.UTC(now.y, now.mo - 1, now.d)) / 86400000);
      var live = false;
      var label;
      if (diff > 1) label = "Faltan " + diff + " días";
      else if (diff === 1) label = "Es mañana, a las 4:00 pm";
      else if (diff === 0 && now.mins < EVENT.start) label = "Hoy a las 4:00 pm";
      else if (diff === 0 && now.mins < EVENT.end) { label = "En vivo ahora"; live = true; }
      else if (diff === 0) label = "Gracias por venir";
      else label = "Ahora sigue el reto de 30 días";
      setText(text, label);
      box.classList.toggle("is-live", live);
    }

    render();
    window.setInterval(render, 60000);
    document.addEventListener("visibilitychange", function () {
      if (document.visibilityState === "visible") render();
    });
  }

  /* ------------------------------------------------------------------ *
   * Tool 1: label reader (Ley 30021, second-phase parameters per 100 g/ml)
   * ------------------------------------------------------------------ */

  var LIMITS = {
    solid: { sodium: 400, sugar: 10, sat: 4 },
    drink: { sodium: 100, sugar: 5, sat: 3 }
  };
  var TSP_SUGAR_G = 4;          // 1 cucharadita de azúcar
  var SALT_PER_MG_SODIUM = 2.5; // g de sal = mg de sodio x 2.5 / 1000
  var SALT_DAY_G = 5;           // OMS: menos de 5 g de sal al día

  // Approximate, brand-free values per 100 g or 100 ml.
  var EXAMPLES = {
    gaseosa: { kind: "drink", protein: 0, carbs: 10.6, sugar: 10.6, fat: 0, sat: 0, trans: 0, sodium: 10, amount: 500 },
    galletas: { kind: "solid", protein: 5, carbs: 70, sugar: 36, fat: 20, sat: 10, trans: 0, sodium: 290, amount: 50 },
    cubito: { kind: "solid", protein: 10, carbs: 20, sugar: 5, fat: 25, sat: 13, trans: 0, sodium: 17000, amount: 10 },
    yogur: { kind: "drink", protein: 2.7, carbs: 13.5, sugar: 12.5, fat: 2.4, sat: 1.5, trans: 0, sodium: 45, amount: 200 },
    avena: { kind: "solid", protein: 13, carbs: 60, sugar: 1, fat: 7, sat: 1.3, trans: 0, sodium: 5, amount: 40 }
  };
  var NUTRIENTS = ["protein", "carbs", "sugar", "fat", "sat", "trans", "sodium"];

  function initLabelTool() {
    var form = $("#label-form");
    if (!form) return;
    var msg = $("#label-msg");
    var octBox = $("#octagons");
    var chips = $$(".chip-btn", form);
    var servingField = $('[data-when-basis="serving"]', form);
    var lastOctKey = null;

    function input(name) { return form.elements[name]; }

    function setExample(key) {
      var ex = EXAMPLES[key];
      form.querySelector('input[name="kind"][value="' + ex.kind + '"]').checked = true;
      form.querySelector('input[name="basis"][value="100"]').checked = true;
      input("serving").value = "";
      NUTRIENTS.forEach(function (n) { input(n).value = String(ex[n]).replace(".", ","); });
      input("amount").value = String(ex.amount);
      chips.forEach(function (c) { c.setAttribute("aria-pressed", c.dataset.example === key ? "true" : "false"); });
      render();
    }

    function octagonHtml(title, note) {
      return '<div class="octagon" role="img" aria-label="' + title + '"><span><b>' + title + "</b><small>" + note + "</small></span></div>";
    }

    function render() {
      var kind = radioValue(form, "kind");
      var basis = radioValue(form, "basis");
      var drink = kind === "drink";
      var unit = drink ? "ml" : "g";

      $$("[data-unit]", form.parentNode.parentNode).forEach(function (el) { setText(el, unit); });
      $$("[data-unit-100]", form).forEach(function (el) { setText(el, "100 " + unit); });
      $$("[data-verb]", form.parentNode.parentNode).forEach(function (el) { setText(el, drink ? "tomar" : "comer"); });
      servingField.hidden = basis !== "serving";

      var v = {};
      var any = false;
      NUTRIENTS.forEach(function (n) {
        v[n] = readField(input(n), 0, n === "sodium" ? 100000 : 1000);
        if (v[n] !== null) any = true;
      });
      var serving = basis === "serving" ? readField(input("serving"), 0.1, 5000) : 100;
      var amountRaw = readField(input("amount"), 0, 10000);
      var invalid = $$('input[aria-invalid="true"]', form).length > 0;

      if (invalid) {
        showMsg(msg, "Revisa los números marcados: solo cifras, sin letras ni negativos.");
      } else if (basis === "serving" && serving === null && any) {
        showMsg(msg, "Escribe el tamaño de la porción que dice la etiqueta, en " + unit + ".", "info");
      } else if (v.sugar !== null && v.carbs !== null && v.sugar > v.carbs) {
        showMsg(msg, "Los azúcares no pueden ser más que los carbohidratos. Revisa la etiqueta.", "info");
      } else if (v.fat !== null && ((v.sat || 0) + (v.trans || 0)) > v.fat) {
        showMsg(msg, "La grasa saturada y la trans no pueden sumar más que la grasa total. Revisa la etiqueta.", "info");
      } else {
        showMsg(msg, "");
      }

      var ready = any && serving !== null;
      var factor = ready ? 100 / serving : 0;
      var per100 = {};
      NUTRIENTS.forEach(function (n) { per100[n] = (v[n] || 0) * factor; });
      var amount = amountRaw !== null ? amountRaw : (basis === "serving" && serving ? serving : 100);
      var eaten = {};
      NUTRIENTS.forEach(function (n) { eaten[n] = per100[n] * amount / 100; });

      // Octagons, compared per 100 g / 100 ml with "mayor o igual" as the law states.
      var lim = LIMITS[kind];
      var round2 = function (x) { return Math.round(x * 100) / 100; };
      var oct = [];
      if (ready) {
        if (round2(per100.sugar) >= lim.sugar) oct.push(["Alto en azúcar", "Evitar su consumo excesivo"]);
        if (round2(per100.sodium) >= lim.sodium) oct.push(["Alto en sodio", "Evitar su consumo excesivo"]);
        if (round2(per100.sat) >= lim.sat) oct.push(["Alto en grasas saturadas", "Evitar su consumo excesivo"]);
        if (per100.trans > 0) oct.push(["Contiene grasas trans", "Evitar su consumo"]);
      }
      var octKey = ready ? oct.map(function (o) { return o[0]; }).join("|") || "none" : "empty";
      if (octKey !== lastOctKey) {
        lastOctKey = octKey;
        if (!ready) {
          octBox.innerHTML = '<div class="empty" style="margin:0;width:100%"><p>Copia los números de la etiqueta o prueba un ejemplo.</p></div>';
        } else if (!oct.length) {
          octBox.innerHTML = '<div class="octagon-clear"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M8 12.5l2.7 2.7L16.5 9"/></svg><span>Sin octógonos: no pasa los límites de la ley.</span></div>';
        } else {
          octBox.innerHTML = oct.map(function (o) { return octagonHtml(o[0], o[1]); }).join("");
        }
      }

      // Sugar in teaspoons.
      var tsp = eaten.sugar / TSP_SUGAR_G;
      setText($("#r-sugar-tsp"), tsp >= 10 ? fmt0.format(tsp) : fmt1.format(tsp));
      var spoons = $("#r-sugar-spoons");
      var full = Math.floor(tsp);
      var half = tsp - full >= 0.5;
      var shown = Math.min(full, 24);
      var html = "";
      for (var i = 0; i < shown; i++) html += "<i></i>";
      if (full > 24) html += '<span class="more">+' + (full - 24) + "</span>";
      else if (half) html += '<i class="is-half"></i>';
      if (spoons.innerHTML !== html) spoons.innerHTML = html;

      // Salt.
      var saltG = eaten.sodium * SALT_PER_MG_SODIUM / 1000;
      var saltPct = saltG / SALT_DAY_G * 100;
      setText($("#r-salt-g"), saltG >= 10 ? fmt0.format(saltG) : fmt1.format(saltG));
      var meter = $("#r-salt-meter");
      meter.style.width = clamp(saltPct, 0, 100) + "%";
      meter.classList.toggle("is-high", saltPct >= 30);
      setText($("#r-salt-foot"), ready
        ? fmt0.format(saltPct) + "% del máximo del día (5 g, una cucharadita)"
        : "El máximo del día es 5 g, una cucharadita");

      // Calories and where they come from.
      var kP = eaten.protein * 4, kC = eaten.carbs * 4, kF = eaten.fat * 9;
      var kcal = kP + kC + kF;
      setText($("#r-kcal"), fmt0.format(kcal) + " kcal");
      var bar = $("#r-macro-bar").children;
      var pct = function (x) { return kcal > 0 ? x / kcal * 100 : 0; };
      bar[0].style.width = pct(kP) + "%";
      bar[1].style.width = pct(kC) + "%";
      bar[2].style.width = pct(kF) + "%";
      var legend = [
        ["Proteína", eaten.protein, pct(kP), "var(--rocoto)"],
        ["Carbohidratos", eaten.carbs, pct(kC), "var(--aji)"],
        ["Grasa", eaten.fat, pct(kF), "var(--morado)"]
      ].map(function (r) {
        return '<li><i style="background:' + r[3] + '"></i>' + r[0] + " " + fmt1.format(r[1]) + " g · " + fmt0.format(r[2]) + "%</li>";
      }).join("");
      var legendEl = $("#r-macro-legend");
      if (legendEl.innerHTML !== legend) legendEl.innerHTML = legend;

      var summary = !ready ? "" :
        (oct.length ? oct.length + (oct.length === 1 ? " octógono: " : " octógonos: ") + oct.map(function (o) { return o[0].toLowerCase(); }).join(", ") + ". " : "Sin octógonos. ") +
        "En " + fmt0.format(amount) + " " + unit + ": " + fmt1.format(tsp) + " cucharaditas de azúcar, " + fmt1.format(saltG) + " g de sal y " + fmt0.format(kcal) + " kcal.";
      setText($("#label-summary"), summary);
    }

    chips.forEach(function (c) {
      c.addEventListener("click", function () { setExample(c.dataset.example); });
    });
    form.addEventListener("input", function (e) {
      if (e.target.name !== "kind" && e.target.name !== "basis") {
        chips.forEach(function (c) { c.setAttribute("aria-pressed", "false"); });
      }
      render();
    });
    form.addEventListener("change", render);
    form.addEventListener("reset", function () {
      chips.forEach(function (c) { c.setAttribute("aria-pressed", "false"); });
      window.setTimeout(render, 0);
    });
    form.addEventListener("submit", function (e) { e.preventDefault(); });

    setExample("gaseosa");
  }

  /* ------------------------------------------------------------------ *
   * Tool 2: BMI and waist
   * ------------------------------------------------------------------ */

  // Each class is [label, lower bound (inclusive unless lowerExclusive), color, pill bg, pill fg].
  var BMI_ADULT = [
    { label: "Delgadez", from: 0, color: "#E3C47A", bg: "#FFF3D6", fg: "#6B4A00" },
    { label: "Normal", from: 18.5, color: "#2E7A4C", bg: "#E6F2EA", fg: "#1C4D30" },
    { label: "Sobrepeso", from: 25, color: "#EFAE12", bg: "#FFF3D6", fg: "#6B4A00" },
    { label: "Obesidad grado 1", from: 30, color: "#E0705F", bg: "#FCE9E6", fg: "#8E1E17" },
    { label: "Obesidad grado 2", from: 35, color: "#C8322A", bg: "#FCE9E6", fg: "#8E1E17" },
    { label: "Obesidad grado 3", from: 40, color: "#8E1E17", bg: "#FCE9E6", fg: "#8E1E17" }
  ];
  // MINSA, persona adulta mayor (60+): ≤23 delgadez, >23 a <28 normal, ≥28 a <32 sobrepeso, ≥32 obesidad.
  var BMI_OLDER = [
    { label: "Delgadez", from: 0, color: "#E3C47A", bg: "#FFF3D6", fg: "#6B4A00" },
    { label: "Normal", from: 23, lowerExclusive: true, color: "#2E7A4C", bg: "#E6F2EA", fg: "#1C4D30" },
    { label: "Sobrepeso", from: 28, color: "#EFAE12", bg: "#FFF3D6", fg: "#6B4A00" },
    { label: "Obesidad", from: 32, color: "#C8322A", bg: "#FCE9E6", fg: "#8E1E17" }
  ];
  var GAUGE_MIN = 14, GAUGE_MAX = 44;

  function classify(table, bmi) {
    var found = table[0];
    table.forEach(function (c) {
      if (c.lowerExclusive ? bmi > c.from : bmi >= c.from) found = c;
    });
    return found;
  }

  function initBmiTool() {
    var form = $("#bmi-form");
    if (!form) return;
    var msg = $("#bmi-msg");
    var lastTable = null;

    function buildGauge(table) {
      if (lastTable === table) return;
      lastTable = table;
      var track = $("#r-gauge-track");
      var scale = $("#r-gauge-scale");
      var span = GAUGE_MAX - GAUGE_MIN;
      track.innerHTML = table.map(function (c, i) {
        var from = Math.max(c.from, GAUGE_MIN);
        var to = i + 1 < table.length ? table[i + 1].from : GAUGE_MAX;
        return '<span style="flex:' + (to - from) / span + ";background:" + c.color + '"></span>';
      }).join("");
      scale.innerHTML = table.slice(1).map(function (c) {
        return '<span style="left:' + (c.from - GAUGE_MIN) / span * 100 + '%">' + fmt1.format(c.from) + "</span>";
      }).join("");
    }

    function render() {
      var sex = radioValue(form, "sex");
      var age = readField(form.elements.age, 1, 120);
      var weight = readField(form.elements.weight, 2, 350);
      var heightRaw = parseNum(form.elements.height.value);
      // Accept the height in meters too (1,65 means 165 cm).
      var height = heightRaw !== null && !isNaN(heightRaw) && heightRaw > 0.5 && heightRaw < 2.6
        ? heightRaw * 100
        : readField(form.elements.height, 50, 260);
      if (heightRaw !== null && heightRaw > 0.5 && heightRaw < 2.6) form.elements.height.setAttribute("aria-invalid", "false");
      var waist = readField(form.elements.waist, 30, 250);

      var invalid = $$('input[aria-invalid="true"]', form).length > 0;
      var minor = age !== null && age < 18;
      if (invalid) showMsg(msg, "Revisa los números marcados: edad en años, peso en kilos y talla en centímetros.");
      else if (minor) showMsg(msg, "Para menores de 18 años, el IMC se evalúa con tablas por edad y sexo. Su pediatra puede ayudarte.", "info");
      else showMsg(msg, "");

      var ready = !invalid && !minor && age !== null && weight !== null && height !== null;
      $("#bmi-empty").hidden = ready;
      $("#bmi-result").hidden = !ready;
      if (!ready) { setText($("#bmi-summary"), ""); return; }

      var older = age >= 60;
      var table = older ? BMI_OLDER : BMI_ADULT;
      var m = height / 100;
      var bmi = Math.round(weight / (m * m) * 10) / 10;
      var cls = classify(table, bmi);

      buildGauge(table);
      setText($("#r-bmi"), fmt1Fixed.format(bmi));
      var pill = $("#r-bmi-cat");
      setText(pill, cls.label);
      pill.style.setProperty("--pill-bg", cls.bg);
      pill.style.setProperty("--pill-fg", cls.fg);
      $("#r-gauge-marker").style.left = clamp((bmi - GAUGE_MIN) / (GAUGE_MAX - GAUGE_MIN) * 100, 0, 100) + "%";

      var lo = older ? 23.1 : 18.5;
      var hi = older ? 27.9 : 24.9;
      setText($("#r-bmi-range"), "Para tu talla, el rango " + (older ? "normal a partir de los 60 años" : "normal") +
        " va de " + fmt0.format(lo * m * m) + " a " + fmt0.format(hi * m * m) + " kg.");

      // Waist (MINSA): women ≥80 high, ≥88 very high; men ≥94 high, ≥102 very high.
      var waistBox = $("#r-waist");
      var waistText = "";
      var waistRisk = null;
      if (waist !== null) {
        var cut = sex === "m" ? [94, 102] : [80, 88];
        waistRisk = waist >= cut[1] ? "muy alto" : waist >= cut[0] ? "alto" : "bajo";
        waistText = waistRisk === "bajo"
          ? "Tus " + fmt0.format(waist) + " cm están por debajo de " + cut[0] + " cm: riesgo bajo de diabetes y enfermedades del corazón."
          : "Tus " + fmt0.format(waist) + " cm indican un riesgo " + waistRisk + " de diabetes y enfermedades del corazón" +
            " (desde " + (waistRisk === "alto" ? cut[0] : cut[1]) + " cm). La cintura es de lo primero que baja al caminar y dejar el azúcar.";
      }
      waistBox.hidden = waist === null;
      setText($("#r-waist-text"), waistText);

      var tips = [];
      var label = cls.label;
      if (label === "Delgadez") {
        tips.push("Suma proteína en cada comida: huevo, pescado, pollo o menestras.");
        tips.push(older
          ? "En personas mayores, bajar de peso sin buscarlo es motivo para consultar con el médico."
          : "Si bajaste de peso sin querer, coméntalo con tu médico.");
      } else if (label === "Normal") {
        tips.push("Sigue moviéndote: 150 minutos de caminata a la semana, repartidos como quieras.");
        tips.push("Mantén el plato con la mitad de verduras y la bebida sin azúcar.");
      } else {
        var w5 = weight * 0.05, w10 = weight * 0.10;
        tips.push("Bajar entre " + fmt0.format(w5) + " y " + fmt0.format(w10) + " kg (5 a 10% de tu peso) ya mejora el azúcar y la presión.");
        tips.push("Camina 10 minutos después del almuerzo y de la cena.");
        tips.push("Media porción de arroz, más verduras y menestras.");
        tips.push("Cambia la gaseosa por agua o chicha morada sin azúcar.");
        if (label.indexOf("Obesidad") === 0) tips.push("Tu médico o nutricionista puede acompañarte con un plan a tu medida.");
      }
      if (waistRisk && waistRisk !== "bajo" && label === "Normal") {
        tips.push("Aunque tu IMC sea normal, la cintura cuenta: caminar a diario ayuda a reducirla.");
      }
      var tipsHtml = tips.map(function (t) { return "<li>" + t + "</li>"; }).join("");
      var tipsEl = $("#r-bmi-tips");
      if (tipsEl.innerHTML !== tipsHtml) tipsEl.innerHTML = tipsHtml;

      setText($("#bmi-summary"), "IMC " + fmt1Fixed.format(bmi) + ": " + label + "." + (waistRisk ? " Cintura: riesgo " + waistRisk + "." : ""));
    }

    form.addEventListener("input", render);
    form.addEventListener("change", render);
    form.addEventListener("submit", function (e) { e.preventDefault(); });
    form._render = render;
    render();
  }

  /* ------------------------------------------------------------------ *
   * Tool 3: the plate
   * ------------------------------------------------------------------ */

  var PLATES = {
    before: { veg: 15, pro: 30, carb: 55 },
    after: { veg: 50, pro: 25, carb: 25 }
  };
  var GROUPS = {
    veg: {
      name: "verduras",
      after: "La mitad del plato. Ensalada criolla, solterito o verduras salteadas: llenan, refrescan y casi no suben el azúcar.",
      before: "En el plato de siempre casi no queda espacio para las verduras. Sírvelas primero y el resto se acomoda.",
      items: ["Tomate", "Lechuga", "Pepino", "Zanahoria", "Vainitas", "Brócoli", "Caigua", "Zapallo", "Beterraga", "Cebolla"]
    },
    pro: {
      name: "proteína",
      after: "Un cuarto del plato, más o menos del tamaño de la palma de tu mano. Mejor sancochada, al horno o a la plancha.",
      before: "La proteína de siempre está bien. Lo que cambia es cómo se cocina: menos fritura, más horno y plancha.",
      items: ["Pollo sin piel", "Pescado", "Huevo", "Lentejas", "Frejoles", "Pallares", "Corazón", "Queso fresco"]
    },
    carb: {
      name: "carbohidratos",
      after: "Un cuarto del plato. Elige uno: arroz, papa o camote, no los tres juntos.",
      before: "En el plato de siempre el arroz y la papa llenan más de la mitad. Con la mitad de esa porción se come igual de rico.",
      items: ["Arroz", "Papa", "Camote", "Yuca", "Choclo", "Quinua", "Fideos", "Pan integral"]
    }
  };
  var ORDER = ["veg", "pro", "carb"];

  function initPlateTool() {
    var svg = $(".plate");
    if (!svg) return;
    var state = "after";
    var focus = "veg";
    var switches = $$("[data-plate]");
    var groupBtns = $$(".group-btn");
    var detail = $("#group-detail");

    function render() {
      var plate = PLATES[state];
      var start = 0;
      var GAP = 1.2;
      ORDER.forEach(function (g) {
        var seg = svg.querySelector('.plate-seg[data-group="' + g + '"]');
        var len = plate[g];
        seg.style.strokeDasharray = (len - GAP) + " " + (100 - len + GAP);
        seg.style.strokeDashoffset = String(-start);
        seg.classList.toggle("is-focus", g === focus);
        start += len;
      });
      svg.classList.add("has-focus");
      setText($("#plate-pct"), plate[focus] + "%");
      setText($("#plate-pct-label"), GROUPS[focus].name);
      setText($("#plate-svg-title"), (state === "after" ? "El plato que nos cuida" : "El plato de siempre") +
        ": " + plate.veg + "% verduras, " + plate.pro + "% proteína y " + plate.carb + "% carbohidratos.");

      switches.forEach(function (b) { b.setAttribute("aria-pressed", b.dataset.plate === state ? "true" : "false"); });
      groupBtns.forEach(function (b) {
        var g = b.dataset.group;
        b.setAttribute("aria-pressed", g === focus ? "true" : "false");
        setText(b.querySelector("[data-share]"), plate[g] + "%");
      });
      var info = GROUPS[focus];
      var html = "<p>" + info[state] + "</p><ul>" + info.items.map(function (i) { return "<li>" + i + "</li>"; }).join("") + "</ul>";
      if (detail.innerHTML !== html) detail.innerHTML = html;
    }

    switches.forEach(function (b) { b.addEventListener("click", function () { state = b.dataset.plate; render(); }); });
    groupBtns.forEach(function (b) { b.addEventListener("click", function () { focus = b.dataset.group; render(); }); });

    // Start on the usual plate, then show the change once on load (skipped with reduced motion).
    var reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduce) { render(); return; }
    state = "before";
    render();
    window.setTimeout(function () { state = "after"; render(); }, 700);
  }

  /* ------------------------------------------------------------------ *
   * Tool 4: calories and macros (Mifflin-St Jeor)
   * ------------------------------------------------------------------ */

  var MEALS = [["Desayuno", 0.25], ["Almuerzo", 0.35], ["Lonche", 0.15], ["Cena", 0.25]];

  function initKcalTool() {
    var form = $("#kcal-form");
    if (!form) return;
    var msg = $("#kcal-msg");

    function render() {
      var sex = radioValue(form, "sex");
      var age = readField(form.elements.age, 1, 120);
      var weight = readField(form.elements.weight, 2, 350);
      var heightRaw = parseNum(form.elements.height.value);
      var height = heightRaw !== null && !isNaN(heightRaw) && heightRaw > 0.5 && heightRaw < 2.6
        ? heightRaw * 100
        : readField(form.elements.height, 50, 260);
      if (heightRaw !== null && heightRaw > 0.5 && heightRaw < 2.6) form.elements.height.setAttribute("aria-invalid", "false");
      var activity = parseFloat(radioValue(form, "activity"));
      var goal = radioValue(form, "goal");

      var invalid = $$('input[aria-invalid="true"]', form).length > 0;
      var minor = age !== null && age < 18;
      if (invalid) showMsg(msg, "Revisa los números marcados: edad en años, peso en kilos y talla en centímetros.");
      else if (minor) showMsg(msg, "Para menores de 18 años las necesidades cambian con el crecimiento. Su pediatra o nutricionista puede calcularlas.", "info");
      else showMsg(msg, "");

      var ready = !invalid && !minor && age !== null && weight !== null && height !== null;
      $("#kcal-empty").hidden = ready;
      $("#kcal-result").hidden = !ready;
      if (!ready) { setText($("#kcal-summary"), ""); return; }

      var bmr = 10 * weight + 6.25 * height - 5 * age + (sex === "m" ? 5 : -161);
      var tdee = bmr * activity;
      var floor = sex === "m" ? 1500 : 1200;
      var target = goal === "lose" ? Math.max(tdee * 0.85, Math.min(floor, tdee)) : tdee;
      target = Math.round(target / 10) * 10;

      var pro = Math.round(target * 0.20 / 4);
      var carb = Math.round(target * 0.50 / 4);
      var fat = Math.round(target * 0.30 / 9);

      setText($("#r-kcal-day"), fmt0.format(target));
      setText($("#r-pro-g"), fmt0.format(pro) + " g");
      setText($("#r-carb-g"), fmt0.format(carb) + " g");
      setText($("#r-fat-g"), fmt0.format(fat) + " g");

      var meals = MEALS.map(function (mm) {
        var k = Math.round(target * mm[1] / 10) * 10;
        return "<li><span>" + mm[0] + '</span><span class="bar"><span style="width:' + (mm[1] / 0.35 * 100) + '%"></span></span><b>' + fmt0.format(k) + " kcal</b></li>";
      }).join("");
      var mealsEl = $("#r-meals");
      if (mealsEl.innerHTML !== meals) mealsEl.innerHTML = meals;

      var notes = [];
      if (goal === "lose") {
        notes.push("Son unas " + fmt0.format(Math.max(0, Math.round((tdee - target) / 10) * 10)) + " kcal menos de lo que gastas al día. Así se baja poco a poco, sin pasar hambre.");
      } else {
        notes.push("Es lo que gastas en un día normal con tu nivel de movimiento.");
      }
      if (age >= 65 && pro < weight) {
        notes.push("Desde los 65 años conviene llegar a unos " + fmt0.format(weight) + " g de proteína al día (1 g por kilo) para cuidar los músculos.");
      }
      setText($("#r-kcal-note"), notes.join(" "));
      setText($("#kcal-summary"), "Unas " + fmt0.format(target) + " kcal al día: " + pro + " g de proteína, " + carb + " g de carbohidratos y " + fat + " g de grasas.");
    }

    form.addEventListener("input", render);
    form.addEventListener("change", render);
    form.addEventListener("submit", function (e) { e.preventDefault(); });
    form._render = render;
    render();
  }

  /* ------------------------------------------------------------------ *
   * Shared profile: age, sex, weight and height typed once fill both forms.
   * ------------------------------------------------------------------ */

  function initSync() {
    var forms = $$("#bmi-form, #kcal-form");
    function rerender(except) {
      forms.forEach(function (f) { if (f !== except && f._render) f._render(); });
    }
    document.addEventListener("input", function (e) {
      var key = e.target.dataset && e.target.dataset.sync;
      if (!key || e.target.type === "radio") return;
      $$('input[data-sync="' + key + '"]').forEach(function (other) {
        if (other !== e.target && other.value !== e.target.value) other.value = e.target.value;
      });
      rerender(e.target.form);
    });
    document.addEventListener("change", function (e) {
      var key = e.target.dataset && e.target.dataset.sync;
      if (!key || e.target.type !== "radio" || !e.target.checked) return;
      $$('input[type="radio"][data-sync="' + key + '"][value="' + e.target.value + '"]').forEach(function (other) {
        other.checked = true;
      });
      rerender(e.target.form);
    });
  }

  initEventStatus();
  initLabelTool();
  initBmiTool();
  initPlateTool();
  initKcalTool();
  initSync();
})();
