/**
 * app.js
 * -----------------------------------------------------------------------------
 * Pengontrol utama aplikasi Navigasi Mall Cibubur (Titik Tetap):
 * - Menampilkan 5 titik tetap mall di kawasan Cibubur pada peta dan daftar.
 * - Pengguna memilih 1 Titik Awal dan >= 2 Mall Tujuan dari titik tetap tersebut.
 * - Menghubungkan algoritma (Sesuai Urutan vs Greedy), layanan OSRM/Haversine,
 *   visualisasi 3D MapLibre GL JS, dan simulasi perjalanan berjejak.
 */
(function () {
  'use strict';

  const {
    buildHaversineMatrix,
    solveSequential,
    solveGreedy,
    formatDistance,
    formatDuration,
  } = window.NavAlgorithms;

  const {
    fetchOSRMMatrix,
    fetchOSRMRoute,
    buildStraightLineGeometry,
  } = window.NavRouting;

  /**
   * Daftar tetap seluruh mall utama di kawasan Cibubur (koordinat riil).
   * Titik tidak bersifat dinamis/acak; hanya mall di daftar ini yang dapat dirutekan.
   */
  const CIBUBUR_MALLS = [
    {
      id: 'cibubur-junction',
      name: 'Cibubur Junction',
      shortName: 'Cibubur Junction',
      address: 'Jl. Jambore No. 1, Cibubur',
      lat: -6.3698,
      lng: 106.8942,
    },
    {
      id: 'tsm-cibubur',
      name: 'Trans Studio Mall Cibubur',
      shortName: 'Trans Studio Mall',
      address: 'Jl. Alternatif Cibubur No. 230A',
      lat: -6.37529,
      lng: 106.90198,
    },
    {
      id: 'plaza-cibubur',
      name: 'Plaza Cibubur',
      shortName: 'Plaza Cibubur',
      address: 'Jl. Alternatif Cibubur Km. 2',
      lat: -6.37603,
      lng: 106.91529,
    },
    {
      id: 'ciputra-cibubur',
      name: 'Mal Ciputra Cibubur',
      shortName: 'Mal Ciputra',
      address: 'Jl. Alternatif Cibubur Km. 4',
      lat: -6.38334,
      lng: 106.92579,
    },
    {
      id: 'living-world-cibubur',
      name: 'Living World Kota Wisata',
      shortName: 'Living World',
      address: 'Jl. Boulevard Kota Wisata, Cibubur',
      lat: -6.36948,
      lng: 106.95957,
    },
  ];

  const MALL_BY_ID = new Map(CIBUBUR_MALLS.map((m) => [m.id, m]));

  // Status aplikasi
  const state = {
    startPoint: null,
    destinations: [],
    routingMode: 'sequential', // 'sequential' | 'greedy'
    distanceMode: 'osrm', // 'osrm' | 'haversine'
    clickMode: 'auto', // 'auto' | 'start' | 'destination'
    computeCounter: 0,
    hasActiveRoute: false,
  };

  // Referensi elemen DOM
  const dom = {
    sidebar: document.getElementById('sidebar'),
    btnToggleSidebar: document.getElementById('btn-toggle-sidebar'),
    btnLoadDemo: document.getElementById('btn-load-demo'),
    btnClearAll: document.getElementById('btn-clear-all'),
    mallCatalogList: document.getElementById('mall-catalog-list'),
    pointsCount: document.getElementById('points-count'),
    validationBadge: document.getElementById('validation-badge'),
    pointsList: document.getElementById('points-list'),
    apiBanner: document.getElementById('api-status-banner'),
    activeModeTag: document.getElementById('active-mode-tag'),
    resultsSection: document.getElementById('results-section'),
    resultsEmpty: document.getElementById('results-empty'),
    resultsContent: document.getElementById('results-content'),
    breakdownEmpty: document.getElementById('breakdown-empty'),
    breakdownContent: document.getElementById('breakdown-content'),
    totalDistance: document.getElementById('total-distance'),
    totalDuration: document.getElementById('total-duration'),
    comparisonBanner: document.getElementById('comparison-banner'),
    visitOrderChain: document.getElementById('visit-order-chain'),
    segmentsList: document.getElementById('segments-list'),
    decisionLogList: document.getElementById('decision-log-list'),
    btnFitRoute: document.getElementById('btn-fit-route'),
    btnSimPlay: document.getElementById('btn-sim-play'),
    btnSimReset: document.getElementById('btn-sim-reset'),
    simSpeed: document.getElementById('sim-speed'),
    simProgressFill: document.getElementById('sim-progress-fill'),
    simProgressText: document.getElementById('sim-progress-text'),
    btnOpenGuide: document.getElementById('btn-open-guide'),
    btnCloseGuide: document.getElementById('btn-close-guide'),
    guideModal: document.getElementById('guide-modal'),
  };

  // Inisialisasi Pengontrol Peta 2D (Leaflet + OpenStreetMap)
  const mapCtrl = new window.Map2DController('map', {
    onMallClick: (mallId) => handleMallDotClick(mallId),
    onSimulationTick: (ratio) => updateSimulationUI(ratio),
  });

  // ---------------------------------------------------------------------------
  // PEMILIHAN TITIK TETAP MALL CIBUBUR
  // ---------------------------------------------------------------------------

  function setMallAsStart(mallId) {
    const mall = MALL_BY_ID.get(mallId);
    if (!mall) return;

    // Jika sebelumnya terdaftar sebagai tujuan, pindahkan ke Titik Awal
    state.destinations = state.destinations.filter((d) => d.id !== mallId);
    state.startPoint = { ...mall };
    refreshSelectionAndRoute();
  }

  function addMallAsDestination(mallId) {
    const mall = MALL_BY_ID.get(mallId);
    if (!mall) return;

    // Jika sebelumnya adalah Titik Awal, kosongkan Titik Awal
    if (state.startPoint && state.startPoint.id === mallId) {
      state.startPoint = null;
    }

    if (!state.destinations.some((d) => d.id === mallId)) {
      state.destinations.push({ ...mall });
    }
    refreshSelectionAndRoute();
  }

  function removeMallFromRoute(mallId) {
    if (state.startPoint && state.startPoint.id === mallId) {
      state.startPoint = null;
    }
    state.destinations = state.destinations.filter((d) => d.id !== mallId);
    refreshSelectionAndRoute();
  }

  /**
   * Menangani klik langsung pada titik mall di peta sesuai mode klik aktif.
   */
  function handleMallDotClick(mallId) {
    const isStart = Boolean(state.startPoint && state.startPoint.id === mallId);
    const isDest = state.destinations.some((d) => d.id === mallId);

    if (state.clickMode === 'start') {
      if (isStart) {
        removeMallFromRoute(mallId);
      } else {
        setMallAsStart(mallId);
      }
      return;
    }

    if (state.clickMode === 'destination') {
      if (isDest) {
        removeMallFromRoute(mallId);
      } else {
        addMallAsDestination(mallId);
      }
      return;
    }

    // Mode Auto: klik titik yang sudah dipilih akan menghapusnya;
    // titik baru menjadi Awal jika belum ada, atau menjadi Tujuan jika Awal sudah ada.
    if (isStart || isDest) {
      removeMallFromRoute(mallId);
    } else if (!state.startPoint) {
      setMallAsStart(mallId);
    } else {
      addMallAsDestination(mallId);
    }
  }

  function moveDestination(index, direction) {
    const targetIdx = index + direction;
    if (targetIdx < 0 || targetIdx >= state.destinations.length) return;
    const temp = state.destinations[index];
    state.destinations[index] = state.destinations[targetIdx];
    state.destinations[targetIdx] = temp;
    refreshSelectionAndRoute();
  }

  /**
   * Memuat skenario zig-zag bawaan di Cibubur agar perbedaan
   * "Sesuai Urutan" dan "Otomatis (Greedy)" langsung terlihat jelas.
   */
  function loadDemoRoute(shouldFitCamera = false) {
    state.startPoint = { ...MALL_BY_ID.get('plaza-cibubur') };
    state.destinations = [
      { ...MALL_BY_ID.get('living-world-cibubur') },
      { ...MALL_BY_ID.get('cibubur-junction') },
      { ...MALL_BY_ID.get('ciputra-cibubur') },
      { ...MALL_BY_ID.get('tsm-cibubur') },
    ];
    refreshSelectionAndRoute(shouldFitCamera);
  }

  function refreshSelectionAndRoute(shouldFitCamera = false) {
    renderMallCatalog();
    renderPointsList();
    recomputeRoutes(shouldFitCamera);
  }

  // ---------------------------------------------------------------------------
  // PERHITUNGAN RUTE UTAMA (SESUAI URUTAN VS GREEDY)
  // ---------------------------------------------------------------------------

  let latestActiveResult = null;

  function buildVisitOrderMap() {
    const map = new Map();
    if (!latestActiveResult) return map;
    latestActiveResult.orderedPoints.forEach((p) => {
      if (p.visitOrder > 0) {
        map.set(p.id, p.visitOrder);
      }
    });
    return map;
  }

  async function recomputeRoutes(shouldFitCamera = false) {
    const currentGen = ++state.computeCounter;
    const allPoints = state.startPoint ? [state.startPoint, ...state.destinations] : [];

    // Syarat wajib: 1 Titik Awal + lebih dari 1 Titik Tujuan (minimal 2 mall tujuan)
    if (!state.startPoint || state.destinations.length < 2) {
      latestActiveResult = null;
      state.hasActiveRoute = false;
      mapCtrl.setRoutes([], []);
      mapCtrl.renderCatalogMarkers(CIBUBUR_MALLS, state.startPoint, state.destinations);
      if (shouldFitCamera) {
        mapCtrl.fitToPoints(CIBUBUR_MALLS);
      }
      renderEmptyResults();
      setSimulationEnabled(false);
      setApiBanner(null);
      return;
    }

    dom.resultsSection.setAttribute('aria-busy', 'true');
    setApiBanner('Menghitung rute dan jarak antar mall Cibubur...', false);

    // 1. Dapatkan matriks jarak (OSRM jalan raya atau Haversine garis lurus)
    let matrix;
    let usedFallback = false;

    if (state.distanceMode === 'osrm') {
      try {
        matrix = await fetchOSRMMatrix(allPoints);
      } catch (err) {
        console.warn('OSRM Matrix fallback ke Haversine:', err);
        matrix = buildHaversineMatrix(allPoints);
        usedFallback = true;
      }
    } else {
      matrix = buildHaversineMatrix(allPoints);
    }

    if (currentGen !== state.computeCounter) return;

    // 2. Jalankan KEDUA algoritma pada matriks yang sama agar bisa dibandingkan
    const seqResult = solveSequential(allPoints, matrix.distancesKm, matrix.durationsSec);
    const greedyResult = solveGreedy(allPoints, matrix.distancesKm, matrix.durationsSec);

    const activeResult = state.routingMode === 'greedy' ? greedyResult : seqResult;
    const otherResult = state.routingMode === 'greedy' ? seqResult : greedyResult;

    // 3. Dapatkan geometri garis rute di peta (OSRM atau garis lurus)
    let activeGeo;
    let ghostGeo;

    if (state.distanceMode === 'osrm' && !usedFallback) {
      try {
        const [activeRoute, otherRoute] = await Promise.all([
          fetchOSRMRoute(activeResult.orderedPoints),
          fetchOSRMRoute(otherResult.orderedPoints),
        ]);

        activeGeo = activeRoute;
        ghostGeo = otherRoute;

        // Sinkronkan jarak & durasi tiap ruas dengan data resmi OSRM Route legs
        activeResult.segments.forEach((seg, idx) => {
          if (activeRoute.legs[idx]) {
            seg.distanceKm = activeRoute.legs[idx].distanceKm;
            seg.durationSec = activeRoute.legs[idx].durationSec;
          }
        });
        activeResult.totalDistanceKm = activeRoute.totalDistanceKm;
        activeResult.totalDurationSec = activeRoute.totalDurationSec;

        otherResult.totalDistanceKm = otherRoute.totalDistanceKm;
        otherResult.totalDurationSec = otherRoute.totalDurationSec;
      } catch (err) {
        console.warn('OSRM Route fallback ke garis lurus:', err);
        usedFallback = true;
        activeGeo = buildStraightLineGeometry(activeResult.orderedPoints, activeResult.segments);
        ghostGeo = buildStraightLineGeometry(otherResult.orderedPoints, otherResult.segments);
      }
    } else {
      activeGeo = buildStraightLineGeometry(activeResult.orderedPoints, activeResult.segments);
      ghostGeo = buildStraightLineGeometry(otherResult.orderedPoints, otherResult.segments);
    }

    if (currentGen !== state.computeCounter) return;
    dom.resultsSection.removeAttribute('aria-busy');

    latestActiveResult = activeResult;
    state.hasActiveRoute = true;

    // 4. Perbarui Peta 3D & Titik Tetap Mall
    mapCtrl.setRoutes(activeGeo.coordinates, ghostGeo.coordinates);
    mapCtrl.renderCatalogMarkers(
      CIBUBUR_MALLS,
      state.startPoint,
      state.destinations,
      buildVisitOrderMap()
    );

    if (shouldFitCamera) {
      mapCtrl.fitToPoints(CIBUBUR_MALLS);
    }

    // 5. Perbarui Panel Hasil & Kontrol Simulasi
    renderRouteResults(activeResult, seqResult, greedyResult, usedFallback);
    setSimulationEnabled(true);
    updateSimulationUI(0);
  }

  // ---------------------------------------------------------------------------
  // RENDERING UI
  // ---------------------------------------------------------------------------

  function renderMallCatalog() {
    dom.mallCatalogList.innerHTML = '';

    const destOrderMap = new Map();
    state.destinations.forEach((d, idx) => destOrderMap.set(d.id, idx + 1));

    CIBUBUR_MALLS.forEach((mall) => {
      const isStart = Boolean(state.startPoint && state.startPoint.id === mall.id);
      const destOrder = destOrderMap.get(mall.id);
      const isDest = destOrder != null;

      const li = document.createElement('li');
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = isStart
        ? 'mall-chip mall-chip--start'
        : isDest
          ? 'mall-chip mall-chip--dest'
          : 'mall-chip';

      const badgeText = isStart ? 'A' : isDest ? String(destOrder) : '+';
      const roleHint = isStart
        ? 'Titik Awal (klik untuk hapus)'
        : isDest
          ? `Tujuan ${destOrder} (klik untuk hapus)`
          : 'Klik untuk pilih mall';

      btn.title = `${mall.name} — ${roleHint}`;
      btn.setAttribute('aria-label', `${mall.name}: ${roleHint}`);
      btn.innerHTML = `
        <span class="mall-chip__badge" aria-hidden="true">${badgeText}</span>
        <span>${escapeHtml(mall.shortName || mall.name)}</span>
      `;
      btn.addEventListener('click', () => handleMallDotClick(mall.id));

      li.appendChild(btn);
      dom.mallCatalogList.appendChild(li);
    });
  }

  function renderPointsList() {
    const totalCount = (state.startPoint ? 1 : 0) + state.destinations.length;
    dom.pointsCount.textContent = String(totalCount);

    if (!state.startPoint || state.destinations.length < 2) {
      dom.validationBadge.classList.remove('hidden');
    } else {
      dom.validationBadge.classList.add('hidden');
    }

    dom.pointsList.innerHTML = '';

    if (!state.startPoint && state.destinations.length === 0) {
      dom.pointsList.innerHTML =
        '<div class="empty-note">Belum ada mall dipilih. Klik titik mall di peta atau pilih dari daftar di atas.</div>';
      return;
    }

    const iconUp = `<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.2" aria-hidden="true"><polyline points="18 15 12 9 6 15"></polyline></svg>`;
    const iconDown = `<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.2" aria-hidden="true"><polyline points="6 9 12 15 18 9"></polyline></svg>`;
    const iconClose = `<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.2" aria-hidden="true"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>`;

    if (state.startPoint) {
      const startEl = document.createElement('div');
      startEl.className = 'point-item point-item--start';
      startEl.innerHTML = `
        <div class="point-badge point-badge--start" aria-hidden="true">A</div>
        <div class="point-meta">
          <div class="point-name" title="${escapeHtml(state.startPoint.name)}">${escapeHtml(state.startPoint.name)}</div>
          <div class="point-coords">Titik Awal • ${state.startPoint.lat.toFixed(4)}, ${state.startPoint.lng.toFixed(4)}</div>
        </div>
        <div class="point-actions">
          <button class="btn-mini btn-mini--del" type="button" aria-label="Hapus ${escapeHtml(state.startPoint.name)}" title="Hapus Titik Awal">${iconClose}</button>
        </div>
      `;
      startEl
        .querySelector('.btn-mini--del')
        .addEventListener('click', () => removeMallFromRoute(state.startPoint.id));
      dom.pointsList.appendChild(startEl);
    }

    state.destinations.forEach((dest, idx) => {
      const destEl = document.createElement('div');
      destEl.className = 'point-item point-item--dest';
      destEl.innerHTML = `
        <div class="point-badge point-badge--dest" aria-hidden="true">${idx + 1}</div>
        <div class="point-meta">
          <div class="point-name" title="${escapeHtml(dest.name)}">${escapeHtml(dest.name)}</div>
          <div class="point-coords">Tujuan ${idx + 1} • ${dest.lat.toFixed(4)}, ${dest.lng.toFixed(4)}</div>
        </div>
        <div class="point-actions">
          <button class="btn-mini btn-up" type="button" aria-label="Naikkan urutan ${escapeHtml(dest.name)}" title="Naikkan urutan" ${idx === 0 ? 'disabled' : ''}>${iconUp}</button>
          <button class="btn-mini btn-down" type="button" aria-label="Turunkan urutan ${escapeHtml(dest.name)}" title="Turunkan urutan" ${idx === state.destinations.length - 1 ? 'disabled' : ''}>${iconDown}</button>
          <button class="btn-mini btn-mini--del" type="button" aria-label="Hapus ${escapeHtml(dest.name)}" title="Hapus tujuan">${iconClose}</button>
        </div>
      `;

      destEl.querySelector('.btn-up').addEventListener('click', () => moveDestination(idx, -1));
      destEl.querySelector('.btn-down').addEventListener('click', () => moveDestination(idx, 1));
      destEl
        .querySelector('.btn-mini--del')
        .addEventListener('click', () => removeMallFromRoute(dest.id));
      dom.pointsList.appendChild(destEl);
    });
  }

  function renderEmptyResults() {
    dom.resultsSection.removeAttribute('aria-busy');
    dom.resultsEmpty.classList.remove('hidden');
    dom.resultsContent.classList.add('hidden');
    dom.breakdownEmpty.classList.remove('hidden');
    dom.breakdownContent.classList.add('hidden');
  }

  function renderRouteResults(activeResult, seqResult, greedyResult, usedFallback) {
    dom.resultsEmpty.classList.add('hidden');
    dom.resultsContent.classList.remove('hidden');
    dom.breakdownEmpty.classList.add('hidden');
    dom.breakdownContent.classList.remove('hidden');

    dom.activeModeTag.textContent =
      state.routingMode === 'greedy' ? 'Otomatis (Greedy)' : 'Sesuai Urutan';

    if (usedFallback) {
      setApiBanner('OSRM sedang tidak terjangkau — beralih otomatis ke rumus garis lurus Haversine.', true);
    } else if (state.distanceMode === 'osrm') {
      setApiBanner('Menggunakan rute jalan raya nyata di Cibubur (OSRM).', false);
    } else {
      setApiBanner('Menggunakan perhitungan jarak garis lurus (Rumus Haversine).', false);
    }

    dom.totalDistance.textContent = formatDistance(activeResult.totalDistanceKm);
    dom.totalDuration.textContent = formatDuration(activeResult.totalDurationSec);

    // Perbandingan Greedy vs Sesuai Urutan
    const diffKm = seqResult.totalDistanceKm - greedyResult.totalDistanceKm;
    if (diffKm > 0.05) {
      const pct = ((diffKm / seqResult.totalDistanceKm) * 100).toFixed(1);
      dom.comparisonBanner.className = 'comparison-banner is-savings';
      dom.comparisonBanner.innerHTML =
        state.routingMode === 'greedy'
          ? `Lebih hemat <strong>${formatDistance(diffKm)} (${pct}%)</strong> dibanding sesuai urutan (${formatDistance(seqResult.totalDistanceKm)}).`
          : `Mode Greedy bisa menghemat <strong>${formatDistance(diffKm)} (${pct}%)</strong> (total ${formatDistance(greedyResult.totalDistanceKm)}).`;
    } else if (diffKm < -0.05) {
      dom.comparisonBanner.className = 'comparison-banner';
      dom.comparisonBanner.innerHTML = `Urutan saat ini lebih pendek ${formatDistance(Math.abs(diffKm))} karena Greedy selalu memilih jarak terdekat di tiap langkah.`;
    } else {
      dom.comparisonBanner.className = 'comparison-banner';
      dom.comparisonBanner.innerHTML = `Jarak sudah sama optimalnya dengan mode Greedy (${formatDistance(greedyResult.totalDistanceKm)}).`;
    }

    // Urutan kunjungan
    dom.visitOrderChain.innerHTML = '';
    activeResult.orderedPoints.forEach((pt, i) => {
      if (i > 0) {
        const arrow = document.createElement('span');
        arrow.className = 'visit-arrow';
        arrow.textContent = '→';
        dom.visitOrderChain.appendChild(arrow);
      }
      const pill = document.createElement('span');
      pill.className = i === 0 ? 'visit-pill visit-pill--start' : 'visit-pill';
      const prefix = i === 0 ? 'Awal' : `#${i}`;
      pill.textContent = `${prefix}: ${pt.shortName || pt.name}`;
      dom.visitOrderChain.appendChild(pill);
    });

    // Jarak tiap ruas
    dom.segmentsList.innerHTML = '';
    activeResult.segments.forEach((seg) => {
      const li = document.createElement('li');
      li.className = 'segment-item';
      li.innerHTML = `
        <div class="segment-route">
          <strong>Ruas ${seg.segmentNumber}</strong>
          <span title="${escapeHtml(seg.from.name)} → ${escapeHtml(seg.to.name)}">
            ${escapeHtml(seg.from.shortName || seg.from.name)} → ${escapeHtml(seg.to.shortName || seg.to.name)}
          </span>
        </div>
        <div class="segment-metrics">
          <strong>${formatDistance(seg.distanceKm)}</strong>
          <small>${formatDuration(seg.durationSec)}</small>
        </div>
      `;
      dom.segmentsList.appendChild(li);
    });

    // Log keputusan algoritma
    dom.decisionLogList.innerHTML = '';
    activeResult.decisionLog.forEach((entry) => {
      const li = document.createElement('li');
      li.innerHTML = `<strong>Langkah ${entry.step}:</strong> Ke <em>${escapeHtml(entry.chosenName)}</em> (${formatDistance(entry.distanceKm)}) — ${escapeHtml(entry.reason)}`;
      dom.decisionLogList.appendChild(li);
    });
  }

  function setApiBanner(message, isWarn) {
    if (!message) {
      dom.apiBanner.classList.add('hidden');
      return;
    }
    dom.apiBanner.textContent = message;
    dom.apiBanner.className = isWarn ? 'api-note is-warn' : 'api-note';
  }

  // ---------------------------------------------------------------------------
  // SIMULASI KENDARAAN
  // ---------------------------------------------------------------------------

  function setSimulationEnabled(enabled) {
    dom.btnSimPlay.disabled = !enabled;
    dom.btnSimReset.disabled = !enabled;
    if (!enabled) {
      dom.btnSimPlay.textContent = 'Mulai';
      dom.simProgressFill.style.transform = 'scaleX(0)';
      dom.simProgressText.textContent = 'Pilih min. 2 mall tujuan';
    } else {
      dom.simProgressText.textContent = 'Siap dijalankan';
    }
  }

  function updateSimulationUI(ratio) {
    const clamped = Math.max(0, Math.min(1, ratio));
    const pct = Math.round(clamped * 100);
    dom.simProgressFill.style.transform = `scaleX(${clamped})`;

    if (mapCtrl.animator.isPlaying) {
      dom.btnSimPlay.textContent = 'Jeda';
      dom.simProgressText.textContent = `Menempuh rute... ${pct}%`;
    } else if (clamped <= 0) {
      dom.btnSimPlay.textContent = 'Mulai';
      dom.simProgressText.textContent = state.hasActiveRoute ? 'Siap dijalankan' : 'Pilih min. 2 mall tujuan';
    } else if (clamped >= 1) {
      dom.btnSimPlay.textContent = 'Putar Lagi';
      dom.simProgressText.textContent = 'Tiba di mall akhir (100%)';
    } else {
      dom.btnSimPlay.textContent = 'Lanjut';
      dom.simProgressText.textContent = `Dijeda (${pct}%)`;
    }
  }

  // ---------------------------------------------------------------------------
  // EVENT LISTENERS UI
  // ---------------------------------------------------------------------------

  dom.btnLoadDemo.addEventListener('click', () => loadDemoRoute(true));

  dom.btnClearAll.addEventListener('click', () => {
    state.startPoint = null;
    state.destinations = [];
    refreshSelectionAndRoute(false);
  });

  // Mode klik titik mall di peta
  document.querySelectorAll('.mode-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.mode-btn').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      state.clickMode = btn.dataset.clickMode;
    });
  });

  // Mode algoritma (Sesuai Urutan vs Greedy)
  document.querySelectorAll('[data-routing-mode]').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('[data-routing-mode]').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      state.routingMode = btn.dataset.routingMode;
      recomputeRoutes();
    });
  });

  // Mode jarak (OSRM vs Haversine)
  document.querySelectorAll('[data-distance-mode]').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('[data-distance-mode]').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      state.distanceMode = btn.dataset.distanceMode;
      recomputeRoutes();
    });
  });

  // Kontrol zoom peta
  dom.btnFitRoute.addEventListener('click', () => {
    mapCtrl.fitToPoints(CIBUBUR_MALLS);
  });

  // Kontrol simulasi
  dom.btnSimPlay.addEventListener('click', () => {
    if (mapCtrl.animator.isPlaying) {
      mapCtrl.animator.pause();
      updateSimulationUI(mapCtrl.animator.progress);
    } else {
      mapCtrl.animator.setSpeed(Number(dom.simSpeed.value));
      mapCtrl.animator.play();
      updateSimulationUI(mapCtrl.animator.progress);
    }
  });

  dom.btnSimReset.addEventListener('click', () => {
    mapCtrl.animator.stop(true);
    updateSimulationUI(0);
  });

  dom.simSpeed.addEventListener('change', () => {
    mapCtrl.animator.setSpeed(Number(dom.simSpeed.value));
  });

  // Sidebar responsive toggle
  dom.btnToggleSidebar.addEventListener('click', () => {
    dom.sidebar.classList.toggle('is-collapsed');
  });

  // Modal penjelasan algoritma
  dom.btnOpenGuide.addEventListener('click', () => dom.guideModal.classList.remove('hidden'));
  dom.btnCloseGuide.addEventListener('click', () => {
    dom.guideModal.classList.add('hidden');
    dom.btnOpenGuide.focus();
  });
  dom.guideModal.addEventListener('click', (e) => {
    if (e.target === dom.guideModal) {
      dom.guideModal.classList.add('hidden');
      dom.btnOpenGuide.focus();
    }
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !dom.guideModal.classList.contains('hidden')) {
      dom.guideModal.classList.add('hidden');
      dom.btnOpenGuide.focus();
    }
  });

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  // Muat seluruh titik mall Cibubur dan contoh rute zig-zag saat pertama dibuka
  loadDemoRoute(true);
})();
