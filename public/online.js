(() => {
  'use strict';

  const $ = id => document.getElementById(id);
  const accessLabels = { male: 'Treino masculino', female: 'Treino feminino', both: 'Ambas as bibliotecas' };
  let client, config, revision = 0, pending, attempted, syncing = false, conflict = false, account;
  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('/sw.js').catch(() => {});
    });
  }

  // Instalação como app (PWA): botão próprio no Android/Chrome e
  // instrução guiada no iPhone, onde o Safari não oferece o prompt.
  (() => {
    const box = $('install-app');
    if (!box) return;
    const standalone = window.matchMedia('(display-mode: standalone)').matches ||
      window.navigator.standalone === true;
    let dismissed = false;
    try { dismissed = sessionStorage.getItem('fitnessPro_installDismissed') === '1'; } catch {}
    if (standalone || dismissed) return;
    let deferredPrompt = null;
    const hide = () => { box.hidden = true; };
    $('install-app-close').onclick = () => {
      hide();
      try { sessionStorage.setItem('fitnessPro_installDismissed', '1'); } catch {}
    };
    $('install-app-button').onclick = async () => {
      if (!deferredPrompt) { hide(); return; }
      const promptEvent = deferredPrompt;
      deferredPrompt = null;
      hide();
      promptEvent.prompt();
      await promptEvent.userChoice.catch(() => null);
    };
    window.addEventListener('beforeinstallprompt', event => {
      event.preventDefault();
      deferredPrompt = event;
      box.hidden = false;
    });
    window.addEventListener('appinstalled', hide);
    if (/iphone|ipad|ipod/i.test(window.navigator.userAgent)) {
      $('install-app-text').textContent =
        'No iPhone: toque em Compartilhar e depois em “Adicionar à Tela de Início”. O Fitness Pro abre em tela cheia, como aplicativo.';
      $('install-app-button').textContent = 'Entendi';
      box.hidden = false;
    }
  })();

  const message = text => { $('auth-message').textContent = text; };
  const syncMessage = text => { $('sync-message').textContent = text; };

  window.addEventListener('beforeunload', event => {
    if (!pending && !syncing) return;
    event.preventDefault();
    event.returnValue = '';
  });

  async function sync() {
    if (syncing || conflict || !pending) return;
    syncing = true;
    $('sync-retry').hidden = true;
    syncMessage('Salvando no Supabase…');
    try {
      while (pending) {
        const snapshot = attempted ?? pending;
        attempted = snapshot;
        const { data, error } = await client.rpc('save_fitness_state', {
          expected_user_id: account.id, expected_revision: revision, new_snapshot: snapshot,
        });
        if (error) {
          if (error.code) attempted = undefined;
          throw error;
        }
        if (data === null) {
          const current = await client.from('fitness_state')
            .select('revision, snapshot').eq('user_id', account.id).maybeSingle();
          if (current.error) throw current.error;
          // A resposta anterior pode ter se perdido após a gravação.
          if (!current.data || current.data.revision !== revision + 1 ||
              !sameJson(current.data.snapshot, snapshot)) {
            conflict = true;
            syncMessage('Outro dispositivo alterou os dados. Exporte um backup em Dados e recarregue a página.');
            $('sync-retry').hidden = false;
            return;
          }
          revision = current.data.revision;
        } else {
          revision = data;
        }
        attempted = undefined;
        if (pending === snapshot) pending = undefined;
      }
      try { if (draftKey()) localStorage.removeItem(draftKey()); } catch {}
      syncMessage('Dados salvos no Supabase.');
    } catch (error) {
      syncMessage(error.code === '23514'
        ? 'O perfil excedeu o limite de armazenamento. Remova fotos ou exporte um backup.'
        : 'Alterações pendentes. Verifique a conexão e tente salvar novamente.');
      $('sync-retry').hidden = false;
    } finally {
      syncing = false;
    }
  }

  function sameJson(left, right) {
    if (left === right) return true;
    if (!left || !right || typeof left !== 'object' || typeof right !== 'object' ||
        Array.isArray(left) !== Array.isArray(right)) return false;
    const keys = Object.keys(left);
    return keys.length === Object.keys(right).length &&
      keys.every(key => Object.hasOwn(right, key) && sameJson(left[key], right[key]));
  }

  const draftKey = () => account ? 'fitnessPro_draft_' + account.id : null;
  // Apaga rascunhos de qualquer conta neste aparelho (logout/troca de conta
  // em aparelho compartilhado não deixa snapshot da conta anterior).
  function clearDrafts() {
    try {
      for (const key of Object.keys(localStorage)) {
        if (key.startsWith('fitnessPro_draft_') || key === 'fitnessPro_ai_key') localStorage.removeItem(key);
      }
    } catch {}
  }
  function queueSave(snapshot) {
    pending = JSON.parse(JSON.stringify(snapshot));
    try { if (draftKey()) localStorage.setItem(draftKey(), JSON.stringify({ revision, snapshot: pending })); } catch {}
    void sync();
  }

  window.fitnessApi = (path, options) => api(path, options);
  async function api(path, options = {}) {
    const missingRefresh = $('missing-refresh');
    if (missingRefresh) missingRefresh.onclick = () =>
      renderMissingStudents().catch(error => { $('account-message').textContent = error.message; });
    const missingDays = $('missing-days');
    if (missingDays) missingDays.onchange = () =>
      renderMissingStudents().catch(error => { $('account-message').textContent = error.message; });

    const { data: { session } } = await client.auth.getSession();
    if (!session || session.user.id !== account?.id) throw new Error('Entre novamente na sua conta.');
    const response = await fetch(path, {
      ...options,
      headers: {
        Authorization: 'Bearer ' + session.access_token,
        ...(options.body ? { 'Content-Type': 'application/json' } : {}),
      },
    });
    const body = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(body.error || 'Não foi possível concluir agora. Verifique a conexão e tente novamente.');
    return body;
  }

  function action(label, handler) {
    const button = document.createElement('button');
    button.textContent = label;
    button.onclick = async () => {
      button.disabled = true;
      try { await handler(); }
      catch (error) { $('account-message').textContent = error.message; }
      finally { button.disabled = false; }
    };
    return button;
  }

  async function renderUsers(page = 1) {
    const { users, nextPage } = await api('/api/admin/users?page=' + page);
    const rows = users.map(user => {
      const row = document.createElement('div');
      row.className = 'listitem row';
      const details = document.createElement('span');
      details.textContent = [user.name, user.email, accessLabels[user.trainingAccess],
        user.protected ? 'Equipe' : user.confirmed ? '' : 'Convite pendente'].filter(Boolean).join(' · ');
      row.append(details);
      if (!user.protected) {
        const buttons = document.createElement('span');
        buttons.className = 'actions';
        // Liberação MASTER: treino, TAF e dieta por aluno. Os outros tópicos
        // são liberados para todos. Vale no próximo login do aluno.
        for (const [key, label] of [['workoutAccess', 'Treino liberado'], ['tafAccess', 'TAF liberado'], ['dietAccess', 'Dieta liberada']]) {
          const wrap = document.createElement('label');
          wrap.className = 'small';
          const box = document.createElement('input');
          box.type = 'checkbox';
          box.checked = user[key] !== false;
          box.onchange = async () => {
            box.disabled = true;
            try {
              await api('/api/admin/users/' + user.id + '/access', {
                method: 'POST', body: JSON.stringify({ [key]: box.checked }),
              });
              $('account-message').textContent = label + (box.checked ? ' ✅' : ' desligado 🔒') +
                ' para ' + user.email + '. Vale quando o aluno fechar e reabrir o app.';
            } catch (error) {
              box.checked = !box.checked;
              $('account-message').textContent = error.message;
            } finally { box.disabled = false; }
          };
          wrap.append(box, document.createTextNode(' ' + label));
          buttons.append(wrap);
        }
        buttons.append(action(user.confirmed ? 'Enviar redefinição' : 'Reenviar convite', async () => {
          await api('/api/admin/users/' + user.id + '/reset', { method: 'POST' });
          $('account-message').textContent = 'E-mail enviado.';
        }), action('Excluir', async () => {
          if (!confirm('Excluir ' + user.email + ' e todos os registros dessa conta?')) return;
          await api('/api/admin/users/' + user.id, { method: 'DELETE' });
          $('account-message').textContent = 'Conta excluída.';
          await renderUsers();
        }));
        row.append(buttons);
      }
      return row;
    });
    if (page > 1) rows.push(action('Página anterior', () => renderUsers(page - 1)));
    if (nextPage > page) rows.push(action('Próxima página', () => renderUsers(nextPage)));
    $('account-list').replaceChildren(...rows);
  }


  async function renderMissingStudents() {
    const list = $('missing-list');
    if (!list) return;
    const days = $('missing-days')?.value || '7';
    const { thresholdDays, checked, students } = await api('/api/admin/missing-students?days=' + days);
    if (!students.length) {
      const empty = document.createElement('p');
      empty.className = 'small';
      empty.textContent = 'Nenhum aluno sumido: todo mundo treinou nos últimos ' + thresholdDays +
        ' dias (' + checked + ' aluno(s) conferido(s)). 💀';
      list.replaceChildren(empty);
      return;
    }
    const summary = document.createElement('p');
    summary.className = 'small';
    summary.textContent = students.length + ' aluno(s) sem treinar há ' + thresholdDays +
      '+ dias, de ' + checked + ' conferido(s). Hora de cobrar.';
    list.replaceChildren(summary, ...students.map(student => {
      const row = document.createElement('div');
      row.className = 'missing-row';
      const title = document.createElement('b');
      title.textContent = student.name || student.email;
      const detail = document.createElement('div');
      detail.className = 'small';
      detail.textContent = [student.name ? student.email : null,
        student.daysSinceLast === null
          ? 'Nunca registrou treino'
          : 'Último treino há ' + student.daysSinceLast + ' dia(s)' +
            (student.lastWorkout ? ' (' + student.lastWorkout + ')' : ''),
      ].filter(Boolean).join(' · ');
      row.append(title, detail);
      return row;
    }));
  }

  async function renderRequests() {
    const { requests } = await api('/api/admin/registration-requests');
    if (!requests.length) {
      const empty = document.createElement('p');
      empty.className = 'small';
      empty.textContent = 'Nenhuma solicitação pendente.';
      $('registration-list').replaceChildren(empty);
      return;
    }
    $('registration-list').replaceChildren(...requests.map(request => {
      const row = document.createElement('div');
      row.className = 'listitem row';
      const details = document.createElement('span');
      details.textContent = [request.name, request.email, accessLabels[request.trainingAccess]].join(' · ');
      const buttons = document.createElement('span');
      buttons.className = 'actions';
      const paymentLabel = document.createElement('label');
      paymentLabel.className = 'small';
      const payment = document.createElement('input');
      payment.type = 'checkbox';
      paymentLabel.append(payment, document.createTextNode(' Pagamento confirmado'));
      buttons.append(paymentLabel, action('Aprovar e enviar convite', async () => {
        if (!payment.checked) {
          throw new Error('Confirme o pagamento de ' + request.email + ' antes de aprovar.');
        }
        await api('/api/admin/registration-requests/' + request.id + '/approve', {
          method: 'POST', body: JSON.stringify({ paymentConfirmed: true }),
        });
        $('account-message').textContent = 'Convite enviado para ' + request.email + '.';
        await Promise.all([renderRequests(), renderUsers()]);
      }), action('Recusar', async () => {
        if (!confirm('Recusar a solicitação de ' + request.email + '?')) return;
        await api('/api/admin/registration-requests/' + request.id + '/reject', { method: 'POST' });
        $('account-message').textContent = 'Solicitação recusada.';
        await renderRequests();
      }));
      row.append(details, buttons);
      return row;
    }));
  }

  async function showApp(session) {
    const [profile, roles, state] = await Promise.all([
      client.from('profiles').select('full_name, training_access').eq('id', session.user.id).single(),
      client.from('user_roles').select('role').eq('user_id', session.user.id).eq('role', 'owner').maybeSingle(),
      client.from('fitness_state').select('revision, snapshot').eq('user_id', session.user.id).maybeSingle(),
    ]);
    if (profile.error || roles.error || state.error) {
      throw new Error('Não foi possível carregar seu perfil. Verifique a conexão e tente novamente.');
    }
    revision = state.data?.revision ?? 0;
    account = session.user;
    let snapshot = state.data?.snapshot;
    let recoveredDraft = false;
    try {
      const raw = draftKey() && localStorage.getItem(draftKey());
      if (raw) {
        const draft = JSON.parse(raw);
        if (draft && draft.revision === revision && draft.snapshot &&
            !sameJson(draft.snapshot, snapshot)) {
          snapshot = draft.snapshot;
          recoveredDraft = true;
        } else localStorage.removeItem(draftKey());
      }
    } catch {}
    const featureAccess = window.FitnessCore.resolveFeatureAccess(
      session.user.app_metadata, Boolean(roles.data));
    window.startFitnessApp(snapshot, profile.data.training_access, queueSave, featureAccess);
    if (recoveredDraft) queueSave(snapshot);
    $('current-account-name').textContent = profile.data.full_name || account.email;
    $('current-account-role').textContent = roles.data ? 'Administrador Master' : 'Usuário';
    $('login-gate').style.display = 'none';
    $('app-header').style.display = 'block';
    $('app-main').style.display = 'block';
    syncMessage(recoveredDraft
      ? 'Alterações recuperadas deste aparelho e sendo salvas…'
      : 'Dados sincronizados com o Supabase.');
    if (roles.data) {
      $('admin-users').style.display = 'block';
      renderUsers().catch(error => { $('account-message').textContent = error.message; });
      renderRequests().catch(error => { $('account-message').textContent = error.message; });
      renderMissingStudents().catch(error => { $('account-message').textContent = error.message; });
    }
    // Atalhos do ícone do app instalado (manifest shortcuts).
    const atalho = new URLSearchParams(location.search).get('atalho');
    if (['hydration', 'progress'].includes(atalho) ||
        (atalho === 'workout' && featureAccess.workout) ||
        (atalho === 'food' && featureAccess.diet)) {
      document.querySelector('[data-tab="' + atalho + '"]')?.click();
      history.replaceState(null, '', '/');
    }
  }

  async function login(event) {
    event.preventDefault();
    const button = $('auth-login');
    button.disabled = true;
    message('Entrando…');
    try {
      const { data, error } = await client.auth.signInWithPassword({
        email: $('auth-user').value.trim(), password: $('auth-pass').value,
      });
      if (error) throw new Error(error.status === 400
        ? 'Não foi possível entrar. Confira o e-mail e a senha.' : 'Não foi possível entrar agora.');
      $('auth-pass').value = '';
      await showApp(data.session);
    } catch (error) { message(error.message); }
    finally { button.disabled = false; }
  }

  async function changePassword(event) {
    event.preventDefault();
    const form = $('password-form');
    const button = form.querySelector('button[type="submit"]');
    const password = $('new-password').value;
    button.disabled = true;
    try {
      if (account) {
        const { error } = await client.auth.signInWithPassword({
          email: account.email, password: $('current-password').value,
        });
        if (error) throw new Error('Não foi possível confirmar a senha atual.');
      }
      const { error } = await client.auth.updateUser({ password });
      if (error) throw new Error('Use uma senha nova com pelo menos 10 caracteres. Se o link expirou, solicite outro.');
      form.reset();
      if (!account) {
        history.replaceState(null, '', '/');
        location.reload();
      } else {
        form.parentElement.close();
        syncMessage('Senha atualizada.');
      }
    } catch (error) { $('password-message').textContent = error.message; }
    finally { button.disabled = false; }
  }

  async function start() {
    const params = new URLSearchParams(location.search);
    const fragment = new URLSearchParams(location.hash.slice(1));
    const linkError = params.has('error') || fragment.has('error');
    const passwordLink = params.get('senha') === '1';
    const response = await fetch('/api/config');
    if (!response.ok) throw new Error('Configuração online indisponível.');
    config = await response.json();
    client = window.supabase.createClient(config.url, config.key);
    client.auth.onAuthStateChange((event, session) => {
      if (!account || session?.user.id === account.id) return;
      clearDrafts();
      $('app-main').style.display = 'none';
      $('app-header').style.display = 'none';
      pending = undefined;
      setTimeout(() => location.replace('/'), 0);
    });
    $('auth-form').addEventListener('submit', login);
    $('auth-register').onclick = () => {
      $('registration-section').style.display = 'block';
      $('auth-register').style.display = 'none';
      $('registration-name').focus();
      $('registration-section').scrollIntoView({ behavior: 'smooth', block: 'start' });
    };
    $('registration-back').onclick = () => {
      $('registration-section').style.display = 'none';
      $('auth-register').style.display = 'block';
      $('registration-message').textContent = '';
    };
    $('registration-form').addEventListener('submit', async event => {
      event.preventDefault();
      const button = $('registration-submit');
      button.disabled = true;
      try {
        const response = await fetch('/api/registration-requests', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            name: $('registration-name').value.trim(),
            email: $('registration-email').value.trim(),
            trainingAccess: $('registration-access').value,
          }),
        });
        const body = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(body.error || 'Não foi possível enviar agora. Verifique a conexão e tente novamente.');
        event.target.reset();
        $('registration-message').textContent =
          'Cadastro enviado para aprovação. Aguarde: se o MASTER aprovar, você receberá um convite por e-mail para criar sua senha. Ainda não é possível entrar.';
      } catch (error) {
        $('registration-message').textContent = error.message || 'Não foi possível enviar agora.';
      } finally { button.disabled = false; }
    });
    $('auth-recover').onclick = async () => {
      const email = $('auth-user').value.trim();
      if (!email || !$('auth-user').checkValidity()) return message('Informe seu e-mail para recuperar a senha.');
      try {
        const { error } = await client.auth.resetPasswordForEmail(email, { redirectTo: config.redirectTo });
        if (error && error.status !== 400) throw error;
        message('Se houver uma conta para esse e-mail, você receberá um link de recuperação.');
      } catch { message('Não foi possível enviar o link agora. Tente novamente.'); }
    };
    $('sync-retry').onclick = () => { if (conflict) location.reload(); else sync(); };
    window.addEventListener('online', sync);
    $('logout').onclick = async () => {
      if ((pending || syncing) && !confirm('Há alterações sem confirmação no Supabase. Sair mesmo assim?')) return;
      const { error } = await client.auth.signOut({ scope: 'local' });
      if (error) return syncMessage('Não foi possível sair. Tente novamente.');
      clearDrafts();
      pending = undefined;
      syncing = false;
      location.replace('/');
    };
    $('change-password').onclick = () => {
      $('password-message').textContent = '';
      $('password-dialog').showModal();
    };
    $('password-form').addEventListener('submit', changePassword);
    $('password-cancel').onclick = () => $('password-dialog').close();
    $('invite-form').addEventListener('submit', async event => {
      event.preventDefault();
      const button = $('create-account');
      button.disabled = true;
      try {
        await api('/api/admin/users', { method: 'POST', body: JSON.stringify({
          email: $('new-account-email').value.trim(),
          name: $('new-account-name').value.trim(),
          trainingAccess: $('new-account-access').value,
        }) });
        event.target.reset();
        $('account-message').textContent = 'Convite enviado.';
        await renderUsers();
      } catch (error) { $('account-message').textContent = error.message; }
      finally { button.disabled = false; }
    });

    const { data: { session } } = await client.auth.getSession();
    if (passwordLink && fragment.has('access_token') && session &&
        session.access_token === fragment.get('access_token') && !linkError) {
      const form = $('password-form');
      $('login-gate').append(form);
      $('auth-form').hidden = true;
      $('current-password').required = false;
      $('password-current-field').hidden = true;
      $('password-cancel').hidden = true;
      message('Defina uma senha para acessar sua conta.');
    } else if (passwordLink || linkError) {
      history.replaceState(null, '', '/');
      message('Link inválido ou expirado. Solicite um novo link ou entre com sua senha.');
    } else if (session) {
      await showApp(session);
    }
  }

  start().catch(error => message(error.message || 'Não foi possível iniciar o Fitness Pro.'));
})();
