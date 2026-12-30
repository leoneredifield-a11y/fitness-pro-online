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
    if (Number.isNaN(date.getTime()) || date.getDate() !== day ||
        date.getMonth() !== month - 1 || date.getFullYear() !== year) return null;
    return date;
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
      // Rejeita datas inexistentes (ex.: 30/02) que o Date "rola" para o mês seguinte.
      if (parsed && !Number.isNaN(parsed.getTime()) &&
          (!/^\d{4}-\d{2}-\d{2}$/.test(String(value)) || dayKey(parsed) === String(value))) {
        days.add(dayKey(parsed));
      }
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

  // Dias decorridos desde a data mais recente da lista (dd/mm/aaaa ou ISO).
  // Retorna null se não houver data válida; datas futuras contam como 0.
  function daysSinceLast(dates, today) {
    let latest = null;
    for (const value of dates || []) {
      const parsed = /^\d{4}-\d{2}-\d{2}$/.test(String(value))
        ? new Date(value + 'T00:00:00') : parseBrDate(value);
      if (parsed && !Number.isNaN(parsed.getTime()) &&
          (!/^\d{4}-\d{2}-\d{2}$/.test(String(value)) || dayKey(parsed) === String(value))) {
        if (!latest || parsed > latest) latest = parsed;
      }
    }
    if (!latest) return null;
    const cursor = today ? new Date(today) : new Date();
    cursor.setHours(0, 0, 0, 0);
    return Math.max(0, Math.round((cursor - latest) / 86400000));
  }

  function paceSecondsPerKm(distanceKm, totalSeconds) {
    const km = Number(distanceKm), seconds = Number(totalSeconds);
    if (!Number.isFinite(km) || !Number.isFinite(seconds) || km <= 0 || seconds <= 0) return null;
    return seconds / km;
  }

  function formatPace(distanceKm, totalSeconds) {
    const pace = paceSecondsPerKm(distanceKm, totalSeconds);
    if (pace === null) return '—';
    const rounded = Math.round(pace);
    const minutes = Math.floor(rounded / 60);
    const seconds = rounded % 60;
    return minutes + ':' + String(seconds).padStart(2, '0') + ' min/km';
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


  // --- Painel do Atleta (estimativas a partir dos registros, sem relógio) ---

  function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
  }

  // Recuperação estimada de um grupo muscular pelos dias desde o último treino.
  // Retorna null quando o grupo nunca foi registrado.
  function calcMuscleRecovery(daysSince) {
    if (daysSince === null || daysSince === undefined || !Number.isFinite(Number(daysSince))) return null;
    const days = Math.max(0, Number(daysSince));
    const recovery = days <= 0 ? 35 : days === 1 ? 55 : days === 2 ? 75 : days === 3 ? 90 : 100;
    return {
      recovery,
      fatigue: 100 - recovery,
      status: recovery >= 90 ? 'Recuperado' : recovery >= 55 ? 'Recuperando' : 'Fadigado',
    };
  }

  // Nota do sono (0-100): duração (ideal ~8h) pesa 70%, qualidade (1-5) pesa 30%.
  function calcSleepScore(hours, quality) {
    const h = Number(hours), q = Number(quality);
    if (!Number.isFinite(h) || h <= 0 || h > 24) return null;
    const durationScore = h >= 8 ? 100 : clamp((h / 8) * 100, 0, 100);
    const qualityScore = Number.isFinite(q) && q >= 1 && q <= 5 ? (q / 5) * 100 : 60;
    return Math.round(durationScore * 0.7 + qualityScore * 0.3);
  }

  // Prontidão para treinar (0-100): sono 45%, recuperação média dos grupos 40%,
  // equilíbrio da carga da semana 15%. Sem sono registrado, redistribui os pesos
  // e marca partial=true para a tela deixar claro que é estimativa incompleta.
  function calcReadiness(input) {
    const { sleepScore, avgRecovery, workoutsLast7, weeklyGoal } = input || {};
    const recovery = Number.isFinite(Number(avgRecovery)) && avgRecovery !== null && avgRecovery !== undefined
      ? clamp(Number(avgRecovery), 0, 100) : null;
    const goal = Number(weeklyGoal) > 0 ? Number(weeklyGoal) : 5;
    const done = Math.max(0, Number(workoutsLast7) || 0);
    // Carga: até a meta é saudável; acima da meta começa a pesar.
    const loadScore = done <= goal ? 100 : clamp(100 - (done - goal) * 20, 20, 100);
    const hasSleep = Number.isFinite(Number(sleepScore)) && sleepScore !== null && sleepScore !== undefined;
    let score;
    if (hasSleep && recovery !== null) {
      score = Number(sleepScore) * 0.45 + recovery * 0.4 + loadScore * 0.15;
    } else if (hasSleep) {
      score = Number(sleepScore) * 0.7 + loadScore * 0.3;
    } else if (recovery !== null) {
      score = recovery * 0.75 + loadScore * 0.25;
    } else {
      score = loadScore;
    }
    score = Math.round(clamp(score, 0, 100));
    return {
      score,
      label: score >= 80 ? 'Pronto pra treinar forte' : score >= 60 ? 'Pronto pra treinar'
        : score >= 40 ? 'Treino leve recomendado' : 'Descanso recomendado',
      partial: !hasSleep || recovery === null,
      parts: {
        sleep: hasSleep ? Math.round(Number(sleepScore)) : null,
        recovery: recovery === null ? null : Math.round(recovery),
        load: Math.round(loadScore),
      },
    };
  }

  // Cumprimento do planejado na semana (treinos feitos x meta semanal).
  function calcWeeklyCompliance(done, goal) {
    const planned = Number(goal) > 0 ? Number(goal) : 5;
    const completed = Math.max(0, Number(done) || 0);
    return {
      done: completed,
      goal: planned,
      percent: Math.min(100, Math.round((completed / planned) * 100)),
      remaining: Math.max(0, planned - completed),
    };
  }

  function validateSleepEntry(input) {
    const date = String(input?.date || '');
    const hours = Number(input?.hours);
    const quality = Number(input?.quality);
    const parsed = /^\d{4}-\d{2}-\d{2}$/.test(date) ? new Date(date + 'T00:00:00') : null;
    if (!parsed || Number.isNaN(parsed.getTime()) || dayKey(parsed) !== date ||
        !Number.isFinite(hours) || hours < 0.5 || hours > 16 ||
        !Number.isInteger(quality) || quality < 1 || quality > 5) {
      return { ok: false, error: 'Informe data válida, horas de sono entre 0,5 e 16 e qualidade de 1 a 5.' };
    }
    return { ok: true, value: { date, hours: Math.round(hours * 2) / 2, quality } };
  }

  // Série dos últimos N dias (incluindo hoje) para o gráfico de sono.
  // Dias sem registro voltam com hours=null.
  function sleepSeries(entries, days, today) {
    const total = Math.max(1, Math.min(90, Number(days) || 7));
    const byDate = new Map();
    for (const entry of entries || []) {
      if (entry && typeof entry.date === 'string' && Number(entry.hours) > 0) {
        byDate.set(entry.date, entry);
      }
    }
    const cursor = today ? new Date(today) : new Date();
    cursor.setHours(0, 0, 0, 0);
    const series = [];
    for (let i = total - 1; i >= 0; i--) {
      const day = new Date(cursor);
      day.setDate(day.getDate() - i);
      const key = dayKey(day);
      const entry = byDate.get(key);
      series.push({
        date: key,
        hours: entry ? Number(entry.hours) : null,
        quality: entry ? Number(entry.quality) || null : null,
      });
    }
    return series;
  }

  global.FitnessCore = { parseBrDate, dayKey, calcStreak, daysSinceLast, paceSecondsPerKm, formatPace, validateRegistration, calcMuscleRecovery, calcSleepScore, calcReadiness, calcWeeklyCompliance, validateSleepEntry, sleepSeries };
})(typeof globalThis !== 'undefined' ? globalThis : this);
