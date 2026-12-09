/**
 * algorithms.js
 * -----------------------------------------------------------------------------
 * Berisi fungsi-fungsi inti perhitungan jarak dan algoritma penentuan rute:
 * 1. Rumus Haversine (menghitung jarak garis lurus di permukaan bumi).
 * 2. Pembuatan Matriks Jarak antar seluruh titik.
 * 3. Mode 1: Sesuai Urutan (Sequential).
 * 4. Mode 2: Otomatis (Greedy Algorithm / Nearest Neighbor).
 *
 * Semua fungsi di file ini bersifat "pure" (tidak menyentuh DOM atau peta),
 * sehingga sangat mudah dipelajari, diuji, dan dijelaskan.
 */
(function (global) {
  'use strict';

  const EARTH_RADIUS_KM = 6371; // Jari-jari rata-rata Bumi dalam kilometer

  /**
   * Mengubah derajat ke radian.
   * @param {number} deg - Sudut dalam derajat
   * @returns {number} Sudut dalam radian
   */
  function toRadians(deg) {
    return (deg * Math.PI) / 180;
  }

  /**
   * Menghitung jarak garis lurus (great-circle distance) antara dua koordinat
   * menggunakan Rumus Haversine.
   *
   * @param {{ lat: number, lng: number }} pointA
   * @param {{ lat: number, lng: number }} pointB
   * @returns {number} Jarak dalam kilometer (km)
   */
  function haversineDistanceKm(pointA, pointB) {
    const dLat = toRadians(pointB.lat - pointA.lat);
    const dLng = toRadians(pointB.lng - pointA.lng);

    const lat1 = toRadians(pointA.lat);
    const lat2 = toRadians(pointB.lat);

    const a =
      Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) * Math.sin(dLng / 2);

    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    return EARTH_RADIUS_KM * c;
  }

  /**
   * Membangun matriks jarak N x N menggunakan Haversine.
   * matrix[i][j] = jarak dari titik indeks i ke titik indeks j (dalam km).
   *
   * @param {Array<{ lat: number, lng: number }>} points - [start, dest1, dest2, ...]
   * @returns {{ distancesKm: number[][], durationsSec: number[][] }}
   */
  function buildHaversineMatrix(points) {
    const n = points.length;
    const distancesKm = Array.from({ length: n }, () => Array(n).fill(0));
    const durationsSec = Array.from({ length: n }, () => Array(n).fill(0));

    // Estimasi kecepatan rata-rata kota ~35 km/jam untuk simulasi waktu Haversine
    const AVG_SPEED_KMH = 35;

    for (let i = 0; i < n; i++) {
      for (let j = 0; j < n; j++) {
        if (i === j) continue;
        const km = haversineDistanceKm(points[i], points[j]);
        distancesKm[i][j] = km;
        durationsSec[i][j] = (km / AVG_SPEED_KMH) * 3600;
      }
    }

    return { distancesKm, durationsSec };
  }

  /**
   * Menyusun objek hasil rute (urutan, tiap ruas, dan total) dari daftar indeks kunjungan.
   * Indeks 0 selalu merupakan titik awal, dan indeks 1..k adalah titik tujuan.
   *
   * @param {Array<Object>} allPoints - Array [start, ...destinations]
   * @param {number[]} visitIndices - Contoh: [0, 2, 1, 3]
   * @param {number[][]} distancesKm - Matriks jarak (km)
   * @param {number[][]} durationsSec - Matriks durasi (detik)
   * @param {Array<Object>} [decisionLog] - Catatan langkah keputusan (opsional)
   */
  function buildRouteResult(allPoints, visitIndices, distancesKm, durationsSec, decisionLog = []) {
    const segments = [];
    let totalDistanceKm = 0;
    let totalDurationSec = 0;

    for (let step = 0; step < visitIndices.length - 1; step++) {
      const fromIdx = visitIndices[step];
      const toIdx = visitIndices[step + 1];
      const km = distancesKm[fromIdx][toIdx] ?? 0;
      const sec = durationsSec[fromIdx][toIdx] ?? 0;

      totalDistanceKm += km;
      totalDurationSec += sec;

      segments.push({
        segmentNumber: step + 1,
        fromIndex: fromIdx,
        toIndex: toIdx,
        from: allPoints[fromIdx],
        to: allPoints[toIdx],
        distanceKm: km,
        durationSec: sec,
      });
    }

    const orderedPoints = visitIndices.map((idx, orderPos) => ({
      ...allPoints[idx],
      matrixIndex: idx,
      visitOrder: orderPos, // 0 = titik awal, 1 = tujuan ke-1, dst.
    }));

    return {
      visitIndices,
      orderedPoints,
      segments,
      totalDistanceKm,
      totalDurationSec,
      decisionLog,
    };
  }

  /**
   * MODE 1: SESUAI URUTAN (Sequential)
   * Mengunjungi titik tujuan persis sesuai urutan yang dimasukkan pengguna.
   *
   * @param {Array<Object>} allPoints - [startPoint, ...destinations]
   * @param {number[][]} distancesKm
   * @param {number[][]} durationsSec
   */
  function solveSequential(allPoints, distancesKm, durationsSec) {
    const visitIndices = allPoints.map((_, idx) => idx);
    const decisionLog = allPoints.slice(1).map((dest, idx) => ({
      step: idx + 1,
      fromName: allPoints[idx].name,
      chosenName: dest.name,
      distanceKm: distancesKm[idx][idx + 1],
      reason: `Mengikuti urutan input pengguna (#${idx + 1}).`,
    }));

    return buildRouteResult(allPoints, visitIndices, distancesKm, durationsSec, decisionLog);
  }

  /**
   * MODE 2: OTOMATIS (Greedy Algorithm / Nearest Neighbor)
   * Mengabaikan urutan input pengguna. Dari posisi saat ini, selalu memilih
   * titik tujuan yang belum dikunjungi dengan jarak terdekat, lalu mengulanginya
   * hingga seluruh titik tujuan selesai dikunjungi.
   *
   * Kompleksitas Waktu: O(n^2) dengan n = jumlah titik.
   *
   * @param {Array<Object>} allPoints - [startPoint, ...destinations]
   * @param {number[][]} distancesKm
   * @param {number[][]} durationsSec
   */
  function solveGreedy(allPoints, distancesKm, durationsSec) {
    const n = allPoints.length;
    const visited = new Set([0]); // Mulai dari indeks 0 (Titik Awal)
    const visitIndices = [0];
    const decisionLog = [];

    let currentIdx = 0;

    while (visitIndices.length < n) {
      let nearestIdx = -1;
      let nearestDist = Infinity;
      const candidates = [];

      // Cek semua titik tujuan (indeks 1 .. n-1) yang belum dikunjungi
      for (let candidateIdx = 1; candidateIdx < n; candidateIdx++) {
        if (visited.has(candidateIdx)) continue;

        const dist = distancesKm[currentIdx][candidateIdx];
        candidates.push({
          name: allPoints[candidateIdx].name,
          distanceKm: dist,
        });

        if (dist < nearestDist) {
          nearestDist = dist;
          nearestIdx = candidateIdx;
        }
      }

      if (nearestIdx === -1) break;

      visited.add(nearestIdx);
      visitIndices.push(nearestIdx);

      // Catat proses berpikir Greedy agar mudah dijelaskan ke guru
      candidates.sort((a, b) => a.distanceKm - b.distanceKm);
      const comparisonText = candidates
        .map((c) => `${c.name} (${formatDistance(c.distanceKm)})`)
        .join(', ');

      decisionLog.push({
        step: visitIndices.length - 1,
        fromName: allPoints[currentIdx].name,
        chosenName: allPoints[nearestIdx].name,
        distanceKm: nearestDist,
        reason: `Terdekat dari "${allPoints[currentIdx].name}". Kandidat: ${comparisonText}.`,
      });

      currentIdx = nearestIdx;
    }

    return buildRouteResult(allPoints, visitIndices, distancesKm, durationsSec, decisionLog);
  }

  /**
   * Memformat angka jarak menjadi teks ramah pengguna (m atau km).
   * @param {number} km
   * @returns {string}
   */
  function formatDistance(km) {
    if (!Number.isFinite(km)) return '-';
    if (km < 1) {
      return `${Math.round(km * 1000)} m`;
    }
    return `${km.toFixed(2)} km`;
  }

  /**
   * Memformat durasi detik menjadi menit / jam.
   * @param {number} seconds
   * @returns {string}
   */
  function formatDuration(seconds) {
    if (!Number.isFinite(seconds) || seconds <= 0) return '-';
    const mins = Math.round(seconds / 60);
    if (mins < 60) return `${mins} mnt`;
    const hours = Math.floor(mins / 60);
    const remMins = mins % 60;
    return remMins > 0 ? `${hours} jam ${remMins} mnt` : `${hours} jam`;
  }

  // Ekspor ke namespace global agar berjalan baik via file:// maupun http://
  global.NavAlgorithms = {
    haversineDistanceKm,
    buildHaversineMatrix,
    solveSequential,
    solveGreedy,
    formatDistance,
    formatDuration,
  };
})(window);
