// Funções puras do Fitness Pro, compartilhadas entre navegador, servidor e testes.
(function (global) {
  'use strict';

  function parseBrDate(value) {
    const parts = String(value || '').split('/');
    if (parts.length !== 3) return null;
    const day = Number(parts[0]), month = Number(parts[1]), year = Number(parts[2]);
    if (!day || !month || !year) return null;
    const date = new Date(year, month - 1, day);
    date.setHours(0, 0, 0, 0);
    return Number.isNaN(date.getTime()) ? null : date;
  }

  function dayKey(date) {
    return date.getFullYear() + '-' + String(date.getMonth() + 1).padStart(2, '0') +
      '-' + String(date.getDate()).padStart(2, '0');
  }

  // Sequência de dias consecutivos terminando hoje ou ontem.
  // dates: lista de datas pt-BR (dd/mm/aaaa) ou ISO (aaaa-mm-dd).
  function calcStreak(dates, today) {
    const days = new Set();
    for (const value of dates || []) {
      const parsed = /^\d{4}-\d{2}-\d{2}$/.test(String(value))
        ? new Date(value + 'T00:00:00') : parseBrDate(value);
      if (parsed && !Number.isNaN(parsed.getTime())) days.add(dayKey(parsed));
    }
    const cursor = today ? new Date(today) : new Date();
    cursor.setHours(0, 0, 0, 0);
    if (!days.has(dayKey(cursor))) cursor.setDate(cursor.getDate() - 1);
    let streak = 0;
    while (days.has(dayKey(cursor))) {
      streak += 1;
      cursor.setDate(cursor.getDate() - 1);
    }
    return streak;
  }

  function paceSecondsPerKm(distanceKm, totalSeconds) {
    const km = Number(distanceKm), seconds = Number(totalSeconds);
    if (!Number.isFinite(km) || !Number.isFinite(seconds) || km <= 0 || seconds <= 0) return null;
    return seconds / km;
  }

  function formatPace(distanceKm, totalSeconds) {
    const pace = paceSecondsPerKm(distanceKm, totalSeconds);
    if (pace === null) return '—';
    const minutes = Math.floor(pace / 60);
    const seconds = Math.round(pace % 60);
    return minutes + ':' + String(seconds === 60 ? 0 : seconds).padStart(2, '0') + ' min/km';
  }

  function validateRegistration(input) {
    const { name, trainingAccess } = input || {};
    const email = typeof input?.email === 'string' ? input.email.trim() : input?.email;
    if (typeof email !== 'string' || email.length > 254 ||
        !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
        typeof name !== 'string' || !name.trim() || name.length > 120 ||
        !['male', 'female'].includes(trainingAccess)) {
      return { ok: false, error: 'Informe nome, e-mail válido e área de treino.' };
    }
    return {
      ok: true,
      value: { name: name.trim(), email: email.toLowerCase(), trainingAccess },
    };
  }

  global.FitnessCore = { parseBrDate, dayKey, calcStreak, paceSecondsPerKm, formatPace, validateRegistration };
})(typeof globalThis !== 'undefined' ? globalThis : this);
