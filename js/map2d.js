/**
 * map2d.js
 * -----------------------------------------------------------------------------
 * Pengontrol Peta 2D menggunakan Leaflet + OpenStreetMap (Gratis, ringan, mudah dipelajari):
 * - Menampilkan 5 titik tetap (dot) seluruh mall di Cibubur.
 * - Menggambar garis rute aktif (hijau), rute pembanding (abu-abu putus-putus),
 *   serta jejak perjalanan panah (garis emas + titik breadcrumb).
 * - Menyediakan kelas RouteAnimator untuk menggerakkan panah di atas rute.
 */
(function (global) {
  'use strict';

  /**
   * Mengubah array koordinat [lng, lat] (format GeoJSON/OSRM)
   * menjadi [lat, lng] (format yang dipakai Leaflet).
   */
  function toLatLngs(coords) {
    return (coords || []).map(([lng, lat]) => [lat, lng]);
  }

  /**
   * Menghitung sudut arah kompas (0-360 derajat) dari titik 1 ke titik 2
   * agar ikon panah menghadap searah jalan yang sedang ditempuh.
   */
  function computeBearing(lng1, lat1, lng2, lat2) {
    const toRad = (d) => (d * Math.PI) / 180;
    const toDeg = (r) => (r * 180) / Math.PI;
    const phi1 = toRad(lat1);
    const phi2 = toRad(lat2);
    const dLambda = toRad(lng2 - lng1);
    const y = Math.sin(dLambda) * Math.cos(phi2);
    const x =
      Math.cos(phi1) * Math.sin(phi2) -
      Math.sin(phi1) * Math.cos(phi2) * Math.cos(dLambda);
    return (toDeg(Math.atan2(y, x)) + 360) % 360;
  }

  class Map2DController {
    constructor(containerId, callbacks = {}) {
      this.callbacks = callbacks;
      this.mallMarkers = [];

      // Inisialisasi peta Leaflet 2D berpusat di Cibubur
      this.map = L.map(containerId, {
        zoomControl: false,
      }).setView([-6.3755, 106.9245], 13);

      L.control.zoom({ position: 'topleft' }).addTo(this.map);

      // Peta dasar gratis dari OpenStreetMap
      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        maxZoom: 19,
        attribution: '&copy; OpenStreetMap contributors',
      }).addTo(this.map);

      // Layer garis rute (dari lapisan bawah ke atas)
      this.ghostLine = L.polyline([], {
        color: '#94a3b8',
        weight: 4,
        dashArray: '6, 8',
        opacity: 0.75,
      }).addTo(this.map);

      this.activeCasing = L.polyline([], {
        color: '#0f172a',
        weight: 9,
        opacity: 0.9,
      }).addTo(this.map);

      this.activeLine = L.polyline([], {
        color: '#0284c7',
        weight: 5,
        opacity: 0.96,
      }).addTo(this.map);

      // Layer jejak panah (garis emas + titik-titik jejak)
      this.trailLine = L.polyline([], {
        color: '#facc15',
        weight: 6,
        opacity: 0.98,
      }).addTo(this.map);

      this.trailDotsLayer = L.layerGroup().addTo(this.map);

      // Animator panah berjalan
      this.animator = new RouteAnimator(
        this.map,
        this.trailLine,
        this.trailDotsLayer,
        (ratio) => {
          if (typeof this.callbacks.onSimulationTick === 'function') {
            this.callbacks.onSimulationTick(ratio);
          }
        }
      );
    }

    /**
     * Memperbarui garis rute aktif dan garis pembanding di peta.
     */
    setRoutes(activeCoords, ghostCoords = []) {
      this.ghostLine.setLatLngs(toLatLngs(ghostCoords));
      const activeLatLngs = toLatLngs(activeCoords);
      this.activeCasing.setLatLngs(activeLatLngs);
      this.activeLine.setLatLngs(activeLatLngs);
      this.animator.setPath(activeCoords || []);
    }

    /**
     * Menampilkan 5 titik tetap (dot) mall di Cibubur pada peta.
     */
    renderCatalogMarkers(malls, startPoint, destinations, visitOrderMap = new Map()) {
      this.mallMarkers.forEach((marker) => marker.remove());
      this.mallMarkers = [];

      const destIndexMap = new Map();
      destinations.forEach((d, idx) => destIndexMap.set(d.id, idx + 1));

      malls.forEach((mall) => {
        const isStart = Boolean(startPoint && startPoint.id === mall.id);
        const destInputOrder = destIndexMap.get(mall.id);
        const isDest = destInputOrder != null;
        const visitOrder = visitOrderMap.get(mall.id);

        let stateClass = 'map-dot--idle';
        let labelText = '';
        let roleDesc = 'Belum dipilih — klik untuk memilih';

        if (isStart) {
          stateClass = 'map-dot--start';
          labelText = 'A';
          roleDesc = 'Titik Awal (A) — klik untuk hapus';
        } else if (isDest) {
          stateClass = 'map-dot--dest';
          labelText = String(destInputOrder);
          roleDesc = `Tujuan ${destInputOrder}${visitOrder ? ` (Kunjungan #${visitOrder})` : ''} — klik untuk hapus`;
        }

        const visitBadgeHtml =
          isDest && visitOrder != null
            ? `<span class="map-dot__order" title="Urutan kunjungan">#${visitOrder}</span>`
            : '';

        const html = `
          <div class="map-dot ${stateClass}" title="${mall.name} (${roleDesc})">
            <span class="map-dot__circle">
              <span class="map-dot__code">${labelText}</span>
              ${visitBadgeHtml}
            </span>
            <span class="map-dot__name">${mall.shortName || mall.name}</span>
          </div>
        `;

        const icon = L.divIcon({
          className: 'mall-div-icon',
          html,
          iconSize: [0, 0],
          iconAnchor: [0, 12],
        });

        const marker = L.marker([mall.lat, mall.lng], {
          icon,
          keyboard: true,
        }).addTo(this.map);

        marker.on('click', () => {
          if (typeof this.callbacks.onMallClick === 'function') {
            this.callbacks.onMallClick(mall.id);
          }
        });

        this.mallMarkers.push(marker);
      });
    }

    /**
     * Mengatur zoom peta agar seluruh mall di Cibubur terlihat pas di layar.
     */
    fitToPoints(points) {
      if (!points || points.length === 0) return;

      const bounds = L.latLngBounds(points.map((p) => [p.lat, p.lng]));
      this.map.fitBounds(bounds, {
        paddingTopLeft: [40, window.innerWidth > 960 ? 115 : 80],
        paddingBottomRight: [window.innerWidth > 960 ? 410 : 30, 95],
        maxZoom: 15,
      });
    }
  }

  /**
   * RouteAnimator
   * ---------------------------------------------------------------------------
   * Menggerakkan ikon panah sepanjang rute dan meninggalkan jejak garis + titik.
   */
  class RouteAnimator {
    constructor(map, trailLine, trailDotsLayer, onTick) {
      this.map = map;
      this.trailLine = trailLine;
      this.trailDotsLayer = trailDotsLayer;
      this.onTick = onTick;

      this.coords = [];
      this.cumulativeDist = [];
      this.totalDist = 0;
      this.isPlaying = false;
      this.progress = 0; // 0..1
      this.speedMultiplier = 1;
      this.rafId = null;
      this.lastTimestamp = null;
      this.arrowMarker = null;
      this.lastDotRatio = -1;
    }

    setPath(coords) {
      this.stop(true);
      this.coords = coords || [];
      this.cumulativeDist = [0];
      this.totalDist = 0;

      for (let i = 1; i < this.coords.length; i++) {
        const [lng1, lat1] = this.coords[i - 1];
        const [lng2, lat2] = this.coords[i];
        this.totalDist += Math.hypot(lng2 - lng1, lat2 - lat1);
        this.cumulativeDist.push(this.totalDist);
      }
    }

    _updateArrowMarker(lngLat, bearing) {
      const html = `
        <div class="vehicle-marker">
          <div class="vehicle-marker__pulse"></div>
          <div class="vehicle-marker__icon" style="transform: rotate(${bearing}deg)">
            <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2">
              <polygon points="12 2 19 21 12 17 5 21 12 2" fill="#38bdf8" stroke="#ffffff"/>
            </svg>
          </div>
        </div>
      `;

      const icon = L.divIcon({
        className: 'arrow-div-icon',
        html,
        iconSize: [34, 34],
        iconAnchor: [17, 17],
      });

      if (!this.arrowMarker) {
        this.arrowMarker = L.marker([lngLat[1], lngLat[0]], {
          icon,
          zIndexOffset: 1000,
        }).addTo(this.map);
      } else {
        this.arrowMarker.setLatLng([lngLat[1], lngLat[0]]);
        this.arrowMarker.setIcon(icon);
        if (!this.map.hasLayer(this.arrowMarker)) {
          this.arrowMarker.addTo(this.map);
        }
      }
    }

    _addTrailDot(lngLat) {
      L.circleMarker([lngLat[1], lngLat[0]], {
        radius: 4,
        color: '#92400e',
        weight: 1.5,
        fillColor: '#facc15',
        fillOpacity: 0.95,
        interactive: false,
      }).addTo(this.trailDotsLayer);
    }

    play() {
      if (this.coords.length < 2 || this.totalDist === 0) return false;

      if (this.rafId) {
        cancelAnimationFrame(this.rafId);
        this.rafId = null;
      }

      const isFreshStart = this.progress >= 1 || this.progress <= 0;
      if (isFreshStart) {
        this.progress = 0;
        this.lastDotRatio = 0;
        this.trailLine.setLatLngs([]);
        this.trailDotsLayer.clearLayers();
        this._addTrailDot(this.coords[0]);
      }

      const sample = this._sampleAtProgress(this.progress);
      this._updateArrowMarker(sample.position, sample.bearing);

      this.isPlaying = true;
      this.lastTimestamp = null;
      if (this.onTick) this.onTick(this.progress);

      this.rafId = requestAnimationFrame((ts) => this._frame(ts));
      return true;
    }

    pause() {
      this.isPlaying = false;
      if (this.rafId) {
        cancelAnimationFrame(this.rafId);
        this.rafId = null;
      }
    }

    stop(removeMarker = false) {
      this.pause();
      this.progress = 0;
      this.lastDotRatio = -1;
      this.trailLine.setLatLngs([]);
      this.trailDotsLayer.clearLayers();
      if (removeMarker && this.arrowMarker) {
        this.arrowMarker.remove();
        this.arrowMarker = null;
      }
      if (this.onTick) this.onTick(0);
    }

    setSpeed(multiplier) {
      this.speedMultiplier = multiplier;
    }

    _frame(timestamp) {
      if (!this.isPlaying) return;
      if (this.lastTimestamp === null) {
        this.lastTimestamp = timestamp;
      }

      const deltaSec = Math.max(0, (timestamp - this.lastTimestamp) / 1000);
      this.lastTimestamp = timestamp;

      // Durasi dasar animasi 12 detik pada kecepatan 1x
      const baseDurationSec = 12;
      this.progress = Math.min(1, this.progress + (deltaSec * this.speedMultiplier) / baseDurationSec);

      const { position, bearing, traveledCoords } = this._sampleAtProgress(this.progress);
      if (position) {
        this._updateArrowMarker(position, bearing);
        this.trailLine.setLatLngs(toLatLngs(traveledCoords));

        if (this.progress - this.lastDotRatio >= 0.02 || this.progress >= 1) {
          this._addTrailDot(position);
          this.lastDotRatio = this.progress;
        }
      }

      if (this.onTick) this.onTick(this.progress);

      if (this.progress < 1) {
        this.rafId = requestAnimationFrame((ts) => this._frame(ts));
      } else {
        this.isPlaying = false;
        this.rafId = null;
        if (this.onTick) this.onTick(1);
      }
    }

    _sampleAtProgress(ratio) {
      const target = ratio * this.totalDist;
      const traveled = [this.coords[0]];

      for (let i = 1; i < this.coords.length; i++) {
        if (this.cumulativeDist[i] >= target) {
          const prevDist = this.cumulativeDist[i - 1];
          const segDist = this.cumulativeDist[i] - prevDist;
          const t = segDist > 0 ? (target - prevDist) / segDist : 0;

          const [lng1, lat1] = this.coords[i - 1];
          const [lng2, lat2] = this.coords[i];
          const pos = [lng1 + (lng2 - lng1) * t, lat1 + (lat2 - lat1) * t];
          const bearing = computeBearing(lng1, lat1, lng2, lat2);
          traveled.push(pos);
          return { position: pos, bearing, traveledCoords: traveled };
        }
        traveled.push(this.coords[i]);
      }

      const last = this.coords[this.coords.length - 1];
      const prev = this.coords[this.coords.length - 2] || last;
      return {
        position: last,
        bearing: computeBearing(prev[0], prev[1], last[0], last[1]),
        traveledCoords: traveled,
      };
    }
  }

  global.Map2DController = Map2DController;
})(window);
