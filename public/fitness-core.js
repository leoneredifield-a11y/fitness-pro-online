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


  // --- Me motive: frases curtas originais estilo forças especiais ---
  const MOTIVATION_CATEGORIES = [
    { id: 'disciplina', label: 'Disciplina' },
    { id: 'missao', label: 'Missão' },
    { id: 'sem-desculpa', label: 'Sem desculpa' },
    { id: 'treino-pesado', label: 'Treino pesado' },
    { id: 'taf', label: 'TAF' },
    { id: 'recuperacao', label: 'Recuperação' },
  ];
  const MOTIVATION_QUOTES = [
    { id: 'disciplina-1', category: 'disciplina', text: 'Disciplina é fazer o que tem que ser feito, mesmo sem vontade.' },
    { id: 'disciplina-2', category: 'disciplina', text: 'Quem manda no dia é o relógio, não o humor.' },
    { id: 'disciplina-3', category: 'disciplina', text: 'Acordou, levantou, cumpriu. Sem negociação.' },
    { id: 'disciplina-4', category: 'disciplina', text: 'Rotina forte não nasce de motivação, nasce de ordem.' },
    { id: 'disciplina-5', category: 'disciplina', text: 'O corpo obedece quem treina a mente todo dia.' },
    { id: 'disciplina-6', category: 'disciplina', text: 'Pontualidade também é treino.' },
    { id: 'disciplina-7', category: 'disciplina', text: 'Farda ou não, postura se carrega no comportamento.' },
    { id: 'disciplina-8', category: 'disciplina', text: 'Disciplina hoje, liberdade amanhã.' },
    { id: 'disciplina-9', category: 'disciplina', text: 'Sem disciplina, talento vira desperdício.' },
    { id: 'disciplina-10', category: 'disciplina', text: 'A ordem do dia é simples: não falhar consigo.' },
    { id: 'disciplina-11', category: 'disciplina', text: 'Quem se governa, não precisa de cobrança.' },
    { id: 'disciplina-12', category: 'disciplina', text: 'Constância é a forma silenciosa da coragem.' },
    { id: 'disciplina-13', category: 'disciplina', text: 'O padrão não cai porque o dia foi difícil.' },
    { id: 'disciplina-14', category: 'disciplina', text: 'Arruma a cama, arruma a mente, cumpre a missão.' },
    { id: 'disciplina-15', category: 'disciplina', text: 'Disciplina é liberdade disfarçada de esforço.' },
    { id: 'disciplina-16', category: 'disciplina', text: 'Não espera vontade. Executa e a vontade acompanha.' },
    { id: 'disciplina-17', category: 'disciplina', text: 'Horário é compromisso, não sugestão.' },
    { id: 'disciplina-18', category: 'disciplina', text: 'Quem repete o certo vira referência.' },
    { id: 'disciplina-19', category: 'disciplina', text: 'Mente firme, passo firme, resultado firme.' },
    { id: 'disciplina-20', category: 'disciplina', text: 'O mínimo bem feito todo dia vence o máximo de vez em quando.' },
    { id: 'missao-1', category: 'missao', text: 'Missão dada é missão cumprida.' },
    { id: 'missao-2', category: 'missao', text: 'Objetivo na mira, passo de cada vez.' },
    { id: 'missao-3', category: 'missao', text: 'Não volta pra base sem concluir o que começou.' },
    { id: 'missao-4', category: 'missao', text: 'Cada treino é uma operação: planeja, executa, registra.' },
    { id: 'missao-5', category: 'missao', text: 'Quem tem missão não perde tempo com distração.' },
    { id: 'missao-6', category: 'missao', text: 'Avança. Recuar só pra pegar impulso.' },
    { id: 'missao-7', category: 'missao', text: 'O alvo não se move. Quem se move é você.' },
    { id: 'missao-8', category: 'missao', text: 'Cumpre a etapa de hoje. Amanhã tem outra.' },
    { id: 'missao-9', category: 'missao', text: 'Sem missão clara, esforço vira cansaço à toa.' },
    { id: 'missao-10', category: 'missao', text: 'Primeiro o dever, depois o conforto.' },
    { id: 'missao-11', category: 'missao', text: 'Operação boa termina com relatório: registra seu treino.' },
    { id: 'missao-12', category: 'missao', text: 'Foco no objetivo, olho no caminho.' },
    { id: 'missao-13', category: 'missao', text: 'Não abandona o posto no meio da série.' },
    { id: 'missao-14', category: 'missao', text: 'Missão não espera clima perfeito.' },
    { id: 'missao-15', category: 'missao', text: 'Quem sabe onde vai, não se perde no caminho.' },
    { id: 'missao-16', category: 'missao', text: 'Executa em silêncio, deixa o resultado falar.' },
    { id: 'missao-17', category: 'missao', text: 'Cada repetição é um metro conquistado.' },
    { id: 'missao-18', category: 'missao', text: 'A vitória é de quem permanece em posição.' },
    { id: 'missao-19', category: 'missao', text: 'Plano, ação, revisão. Repete até vencer.' },
    { id: 'missao-20', category: 'missao', text: 'Hoje a missão é uma só: não desistir.' },
    { id: 'sem-desculpa-1', category: 'sem-desculpa', text: 'Desculpa não queima caloria.' },
    { id: 'sem-desculpa-2', category: 'sem-desculpa', text: 'Cansaço passa. Arrependimento fica.' },
    { id: 'sem-desculpa-3', category: 'sem-desculpa', text: 'Sem desculpa: ajusta e continua.' },
    { id: 'sem-desculpa-4', category: 'sem-desculpa', text: 'Quem quer, arruma tempo. Quem não quer, arruma motivo.' },
    { id: 'sem-desculpa-5', category: 'sem-desculpa', text: 'O sofá não constrói ninguém.' },
    { id: 'sem-desculpa-6', category: 'sem-desculpa', text: 'Preguiça é ordem do inimigo. Não obedece.' },
    { id: 'sem-desculpa-7', category: 'sem-desculpa', text: 'Não é falta de tempo, é falta de prioridade.' },
    { id: 'sem-desculpa-8', category: 'sem-desculpa', text: 'Chuva, frio ou calor: o treino continua.' },
    { id: 'sem-desculpa-9', category: 'sem-desculpa', text: 'Desculpa boa não existe. Existe treino feito.' },
    { id: 'sem-desculpa-10', category: 'sem-desculpa', text: 'Seu corpo não entende justificativa, entende estímulo.' },
    { id: 'sem-desculpa-11', category: 'sem-desculpa', text: 'Para de negociar com a fraqueza.' },
    { id: 'sem-desculpa-12', category: 'sem-desculpa', text: 'O dia difícil também conta, e conta dobrado.' },
    { id: 'sem-desculpa-13', category: 'sem-desculpa', text: 'Sem vontade? Vai sem vontade mesmo.' },
    { id: 'sem-desculpa-14', category: 'sem-desculpa', text: 'Ninguém vai treinar por você.' },
    { id: 'sem-desculpa-15', category: 'sem-desculpa', text: 'Amanhã é a desculpa favorita de quem nunca começa.' },
    { id: 'sem-desculpa-16', category: 'sem-desculpa', text: 'Dor de treino passa. Vergonha de desistir, não.' },
    { id: 'sem-desculpa-17', category: 'sem-desculpa', text: 'Não espera segunda-feira. Começa na próxima hora.' },
    { id: 'sem-desculpa-18', category: 'sem-desculpa', text: 'Motivo pra parar sempre tem. Motivo pra continuar também.' },
    { id: 'sem-desculpa-19', category: 'sem-desculpa', text: 'Culpa não treina. Atitude treina.' },
    { id: 'sem-desculpa-20', category: 'sem-desculpa', text: 'Fecha a boca da desculpa e abre a porta da academia.' },
    { id: 'treino-pesado-1', category: 'treino-pesado', text: 'Última repetição é onde o caráter aparece.' },
    { id: 'treino-pesado-2', category: 'treino-pesado', text: 'Peso não perdoa, mas recompensa quem insiste.' },
    { id: 'treino-pesado-3', category: 'treino-pesado', text: 'Série pesada, mente leve de desculpa.' },
    { id: 'treino-pesado-4', category: 'treino-pesado', text: 'Se queimou, está funcionando. Mantém a técnica.' },
    { id: 'treino-pesado-5', category: 'treino-pesado', text: 'Força se constrói no desconforto controlado.' },
    { id: 'treino-pesado-6', category: 'treino-pesado', text: 'Não conta as repetições que faltam. Conta as que venceu.' },
    { id: 'treino-pesado-7', category: 'treino-pesado', text: 'Respira, firma a base e empurra.' },
    { id: 'treino-pesado-8', category: 'treino-pesado', text: 'O ferro é honesto: devolve o que você entrega.' },
    { id: 'treino-pesado-9', category: 'treino-pesado', text: 'Treino leve demais não muda ninguém.' },
    { id: 'treino-pesado-10', category: 'treino-pesado', text: 'Suor de hoje é armadura de amanhã.' },
    { id: 'treino-pesado-11', category: 'treino-pesado', text: 'Quem foge da série difícil foge do resultado.' },
    { id: 'treino-pesado-12', category: 'treino-pesado', text: 'Postura firme, pegada firme, mente firme.' },
    { id: 'treino-pesado-13', category: 'treino-pesado', text: 'A barra não sabe seu nome. Mostra quem você é.' },
    { id: 'treino-pesado-14', category: 'treino-pesado', text: 'Carga sobe quando a desculpa desce.' },
    { id: 'treino-pesado-15', category: 'treino-pesado', text: 'Falha muscular não é fracasso, é fronteira.' },
    { id: 'treino-pesado-16', category: 'treino-pesado', text: 'Treina como quem precisa estar pronto.' },
    { id: 'treino-pesado-17', category: 'treino-pesado', text: 'Cada série é um teste de permanência.' },
    { id: 'treino-pesado-18', category: 'treino-pesado', text: 'Não solta antes da hora. Segura e conclui.' },
    { id: 'treino-pesado-19', category: 'treino-pesado', text: 'O corpo aguenta mais do que a mente imagina.' },
    { id: 'treino-pesado-20', category: 'treino-pesado', text: 'Pesado hoje, leve na missão de amanhã.' },
    { id: 'taf-1', category: 'taf', text: 'TAF não se improvisa, se constrói todo dia.' },
    { id: 'taf-2', category: 'taf', text: 'Corrida boa nasce de constância, não de véspera.' },
    { id: 'taf-3', category: 'taf', text: 'Controla o ritmo, guarda fôlego pro final.' },
    { id: 'taf-4', category: 'taf', text: 'Flexão bem feita vale mais que número inflado.' },
    { id: 'taf-5', category: 'taf', text: 'Barra fixa premia quem não falta ao treino.' },
    { id: 'taf-6', category: 'taf', text: 'Abdominal forte protege a coluna na missão.' },
    { id: 'taf-7', category: 'taf', text: 'Quem treina o ano todo não teme a data da prova.' },
    { id: 'taf-8', category: 'taf', text: 'Cronômetro não mente. Treina pra ele sorrir.' },
    { id: 'taf-9', category: 'taf', text: 'Respiração ritmada, passada firme, cabeça fria.' },
    { id: 'taf-10', category: 'taf', text: 'Índice se conquista repetição por repetição.' },
    { id: 'taf-11', category: 'taf', text: 'Não treina só pra passar. Treina pra sobrar.' },
    { id: 'taf-12', category: 'taf', text: 'A prova dura minutos. A preparação, meses.' },
    { id: 'taf-13', category: 'taf', text: 'Velocidade sem resistência é só começo bonito.' },
    { id: 'taf-14', category: 'taf', text: 'Marca seu tempo, bate seu tempo.' },
    { id: 'taf-15', category: 'taf', text: 'Pista molhada ou seca, o padrão é o mesmo.' },
    { id: 'taf-16', category: 'taf', text: 'Quem domina o corpo domina a prova.' },
    { id: 'taf-17', category: 'taf', text: 'Força, fôlego e técnica: o tripé do aprovado.' },
    { id: 'taf-18', category: 'taf', text: 'Não deixa pra última semana o que pede constância.' },
    { id: 'taf-19', category: 'taf', text: 'Cada treino de corrida é um depósito no índice.' },
    { id: 'taf-20', category: 'taf', text: 'Aprovado é quem aparece todo dia antes da prova.' },
    { id: 'recuperacao-1', category: 'recuperacao', text: 'Descanso também é parte da missão.' },
    { id: 'recuperacao-2', category: 'recuperacao', text: 'Quem não recupera, não evolui. Dorme direito.' },
    { id: 'recuperacao-3', category: 'recuperacao', text: 'Recuperar não é parar, é preparar o próximo avanço.' },
    { id: 'recuperacao-4', category: 'recuperacao', text: 'Água, comida e sono: a logística do guerreiro.' },
    { id: 'recuperacao-5', category: 'recuperacao', text: 'Músculo cresce no descanso, não só no treino.' },
    { id: 'recuperacao-6', category: 'recuperacao', text: 'Respeita o corpo pra ele responder na hora certa.' },
    { id: 'recuperacao-7', category: 'recuperacao', text: 'Dia leve também constrói resultado.' },
    { id: 'recuperacao-8', category: 'recuperacao', text: 'Sono ruim cobra juros no treino seguinte.' },
    { id: 'recuperacao-9', category: 'recuperacao', text: 'Alongar é manutenção da máquina.' },
    { id: 'recuperacao-10', category: 'recuperacao', text: 'Proteína no prato, foco na recuperação.' },
    { id: 'recuperacao-11', category: 'recuperacao', text: 'Dor aguda é sinal, não troféu. Cuida e volta.' },
    { id: 'recuperacao-12', category: 'recuperacao', text: 'Quem se cuida dura mais na operação.' },
    { id: 'recuperacao-13', category: 'recuperacao', text: 'Recuperação feita, prontidão restaurada.' },
    { id: 'recuperacao-14', category: 'recuperacao', text: 'Não confunde descanso com desistência.' },
    { id: 'recuperacao-15', category: 'recuperacao', text: 'O corpo é seu equipamento principal. Faz manutenção.' },
    { id: 'recuperacao-16', category: 'recuperacao', text: 'Hidrata antes da sede virar problema.' },
    { id: 'recuperacao-17', category: 'recuperacao', text: 'Treino forte pede noite bem dormida.' },
    { id: 'recuperacao-18', category: 'recuperacao', text: 'Pausa planejada não quebra constância.' },
    { id: 'recuperacao-19', category: 'recuperacao', text: 'Volta amanhã mais forte do que saiu hoje.' },
    { id: 'recuperacao-20', category: 'recuperacao', text: 'Cuidar de si também é disciplina.' },
  ];

  function quotesByCategory(category) {
    if (!category || category === 'todas') return MOTIVATION_QUOTES.slice();
    return MOTIVATION_QUOTES.filter(q => q.category === category);
  }

  // Sorteia uma frase da categoria, evitando repetir a atual quando possível.
  function pickMotivationQuote(options) {
    const { category, excludeId, random } = options || {};
    const pool = quotesByCategory(category);
    if (!pool.length) return null;
    const candidates = pool.length > 1 ? pool.filter(q => q.id !== excludeId) : pool;
    const roll = typeof random === 'function' ? random() : Math.random();
    const index = Math.min(candidates.length - 1, Math.max(0, Math.floor(roll * candidates.length)));
    return candidates[index];
  }

  // Frase do dia: mesma frase o dia inteiro, muda à meia-noite local.
  function quoteOfTheDay(date) {
    const day = date ? new Date(date) : new Date();
    const start = new Date(day.getFullYear(), 0, 0);
    const dayOfYear = Math.floor((new Date(day.getFullYear(), day.getMonth(), day.getDate()) - start) / 86400000);
    const seed = day.getFullYear() * 372 + dayOfYear;
    return MOTIVATION_QUOTES[seed % MOTIVATION_QUOTES.length];
  }


  // --- Atributos do atleta (conceito Caveira, só dos registros reais) ---
  function parseAnyDateValue(value) {
    const text = String(value || '');
    const parsed = /^\d{4}-\d{2}-\d{2}$/.test(text)
      ? new Date(text + 'T00:00:00') : parseBrDate(text);
    if (!parsed || Number.isNaN(parsed.getTime())) return null;
    if (/^\d{4}-\d{2}-\d{2}$/.test(text) && dayKey(parsed) !== text) return null;
    parsed.setHours(0, 0, 0, 0);
    return parsed;
  }

  function attributeLevel(score) {
    if (score === null) return 'Sem registro';
    return score >= 85 ? 'Elite' : score >= 65 ? 'Forte' : score >= 40 ? 'Em evolução' : 'Começando';
  }

  // Força: cargas registradas (variedade, frequência e volume dos últimos
  // 28 dias). Resistência: melhores marcas do TAF contra as metas do próprio
  // usuário. Constância: dias treinados em 28 dias contra a meta semanal +
  // sequência atual. Sem registro da fonte, o atributo volta null — a tela
  // mostra "sem registro" em vez de inventar número.
  function calcAthleteAttributes(input, today) {
    const { workoutDates, loads, tafEntries, tafGoals, weeklyGoal } = input || {};
    const cursor = today ? new Date(today) : new Date();
    cursor.setHours(0, 0, 0, 0);
    const ageDays = date => Math.round((cursor - date) / 86400000);

    const workoutDays = new Set();
    for (const value of workoutDates || []) {
      const parsed = parseAnyDateValue(value);
      if (parsed && ageDays(parsed) >= 0) workoutDays.add(dayKey(parsed));
    }
    let constancia = { score: null, level: 'Sem registro', detail: null };
    if (workoutDays.size) {
      const last28 = [...workoutDays].filter(key => ageDays(parseAnyDateValue(key)) < 28).length;
      const goal = Number(weeklyGoal) > 0 ? Number(weeklyGoal) : 5;
      const planned28 = goal * 4;
      const streak = calcStreak([...workoutDays], cursor);
      const score = Math.round(clamp(
        Math.min(1, last28 / planned28) * 70 + Math.min(1, streak / 14) * 30, 0, 100));
      constancia = {
        score, level: attributeLevel(score),
        detail: { workoutDaysLast28: last28, planned28, streak, totalWorkoutDays: workoutDays.size },
      };
    }

    const validLoads = (loads || []).filter(load => {
      const kg = Number(load?.kg), sets = Number(load?.sets), reps = Number(load?.reps);
      return String(load?.name || '').trim() && Number.isFinite(kg) && kg > 0 && kg <= 1000 &&
        Number.isInteger(sets) && sets >= 1 && sets <= 100 &&
        Number.isInteger(reps) && reps >= 1 && reps <= 500 && parseAnyDateValue(load.date);
    });
    let forca = { score: null, level: 'Sem registro', detail: null };
    if (validLoads.length) {
      const recent = validLoads.filter(load => {
        const age = ageDays(parseAnyDateValue(load.date));
        return age >= 0 && age < 28;
      });
      const exercises = new Set(validLoads.map(load => String(load.name).trim().toLowerCase()));
      const volume28 = recent.reduce((total, load) =>
        total + Number(load.kg) * Number(load.sets) * Number(load.reps), 0);
      const maxKg = Math.max(...validLoads.map(load => Number(load.kg)));
      const score = Math.round(clamp(
        Math.min(1, exercises.size / 8) * 40 +
        Math.min(1, recent.length / 12) * 30 +
        Math.min(1, volume28 / 20000) * 30, 0, 100));
      forca = {
        score, level: attributeLevel(score),
        detail: { exercises: exercises.size, recordsLast28: recent.length,
          volumeLast28: Math.round(volume28), maxKg, totalRecords: validLoads.length },
      };
    }

    const goals = tafGoals || {};
    const components = [];
    let bestPace = null, bestPushups = 0, bestSitups = 0, bestPullups = 0, tafCount = 0;
    for (const entry of tafEntries || []) {
      if (!entry || typeof entry !== 'object') continue;
      const runKm = Number(entry.runKm), runMin = Number(entry.runMin);
      const has = (runKm > 0 && runMin > 0) || Number(entry.pushups) > 0 ||
        Number(entry.situps) > 0 || Number(entry.pullups) > 0;
      if (!has) continue;
      tafCount += 1;
      if (runKm > 0 && runMin > 0) {
        const pace = runMin / runKm;
        if (bestPace === null || pace < bestPace) bestPace = pace;
      }
      bestPushups = Math.max(bestPushups, Number(entry.pushups) || 0);
      bestSitups = Math.max(bestSitups, Number(entry.situps) || 0);
      bestPullups = Math.max(bestPullups, Number(entry.pullups) || 0);
    }
    if (bestPace !== null && Number(goals.runKm) > 0 && Number(goals.runMin) > 0) {
      components.push(clamp((Number(goals.runMin) / Number(goals.runKm)) / bestPace, 0, 1));
    }
    if (bestPushups > 0 && Number(goals.pushups) > 0) components.push(clamp(bestPushups / Number(goals.pushups), 0, 1));
    if (bestSitups > 0 && Number(goals.situps) > 0) components.push(clamp(bestSitups / Number(goals.situps), 0, 1));
    if (bestPullups > 0 && Number(goals.pullups) > 0) components.push(clamp(bestPullups / Number(goals.pullups), 0, 1));
    let resistencia = { score: null, level: 'Sem registro', detail: null };
    if (components.length) {
      const score = Math.round(clamp(
        components.reduce((total, value) => total + value, 0) / components.length * 100, 0, 100));
      resistencia = {
        score, level: attributeLevel(score),
        detail: { tests: tafCount, bestPaceMinPerKm: bestPace === null ? null : Math.round(bestPace * 100) / 100,
          bestPushups, bestSitups, bestPullups },
      };
    }
    return { forca, resistencia, constancia };
  }

  // Alerta de aluno sumido (MASTER): contas confirmadas, fora da equipe,
  // sem treino registrado há pelo menos thresholdDays dias (ou nunca).
  // Só devolve nome/e-mail já visíveis ao MASTER + dias desde o último treino.
  function calcMissingStudents(students, thresholdDays, today) {
    const threshold = [3, 7, 14, 30].includes(Number(thresholdDays)) ? Number(thresholdDays) : 7;
    const missing = [];
    for (const student of students || []) {
      if (!student || student.protected || !student.confirmed) continue;
      const dates = Array.isArray(student.workoutDates) ? student.workoutDates : [];
      const days = daysSinceLast(dates, today);
      if (days === null || days >= threshold) {
        let lastWorkout = null, latest = null;
        for (const value of dates) {
          const parsed = parseAnyDateValue(value);
          if (parsed && (!latest || parsed > latest)) { latest = parsed; lastWorkout = value; }
        }
        missing.push({
          name: student.name || null, email: student.email || null,
          daysSinceLast: days, lastWorkout,
        });
      }
    }
    missing.sort((a, b) => {
      if (a.daysSinceLast === null && b.daysSinceLast === null) return 0;
      if (a.daysSinceLast === null) return -1;
      if (b.daysSinceLast === null) return 1;
      return b.daysSinceLast - a.daysSinceLast;
    });
    return missing;
  }


  // Lembretes (água e treino): lógica pura de horários, testável.
  const validTime = v => /^([01]\d|2[0-3]):[0-5]\d$/.test(String(v || '')) ? String(v) : null;
  const timeToMinutes = v => { const t = validTime(v); return t ? Number(t.slice(0,2))*60 + Number(t.slice(3)) : null; };
  function validTimezone(v) {
    if (typeof v !== 'string' || v.length > 60) return 'America/Sao_Paulo';
    try { new Intl.DateTimeFormat('en-US', { timeZone: v }); return v; }
    catch { return 'America/Sao_Paulo'; }
  }
  function sanitizeReminders(raw) {
    const r = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
    const days = Array.isArray(r.workoutDays)
      ? [...new Set(r.workoutDays.map(Number).filter(d => Number.isInteger(d) && d >= 0 && d <= 6))] : [1,2,3,4,5];
    return {
      waterStart: validTime(r.waterStart) || '08:00',
      waterEnd: validTime(r.waterEnd) || '20:00',
      workoutEnabled: r.workoutEnabled === true,
      workoutTime: validTime(r.workoutTime) || '18:00',
      workoutDays: days,
      lastWaterAt: Number.isFinite(Number(r.lastWaterAt)) && Number(r.lastWaterAt) > 0 ? Number(r.lastWaterAt) : null,
      lastWorkoutKey: /^\d{4}-\d{2}-\d{2}$/.test(String(r.lastWorkoutKey || '')) ? String(r.lastWorkoutKey) : null,
      timezone: validTimezone(r.timezone),
    };
  }
  function waterReminderDue(cfg, now) {
    if (!cfg || cfg.waterEnabled !== true) return false;
    const r = sanitizeReminders(cfg);
    const minutes = [30,60,90,120,180].includes(Number(cfg.waterMinutes)) ? Number(cfg.waterMinutes) : 120;
    const start = timeToMinutes(r.waterStart), end = timeToMinutes(r.waterEnd);
    const current = now.getHours()*60 + now.getMinutes();
    if (start === null || end === null || start >= end || current < start || current > end) return false;
    if (r.lastWaterAt === null) return true;
    return now.getTime() - r.lastWaterAt >= minutes * 60000;
  }
  function workoutReminderDue(cfg, now) {
    const r = sanitizeReminders(cfg);
    if (!r.workoutEnabled || !r.workoutDays.includes(now.getDay())) return false;
    const target = timeToMinutes(r.workoutTime);
    if (target === null || now.getHours()*60 + now.getMinutes() < target) return false;
    return r.lastWorkoutKey !== dayKey(now);
  }


  // Modo treino enxuto (3 segundos entre séries): um exercício, um número.
  function leanWorkout(plan, done, loads, setNumber) {
    const items = plan && Array.isArray(plan.items) ? plan.items : [];
    const doneSet = new Set((done || []).filter(i => Number.isInteger(i) && i >= 0 && i < items.length));
    const currentIndex = items.findIndex((_, i) => !doneSet.has(i));
    const nextIndex = currentIndex < 0 ? -1 : items.findIndex((_, i) => i > currentIndex && !doneSet.has(i));
    const prescription = currentIndex < 0 ? '' : String((plan.prescriptions || [])[currentIndex] || '5 séries · 12 / 12 / 12 / 6–9 / 6–9');
    const setsMatch = prescription.match(/(\d+)\s*s[ée]ries/i);
    const totalSets = setsMatch ? Math.max(1, Math.min(20, Number(setsMatch[1]))) : 5;
    const set = Math.max(1, Math.min(totalSets, Number(setNumber) || 1));
    const repsPart = prescription.includes('·') ? prescription.split('·').slice(1).join('·') : prescription;
    const segments = repsPart.split('/').map(x => x.trim()).filter(Boolean);
    const targetReps = segments.length ? segments[Math.min(set - 1, segments.length - 1)] : '12';
    let lastLoad = null;
    if (currentIndex >= 0) {
      const name = String(items[currentIndex]).trim().toLowerCase();
      for (const load of loads || []) {
        if (load && String(load.name || '').trim().toLowerCase() === name && Number(load.kg) >= 0) lastLoad = load;
      }
    }
    return {
      finished: currentIndex < 0, currentIndex, nextIndex,
      current: currentIndex < 0 ? null : items[currentIndex],
      next: nextIndex < 0 ? null : items[nextIndex],
      doneCount: doneSet.size, total: items.length,
      set, totalSets, targetReps, prescription,
      lastLoadKg: lastLoad ? Number(lastLoad.kg) : null,
      isLastSet: set >= totalSets,
    };
  }

  // Assistente com IA vinculada pelo usuário (chave dele, só no aparelho).
  function validateAiKey(key) {
    return /^sk-[A-Za-z0-9_-]{20,}$/.test(String(key || '').trim());
  }
  // Resumo mínimo para a IA: sem nome, e-mail ou fotos.
  function buildAiContext(data) {
    const d = data || {};
    const last = (arr, n) => (Array.isArray(arr) ? arr.slice(-n) : []);
    return {
      metaCalorias: Number(d.goal) || null,
      metaAguaMl: Number(d.waterGoal) || null,
      aguaHojeMl: Number(d.water) || 0,
      metaTreinosSemana: Number(d.weeklyWorkoutGoal) || null,
      rotinaAtual: typeof d.activeRoutine === 'string' ? d.activeRoutine : null,
      ultimosTreinos: last(d.workouts, 10).map(w => ({ data: w.date || null, titulo: w.title || w.routine || null })),
      ultimosPesos: last(d.weights, 5).map(w => ({ data: w.date || null, kg: Number(w.value) || null })),
      ultimasCargas: last(d.loads, 10).map(l => ({ exercicio: l.name || null, kg: Number(l.kg) || null })),
      ultimosSonos: last(d.sleepEntries, 5).map(x => ({ data: x.date || null, horas: Number(x.hours) || null, qualidade: Number(x.quality) || null })),
    };
  }
  function ruleAnswer(question, ctx) {
    const low = String(question || '').toLowerCase();
    const c = ctx || {};
    if (/água|agua|hidrat/.test(low)) return 'Hoje você registrou ' + (c.aguaHojeMl || 0) + ' ml de uma meta de ' + (c.metaAguaMl || 2500) + ' ml. Beba aos poucos ao longo do dia e registre no app.';
    if (/treino|exerc|academia|muscul|semana/.test(low)) return 'Sua meta é ' + (c.metaTreinosSemana || 5) + ' treinos por semana e você registrou ' + ((c.ultimosTreinos || []).length) + ' treino(s) recentes. Priorize técnica, registre cargas e progrida aos poucos. Sem chave de IA, respondo por regras; vincule sua chave para respostas personalizadas.';
    if (/dieta|comida|caloria|proteína|proteina|aliment/.test(low)) return 'Sua meta atual é ' + (c.metaCalorias || 2200) + ' kcal/dia. Para prescrição individual de dieta e macros, procure um nutricionista. Evite restrições agressivas.';
    if (/peso|evolu|resultado/.test(low)) return 'Acompanhe a tendência ao longo de semanas, pesando-se em condições semelhantes. Combine peso, medidas e desempenho; oscilações diárias são normais.';
    if (/sono|descanso|recupera/.test(low)) return 'Sono e recuperação fazem parte do treino. Registre seu sono no Painel do Atleta e ajuste a carga em dias de prontidão baixa.';
    return 'Posso ajudar com treino, alimentação, hidratação, sono e evolução usando seus registros. Sem chave de IA vinculada, respondo por regras; com sua chave, a resposta fica personalizada.';
  }
  function parseAiResponse(json) {
    const text = json && json.choices && json.choices[0] && json.choices[0].message && json.choices[0].message.content;
    return typeof text === 'string' && text.trim() ? text.trim() : null;
  }


  // Tela festiva da virada 2027: janela 31/12/2026 a 07/01/2027,
  // uma vez por dia (lastShownKey = dayKey do último dia exibido).
  // force = prévia manual (?fogos=2027), ignora janela e repetição.
  function shouldShowNewYear2027(date, lastShownKey, force) {
    if (force) return true;
    const key = dayKey(date);
    if (key < '2026-12-31' || key > '2027-01-07') return false;
    return lastShownKey !== key;
  }


  // Marca d'água da foto de treino concluído: textos e nome do arquivo.
  // Data/hora sempre pt-BR no fuso do aparelho de quem tirou a foto.
  function watermarkStamp(date, title, count) {
    const d = date instanceof Date && !Number.isNaN(date.getTime()) ? date : new Date();
    const data = d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric' });
    const hora = d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
    const treino = String(title || '').trim();
    const n = Number(count) || 0;
    const detalhe = [treino, n > 0 ? n + (n === 1 ? ' exercício' : ' exercícios') : ''].filter(Boolean).join(' · ');
    const pad = v => String(v).padStart(2, '0');
    const fileName = 'fitness-pro-treino-concluido-' + d.getFullYear() + pad(d.getMonth() + 1) + pad(d.getDate()) + '-' + pad(d.getHours()) + pad(d.getMinutes()) + '.jpg';
    return { brand: 'FITNESS PRO 💀', headline: 'TREINO CONCLUÍDO', detail: detalhe, dateLine: data + ' · ' + hora, fileName };
  }

  // Liberação MASTER de treino, TAF e dieta, guardada em app_metadata (só o
  // servidor altera; o aluno não edita). Valor explícito manda; ausência
  // preserva quem já usava antes da regra (contas novas convidadas pelo
  // app nascem com false explícito). MASTER sempre vê tudo.
  function resolveFeatureAccess(appMetadata, isMaster) {
    if (isMaster) return { workout: true, taf: true, diet: true };
    const meta = appMetadata && typeof appMetadata === 'object' ? appMetadata : {};
    return {
      workout: typeof meta.workout_access === 'boolean' ? meta.workout_access : true,
      taf: typeof meta.taf_access === 'boolean' ? meta.taf_access : true,
      diet: typeof meta.diet_access === 'boolean' ? meta.diet_access : true,
    };
  }
  function validateFeatureAccess(input) {
    const body = input || {};
    const out = {};
    if ('workoutAccess' in body) {
      if (typeof body.workoutAccess !== 'boolean') return null;
      out.workout_access = body.workoutAccess;
    }
    if ('tafAccess' in body) {
      if (typeof body.tafAccess !== 'boolean') return null;
      out.taf_access = body.tafAccess;
    }
    if ('dietAccess' in body) {
      if (typeof body.dietAccess !== 'boolean') return null;
      out.diet_access = body.dietAccess;
    }
    return Object.keys(out).length ? out : null;
  }

  global.FitnessCore = { resolveFeatureAccess, validateFeatureAccess, watermarkStamp, MOTIVATION_CATEGORIES, MOTIVATION_QUOTES, quotesByCategory, pickMotivationQuote, quoteOfTheDay, parseBrDate, dayKey, calcStreak, daysSinceLast, paceSecondsPerKm, formatPace, validateRegistration, calcMuscleRecovery, calcSleepScore, calcReadiness, calcWeeklyCompliance, validateSleepEntry, sleepSeries, calcAthleteAttributes, calcMissingStudents, sanitizeReminders, waterReminderDue, workoutReminderDue, leanWorkout, validateAiKey, buildAiContext, ruleAnswer, parseAiResponse, shouldShowNewYear2027 };
})(typeof globalThis !== 'undefined' ? globalThis : this);
