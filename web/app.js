/* ¿Qué tanto sabes de IA? · front (vanilla, sin build) */
(() => {
  "use strict";

  const $ = (s) => document.querySelector(s);
  const DOCS = {
    GEN: { nombre: "Generales", en: "General", color: "#2a4f3c" },
    ENS: { nombre: "Enseñanza-Aprendizaje", en: "Teaching and Learning", color: "#f74a2d" },
    CIE: { nombre: "Ciencia, Tecnología e Innovación", en: "Science, Technology and Innovation", color: "#234c92" },
    EXT: { nombre: "Extensión y Educación Continuada", en: "Outreach and Continuing Education", color: "#f7c733" },
    GES: { nombre: "Gestión Institucional", en: "Institutional Management", color: "#1d1d11" },
  };
  const PREFIJO = Object.fromEntries(Object.entries(DOCS).map(([k, d]) => [d.nombre, k]));
  const DOC_DEL_ROL = { estudiante: "ENS", profesor: "ENS", investigador: "CIE", administrativo: "GES" };
  const N_PREGUNTAS = 10;
  // mientras la comisión revisa el banco se juega también lo pendiente; al publicar, dejar solo "aprobada"
  const ESTADOS_JUGABLES = ["aprobada", "pendiente_revision"];
  // cuatro rangos de resultado: cada ciclo de 10 preguntas da uno, según los aciertos (de mayor a menor exigencia)
  // (los ids se conservan para no perder lo que cada navegador ya guardó)
  const INSIGNIAS = [
    { id: "i10", nombre: "Dominio del tema", en: "Full command", min: 10, marca: "10", requisito: "10 de 10", reqEn: "10 of 10" },
    { id: "i8", nombre: "Muy buen manejo", en: "Very good grasp", min: 8, marca: "8", requisito: "8 o 9", reqEn: "8 or 9" },
    { id: "i6", nombre: "Buen avance", en: "Good progress", min: 6, marca: "6", requisito: "6 o 7", reqEn: "6 or 7" },
    { id: "i0", nombre: "En proceso", en: "Getting there", min: 0, marca: "5", requisito: "5 o menos", reqEn: "5 or fewer" },
  ];

  const DATOS_V = "20261203b";   // súbelo cuando cambien los JSON de data/, para que nadie vea una copia vieja
  const quieto = matchMedia("(prefers-reduced-motion: reduce)");
  let pausado = quieto.matches;

  const guardar = (k, v) => { try { localStorage.setItem(k, v); } catch (e) { /* sin almacenamiento */ } };
  const leer = (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } };

  // idioma de todo el sitio: español (original) o inglés (data/*-en.json y TXT.en, traducción hecha a mano)
  let idioma = leer("tita.idioma") === "en" ? "en" : "es";
  const L = (es, en) => (idioma === "en" ? en : es);
  const docNombre = (k) => (idioma === "en" ? DOCS[k].en : DOCS[k].nombre);
  const docDeNombre = (nombre) => (PREFIJO[nombre] ? docNombre(PREFIJO[nombre]) : nombre);
  const apartado = (a) => (idioma === "en" ? a.replace(/^Apartado/, "Section") : a);

  /* ================= Nube de conceptos ================= */
  const Nube = (() => {
    const cv = $("#nube"), cx = cv.getContext("2d");
    let W = 0, H = 0, DPR = 1, nodos = [], enlaces = [], porId = {};
    let yaw = 0.4, pitch = -0.25, yawObj = yaw, pitchObj = pitch;
    let zoom = 1, zoomObj = 1, giro = 0.0009, interactiva = false;
    let hover = null, arrastre = null, seleccionado = null, alSeleccionar = null, t0 = performance.now();
    let cadena = [];   // inicio: conceptos elegidos en la rueda, en orden; se unen con una línea
    let resaltados = new Set();   // mapa: conceptos que comparten pregunta con el seleccionado (resalte suave)

    function cargar(graph) {
      const orden = [...graph.nodes].sort((a, b) =>
        a.doc_principal.localeCompare(b.doc_principal) || b.peso - a.peso);
      const n = orden.length, oro = Math.PI * (3 - Math.sqrt(5));
      const maxPeso = Math.max(...orden.map((d) => d.peso));
      nodos = orden.map((d, i) => {
        const y = 1 - (i / (n - 1)) * 2, r = Math.sqrt(1 - y * y), th = i * oro;
        return { ...d, x: Math.cos(th) * r, y, z: Math.sin(th) * r,
          tam: 1.6 + 3.2 * Math.sqrt(d.peso / maxPeso), estado: "inactivo", t: 0 };
      });
      porId = Object.fromEntries(nodos.map((d) => [d.id, d]));
      enlaces = graph.links.filter((l) => porId[l.source] && porId[l.target])
        .map((l) => ({ a: porId[l.source], b: porId[l.target], peso: l.peso }));
    }

    function medir() {
      DPR = Math.min(devicePixelRatio || 1, 2);
      W = innerWidth; H = innerHeight;
      cv.width = W * DPR; cv.height = H * DPR;
    }

    // centro y radio según la vista: en móvil la nube sube para dejar sitio al panel
    function marco() {
      const movil = W < 720, vista = document.body.dataset.vista;
      // acerca: la esfera a la izquierda, el texto a la derecha
      if (vista === "acerca" && W >= 860) return { cx: W * 0.27, cy: H * 0.52, R: Math.min(H * 0.3, W * 0.17) * zoom };
      // inicio: esfera arriba a la izquierda, llamado a jugar debajo, rueda de conceptos a la derecha
      if (vista === "inicio") {
        if (W < 860) { const r = Math.min(W * 0.3, H * 0.14) * zoom; return { cx: W * 0.5, cy: 62 + r, R: r }; }
        // mismas medidas que usa el CSS para ubicar la rueda y los indicadores alrededor de la esfera
        return { cx: W * 0.4, cy: H * 0.37, R: Math.min(H * 0.21, W * 0.14) * zoom };
      }
      const conPanel = ["inicio", "quiz", "cierre", "acerca", "consulta"].includes(vista);
      // en móvil la ficha ocupa la mitad de abajo: la nube sube para que el punto elegido se vea
      const cy = movil && (conPanel || seleccionado) ? H * 0.27 : conPanel ? H * 0.38 : H * 0.5;
      const R = (movil ? (conPanel ? Math.min(W * 0.28, H * 0.22) : W * 0.3) : Math.min(W, H) * (conPanel ? 0.27 : 0.38)) * zoom;
      // en móvil las etiquetas salen a la derecha del punto: correr el centro a la izquierda
      return { cx: movil ? W * 0.4 : W / 2, cy: movil && !conPanel && !seleccionado ? H * 0.38 : cy, R };
    }

    function proyectar(d, m) {
      const cyw = Math.cos(yaw), syw = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch);
      const x1 = d.x * cyw + d.z * syw, z1 = -d.x * syw + d.z * cyw;
      const y2 = d.y * cp - z1 * sp, z2 = d.y * sp + z1 * cp;
      const f = 2.6 / (2.6 - z2);
      d.px = m.cx + x1 * m.R * f; d.py = m.cy + y2 * m.R * f; d.pz = z2; d.f = f;
    }

    function dibujar(now) {
      const dt = Math.min(now - t0, 50); t0 = now;
      // el giro se detiene mientras el puntero está sobre un punto o hay una ficha abierta
      if (!pausado && !arrastre && !hover && !seleccionado) yawObj += giro * dt;
      const k = pausado ? 1 : 0.06;
      yaw += (yawObj - yaw) * k; pitch += (pitchObj - pitch) * k; zoom += (zoomObj - zoom) * (pausado ? 1 : 0.05);

      cx.setTransform(DPR, 0, 0, DPR, 0, 0);
      cx.clearRect(0, 0, W, H);
      const m = marco();
      nodos.forEach((d) => proyectar(d, m));

      const enInicio = document.body.dataset.vista === "inicio";
      // enlaces (en el inicio quedan grises: lo que se ilumina es el recorrido)
      for (const l of enlaces) {
        const act = !enInicio && (l.a.estado !== "inactivo" && l.b.estado !== "inactivo");
        const prof = (l.a.pz + l.b.pz) / 2;
        // relación del concepto seleccionado con uno resaltado (comparten pregunta)
        const rel = seleccionado && ((l.a === seleccionado && resaltados.has(l.b)) || (l.b === seleccionado && resaltados.has(l.a)));
        cx.lineWidth = rel ? 1.4 + 0.3 * Math.min(l.peso, 5) : 0.6 + 0.25 * Math.min(l.peso, 5);   // más preguntas, línea más gruesa
        cx.strokeStyle = rel ? `rgba(247,74,45,${0.35 + 0.2 * (prof + 1)})`
          : act ? `rgba(247,74,45,${0.3 + 0.25 * (prof + 1)})` : `rgba(0,0,0,${0.04 + 0.06 * (prof + 1)})`;
        cx.beginPath(); cx.moveTo(l.a.px, l.a.py); cx.lineTo(l.b.px, l.b.py); cx.stroke();
      }

      // recorrido del inicio: cada concepto elegido se une con el siguiente
      if (enInicio && cadena.length > 1) {
        cx.strokeStyle = "#f74a2d"; cx.lineWidth = 2; cx.lineJoin = "round";
        cx.beginPath(); cadena.forEach((d, i) => (i ? cx.lineTo(d.px, d.py) : cx.moveTo(d.px, d.py))); cx.stroke();
      }

      const pulso = (Math.sin(now / 380) + 1) / 2;
      const enQuiz = document.body.dataset.vista === "quiz";
      const orden = [...nodos].sort((a, b) => a.pz - b.pz);
      for (const d of orden) {
        const prof = (d.pz + 1) / 2;                     // 0 atrás · 1 frente
        const r = d.tam * d.f;
        let alfa = 0.25 + 0.75 * prof, txt = `rgba(0,0,0,${0.14 + 0.5 * prof})`;

        if (d.estado === "activo") {
          cx.strokeStyle = "#f74a2d"; cx.lineWidth = 1.5;
          cx.globalAlpha = 0.3 + 0.6 * (1 - pulso);
          cx.beginPath(); cx.arc(d.px, d.py, r + 4 + 10 * pulso, 0, 7); cx.stroke();
          alfa = 1; txt = "#000";
        } else if (d.estado === "dominado") {
          // acierto: halo verde
          cx.fillStyle = "#2f9e5b"; cx.globalAlpha = 0.32;
          cx.beginPath(); cx.arc(d.px, d.py, r * 3.4, 0, 7); cx.fill();
          alfa = 1; txt = "#1d5c37";
        } else if (d.estado === "fallado") {
          // fallo: halo rojo
          cx.fillStyle = "#d83e2e"; cx.globalAlpha = 0.28;
          cx.beginPath(); cx.arc(d.px, d.py, r * 3.4, 0, 7); cx.fill();
          alfa = 1; txt = "#a52a1e";
        }
        if (resaltados.has(d)) {
          // resalte suave: halo del color de su documento y nombre visible
          cx.fillStyle = DOCS[d.doc_principal].color; cx.globalAlpha = 0.18;
          cx.beginPath(); cx.arc(d.px, d.py, r * 3.2, 0, 7); cx.fill();
          alfa = Math.max(alfa, 0.9); txt = "rgba(0,0,0,.75)";
        }

        cx.globalAlpha = alfa;
        cx.lineWidth = 0.75;
        if (d.estado === "fallado" || d.estado === "dominado") {
          // punto rojo si se falló, verde si se acertó
          cx.fillStyle = d.estado === "fallado" ? "#d83e2e" : "#2f9e5b";
          cx.strokeStyle = "rgba(0,0,0,.35)";
          cx.beginPath(); cx.arc(d.px, d.py, r, 0, 7); cx.fill(); cx.stroke();
        } else {
          // borde fino: la lima y la menta casi no se ven sobre blanco
          cx.fillStyle = d.estado === "inactivo" && enQuiz ? "#d9ccb0"
            : d.estado === "inactivo" && enInicio ? "#c3c6ca" : DOCS[d.doc_principal].color;
          cx.strokeStyle = "rgba(0,0,0,.35)";
          cx.beginPath(); cx.arc(d.px, d.py, r, 0, 7); cx.fill(); cx.stroke();
        }

        cx.globalAlpha = 1;
        if (d === seleccionado) {
          cx.strokeStyle = "#000"; cx.lineWidth = 1.5;
          cx.beginPath(); cx.arc(d.px, d.py, r + 6, 0, 7); cx.stroke();
        }
        const destacado = d.estado === "activo" || d.estado === "dominado" || d.estado === "fallado" || d.estado === "elegido" || d === hover || d === seleccionado || resaltados.has(d);
        const vistaAhora = document.body.dataset.vista;
        if ((vistaAhora === "inicio" || vistaAhora === "acerca") && !destacado) continue;   // inicio y acerca: esfera limpia
        // celular: en el mapa solo se rotula lo que se toca (y sus pares), aunque venga coloreado del test
        if (vistaAhora === "mapa" && W < 860 && d !== seleccionado && d !== hover && !resaltados.has(d)) continue;
        // celular, en el test: sin nombres hasta responder; luego solo los de las preguntas ya respondidas
        if (vistaAhora === "quiz" && W < 860 && d.estado !== "dominado" && d.estado !== "fallado" && d !== hover && d !== seleccionado) continue;
        cx.font = `${destacado ? 700 : 400} ${destacado ? 15 : 13.5}px "Jost", system-ui, sans-serif`;
        cx.fillStyle = d === hover || d === seleccionado ? "#000" : txt;
        // la etiqueta va a la derecha del punto; si se saldría de la pantalla, va a la izquierda
        const ancho = cx.measureText(d.label).width;
        // en el inicio, los puntos de la mitad derecha se rotulan hacia adentro para no pisar la rueda
        const haciaIzq = (enInicio && W >= 860 && d.px > m.cx) || d.px + r + 5 + ancho > W - 4;
        const tx = haciaIzq ? d.px - r - 5 - ancho : d.px + r + 5;
        cx.fillText(d.label, tx, d.py + 4);

      }
      requestAnimationFrame(dibujar);
    }

    // gira la esfera para que el centroide de los conceptos quede al frente
    function enfocar(ids) {
      const v = ids.map((i) => porId[i]).filter(Boolean);
      if (!v.length) return;
      const s = v.reduce((a, d) => ({ x: a.x + d.x, y: a.y + d.y, z: a.z + d.z }), { x: 0, y: 0, z: 0 });
      let y0 = Math.atan2(-s.x, s.z);
      // tomar la vuelta más corta desde el giro actual
      while (y0 - yawObj > Math.PI) y0 -= 2 * Math.PI;
      while (y0 - yawObj < -Math.PI) y0 += 2 * Math.PI;
      yawObj = y0;
      const xz = Math.hypot(s.x, s.z);
      pitchObj = Math.max(-0.9, Math.min(0.9, Math.atan2(-s.y, xz)));
    }

    function estado(ids, e) { ids.forEach((i) => { if (porId[i]) porId[i].estado = e; }); }
    function reiniciar() { nodos.forEach((d) => (d.estado = "inactivo")); }

    function modo({ zoom: z = 1, giro: g = 0.0009, interactiva: inter = false } = {}) {
      zoomObj = z; giro = g; interactiva = inter;
      if (!inter) { hover = null; seleccionado = null; burbuja(null); }
    }

    // interacción: arrastrar para girar, hover para ver el concepto
    const burbujaEl = $("#burbuja");
    function burbuja(d, x, y) {
      if (!d) { burbujaEl.hidden = true; return; }
      const docs = Object.entries(d.documentos).map(([k, n]) => `${k} ${n}`).join(" · ");
      // la primera frase de la descripción del concepto
      const frase = (d.descripcion || "").split(/(?<=\.)\s/)[0];
      burbujaEl.innerHTML = `<b>${d.label}</b>${frase ? `<span>${frase}</span>` : ""}<small>${d.peso} ${L("fragmentos", "passages")} · ${docs}</small>`;
      // cerca del borde derecho, la burbuja se abre hacia la izquierda del puntero
      const izq = x + 300 > innerWidth;
      burbujaEl.style.left = (izq ? x - 24 : x) + "px"; burbujaEl.style.top = y + "px";
      burbujaEl.style.translate = izq ? "-100% 12px" : "";
      burbujaEl.hidden = false;
    }
    function cercano(x, y) {
      let mejor = null, dist = 18;
      for (const d of nodos) {
        if (d.pz < -0.2) continue;
        const dd = Math.hypot(d.px - x, d.py - y);
        if (dd < dist) { dist = dd; mejor = d; }
      }
      return mejor;
    }
    cv.addEventListener("pointerdown", (e) => {
      if (!interactiva) return;
      arrastre = { x: e.clientX, y: e.clientY, yaw: yawObj, pitch: pitchObj, movido: false };
      cv.setPointerCapture(e.pointerId); document.body.classList.add("arrastrando");
    });
    cv.addEventListener("pointermove", (e) => {
      if (!interactiva) return;
      if (arrastre && (arrastre.movido || Math.hypot(e.clientX - arrastre.x, e.clientY - arrastre.y) > 4)) {
        arrastre.movido = true;
        yawObj = arrastre.yaw + (e.clientX - arrastre.x) * 0.006;
        pitchObj = Math.max(-1.2, Math.min(1.2, arrastre.pitch + (e.clientY - arrastre.y) * 0.006));
        burbuja(null);
      } else if (!arrastre) {
        hover = cercano(e.clientX, e.clientY);
        cv.style.cursor = hover ? "pointer" : "";
        burbuja(hover, e.clientX, e.clientY);
      }
    });
    const soltar = () => { arrastre = null; document.body.classList.remove("arrastrando"); };
    // un clic sin arrastre sobre un punto lo selecciona; en el vacío, cierra la ficha
    cv.addEventListener("pointerup", (e) => {
      const clic = arrastre && !arrastre.movido;
      soltar();
      if (clic && alSeleccionar) alSeleccionar(cercano(e.clientX, e.clientY));
    });
    cv.addEventListener("pointercancel", soltar);
    cv.addEventListener("pointerleave", () => { hover = null; burbuja(null); });

    addEventListener("resize", medir);
    medir();

    // caja (en px de pantalla) que ocupan los puntos visibles y sus etiquetas: sirve para recortar la imagen
    function encuadre() {
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      cx.font = '700 15px "Jost", system-ui, sans-serif';
      for (const d of nodos) {
        const r = d.tam * d.f + 6;
        x0 = Math.min(x0, d.px - r); x1 = Math.max(x1, d.px + r + cx.measureText(d.label).width);
        y0 = Math.min(y0, d.py - r - 8); y1 = Math.max(y1, d.py + r + 6);
      }
      return { x: x0, y: y0, w: x1 - x0, h: y1 - y0, dpr: DPR };
    }

    function seleccionar(id) {
      seleccionado = (id && porId[id]) || null;
      if (seleccionado) enfocar([id]);
    }

    function fijarCadena(ids) { cadena = ids.map((i) => porId[i]).filter(Boolean); }
    function resaltar(ids) { resaltados = new Set(ids.map((i) => porId[i]).filter(Boolean)); }

    return { cargar, enfocar, estado, reiniciar, modo, seleccionar, encuadre, fijarCadena, resaltar, alSeleccionar: (fn) => (alSeleccionar = fn),
      canvas: cv, iniciar: () => requestAnimationFrame(dibujar),
      nodo: (id) => porId[id] };
  })();

  /* ================= Datos ================= */
  let PREGUNTAS = [], GRAFO = null;

  async function cargarDatos() {
    const [g, q, h] = await Promise.all([
      fetch(`data/graph.json?v=${DATOS_V}`).then((r) => r.json()),
      fetch(`data/questions.json?v=${DATOS_V}`).then((r) => r.json()),
      fetch(`data/historias.json?v=${DATOS_V}`).then((r) => r.json()),
    ]);
    pintarVitrina(h);
    GRAFO = g;
    PREGUNTAS = q.filter((p) => ESTADOS_JUGABLES.includes(p.estado));
    Nube.cargar(g);
    Rueda.iniciar();
    pintarLeyenda();
    if (idioma === "en") await ponerIdioma("en");   // quien eligió inglés antes, lo vuelve a ver en inglés
  }
  const pintarLeyenda = () => { $("#leyenda").innerHTML = Object.keys(DOCS)
    .map((k) => `<li><i style="background:${DOCS[k].color}"></i>${docNombre(k)}</li>`).join(""); };

  function barajar(a) {
    a = [...a];
    for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
    return a;
  }

  const docDe = (p) => PREFIJO[p.cita.documento];

  // 70 % del documento del rol, 30 % del resto (siempre con algo de Generales)
  function elegir(pool, rol, n) {
    const docRol = DOC_DEL_ROL[rol];
    const delRol = barajar(pool.filter((p) => docDe(p) === docRol || p.rol.includes(rol)));
    const resto = barajar(pool.filter((p) => !delRol.includes(p)));
    const elegidas = delRol.slice(0, Math.round(n * 0.7));
    const gen = resto.find((p) => docDe(p) === "GEN");
    if (gen && !elegidas.some((p) => docDe(p) === "GEN")) elegidas.push(gen);
    for (const p of [...resto, ...delRol]) {
      if (elegidas.length >= n) break;
      if (!elegidas.includes(p)) elegidas.push(p);
    }
    return elegidas.slice(0, n);
  }

  // primero las que aún no ha acertado; si no alcanzan, completa con repaso
  function tomar(pool, rol, n) {
    let elegidas = elegir(pool.filter((p) => !progreso.has(p.id)), rol, n);
    if (elegidas.length < n) elegidas = elegidas.concat(elegir(pool.filter((p) => progreso.has(p.id)), rol, n - elegidas.length));
    return elegidas;
  }

  // cada ciclo abre con 2 dilemas de la serie reflexiva y sigue con 8 del banco base en dificultad creciente
  const N_REFLEXIVAS = 2;
  function armarSesion(rol) {
    const reflexivas = PREGUNTAS.filter((p) => p.serie === "reflexiva");
    const base = PREGUNTAS.filter((p) => p.serie !== "reflexiva");
    const nRef = Math.min(N_REFLEXIVAS, reflexivas.length);
    return tomar(reflexivas, rol, nRef)
      .concat(tomar(base, rol, N_PREGUNTAS - nRef).sort((a, b) => a.nivel - b.nivel));
  }

  /* ================= Progreso e insignias ================= */
  // ids de preguntas acertadas al menos una vez; vive en el navegador de quien juega
  const progreso = (() => {
    try { return new Set(JSON.parse(leer("tita.acertadas") || "[]")); } catch (e) { return new Set(); }
  })();
  const guardarProgreso = () => guardar("tita.acertadas", JSON.stringify([...progreso]));

  // colección: cuántas veces se ha ganado cada insignia; vive en el navegador de quien juega
  const coleccion = (() => {
    try { return JSON.parse(leer("tita.insignias") || "{}"); } catch (e) { return {}; }
  })();
  const insigniaDe = (aciertos) => INSIGNIAS.find((i) => aciertos >= i.min);

  function pintarInsignias(el, actual) {
    el.innerHTML = `
      <p class="etiqueta">${L(`Tu resultado en ${N_PREGUNTAS} preguntas`, `Your result in ${N_PREGUNTAS} questions`)}</p>
      <ul class="insignias">${[...INSIGNIAS].reverse().map((i) => {
        const veces = coleccion[i.id] || 0;
        const clase = ["insignia", veces ? "ganada" : "", i.id === actual ? "nueva" : ""].join(" ");
        const nombre = L(i.nombre, i.en), req = L(i.requisito, i.reqEn);
        return `<li class="${clase}" title="${nombre}: ${req} ${L("aciertos", "correct")}">
          <span class="sello">${i.marca}</span><b>${nombre}</b><small>${req}${veces ? ` · ×${veces}` : ""}</small></li>`;
      }).join("")}</ul>`;
  }

  /* ================= Juego ================= */
  const juego = { rol: null, preguntas: [], i: 0, puntos: 0, racha: 0, rachaMax: 0, aciertos: 0, respondida: false,
    dominados: new Set(), fallados: new Set() };

  function empezar(rol) {
    Object.assign(juego, { rol, preguntas: armarSesion(rol), i: 0, puntos: 0, racha: 0, rachaMax: 0, aciertos: 0,
      dominados: new Set(), fallados: new Set() });
    Nube.reiniciar();
    $("#revisados-lista").innerHTML = "";
    document.body.classList.remove("con-resultados");
    ir("quiz");
    mostrarPregunta();
  }

  // cada letra gira como un rodillo de tragamonedas y se detiene, de izquierda a derecha, hasta formar la frase
  const GLIFOS = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyzáéíóúñ";
  const esc = (t) => t.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  let ruletaT = 0;
  function ruleta(el, texto) {
    clearTimeout(ruletaT);
    const signo = `<span class="signo" aria-hidden="true">&gt;</span> `;   // el «>» verde antes de cada afirmación
    const plano = () => { el.innerHTML = signo + esc(texto); };
    if (pausado) return plano();
    const paso = Math.min(18, 700 / texto.length);   // la frase entera se arma en menos de un segundo
    let i = 0;
    const palabras = texto.split(" ").map((palabra) => {
      const letras = [...palabra].map((c) => {
        const giros = 6 + Math.floor(Math.random() * 5);
        const tira = Array.from({ length: giros }, () => GLIFOS[Math.floor(Math.random() * GLIFOS.length)]);
        return `<span class="rodillo"><span class="fijo">${esc(c)}</span>` +
          `<span class="tira" style="--n:${giros};animation-delay:${Math.round(i++ * paso)}ms">${esc(tira.join("\n"))}\n${esc(c)}</span></span>`;
      }).join("");
      i++;
      return `<span class="palabra">${letras}</span>`;
    }).join(" ");
    el.innerHTML = `${signo}<span class="sr">${esc(texto)}</span><span aria-hidden="true">${palabras}</span>`;
    // al terminar, texto normal: se puede seleccionar y se ve nítido
    ruletaT = setTimeout(plano, i * paso + 900);
  }

  function mostrarPregunta() {
    const p = juego.preguntas[juego.i];
    juego.respondida = false;
    const total = juego.preguntas.length;
    $("#serie").innerHTML = `${String(juego.i + 1).padStart(2, "0")}<small>/${String(total).padStart(2, "0")}</small>`;
    pintarCabeza(p);
    $("#enunciado").classList.toggle("largo", p.enunciado.length > 140);   // los dilemas son escenarios: letra un poco menor
    ruleta($("#enunciado"), p.enunciado);
    $("#veredicto").hidden = true;
    const ops = $("#opciones");
    ops.innerHTML = "";
    p.opciones.forEach((o, k) => {
      const b = document.createElement("button");
      b.className = "opcion";
      b.innerHTML = `<span>${o}</span><kbd>${k + 1}</kbd>`;
      b.addEventListener("click", () => responder(k));
      ops.appendChild(b);
    });
    // los conceptos de la pregunta en curso pulsan; los ya resueltos conservan su estado
    p.conceptos.forEach((c) => {
      const n = Nube.nodo(c);
      if (n && n.estado !== "dominado") n.estado = "activo";
    });
    Nube.enfocar(p.conceptos);
    ops.firstChild.focus({ preventScroll: true });
  }

  function pintarCabeza(p) {
    $("#meta").textContent = `${L("Nivel", "Level")} ${p.nivel} · ${docDeNombre(p.cita.documento)}`;
    $("#puntos").textContent = `${juego.puntos} pts`;
  }

  // a la izquierda: una píldora por concepto revisado en el ciclo, con ✓ (acertado alguna vez en el ciclo) o ✗
  function marcarRevisados(ids, bien) {
    const lista = $("#revisados-lista");
    ids.forEach((id) => {
      const n = Nube.nodo(id);
      if (!n) return;
      let b = lista.querySelector(`[data-concepto="${id}"]`);
      if (!b) {
        b = document.createElement("button");
        b.type = "button"; b.className = "pildora revisado"; b.dataset.concepto = id;
        b.innerHTML = `<span class="marca" aria-hidden="true"></span><span class="nombre"></span>`;
        b.querySelector(".nombre").textContent = n.label;
        lista.append(b);
      }
      // igual que la esfera: un concepto acertado en el ciclo queda en verde aunque luego se falle
      const ok = bien || juego.dominados.has(id);
      b.classList.toggle("bien", ok); b.classList.toggle("mal", !ok);
      b.querySelector(".marca").textContent = ok ? "✓" : "✗";
      b.setAttribute("aria-label", `${n.label}: ${ok ? L("acertado", "correct") : L("fallado", "missed")}. ${L("Ver ficha", "See card")}`);
    });
    lista.scrollTop = lista.scrollHeight;
  }
  $("#revisados-lista").addEventListener("click", (e) => {
    const b = e.target.closest("[data-concepto]");
    if (b) abrirFicha(Nube.nodo(b.dataset.concepto), true);
  });

  function responder(k) {
    if (juego.respondida) return;
    juego.respondida = true;
    const p = juego.preguntas[juego.i], bien = k === p.correcta;
    // un solo aviso: queda únicamente la opción correcta, a todo el ancho
    [...$("#opciones").children].forEach((b, j) => {
      b.disabled = true;
      if (j === p.correcta) b.classList.add("bien");
      else b.hidden = true;
    });
    if (bien) {
      juego.aciertos++; juego.racha++;
      juego.rachaMax = Math.max(juego.rachaMax, juego.racha);
      juego.puntos += Math.round(10 * p.nivel * (juego.racha >= 3 ? 1.5 : 1));
      p.conceptos.forEach((c) => { juego.dominados.add(c); juego.fallados.delete(c); });
      Nube.estado(p.conceptos, "dominado");
      // lo acertado se recuerda para que los próximos ciclos traigan preguntas nuevas
      if (!progreso.has(p.id)) { progreso.add(p.id); guardarProgreso(); }
    } else {
      juego.racha = 0;
      p.conceptos.forEach((c) => { if (!juego.dominados.has(c)) juego.fallados.add(c); });
      Nube.estado(p.conceptos.filter((c) => !juego.dominados.has(c)), "fallado");
    }
    marcarRevisados(p.conceptos, bien);
    juego.bien = bien;
    pintarVeredicto(p);
    $("#veredicto").hidden = false;
    $("#siguiente").focus({ preventScroll: true });
    // si la explicación no cabe (celular), baja el panel hasta el botón para seguir
    $("#siguiente").scrollIntoView({ block: "nearest", behavior: "smooth" });
  }

  // textos del veredicto: se repintan al cambiar de idioma
  function pintarVeredicto(p) {
    const bien = juego.bien;
    const res = $("#resultado");
    res.className = "resultado " + (bien ? "bien" : "mal");
    res.textContent = bien
      ? (juego.racha >= 3 ? L(`Bien. Racha de ${juego.racha} ×1,5`, `Right. ${juego.racha} in a row ×1.5`) : L("Bien.", "Right."))
      : L("Esta vez no.", "Not this time.");
    // los dilemas cierran con «Para pensar: …» («Think about it: …» en inglés): va en su propio renglón
    const [texto, pensar] = p.explicacion.split(/\s*(?:Para pensar|Think about it):\s*/);
    $("#explicacion").textContent = texto;
    if (pensar) {
      const q = document.createElement("span");
      q.className = "para-pensar";
      q.innerHTML = `<b>${L("Para pensar", "Think about it")}</b> `;
      q.append(pensar);
      $("#explicacion").append(q);
    }
    // preguntas del Excel: «qué hacer» y la relación entre sus dos conceptos
    if (p.que_hacer) {
      const h = document.createElement("span");
      h.className = "para-pensar que-hacer";
      h.innerHTML = `<b>${L("Qué hacer en una situación similar", "What to do in a similar situation")}</b> `;
      h.append(p.que_hacer);
      $("#explicacion").append(h);
    }
    if (p.relacion) {
      const [a, b] = p.conceptos.map((c) => Nube.nodo(c)?.label || c);
      const r = document.createElement("span");
      r.className = "relacion";
      r.innerHTML = `<b>${a} + ${b}</b> `;
      r.append(p.relacion.texto);
      $("#explicacion").append(r);
    }
    const lin = L(`Lineamientos ${p.cita.documento}`, `${docDeNombre(p.cita.documento)} Guidelines`), pag = L("pág.", "p.");
    $("#cita").textContent = p.cita.apartado
      ? `${lin} · ${apartado(p.cita.apartado)}, ${pag} ${p.cita.pagina}`
      : `${lin}, ${pag} ${p.cita.pagina}`;
    $("#puntos").textContent = `${juego.puntos} pts`;
    $("#siguiente").firstChild.textContent = juego.i + 1 < juego.preguntas.length
      ? L("Siguiente ", "Next ") : L("Ver mis resultados ", "See my results ");
  }

  function siguiente() {
    juego.i++;
    if (juego.i < juego.preguntas.length) mostrarPregunta();
    else cerrar();
  }

  function cerrar() {
    document.body.classList.add("con-resultados");
    const insignia = insigniaDe(juego.aciertos);
    coleccion[insignia.id] = (coleccion[insignia.id] || 0) + 1;
    guardar("tita.insignias", JSON.stringify(coleccion));
    const mejorPrevio = Number(leer("tita.mejor") || 0);
    juego.mejor = Math.max(mejorPrevio, juego.puntos);
    guardar("tita.mejor", String(juego.mejor));
    juego.insignia = insignia;
    pintarCierre();
    ir("cierre");
  }

  function pintarCierre() {
    const insignia = juego.insignia, mejor = juego.mejor;
    const rango = `${L("Tu resultado", "Your result")}: ${L(insignia.nombre, insignia.en)}`;
    $("#total").textContent = juego.puntos;
    $("#rango").innerHTML = `<span>${rango}</span>`;
    $("#aciertos").textContent = `${juego.aciertos}/${juego.preguntas.length}`;
    $("#racha").textContent = juego.rachaMax;
    $("#mejor").textContent = mejor;
    const lista = (ids) => ids.length
      ? ids.slice(0, 6).map((i) => `<span>${Nube.nodo(i)?.label ?? i}</span>`).join(" ")
        + (ids.length > 6 ? ` <span>${L(`y ${ids.length - 6} más`, `and ${ids.length - 6} more`)}</span>` : "")
      : `<span>—</span>`;
    $("#dominados").innerHTML = lista([...juego.dominados]);
    $("#explorar").innerHTML = lista([...juego.fallados]);
    pintarInsignias($("#progreso-cierre"), insignia.id);
  }

  async function compartir() {
    const logo = new Image();
    logo.src = "img/bosque-logo.svg";
    await logo.decode().catch(() => {});
    const src = Nube.canvas, W = 1080, H = 1350;
    const c = document.createElement("canvas"); c.width = W; c.height = H;
    const x = c.getContext("2d");
    x.fillStyle = "#eff0f0"; x.fillRect(0, 0, W, H);
    // recorta solo la constelación y la centra en el espacio entre el logo y el puntaje
    const caja = Nube.encuadre(), area = { x: 72, y: 170, w: W - 144, h: H - 170 - 300 };
    const s = Math.min(area.w / caja.w, area.h / caja.h);
    const w = caja.w * s, h = caja.h * s;
    x.drawImage(src, caja.x * caja.dpr, caja.y * caja.dpr, caja.w * caja.dpr, caja.h * caja.dpr,
      area.x + (area.w - w) / 2, area.y + (area.h - h) / 2, w, h);
    try { x.drawImage(logo, 72, 56, 260, (260 * 317) / 1108); } catch (e) { /* sin logo, la imagen sigue */ }
    x.fillStyle = "#000";
    x.font = '100 160px "Jost", sans-serif';
    x.fillText(`${juego.puntos}`, 72, H - 170);
    x.font = '700 46px "Jost", sans-serif';
    const rango = $("#rango").textContent, rw = x.measureText(rango).width;
    x.fillStyle = "#f7c733"; x.fillRect(64, H - 142, rw + 16, 58);
    x.fillStyle = "#000"; x.fillText(rango, 72, H - 100);
    x.font = '400 26px "Jost", sans-serif'; x.fillStyle = "#6b6b6b";
    x.fillText(L("Lineamientos de IA · Universidad El Bosque", "AI Guidelines · Universidad El Bosque"), 72, H - 56);
    c.toBlob((b) => {
      const a = document.createElement("a");
      a.href = URL.createObjectURL(b); a.download = L("mis-resultados.png", "my-results.png");
      a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    });
  }

  /* ================= Rueda de conceptos (inicio) ================= */
  // Lista curva tipo tambor. En escritorio gira sola cuando el mouse se acerca al borde de arriba
  // o de abajo, y acelera cuanto más cerca está. Un clic elige el concepto: se colorea en la esfera
  // y se une con el anterior, armando un recorrido. Sin clics, la esfera queda en gris.
  const Rueda = (() => {
    const lista = $("#rueda-lista");
    let items = [], els = [], pos = 0, obj = 0, n = 0, arr = null;
    let vel = 0, desde = 0, tPrev = 0, elegidos = [], centro = -1;
    let impulso = 0, friccion = 0.955, usuario = false;   // usuario: ya movió la rueda (la intro no cuenta)   // rueda del mouse / arrastre: giro con inercia, como un rodillo de tragamonedas
    // conceptos explorados en esta visita: cada vez que se abre la página, el contador empieza en 00
    const explorados = new Set();
    try { localStorage.removeItem("tita.explorados"); } catch (e) { /* versión anterior lo guardaba */ }
    const NUM_DOC = { GEN: "01", ENS: "02", CIE: "03", EXT: "04", GES: "05" };
    const dos = (k) => String(k).padStart(2, "0");   // vel: renglones por segundo según el borde; desde: cuándo empezó
    const MAX_RECORRIDO = 12;
    const PASO = () => (innerWidth < 860 ? 30 : 40);        // alto de cada renglón
    const VISIBLES = () => (innerWidth < 860 ? 3 : 7);       // renglones a cada lado del centro

    function crear() {
      items = [...GRAFO.nodes].sort((a, b) => a.label.localeCompare(b.label, idioma));
      n = items.length;
      lista.innerHTML = "";
      els = items.map((it) => {
        const b = document.createElement("button");
        b.type = "button"; b.className = "rueda-item"; b.setAttribute("role", "option");
        b.textContent = it.label; b.tabIndex = -1;
        b.style.setProperty("--c", DOCS[it.doc_principal].color);
        lista.append(b);
        return b;
      });
      pos = obj = 0;
      pista();
      pintarExplorados();
    }
    // índice relativo más corto (la lista es circular)
    const rel = (i, p) => { let k = i - p; while (k > n / 2) k -= n; while (k < -n / 2) k += n; return k; };
    const centrar = (i) => { obj = Math.round(pos) + rel(i, Math.round(pos)); };
    const mover = (d) => { obj = Math.round(obj) + d; };

    function pintar(now) {
      const dt = Math.min(now - (tPrev || now), 300); tPrev = now;
      if (vel) {
        // giro por borde: la velocidad depende de qué tan cerca del borde está el mouse
        // y crece mientras se mantiene ahí (hasta 2,5 veces en 1,5 s)
        const acel = 1 + Math.min((now - desde) / 1000, 1.5);
        obj += vel * acel * dt / 1000; pos = obj;
      } else if (impulso) {
        // inercia: el rodillo sigue girando y frena solo; al detenerse cae en un concepto
        obj += impulso * dt / 1000; pos = obj;
        impulso *= Math.pow(friccion, dt / 16);
        if (Math.abs(impulso) < 1.2) { impulso = 0; friccion = 0.955; obj = Math.round(obj); }
      } else pos += (obj - pos) * Math.min(1, 0.16 * dt / 16);
      const paso = PASO(), vis = VISIBLES();
      // curva cóncava: los conceptos van sobre un arco con centro en el de la esfera
      const movil = innerWidth < 860;
      const radio = movil ? 900 : Math.max(200, lista.getBoundingClientRect().left + els[0].offsetLeft - innerWidth * 0.4);
      const da = paso / radio;
      els.forEach((el, i) => {
        const k = rel(i, pos), a = k * da;
        if (Math.abs(k) > vis + 0.5) { el.style.visibility = "hidden"; return; }
        el.style.visibility = "visible";
        const x = radio * (Math.cos(a) - 1), y = radio * Math.sin(a);
        el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translateY(-50%) rotate(${(a * 57.3 * 0.55).toFixed(2)}deg) scale(${(1 - Math.abs(k) * 0.03).toFixed(3)})`;
        el.style.opacity = Math.max(0, 1 - Math.abs(k) / (vis + 1)).toFixed(3);
      });
      // indicador: número y documento del concepto que pasa por el centro
      const c = ((Math.round(pos) % n) + n) % n;
      if (c !== centro) {
        centro = c;
        const it = items[c];
        $("#ind-num").textContent = dos(c + 1);
        $("#ind-doc").textContent = `doc ${NUM_DOC[it.doc_principal]}`;
      }
      // explorado: todo concepto en el que la rueda se detiene (o que se elige con clic)
      if (usuario && !vel && !impulso && !arr && Math.abs(obj - pos) < 0.02) explorar(items[c].id);
      requestAnimationFrame(pintar);
    }
    function explorar(id) {
      if (explorados.has(id)) return;
      explorados.add(id);
      pintarExplorados();
    }
    function pintarExplorados() {
      const k = [...explorados].filter((id) => items.some((it) => it.id === id)).length;
      $("#ind-exp").textContent = dos(k);   // explorados / total
      $("#ind-total").textContent = n;
    }

    // clic: el concepto se colorea en la esfera y se une con el elegido antes
    function elegir(i) {
      impulso = 0; vel = 0;
      const it = items[i];
      if (elegidos[elegidos.length - 1] !== it.id) {
        elegidos.push(it.id);
        if (elegidos.length > MAX_RECORRIDO) elegidos.shift();
      }
      usuario = true;
      explorar(it.id);
      els.forEach((el) => el.classList.remove("activa"));
      els[i].classList.add("activa");
      els.forEach((el, j) => el.classList.toggle("elegida", elegidos.includes(items[j].id)));
      centrar(i);
      $("#rueda-desc").textContent = it.descripcion || "";
      $("#rueda-mapa").hidden = false;
      $("#rueda-limpiar").hidden = elegidos.length < 2;
      $("#ficha-acciones [data-accion=limpiar]").hidden = elegidos.length < 2;
      // escritorio: la misma ficha que en el mapa (descripción, cita, documentos y relaciones)
      if (innerWidth >= 860) abrirFicha(Nube.nodo(it.id), true);
      pintarEsfera(true);
    }
    function pintarEsfera(enfocar) {
      if (document.body.dataset.vista !== "inicio") return;
      Nube.reiniciar();
      Nube.estado(elegidos, "elegido");
      if (elegidos.length) Nube.estado([elegidos[elegidos.length - 1]], "activo");
      Nube.fijarCadena(elegidos);
      if (enfocar && elegidos.length) Nube.enfocar([elegidos[elegidos.length - 1]]);
    }
    function pista() {
      $("#rueda-desc").textContent = L("Elige un concepto para verlo en la esfera. Cada uno que elijas se une con el anterior.",
        "Choose a concept to see it on the sphere. Each one you choose links to the previous one.");
      $("#rueda-mapa").hidden = true;
      $("#rueda-limpiar").hidden = true;
    }
    function limpiar() {
      elegidos = [];
      els.forEach((el) => el.classList.remove("activa", "elegida"));
      if (!$("#ficha").hidden) { $("#ficha").hidden = true; document.body.classList.remove("con-ficha"); }
      pista(); pintarEsfera(false);
    }

    // escritorio: cerca del borde de arriba o de abajo, gira hacia ese lado y acelera
    lista.addEventListener("pointermove", (e) => {
      if (e.pointerType !== "mouse") return;
      if (arr) return;
      const r = lista.getBoundingClientRect();
      if (innerWidth >= 860 && e.clientX < r.left + innerWidth * 0.1) { if (vel) { vel = 0; obj = Math.round(obj); } return; }
      const t = ((e.clientY - r.top) / r.height) * 2 - 1;      // -1 arriba · 1 abajo
      const zona = 0.45;                                         // el 27 % de arriba y de abajo
      const v = Math.abs(t) > zona ? Math.sign(t) * (1 + Math.pow((Math.abs(t) - zona) / (1 - zona), 2) * 9) : 0;   // 1 a 10 renglones/s
      if (v && !vel) { desde = performance.now(); usuario = true; }
      if (!v && vel) obj = Math.round(obj);
      vel = v;
    });
    lista.addEventListener("pointerleave", () => { vel = 0; obj = Math.round(obj); });

    lista.addEventListener("wheel", (e) => {
      e.preventDefault();
      usuario = true;
      const d = e.deltaMode === 1 ? e.deltaY * 30 : e.deltaY;   // líneas → píxeles
      impulso = Math.max(-40, Math.min(40, impulso + d * 0.06));  // renglones por segundo
    }, { passive: false });
    // celular: arrastrar para girar, tocar para elegir
    lista.addEventListener("pointerdown", (e) => {
      if (e.pointerType === "mouse") { arr = { y: e.clientY, obj, movido: false, mouse: true }; return; }
      usuario = true;
      arr = { y: e.clientY, obj: Math.round(obj), movido: false, t: performance.now(), yPrev: e.clientY, v: 0 };
      impulso = 0;
      lista.setPointerCapture(e.pointerId);
    });
    lista.addEventListener("pointermove", (e) => {
      if (!arr || arr.mouse) return;
      const dy = e.clientY - arr.y;
      if (Math.abs(dy) > 4) arr.movido = true;
      if (arr.movido) {
        obj = arr.obj - dy / PASO(); pos = obj;
        const ahora = performance.now(), dtm = Math.max(1, ahora - arr.t);
        arr.v = -((e.clientY - arr.yPrev) / PASO()) / (dtm / 1000);   // renglones por segundo
        arr.t = ahora; arr.yPrev = e.clientY;
      }
    });
    const soltar = (e) => {
      if (!arr) return;
      const { movido, v } = arr;
      arr = null;
      if (!movido) {
        const b = e.target.closest && e.target.closest(".rueda-item");
        if (b) elegir(els.indexOf(b));
      } else if (Math.abs(v) > 3) impulso = Math.max(-40, Math.min(40, v));
      else obj = Math.round(obj);
    };
    lista.addEventListener("pointerup", soltar);
    lista.addEventListener("pointercancel", () => { arr = null; obj = Math.round(obj); });
    lista.addEventListener("keydown", (e) => {
      if (e.key === "ArrowDown") { e.preventDefault(); usuario = true; mover(1); }
      if (e.key === "ArrowUp") { e.preventDefault(); usuario = true; mover(-1); }
      if (e.key === "Enter" || e.key === " ") { e.preventDefault(); elegir(((Math.round(pos) % n) + n) % n); }
    });
    $("#rueda-ant").addEventListener("click", () => { usuario = true; mover(-1); });
    $("#rueda-sig").addEventListener("click", () => { usuario = true; mover(1); });
    $("#rueda-limpiar").addEventListener("click", limpiar);
    function verEnMapa() {
      const id = elegidos[elegidos.length - 1];
      if (!id) return;
      ir("mapa");
      setTimeout(() => abrirFicha(Nube.nodo(id)), 350);
    }
    $("#rueda-mapa").addEventListener("click", verEnMapa);

    // al abrir la página: la esfera gira 1,4 s con todos los conceptos encendidos (y sus nombres)
    // mientras la rueda da vueltas rápido y frena; luego los conceptos se apagan uno a uno
    function intro() {
      if (pausado) return;
      const ids = items.map((it) => it.id);
      Nube.estado(ids, "elegido");
      impulso = 46; friccion = 0.965;   // ~1,7 s hasta detenerse
      Nube.modo({ zoom: 1, giro: 0.003 });
      setTimeout(() => {
        if (document.body.dataset.vista !== "inicio") return;
        Nube.modo({ zoom: 1, giro: 0.00025 });
        barajar(ids).forEach((id, k) => setTimeout(() => {
          if (document.body.dataset.vista === "inicio" && !elegidos.includes(id)) Nube.estado([id], "inactivo");
        }, k * 10));   // se apagan uno a uno en ~0,5 s
      }, 1400);
    }

    // al cambiar de idioma: mismos conceptos, nombres y descripción en el idioma nuevo
    function renombrar() {
      els.forEach((el, i) => { el.textContent = items[i].label; });
      const ult = items.find((it) => it.id === elegidos[elegidos.length - 1]);
      if (ult) $("#rueda-desc").textContent = ult.descripcion || ""; else pista();
    }

    return {
      verEnMapa, limpiar, pista, intro, renombrar,
      elegirId(id) { const i = items.findIndex((it) => it.id === id); if (i >= 0) elegir(i); },
      iniciar() { crear(); requestAnimationFrame(pintar); },
      activar() { pintarEsfera(false); },   // al volver al inicio, recupera el recorrido
    };
  })();

  /* ================= Ficha de concepto (mapa) ================= */
  const CORTO = { GEN: "Generales", ENS: "Enseñanza", CIE: "Investigación", EXT: "Extensión", GES: "Gestión" };
  const CORTO_EN = { GEN: "General", ENS: "Teaching", CIE: "Research", EXT: "Outreach", GES: "Management" };

  // la misma ficha sirve en el mapa y en el inicio (al elegir un concepto en la rueda)
  function abrirFicha(n, enInicio = false) {
    if (!enInicio) {
      Nube.seleccionar(n.id);
      // cada pregunta del Excel une dos conceptos: se resaltan levemente los que comparten pregunta con este
      const pares = new Set();
      PREGUNTAS.forEach((p) => { if (p.serie === "base" && p.conceptos.includes(n.id)) p.conceptos.forEach((c) => c !== n.id && pares.add(c)); });
      Nube.resaltar([...pares]);
    }
    // la tarjeta gira como una carta: se voltea hasta quedar de canto, cambia el contenido y termina de girar
    const f = $("#ficha"), cambia = !f.hidden && f.dataset.concepto && f.dataset.concepto !== n.id;
    f.dataset.concepto = n.id;
    if (pausado || quieto.matches) { llenarFicha(n); return; }
    clearTimeout(f._volteo);
    f.classList.remove("voltea-sale", "voltea-entra");
    void f.offsetWidth;
    // al terminar se quita la clase: si la pestaña está en segundo plano y la animación no avanza, la ficha no queda de canto
    const entra = () => { llenarFicha(n); f.classList.add("voltea-entra"); f._volteo = setTimeout(() => f.classList.remove("voltea-entra"), 360); };
    if (cambia) {
      f.classList.add("voltea-sale");
      f._volteo = setTimeout(() => { f.classList.remove("voltea-sale"); void f.offsetWidth; entra(); }, 200);
    } else entra();
  }

  function llenarFicha(n) {
    const d = DOCS[n.doc_principal];
    $("#ficha-doc").innerHTML = `<i style="background:${d.color}"></i>${L("Sobre todo en", "Mostly in")} ${docNombre(n.doc_principal)}`;
    $("#ficha-titulo").textContent = n.label;
    $("#ficha-desc").textContent = n.descripcion || "";
    $("#ficha-evidencia").textContent = n.evidencia ? L(`«${n.evidencia}»`, `“${n.evidencia}”`) : "";
    $("#ficha-fuente").textContent = n.cita ? L(`Lineamientos ${n.cita.documento}, pág. ${n.cita.pagina}`,
      `${docDeNombre(n.cita.documento)} Guidelines, p. ${n.cita.pagina}`) : "";
    const docs = Object.entries(n.documentos).sort((a, b) => b[1] - a[1]);
    const max = docs[0][1];
    $("#ficha-docs").innerHTML = docs.map(([k, c]) =>
      `<li><span>${L(CORTO[k], CORTO_EN[k])}</span><b style="--c:${DOCS[k].color};width:${(100 * c) / max}%"></b><span>${c}</span></li>`).join("");
    // relaciones del Excel: cada una con su explicación
    const rel = GRAFO.links.filter((l) => l.source === n.id || l.target === n.id)
      .sort((a, b) => b.peso - a.peso)
      .map((l) => ({ otro: Nube.nodo(l.source === n.id ? l.target : l.source), l })).filter((x) => x.otro);
    $("#ficha-rel").innerHTML = "";
    rel.forEach(({ otro, l }) => {
      const li = document.createElement("div");
      li.className = "rel";
      li.innerHTML = `<button class="pildora" data-concepto="${otro.id}">${otro.label}</button><span></span>`;
      li.querySelector("span").textContent = l.explicacion || "";
      $("#ficha-rel").append(li);
    });
    const nq = PREGUNTAS.filter((p) => p.conceptos.includes(n.id)).length;
    $("#ficha-pie").textContent = idioma === "en"
      ? `Appears in ${n.peso} passages of the guidelines` +
        (nq ? ` and in ${nq} ${nq === 1 ? "question" : "questions"} of the game.` : ".") +
        ` It has ${rel.length} ${rel.length === 1 ? "relationship" : "relationships"} on the map.`
      : `Aparece en ${n.peso} fragmentos de los lineamientos` +
        (nq ? ` y en ${nq} ${nq === 1 ? "pregunta" : "preguntas"} del juego.` : ".") +
        ` Tiene ${rel.length} ${rel.length === 1 ? "relación" : "relaciones"} en el mapa.`;
    $("#ficha").hidden = false;
    document.body.classList.add("con-ficha");
    $("#ficha").scrollTop = 0;
  }

  function cerrarFicha() {
    $("#ficha").hidden = true;
    document.body.classList.remove("con-ficha");
    Nube.resaltar([]);
    if (document.body.dataset.vista === "inicio") Rueda.pista(); else Nube.seleccionar(null);
  }

  Nube.alSeleccionar((n) => {
    const vista = document.body.dataset.vista;
    if (vista === "mapa") n ? abrirFicha(n) : cerrarFicha();
    // en el test y en sus resultados, un clic en un punto abre la misma ficha (sin tocar la esfera)
    else if ((vista === "quiz" || vista === "cierre") && n) abrirFicha(n, true);
  });
  $("#ficha-cerrar").addEventListener("click", cerrarFicha);
  $("#intro-cerrar").addEventListener("click", () => $("#intro-mapa").classList.add("oculta"));
  $("#ficha-rel").addEventListener("click", (e) => {
    const b = e.target.closest("[data-concepto]");
    if (!b) return;
    // en el inicio, una relación se elige en la rueda (y se suma al recorrido)
    const vista = document.body.dataset.vista;
    if (vista === "inicio") Rueda.elegirId(b.dataset.concepto);
    else abrirFicha(Nube.nodo(b.dataset.concepto), vista === "quiz" || vista === "cierre");
  });
  $("#ficha-acciones").addEventListener("click", (e) => {
    const b = e.target.closest("[data-accion]");
    if (b && b.dataset.accion === "mapa") Rueda.verEnMapa();
    if (b && b.dataset.accion === "limpiar") Rueda.limpiar();
  });
  addEventListener("keydown", (e) => { if (e.key === "Escape" && !$("#ficha").hidden) cerrarFicha(); });

  /* ================= Vistas ================= */
  /* ---- Juega: resultados → mapa al seguir bajando, y de vuelta ---- */
  // en los resultados, al llegar al final y seguir bajando (rueda, trackpad o dedo) se pasa al mapa;
  // en el mapa, subir con la rueda (o el botón «Tus resultados») vuelve a los resultados
  (() => {
    const panel = $("#cierre");
    let empuje = 0, toqueY = null;
    const alFinal = () => panel.scrollTop + panel.clientHeight >= panel.scrollHeight - 2;
    panel.addEventListener("wheel", (e) => {
      if (document.body.dataset.vista !== "cierre") return;
      if (e.deltaY > 0 && alFinal()) { empuje += e.deltaY; if (empuje > 140) { empuje = 0; ir("mapa"); } }
      else empuje = 0;
    }, { passive: true });
    panel.addEventListener("touchstart", (e) => { toqueY = e.touches[0].clientY; }, { passive: true });
    panel.addEventListener("touchmove", (e) => {
      if (toqueY !== null && alFinal() && toqueY - e.touches[0].clientY > 80) { toqueY = null; ir("mapa"); }
    }, { passive: true });
    $("#ver-mapa").addEventListener("click", () => ir("mapa"));
    $("#volver-resultados").addEventListener("click", () => ir("cierre"));
    let subida = 0;
    addEventListener("wheel", (e) => {
      if (document.body.dataset.vista !== "mapa" || !document.body.classList.contains("con-resultados")) return;
      if (e.target.closest(".ficha, .intro-mapa")) return;
      if (e.deltaY < 0) { subida -= e.deltaY; if (subida > 160) { subida = 0; ir("cierre"); } }
      else subida = 0;
    }, { passive: true });
  })();

  let introHecha = false;
  function ir(vista) {
    const fuera = ["mapa", "consulta", "historias", "acerca"].includes(document.body.dataset.vista);
    if (vista === "inicio" && fuera && juego.preguntas.length && juego.i < juego.preguntas.length) {
      vista = "quiz"; // volver a una partida en curso
    }
    if (vista !== "mapa" && !$("#ficha").hidden) cerrarFicha();
    // lo que la rueda iluminó en el inicio no debe quedar marcado en el mapa
    if (document.body.dataset.vista === "inicio" && vista !== "inicio") Nube.reiniciar();
    document.body.dataset.vista = vista;
    const pestana = ["consulta", "historias", "acerca"].includes(vista) ? vista : "inicio";   // el mapa es parte de «Juega»
    document.querySelectorAll(".pestana").forEach((b) => {
      if (b.dataset.ir === pestana) b.setAttribute("aria-current", "page");
      else b.removeAttribute("aria-current");
    });

    if (vista === "mapa") Nube.modo({ zoom: 1.05, giro: 0.00025, interactiva: true });
    else if (vista === "cierre") Nube.modo({ zoom: 0.92, giro: 0.0004, interactiva: true });
    else if (vista === "quiz") Nube.modo({ zoom: 1.05, giro: 0, interactiva: true });   // un clic en un punto abre su ficha
    else if (vista === "inicio") Nube.modo({ zoom: 1, giro: 0.00025 });
    else Nube.modo({ zoom: 1, giro: 0.0007 });
    if (vista === "inicio") {
      juego.preguntas = []; Nube.reiniciar(); Rueda.activar();
      // el bloque del test emerge desde abajo: título, párrafo y botón, uno tras otro
      const ini = $("#inicio");
      ini.classList.remove("entra"); void ini.offsetWidth; ini.classList.add("entra");
      // la primera vez que se entra a Juego, la esfera hace su animación de apertura
      if (!introHecha) { introHecha = true; Rueda.intro(); }
    }
    if (vista === "historias") $("#historias").scrollTop = 0;
    if (vista !== "historias" && location.hash.startsWith("#historia-")) history.replaceState(null, "", location.pathname);
    if (vista === "historias") mostrarHistoria(location.hash);
  }

  /* ================= Historias: la vitrina es la portada; cada tarjeta abre un artículo ================= */
  let HISTORIAS = [], GRUPOS = [];

  /* ---- Idioma del sitio: español (original) o inglés (traducción hecha a mano).
     Los textos fijos del HTML llevan data-t / data-t-aria / data-t-ph: su versión en español es la del propio
     HTML (se guarda al cambiar por primera vez) y la inglesa está en TXT.en. Los datos (conceptos, relaciones,
     preguntas e historias) vienen de data/*-en.json y se cambian en su sitio, guardando el español aparte. ---- */
  const TXT = {
    es: { leer: "Leer historia", verMas: "Ver más", volver: "← Historias", imagen: "Imagen", saberMas: "Para saber más",
      cuida: "¿Cómo se cuida el uso de la IA en proyectos como este? Los lineamientos de la Universidad lo explican.",
      otras: "Otras historias", cIr: "Navegar los lineamientos" },
    en: { leer: "Read story", verMas: "See more", volver: "← Stories", imagen: "Image", saberMas: "Learn more",
      cuida: "How is the use of AI safeguarded in projects like this? The University's guidelines explain it.",
      otras: "Other stories",
      // textos fijos del HTML
      portada: "Universidad El Bosque · home", secciones: "Sections", nubeAria: "Concept map of the guidelines",
      tabHistorias: "Stories", tabJuega: "Play", tabConsulta: "Ask", tabAcerca: "About",
      hTitulo: "Stories of artificial intelligence at Universidad El Bosque",
      cTag: "AI guidelines", cTitulo: "How much do you know about AI?", cTexto: "Answer scenarios, explore the concept map and consult the documents.",
      cIr: "Browse the guidelines", dialAria: "Story topics: use the arrow keys to turn",
      iniTitulo: '<span class="t1">How much do you know about</span><span class="t2">AI?</span>',
      iniNota: "Based on Universidad El Bosque's AI Guidelines, let's see how much you know about using AI in university life.",
      iniDiez: "There are <strong>10 scenarios</strong> from university life to put what you know about AI use into practice.",
      empezar: 'Take the test <span aria-hidden="true">→</span>', rolT: "What is your role?", rolAnt: "Previous role", rolSig: "Next role",
      revisados: "Concepts reviewed", ruedaAria: "Concepts in the guidelines", ruedaLista: "Concepts: use the arrow keys to browse",
      concAnt: "Previous concept", concSig: "Next concept",
      verMapa: 'See on the map <span aria-hidden="true">→</span>', limpiar: "Start another path",
      resultados: "Results", aciertos: "Correct", racha: "Best streak", mejor: "Best score",
      dominados: "Mastered", explorar: "To explore", otra: "Play again", compartir: "Share my results",
      verTuMapa: "Explore your concept map",
      conTitulo: "Ask the <em>guidelines</em>.", conNota: "Ask in your own words about Universidad El Bosque's AI Guidelines.",
      chatHola: "Hi. What would you like to know about the AI guidelines?", chatPh: "Type your question…", chatAria: "Your question",
      enviar: 'Send <span aria-hidden="true">→</span>', descarga: "Download the guidelines",
      dGEN: "General", dENS: "Teaching and Learning", dCIE: "Science, Technology and Innovation",
      dEXT: "Outreach and Continuing Education", dGES: "Institutional Management",
      faq: "Frequently asked questions",
      fq1: "Can I use AI in my assignments?",
      fa1: "It depends on the activity. The guidelines ask for each activity to have a clear rule: you should know whether you can use AI, what for, what you have to declare and what will be assessed. That instruction is usually in the syllabus, the assignment guide or the rubric.",
      fs1: "Teaching and Learning, p. 20",
      fq2: "When do I have to declare that I used AI?",
      fa2: "When AI had an effect on what you submit, what is assessed, published or deposited in a repository: for example, if you used it to write or rewrite sections, translate, generate tables or images, debug code or check references. Declaring it does not mean you misused it: it means you report what support you received and take responsibility for the result.",
      fs2: "Teaching and Learning, p. 15",
      fq3: "How do I write that declaration?",
      fa3: "For occasional support, a short sentence is enough, like the one the guidelines suggest: “To prepare this work I used the tool [name] as support for [describe the use]. I reviewed, adjusted and validated the final content. I take responsibility for the work submitted.” If the use was broader, the declaration should be more precise.",
      fs3: "Teaching and Learning, p. 16",
      fq4: "What information should I not put into an AI tool?",
      fa4: "You must not upload information to tools whose terms allow them to store it, use it for training or pass it on to third parties. That includes personal and sensitive data, medical records, identifiable recordings or images, grades, students' work, internal documents and non-public institutional information, unless there is authorization.",
      fs4: "Teaching and Learning, p. 26",
      fq5: "Can AI decide for me?",
      fa5: "No. When AI is involved in something that can affect decisions, priorities or resources, the university requires human oversight: AI can provide information or support the analysis, but it does not replace judgment or responsibility. Its answers are not adopted automatically.",
      fs5: "General, p. 25",
      fq6: "Is what AI generates protected by copyright?",
      fa6: "As a general rule, what an AI produces without enough human creative input may not meet the conditions to be a work protected by copyright. When there is significant human input, it is assessed under the law and the university's Intellectual Property Policy.",
      fs6: "General, p. 28",
      fq7: "Who are these guidelines for?",
      fa7: "Students, teachers, researchers, managers and administrative staff who use, manage or develop AI. They also guide third parties linked to the university when they use institutional information, resources or services.",
      fs7: "General, p. 10",
      fq8: "Where do I ask if my question isn't here?",
      fa8: 'You can write to the Institutional Committee of Artificial Intelligence Experts at <a href="mailto:comisionia@unbosque.edu.co">comisionia@unbosque.edu.co</a>, especially when it is not clear whether a use is allowed, whether it must be declared or which area should review the case.',
      fs8: "Teaching and Learning, p. 33",
      contacto1: 'For more information or questions: <a href="mailto:comisionia@unbosque.edu.co">comisionia@unbosque.edu.co</a>',
      acTitulo: "About this site",
      acNota1: "This microsite is an initiative of Universidad El Bosque to make the institutional artificial intelligence guidelines easier to consult and understand. It brings together the General Guidelines and four guidance documents on teaching and learning; science, technology and innovation; outreach and continuing education; and institutional management.",
      acNota2: "In “Play” you can answer questions about situations that come up in university life. Each answer includes an explanation based on the guidelines. The concept map appears alongside the questions so you can look up related topics.",
      acNota3: "In “Ask” you can ask questions, download the documents and read the frequently asked questions about each guideline. “Stories” presents initiatives and experiences involving the use of artificial intelligence at the University.",
      contacto2: 'For questions about the guidelines, write to <a href="mailto:comisionia@unbosque.edu.co">comisionia@unbosque.edu.co</a>.',
      documentos: "Documents", introCerrar: "Hide the map explanation", mapaT: "Concept map",
      introTitulo: "A new way to navigate the guidelines",
      introTexto: "Each dot is a concept from the five AI Guidelines documents. Its color shows the document where it appears most, its size how often it is mentioned, and each line is a relationship between two concepts that the game puts to the test.",
      introUso: "Drag to turn. Tap a dot to read what the official text says.",
      volverRes: '<span aria-hidden="true">↑</span> Your results', fichaCerrar: "Close card",
      dondeAparece: "Where it appears", seRelaciona: "Related to", lema: "Vigilada Mineducación" },
  };
  let EN = null, EN_G = null, EN_Q = null, INTRO_ES = "";
  const t = (k) => TXT[idioma][k] ?? TXT.es[k];
  const enIngles = () => idioma === "en" && EN;
  const tituloDe = (h) => (enIngles() && EN.historias[h.num]?.titulo) || h.titulo;
  const parrafosDe = (h) => (enIngles() && EN.historias[h.num]?.parrafos) || h.parrafos;
  const grupoNombre = (g) => (enIngles() && EN.grupos[GRUPOS.indexOf(g)]) || g;
  const TITULO_ES = document.title, DESC_ES = document.querySelector('meta[name="description"]').content;

  // textos fijos: el español es el del HTML; se guarda la primera vez que se cambia
  function pintarTextosFijos() {
    const en = idioma === "en";
    document.querySelectorAll("[data-t]").forEach((el) => {
      if (el._es === undefined) el._es = el.innerHTML;
      el.innerHTML = en && TXT.en[el.dataset.t] !== undefined ? TXT.en[el.dataset.t] : el._es;
    });
    document.querySelectorAll("[data-t-aria]").forEach((el) => {
      if (el._esAria === undefined) el._esAria = el.getAttribute("aria-label");
      el.setAttribute("aria-label", en ? TXT.en[el.dataset.tAria] : el._esAria);
    });
    document.querySelectorAll("[data-t-ph]").forEach((el) => {
      if (el._esPh === undefined) el._esPh = el.placeholder;
      el.placeholder = en ? TXT.en[el.dataset.tPh] : el._esPh;
    });
    document.title = en ? "How much do you know about AI? · True or false" : TITULO_ES;
    document.querySelector('meta[name="description"]').content = en ? "A game to learn Universidad El Bosque's AI Guidelines." : DESC_ES;
  }

  // datos: cada objeto guarda su español en _es y recibe el texto del idioma elegido
  function cambiar(obj, campos, en) {
    if (!obj._es) obj._es = Object.fromEntries(campos.map((c) => [c, obj[c]]));
    campos.forEach((c) => { if (obj._es[c] !== undefined) obj[c] = en && en[c] != null ? en[c] : obj._es[c]; });
  }
  function aplicarDatos() {
    const en = idioma === "en";
    if (GRAFO) {
      GRAFO.nodes.forEach((d) => {
        const tr = en && EN_G?.nodes[d.id];
        cambiar(d, ["label", "descripcion", "evidencia"], tr);
        const n = Nube.nodo(d.id);   // la esfera tiene su propia copia de cada concepto
        if (n) ["label", "descripcion", "evidencia"].forEach((c) => (n[c] = d[c]));
      });
      GRAFO.links.forEach((l) => cambiar(l, ["explicacion"], en && EN_G?.links[l.id] ? { explicacion: EN_G.links[l.id] } : null));
    }
    PREGUNTAS.forEach((p) => {
      const tr = en && EN_Q?.preguntas[p.id];
      cambiar(p, ["enunciado", "explicacion", "que_hacer", "evidencia", "opciones"],
        tr ? { enunciado: tr.e, explicacion: tr.x, que_hacer: tr.q, evidencia: tr.v, opciones: ["Yes", "No"] } : null);
      if (p.relacion) cambiar(p.relacion, ["texto"], tr && tr.r ? { texto: tr.r } : null);
    });
  }

  // repinta lo que está a la vista con el idioma nuevo
  function repintar() {
    pintarLeyenda(); pintarPie(); pintarRol(0); pintarMov();
    if (GRAFO) Rueda.renombrar();
    document.querySelectorAll("#revisados-lista [data-concepto]").forEach((b) => {
      const n = Nube.nodo(b.dataset.concepto), ok = b.classList.contains("bien");
      if (!n) return;
      b.querySelector(".nombre").textContent = n.label;
      b.setAttribute("aria-label", `${n.label}: ${ok ? L("acertado", "correct") : L("fallado", "missed")}. ${L("Ver ficha", "See card")}`);
    });
    const p = juego.preguntas[juego.i];
    if (p) {
      pintarCabeza(p);
      clearTimeout(ruletaT);
      $("#enunciado").innerHTML = `<span class="signo" aria-hidden="true">&gt;</span> ${esc(p.enunciado)}`;
      [...$("#opciones").children].forEach((b, k) => { b.querySelector("span").textContent = p.opciones[k]; });
      if (juego.respondida) pintarVeredicto(p);
    }
    if (juego.insignia) pintarCierre();
    const f = $("#ficha");
    if (!f.hidden && f.dataset.concepto && Nube.nodo(f.dataset.concepto)) llenarFicha(Nube.nodo(f.dataset.concepto));
  }

  async function ponerIdioma(nuevo) {
    if (nuevo === "en" && !(EN && EN_G && EN_Q)) {
      try {
        [EN, EN_G, EN_Q] = await Promise.all(["historias-en", "graph-en", "questions-en"]
          .map((f) => fetch(`data/${f}.json?v=${DATOS_V}`).then((r) => r.json())));
      } catch (e) { nuevo = "es"; }
    }
    idioma = nuevo; guardar("tita.idioma", idioma);
    document.documentElement.lang = idioma;
    document.querySelectorAll(".idioma [data-idioma]").forEach((b) => b.setAttribute("aria-pressed", b.dataset.idioma === idioma));
    pintarTextosFijos();
    aplicarDatos();
    repintar();
    if (!HISTORIAS.length) return;
    $("#rv-intro").textContent = enIngles() ? EN.intro : INTRO_ES;
    Dial.armar(GRUPOS.map(grupoNombre), mostrarTema);
    if (temaActual >= 0) mostrarTema(temaActual);
    const m = /^#historia-(\d+)$/.exec(location.hash);
    if (m && !$("#rv-articulo").hidden) { pintarArticulo(HISTORIAS.findIndex((h) => h.num === m[1])); activarVideos($("#rv-articulo")); }
  }
  document.querySelectorAll(".idioma [data-idioma]").forEach((b) =>
    b.addEventListener("click", () => { if (b.dataset.idioma !== idioma) ponerIdioma(b.dataset.idioma); }));
  const dominio = (url) => { try { return new URL(url).hostname.replace(/^www\./, ""); } catch (e) { return url; } };

  // color de cada grupo, dentro de la paleta del sitio (mismo orden que en historias.json)
  const COLOR_GRUPO = ["azul", "naranja", "amarillo", "verde"];
  const colorDe = (h) => COLOR_GRUPO[Math.max(0, GRUPOS.indexOf(h.grupo)) % COLOR_GRUPO.length];
  const flecha = `<span class="vt-flecha" aria-hidden="true"><svg viewBox="0 0 16 16" width="16" height="16"><path d="M3 8h10M9 4l4 4-4 4" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg></span>`;

  // la vitrina: un dial de media luna con el círculo al centro; el tema sintonizado muestra sus tarjetas debajo
  function pintarVitrina(datos) {
    HISTORIAS = datos.historias;
    GRUPOS = datos.grupos || [...new Set(HISTORIAS.map((h) => h.grupo))];
    INTRO_ES = datos.intro;
    $("#rv-intro").textContent = datos.intro;
    Dial.armar(GRUPOS, mostrarTema);
  }

  // siempre se muestran todas las historias: el dial solo cambia el orden. Primero las del tema sintonizado
  // y luego las de los temas que siguen en el dial (cada una con el color de su grupo)
  let temaActual = -1;
  function mostrarTema(k) {
    temaActual = k;
    const g = GRUPOS[k];
    const todas = HISTORIAS.map((h, i) => ({ h, i }));
    const orden = GRUPOS.map((_, j) => GRUPOS[(k + j) % GRUPOS.length]);
    const lista = orden.flatMap((x) => todas.filter(({ h }) => h.grupo === x));
    // por si alguna historia quedara sin grupo conocido, va al final
    todas.forEach((x) => { if (!lista.includes(x)) lista.push(x); });
    const caja = $("#rv-tema");
    // ritmo: unas apaisadas, otras verticales y otras cuadradas. Las fotos se llevan las formas grandes
    // (apaisada, vertical, cuadrada…); las de solo texto alternan cuadrada, cuadrada, vertical
    const CON_FOTO = ["ancha", "alta", "cuadrada"], SOLO_TEXTO = ["cuadrada", "cuadrada", "alta"];
    let nf = 0, nt = 0;
    const formas = lista.map(({ h }) => (h.imagen ? CON_FOTO[nf++ % 3] : SOLO_TEXTO[nt++ % 3]));
    caja.innerHTML = `<h2 class="solo-lectores">${esc(grupoNombre(g))}</h2><div class="vt-grilla vt-ritmo">${lista.map(({ h, i }, k) => tarjeta(h, i, formas[k])).join("")}</div>`;
    const grilla = caja.querySelector(".vt-grilla");
    cerrarMosaico(grilla, lista);
    activarVideos(caja);
    activarOla(grilla);
  }

  // el mosaico no debe terminar con huecos: se simula el acomodo de la grilla (como grid-auto-flow: dense)
  // y se prueban otras formas para las últimas tarjetas hasta que la última fila quede llena
  let columnasRitmo = 0;
  const TAM = { cuadrada: [1, 1], alta: [1, 2], ancha: [2, 1] };
  function huecos(formas, cols) {
    const ocupado = [], libre = (r, c) => !(ocupado[r] && ocupado[r][c]);
    let fondo = 0;
    for (const f of formas) {
      const w = Math.min(TAM[f][0], cols), h = TAM[f][1];
      for (let r = 0, puesto = false; !puesto; r++) {
        for (let c = 0; c + w <= cols && !puesto; c++) {
          let cabe = true;
          for (let i = 0; i < w && cabe; i++) for (let j = 0; j < h && cabe; j++) cabe = libre(r + j, c + i);
          if (!cabe) continue;
          for (let i = 0; i < w; i++) for (let j = 0; j < h; j++) (ocupado[r + j] ||= [])[c + i] = true;
          fondo = Math.max(fondo, r + h); puesto = true;
        }
      }
    }
    let n = 0;
    for (let r = 0; r < fondo; r++) for (let c = 0; c < cols; c++) if (libre(r, c)) n++;
    return n;
  }
  function cerrarMosaico(grilla, lista) {
    const cards = [...grilla.children];
    const cols = getComputedStyle(grilla).gridTemplateColumns.split(" ").filter(Boolean).length || 1;
    columnasRitmo = cols;
    if (cols < 2) return;
    const formas = cards.map((c) => ["ancha", "alta", "cuadrada"].find((f) => c.classList.contains(`vt-f-${f}`)));
    if (!huecos(formas, cols)) return;
    // se prueban combinaciones para las últimas 5 tarjetas (las de solo texto no van apaisadas)
    const k = Math.min(5, formas.length), base = formas.slice(0, -k);
    const opciones = cards.slice(-k).map((c, j) => (lista[formas.length - k + j].h.imagen ? ["ancha", "alta", "cuadrada"] : ["cuadrada", "alta"]));
    let mejor = null, menos = Infinity, cambios = Infinity;
    const probar = (j, cola) => {
      if (j === k) {
        const n = huecos(base.concat(cola), cols);
        const dif = cola.filter((f, i) => f !== formas[base.length + i]).length;   // cambiar lo menos posible
        if (n < menos || (n === menos && dif < cambios)) { menos = n; cambios = dif; mejor = cola; }
        return;
      }
      opciones[j].forEach((f) => probar(j + 1, cola.concat(f)));
    };
    probar(0, []);
    mejor.forEach((f, j) => {
      const c = cards[base.length + j];
      c.classList.remove("vt-f-ancha", "vt-f-alta", "vt-f-cuadrada");
      c.classList.add(`vt-f-${f}`);
    });
  }
  // si al cambiar el ancho cambia el número de columnas, se vuelve a cerrar el mosaico
  addEventListener("resize", () => {
    clearTimeout(cerrarMosaico._t);
    cerrarMosaico._t = setTimeout(() => {
      const g = $("#rv-tema .vt-grilla");
      if (!g || temaActual < 0) return;
      const cols = getComputedStyle(g).gridTemplateColumns.split(" ").filter(Boolean).length;
      if (cols !== columnasRitmo) mostrarTema(temaActual);
    }, 200);
  });

  /* Dial: los temas van sobre un arco alrededor del círculo, como la rueda de conceptos del juego.
     pos es continuo (en «temas»); el tema cuyo desfase con pos es 0 está en la aguja (a la derecha del círculo).
     Se gira con clic en un tema, rueda del mouse, arrastre o flechas; al detenerse, sintoniza el más cercano. */
  const Dial = (() => {
    const PASO = 34 * Math.PI / 180;      // ángulo entre temas sobre el arco
    let n = 0, pos = 0, sintonizado = -1, alAvisar = () => {}, etiquetas = [], anim = 0, finAnim = 0;
    const dial = $("#rv-dial"), cajaTemas = $("#rv-temas"), aro = dial.querySelector(".vt-aro"), invita = dial.querySelector(".vt-invita");
    const modulo = (x, m) => ((x % m) + m) % m;

    function armar(grupos, avisar) {
      n = grupos.length; alAvisar = avisar;
      // dos copias de cada tema: así el arco se ve continuo, como un tambor que da vueltas
      cajaTemas.innerHTML = grupos.flatMap((g, k) => [0, 1].map((c) => `
        <button class="vt-dial-op" type="button" role="option" data-k="${k}" data-copia="${c}" tabindex="-1"${c ? ' aria-hidden="true"' : ""}>
          <span class="vt-dial-num">${String(k + 1).padStart(2, "0")}</span><span class="vt-dial-t">${esc(g)}</span>
        </button>`)).join("");
      etiquetas = [...cajaTemas.children];
      colocar(); sintonizar();
    }

    // desfase de una etiqueta respecto a la aguja, en [-n/2, n/2) para la copia 0 y corrido n para la copia 1
    function desfase(el) {
      const base = modulo(Number(el.dataset.k) - pos + n / 2, n) - n / 2;
      return el.dataset.copia === "1" ? (base < 0 ? base + n : base - n) : base;
    }

    function colocar() {
      if (!n) return;
      const W = dial.clientWidth, chico = W < 640;
      const r = invita.offsetWidth / 2, R = r + (chico ? 22 : 64);
      // celular: el círculo pegado al margen. Escritorio: el conjunto (círculo + arco + temas) va centrado
      const anchoTxt = Math.min(360, W - 2 * r - (R - r) - 40);   // ancho típico del tema sintonizado, para centrar el conjunto
      const cx = chico ? r : Math.max(r, (W - (2 * r + (R - r) + 30 + anchoTxt)) / 2 + r);
      const cy = dial.clientHeight / 2;
      invita.style.left = `${cx - r}px`; invita.style.top = `${cy - r}px`;
      Object.assign(aro.style, { left: `${cx - R}px`, top: `${cy - R}px`, width: `${2 * R}px`, height: `${2 * R}px` });
      etiquetas.forEach((el) => {
        const d = desfase(el), a = Math.abs(d);
        const visible = a < 2.15;
        el.style.visibility = visible ? "visible" : "hidden";
        if (!visible) return;
        const ang = d * PASO;
        const x = cx + R * Math.cos(ang), y = cy + R * Math.sin(ang);
        const cerca = Math.max(0, 1 - a);                       // 1 en la aguja, 0 a un tema de distancia
        el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translateY(-50%)`;
        el.style.opacity = Math.max(0, 1 - a * 0.36).toFixed(3);
        el.style.setProperty("--cerca", cerca.toFixed(3));
        el.style.maxWidth = `${Math.min(W - x - (chico ? 18 : 30), chico ? 999 : 440)}px`;
        el.classList.toggle("en-aguja", a < 0.5);
        el.setAttribute("aria-selected", a < 0.5 && el.dataset.copia === "0");
      });
    }

    function sintonizar() {
      const k = modulo(Math.round(pos), n);
      if (k === sintonizado) return;
      sintonizado = k;
      cajaTemas.setAttribute("aria-activedescendant", "");
      alAvisar(k);
    }

    // giro animado por tiempo (si la pestaña no anima, el respaldo deja el dial en su sitio igual)
    function ir(destino) {
      cancelAnimationFrame(anim); clearTimeout(finAnim);
      const desde = pos, t0 = performance.now(), dur = quieto.matches ? 0 : 520;
      const fin = () => { pos = destino; colocar(); sintonizar(); };
      if (!dur) return fin();
      const paso = (t) => {
        const u = Math.min(1, (t - t0) / dur), e = 1 - Math.pow(1 - u, 3);
        pos = desde + (destino - desde) * e; colocar();
        if (u < 1) anim = requestAnimationFrame(paso); else fin();
      };
      anim = requestAnimationFrame(paso);
      finAnim = setTimeout(() => { cancelAnimationFrame(anim); fin(); }, dur + 120);
    }
    const mover = (pasos) => ir(Math.round(pos) + pasos);

    // clic en un tema: gira hasta dejarlo en la aguja
    cajaTemas.addEventListener("click", (e) => {
      const el = e.target.closest(".vt-dial-op");
      if (!el || arrastre.movio) return;
      ir(Math.round(pos + desfase(el)));
    });
    // rueda del mouse sobre los temas: un tema por gesto
    let acumulado = 0, ultimaRueda = 0;
    cajaTemas.addEventListener("wheel", (e) => {
      e.preventDefault();
      const ahora = performance.now();
      if (ahora - ultimaRueda > 260) acumulado = 0;
      ultimaRueda = ahora; acumulado += e.deltaY;
      if (Math.abs(acumulado) > 30) { mover(Math.sign(acumulado)); acumulado = 0; ultimaRueda = ahora + 200; }
    }, { passive: false });
    // arrastre vertical: el dial sigue al dedo y, al soltar, sintoniza el más cercano
    const arrastre = { activo: false, movio: false, y0: 0, p0: 0 };
    cajaTemas.addEventListener("pointerdown", (e) => {
      Object.assign(arrastre, { activo: true, movio: false, y0: e.clientY, p0: pos });
    });
    addEventListener("pointermove", (e) => {
      if (!arrastre.activo) return;
      const dy = e.clientY - arrastre.y0;
      if (Math.abs(dy) > 6) arrastre.movio = true;
      if (arrastre.movio) { cancelAnimationFrame(anim); clearTimeout(finAnim); pos = arrastre.p0 - dy / 70; colocar(); }
    });
    addEventListener("pointerup", () => {
      if (!arrastre.activo) return;
      arrastre.activo = false;
      if (arrastre.movio) { ir(Math.round(pos)); setTimeout(() => { arrastre.movio = false; }, 0); }
    });
    // escritorio: con el mouse cerca del borde de arriba o de abajo del arco, gira hacia ese lado y acelera
    // (como la rueda de conceptos del juego); al alejarse del borde, sintoniza el tema más cercano a la aguja
    let vel = 0, desde = 0, tPrev = 0, giro = 0;
    function girarSolo(t) {
      const dt = Math.min(t - (tPrev || t), 100); tPrev = t;
      const acel = 1 + Math.min((t - desde) / 1000, 1.5);        // hasta 2,5 veces en 1,5 s
      pos += vel * acel * dt / 1000; colocar();
      giro = vel ? requestAnimationFrame(girarSolo) : 0;
    }
    function frenar() {
      if (!vel) return;
      vel = 0; cancelAnimationFrame(giro); giro = 0; ir(Math.round(pos));
    }
    dial.addEventListener("pointermove", (e) => {
      if (e.pointerType !== "mouse" || arrastre.activo || dial.clientWidth < 640) return;
      const r = dial.getBoundingClientRect();
      const cx = invita.offsetLeft + invita.offsetWidth / 2;
      if (e.clientX - r.left < cx) return frenar();             // sobre el círculo no gira
      const t = ((e.clientY - r.top) / r.height) * 2 - 1;      // -1 arriba · 1 abajo
      const zona = 0.45;                                         // el 27 % de arriba y de abajo
      const v = Math.abs(t) > zona ? Math.sign(t) * (0.6 + Math.pow((Math.abs(t) - zona) / (1 - zona), 2) * 2.4) : 0;   // 0,6 a 3 temas/s
      if (!v) return frenar();
      if (!vel) { cancelAnimationFrame(anim); clearTimeout(finAnim); desde = performance.now(); tPrev = 0; giro = requestAnimationFrame(girarSolo); }
      vel = v;
    });
    dial.addEventListener("pointerleave", frenar);
    cajaTemas.addEventListener("keydown", (e) => {
      if (e.key === "ArrowDown" || e.key === "ArrowRight") { e.preventDefault(); mover(1); }
      if (e.key === "ArrowUp" || e.key === "ArrowLeft") { e.preventDefault(); mover(-1); }
    });
    addEventListener("resize", colocar);
    return { armar, colocar };
  })();

  const resumen = (p) => p.length > 170 ? p.slice(0, 160).replace(/\s+\S*$/, "") + "…" : p;
  function tarjeta(h, i, forma = "cuadrada") {
    const color = colorDe(h) + ` vt-f-${forma}`;
    const cabeza = `<div class="vt-cabeza"><span class="vt-num">${h.num}</span></div>`;
    const titulo = `<h2 class="vt-titulo">${esc(tituloDe(h))}</h2>`;
    if (h.imagen) return `
        <article class="vt-card vt-partida vt-${color}" tabindex="0" role="link" data-historia="${i}">
          <div class="vt-arriba">${cabeza}${titulo}</div>
          <div class="vt-foto">${h.video
            ? `<video class="vt-video" data-src="${h.video}" poster="${h.video_poster}" muted loop playsinline preload="none" aria-hidden="true"></video>`
            : `<img src="${h.imagen}" alt="" loading="lazy" decoding="async">`}<span class="vt-pie"><span>${t("verMas")}</span>${flecha}</span></div>
        </article>`;
    return `
        <article class="vt-card vt-color vt-${color}" tabindex="0" role="link" data-historia="${i}">
          ${cabeza}${titulo}
          <p class="vt-texto">${esc(resumen(parrafosDe(h)[0]))}</p>
          <span class="vt-pie"><span>${t("leer")}</span>${flecha}</span>
        </article>`;
  }

  // al hacer scroll, cada tarjeta que entra a la vista gira sobre sí misma como un naipe;
  // la demora depende de su altura y su columna, así que entran de arriba hacia abajo como una ola.
  // Al salir de la vista se vuelve a «tapar» para girar de nuevo la próxima vez.
  const visorOla = "IntersectionObserver" in window ? new IntersectionObserver((entradas) => entradas.forEach(({ target: c, isIntersecting, boundingClientRect: r }) => {
    if (isIntersecting) {
      const alto = innerHeight || 800;
      const demora = Math.max(0, Math.min(1, r.top / alto)) * 420 + (r.left / (innerWidth || 1)) * 260;
      c.style.setProperty("--demora", `${Math.round(demora)}ms`);
      c.classList.add("gira");
      // respaldo de animationend: si la pestaña no anima (segundo plano), la tarjeta igual queda de frente
      clearTimeout(c._giro); c._giro = setTimeout(() => c.classList.add("girada"), demora + 950);
    } else { clearTimeout(c._giro); c.classList.remove("gira", "girada"); }
  }), { threshold: 0.12 }) : null;
  function activarOla(raiz) {
    if (!visorOla || pausado || quieto.matches) return;
    raiz.classList.add("con-ola");
    raiz.querySelectorAll(".vt-card").forEach((c) => {
      visorOla.observe(c);
      // terminado el giro, la tarjeta queda libre para inclinarse levemente al pasar el mouse
      c.addEventListener("animationend", (e) => { if (e.animationName === "naipe") c.classList.add("girada"); });
    });
  }

  // los videos se cargan y se reproducen solo cuando están a la vista (y se pausan al salir)
  const visorVideos = "IntersectionObserver" in window ? new IntersectionObserver((entradas) => entradas.forEach(({ target: v, isIntersecting }) => {
    if (isIntersecting) { if (!v.src) v.src = v.dataset.src; if (!pausado) v.play().catch(() => {}); }
    else v.pause();
  }), { threshold: 0.25 }) : null;
  function activarVideos(raiz) {
    raiz.querySelectorAll("video[data-src]").forEach((v) => visorVideos ? visorVideos.observe(v) : (v.src = v.dataset.src));
  }

  function pintarArticulo(i) {
    const h = HISTORIAS[i];
    const [bajada, ...cuerpo] = parrafosDe(h);
    const enlaces = h.enlaces.map((u) => `<li><a href="${esc(u)}" target="_blank" rel="noopener">${esc(dominio(u))} <span aria-hidden="true">↗</span></a></li>`).join("");
    const otras = HISTORIAS.map((o, j) => j === i ? "" :
      `<li><button type="button" data-historia="${j}"><span class="rv-num">${o.num}</span><small>${esc(grupoNombre(o.grupo))}</small>${esc(tituloDe(o))}</button></li>`).join("");
    $("#rv-articulo").innerHTML = `
      <button class="pildora art-volver" type="button" data-volver>${t("volver")}</button>
      <div class="art-cabeza"><span class="rv-num">${h.num}</span><span class="rv-tag">${esc(grupoNombre(h.grupo))}</span></div>
      <h1 class="art-titulo">${esc(tituloDe(h))}</h1>
      ${h.video
        ? `<figure class="art-figura"><video data-src="${h.video}" poster="${h.video_poster}" muted loop playsinline controls preload="none"></video></figure>`
        : h.imagen ? `<figure class="art-figura"><img src="${h.imagen}" alt="">${h.imagen_fuente ? `<figcaption>${t("imagen")}: ${esc(dominio(h.imagen_fuente))}</figcaption>` : ""}</figure>` : ""}
      <p class="art-bajada">${esc(bajada)}</p>
      <div class="art-cuerpo">${cuerpo.map((t) => `<p>${esc(t)}</p>`).join("")}</div>
      ${enlaces ? `<div class="art-fuentes"><p class="etiqueta">${t("saberMas")}</p><ul>${enlaces}</ul></div>` : ""}
      <div class="art-lineamientos">
        <p>${t("cuida")}</p>
        <button class="pildora oscura" type="button" data-ir="inicio">${t("cIr")} <span aria-hidden="true">→</span></button>
      </div>
      <nav class="art-otras" aria-label="${t("otras")}"><p class="etiqueta">${t("otras")}</p><ul>${otras}</ul></nav>`;
  }

  // la dirección (#historia-02) decide qué se ve: así funciona el botón «atrás» del navegador
  function mostrarHistoria(hash) {
    const m = /^#historia-(\d+)$/.exec(hash || "");
    const i = m ? HISTORIAS.findIndex((h) => h.num === m[1]) : -1;
    $("#rv-portada").hidden = i >= 0;
    $("#rv-articulo").hidden = i < 0;
    if (i >= 0) { pintarArticulo(i); activarVideos($("#rv-articulo")); }
    $("#historias").scrollTop = 0;
    if (i < 0) requestAnimationFrame(() => Dial.colocar());   // el dial se mide cuando la portada ya está a la vista
  }
  const abrirHistoria = (i) => { location.hash = `historia-${HISTORIAS[i].num}`; };
  addEventListener("hashchange", () => {
    if (location.hash.startsWith("#historia-") && document.body.dataset.vista !== "historias") ir("historias");
    else if (document.body.dataset.vista === "historias") mostrarHistoria(location.hash);
  });
  $("#historias").addEventListener("click", (e) => {
    const t = e.target.closest("[data-historia], [data-volver], [data-ir]");
    if (!t) return;
    // «Navegar los lineamientos»: el de la portada ya lo maneja el manejador general de [data-ir];
    // el del artículo se crea después, así que se atiende aquí
    if (t.dataset.ir) { if (t.closest("#rv-articulo")) ir(t.dataset.ir); return; }
    if (t.dataset.volver !== undefined) { history.pushState(null, "", location.pathname); mostrarHistoria(""); }
    else if (t.dataset.historia !== undefined) abrirHistoria(Number(t.dataset.historia));
  });
  $("#historias").addEventListener("keydown", (e) => {
    const t = e.target.closest("[data-historia][role=link]");
    if (t && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); abrirHistoria(Number(t.dataset.historia)); }
  });

  /* ================= Consulta (asistente aún sin conectar) ================= */
  function mensaje(texto, quien) {
    const p = document.createElement("p");
    p.className = `msg ${quien}`;
    p.textContent = texto;
    $("#chat").appendChild(p);
    $("#chat").scrollTop = $("#chat").scrollHeight;
  }
  $("#form-consulta").addEventListener("submit", (e) => {
    e.preventDefault();
    const q = $("#pregunta").value.trim();
    if (!q) return;
    mensaje(q, "yo");
    $("#pregunta").value = "";
    setTimeout(() => mensaje(L("Gracias por tu pregunta. Todavía no estoy conectado, así que no puedo responderla. " +
      "Cuando esté listo, responderé con la cita exacta del documento y la página.",
      "Thanks for your question. I'm not connected yet, so I can't answer it. " +
      "When I'm ready, I'll answer with the exact quote from the document and the page."), "bot"), 450);
  });


  document.querySelectorAll("[data-ir]").forEach((b) =>
    b.addEventListener("click", (e) => { e.preventDefault(); ir(b.dataset.ir); }));
  // selector de rol bajo «Tomar el test»: el 70 % de las preguntas sale del documento del rol
  const ROLES = [["estudiante", "Estudiante", "Student"], ["profesor", "Profesor", "Teacher"], ["investigador", "Investigador", "Researcher"], ["administrativo", "Administrativo", "Administrative staff"]];
  let rolI = Math.max(0, ROLES.findIndex(([r]) => r === leer("tita.rol")));
  function pintarRol(dir) {
    const el = $("#rol-actual");
    el.textContent = L(ROLES[rolI][1], ROLES[rolI][2]);
    el.classList.remove("cambia-sig", "cambia-ant");
    if (dir) { void el.offsetWidth; el.classList.add(dir > 0 ? "cambia-sig" : "cambia-ant"); }
  }
  const moverRol = (dir) => { rolI = (rolI + dir + ROLES.length) % ROLES.length; pintarRol(dir); guardar("tita.rol", ROLES[rolI][0]); };
  $("#rol-ant").addEventListener("click", () => moverRol(-1));
  $("#rol-sig").addEventListener("click", () => moverRol(1));
  $(".caja-rol").addEventListener("keydown", (e) => {
    if (e.key === "ArrowLeft") { e.preventDefault(); moverRol(-1); }
    if (e.key === "ArrowRight") { e.preventDefault(); moverRol(1); }
  });
  pintarRol(0);
  $("#empezar").addEventListener("click", () => empezar(ROLES[rolI][0]));
  $("#siguiente").addEventListener("click", siguiente);
  $("#otra").addEventListener("click", () => empezar(juego.rol));
  $("#compartir").addEventListener("click", compartir);
  const btnMov = $("#movimiento");
  const pintarMov = () => {
    btnMov.setAttribute("aria-pressed", pausado);
    btnMov.title = pausado ? L("Reanudar movimiento", "Resume motion") : L("Pausar movimiento", "Pause motion");
    btnMov.querySelector(".sr").textContent = btnMov.title;
  };
  btnMov.addEventListener("click", () => { pausado = !pausado; pintarMov(); });
  pintarMov();

  addEventListener("keydown", (e) => {
    if (document.body.dataset.vista !== "quiz" || e.metaKey || e.ctrlKey) return;
    if (!juego.respondida && (e.key === "1" || e.key === "2")) responder(Number(e.key) - 1);
  });

  const pintarPie = () => { if (GRAFO) $("#pie").textContent = L(`${GRAFO.nodes.length} conceptos · 5 documentos`, `${GRAFO.nodes.length} concepts · 5 documents`); };

  /* ================= Arranque ================= */
  async function arrancar() {
    const cont = $("#contador"), dur = pausado ? 0 : 1300, t = performance.now();
    const datos = cargarDatos();
    // con setTimeout y no rAF: una pestaña en segundo plano no debe quedarse en la carga
    await new Promise((fin) => {
      const paso = () => {
        const p = dur ? Math.min(1, (performance.now() - t) / dur) : 1;
        cont.textContent = String(Math.round(100 * (1 - Math.pow(1 - p, 3)))).padStart(3, "0");
        p < 1 ? setTimeout(paso, 30) : fin();
      };
      paso();
    });
    try {
      await datos;
      pintarPie();
    } catch (e) {
      cont.textContent = "sin datos";
      console.error(e);
      return;
    }
    Nube.iniciar();
    ir("historias");   // la vitrina de historias es la portada
  }
  arrancar();
})();
