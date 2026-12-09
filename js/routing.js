/**
 * routing.js
 * -----------------------------------------------------------------------------
 * Layanan integrasi rute jalan berbasis OpenStreetMap (Gratis, tanpa API Key):
 * 1. OSRM Table API -> Mengambil matriks jarak & durasi jalan raya antar mall.
 * 2. OSRM Route API -> Mengambil geometri garis rute mengikuti jalan raya Cibubur.
 * 3. Fallback       -> Otomatis beralih ke garis lurus Haversine jika OSRM offline.
 */
(function (global) {
  'use strict';

  const OSRM_BASE = 'https://router.project-osrm.org';

  /**
   * Helper fetch dengan batas waktu agar UI tidak menggantung jika API lambat.
   */
  async function fetchJsonWithTimeout(url, timeoutMs = 8000) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const response = await fetch(url, {
        signal: controller.signal,
        headers: { Accept: 'application/json' },
      });
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }
      return await response.json();
    } finally {
      clearTimeout(timer);
    }
  }

  /**
   * Mengubah array titik menjadi format koordinat OSRM: "lng1,lat1;lng2,lat2;..."
   */
  function toOSRMCoords(points) {
    return points.map((p) => `${p.lng.toFixed(6)},${p.lat.toFixed(6)}`).join(';');
  }

  /**
   * Mengambil matriks jarak jalan raya (km) & durasi (detik) dari OSRM Table API.
   * Dipakai oleh algoritma Greedy agar pilihan "terdekat" mencerminkan jarak jalan nyata.
   *
   * @param {Array<{ lat: number, lng: number }>} points
   */
  async function fetchOSRMMatrix(points) {
    const coords = toOSRMCoords(points);
    const url = `${OSRM_BASE}/table/v1/driving/${coords}?annotations=distance,duration`;
    const data = await fetchJsonWithTimeout(url, 8000);

    if (data.code !== 'Ok' || !Array.isArray(data.distances)) {
      throw new Error(data.message || 'OSRM Table gagal');
    }

    const distancesKm = data.distances.map((row) =>
      row.map((meters) => (typeof meters === 'number' ? meters / 1000 : Infinity))
    );
    const durationsSec = data.durations.map((row) =>
      row.map((sec) => (typeof sec === 'number' ? sec : Infinity))
    );

    return { distancesKm, durationsSec, source: 'osrm' };
  }

  /**
   * Mengambil garis rute jalan raya (GeoJSON LineString) sesuai urutan titik terpilih.
   * Mengembalikan koordinat rute lengkap plus jarak & durasi tiap ruas (legs).
   *
   * @param {Array<{ lat: number, lng: number }>} orderedPoints
   */
  async function fetchOSRMRoute(orderedPoints) {
    if (orderedPoints.length < 2) {
      return {
        coordinates: [],
        legs: [],
        totalDistanceKm: 0,
        totalDurationSec: 0,
        source: 'osrm',
      };
    }

    const coords = toOSRMCoords(orderedPoints);
    const url = `${OSRM_BASE}/route/v1/driving/${coords}?overview=full&geometries=geojson&steps=false`;
    const data = await fetchJsonWithTimeout(url, 9000);

    if (data.code !== 'Ok' || !data.routes || data.routes.length === 0) {
      throw new Error(data.message || 'OSRM Route gagal');
    }

    const route = data.routes[0];
    const legs = (route.legs || []).map((leg) => ({
      distanceKm: (leg.distance || 0) / 1000,
      durationSec: leg.duration || 0,
    }));

    return {
      coordinates: route.geometry.coordinates,
      legs,
      totalDistanceKm: (route.distance || 0) / 1000,
      totalDurationSec: route.duration || 0,
      source: 'osrm',
    };
  }

  /**
   * Membangun rute garis lurus (Haversine) untuk mode matematika murni atau fallback.
   *
   * @param {Array<Object>} orderedPoints
   * @param {Array<Object>} segments
   */
  function buildStraightLineGeometry(orderedPoints, segments) {
    const coordinates = orderedPoints.map((p) => [p.lng, p.lat]);
    const legs = segments.map((seg) => ({
      distanceKm: seg.distanceKm,
      durationSec: seg.durationSec,
    }));

    return {
      coordinates,
      legs,
      source: 'haversine',
    };
  }

  global.NavRouting = {
    fetchOSRMMatrix,
    fetchOSRMRoute,
    buildStraightLineGeometry,
  };
})(window);
