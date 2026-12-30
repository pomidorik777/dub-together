window.DUB_DESKTOP_HOST = new URLSearchParams(location.search).get('dubhost') === '1';
const PUBLIC_SITE = 'https://pomidorik777.github.io/dub-together/';
const MQTT_URL = 'wss://broker.emqx.io:8084/mqtt';
const MQTT_OPTIONS = { connectTimeout: 8000, reconnectPeriod: 3000, keepalive: 30, clean: true };

const state = {
  screen: 'homeScreen',
  playerName: localStorage.getItem('dub-name') || '',
  roomCode: '',
  category: 'mix',
  players: [],
  round: 1,
  score: 0,
  submissions: [],
  recording: false,
  mediaRecorder: null,
  chunks: [],
  timer: null,
  seconds: 45,
  mqtt: null,
  pingClient: null,
  pingTimer: null,
  joinRetry: null,
  joinTimeout: null,
  isHost: false,
  connected: false,
  playerId: '',
};

function inviteLink(code = state.roomCode) {
  const base = window.DUB_DESKTOP_HOST ? PUBLIC_SITE : `${location.origin}${location.pathname}`;
  return `${base}?room=${encodeURIComponent(code)}`;
}

const scenes = {
  mix: [
    { title: 'Неловкая встреча', description: 'Двое незнакомцев одновременно тянутся к последнему круассану.', hint: 'сделай вид, что всё под контролем', visual: '🥐' },
    { title: 'Кот всё понял', description: 'Кот услышал ваш разговор и теперь смотрит слишком осуждающе.', hint: 'кот знает твой секрет', visual: '🐈' },
    { title: 'Опоздание века', description: 'Ты открываешь дверь на важную встречу на три часа позже.', hint: 'придумай невероятное оправдание', visual: '🚪' },
    { title: 'Таинственная кнопка', description: 'В лифте появилась кнопка, которой вчера ещё не было.', hint: 'нажми на неё с полной уверенностью', visual: '🔴' },
    { title: 'Слишком честный робот', description: 'Домашний робот впервые решил высказать своё мнение.', hint: 'у него накопилось за год', visual: '🤖' },
  ],
  films: [
    { title: 'Финал фильма', description: 'Герой наконец добрался до злодея, но забыл, зачем пришёл.', hint: 'сделай драматичную паузу', visual: '🎬' },
    { title: 'Кастинг мечты', description: 'Режиссёр просит показать эмоцию, которую никто не умеет показывать.', hint: 'сыграй максимально серьёзно', visual: '🎭' },
    { title: 'Побег', description: 'Двое героев сбежали из фильма и пытаются понять, где оказались.', hint: 'объясни правила этого мира', visual: '🏃' },
    { title: 'Плохой дубль', description: 'Актёр забыл единственную реплику в самом важном моменте.', hint: 'выкрутись красиво', visual: '🎞️' },
    { title: 'Трейлер', description: 'Голос за кадром описывает обычный поход в магазин как эпический боевик.', hint: 'добавь пафоса', visual: '⚡' },
  ],
  chaos: [
    { title: 'Совет носков', description: 'Пара носков спорит, кто сегодня будет главным.', hint: 'один из них явно врет', visual: '🧦' },
    { title: 'Злой голубь', description: 'Голубь требует вернуть ему то, что вы взяли в 2014 году.', hint: 'не признавайся первым', visual: '🐦' },
    { title: 'Понедельник', description: 'Понедельник звонит тебе и хочет обсудить ваши отношения.', hint: 'это будет непростой разговор', visual: '📞' },
    { title: 'Чайник проснулся', description: 'Чайник объявляет, что больше не будет кипеть по пустякам.', hint: 'уважай его границы', visual: '🫖' },
    { title: 'Инопланетный гость', description: 'Инопланетянин просит объяснить, что такое очередь.', hint: 'не усложняй', visual: '👽' },
  ],
};

const $ = (selector) => document.querySelector(selector);
const $$ = (selector) => [...document.querySelectorAll(selector)];

function showScreen(id) {
  $$('.screen').forEach(screen => screen.classList.toggle('active', screen.id === id));
  state.screen = id;
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function toast(message) {
  const element = $('#toast');
  element.textContent = message;
  element.classList.add('show');
  clearTimeout(toast.timeout);
  toast.timeout = setTimeout(() => element.classList.remove('show'), 2300);
}

function randomCode() {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  return Array.from({ length: 6 }, () => alphabet[Math.floor(Math.random() * alphabet.length)]).join('');
}

function normalizeRoomCode(value) {
  const match = String(value || '').toUpperCase().match(/[A-Z0-9]{6}/);
  return match ? match[0] : '';
}

function roomTopic(code, kind) { return `dub/v2/${code.toUpperCase()}/${kind}`; }
function makeId(prefix) { return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`; }

function setLobbyStatus(text, type = '') {
  const status = $('#lobbyStatus');
  const ready = type === 'connected' && state.isHost && state.connected;
  const copyButton = $('#copyCodeButton');
  const startButton = $('#startGameButton');
  if (status) { status.textContent = text; status.className = `lobby-status ${type}`; }
  if (copyButton) { copyButton.disabled = !ready; copyButton.textContent = ready ? 'Скопировать ↗' : 'Подключаемся…'; }
  if (startButton) { startButton.disabled = !ready; startButton.textContent = ready ? 'Начать игру →' : 'Ждём сервер…'; }
}

function updatePingBadge(ms) {
  const badge = $('#pingBadge');
  if (!badge) return;
  badge.textContent = `PING ${Math.max(1, Math.round(ms))} ms`;
  badge.classList.toggle('warn', ms > 150);
}

function startPingMonitor() {
  if (!window.mqtt || state.pingClient) return;
  const topic = `dub/v2/ping/${makeId('echo')}`;
  const client = mqtt.connect(MQTT_URL, MQTT_OPTIONS);
  state.pingClient = client;
  let lastPong = 0;
  const send = () => { if (client.connected) client.publish(topic, JSON.stringify({ t: Date.now() })); };
  client.on('connect', () => {
    client.subscribe(topic, () => {
      send();
      clearInterval(state.pingTimer);
      state.pingTimer = setInterval(() => {
        send();
        const badge = $('#pingBadge');
        if (badge && lastPong && Date.now() - lastPong > 9000) { badge.textContent = 'PING —'; badge.classList.add('warn'); }
      }, 3000);
    });
  });
  client.on('message', (receivedTopic, payload) => {
    if (receivedTopic !== topic) return;
    try { const message = JSON.parse(payload.toString()); if (message.t) { lastPong = Date.now(); updatePingBadge(lastPong - message.t); } } catch {}
  });
  client.on('close', () => { const badge = $('#pingBadge'); if (badge) { badge.textContent = 'PING —'; badge.classList.add('warn'); } });
}

function disconnectRoom() {
  clearInterval(state.joinRetry);
  clearTimeout(state.joinTimeout);
  state.joinRetry = null;
  state.joinTimeout = null;
  if (state.mqtt) {
    try {
      if (state.connected && state.isHost && state.roomCode) {
        const topic = roomTopic(state.roomCode, 'out');
        const payload = JSON.stringify({ type: 'closed', code: state.roomCode });
        const announcer = state.pingClient?.connected ? state.pingClient : state.mqtt;
        announcer.publish(topic, payload);
      }
      state.mqtt.end(true);
    } catch {}
    state.mqtt = null;
  }
  state.connected = false;
}

function publishRoom(message) {
  if (!state.mqtt || !state.mqtt.connected || !state.roomCode) return;
  state.mqtt.publish(roomTopic(state.roomCode, 'out'), JSON.stringify(message));
}

function setupHostRoom() {
  disconnectRoom();
  if (!window.mqtt) { setLobbyStatus('Не удалось загрузить модуль комнат · обнови страницу', 'error'); return; }
  state.isHost = true;
  state.playerId = makeId('host');
  state.players = [{ id: state.playerId, name: state.playerName, host: true }];
  renderPlayers();
  setLobbyStatus('Подключаемся к серверу комнаты…');
  const inTopic = roomTopic(state.roomCode, 'in');
  const outTopic = roomTopic(state.roomCode, 'out');
  const hostOptions = {
    ...MQTT_OPTIONS,
    will: { topic: outTopic, payload: JSON.stringify({ type: 'closed', code: state.roomCode }), qos: 0, retain: false },
  };
  const client = mqtt.connect(MQTT_URL, hostOptions);
  state.mqtt = client;
  const publishLobby = () => {
    renderPlayers();
    if (!client.connected) return;
    client.publish(outTopic, JSON.stringify({ type: 'lobby', code: state.roomCode, players: state.players }));
  };
  client.on('connect', () => {
    client.subscribe(inTopic, error => {
      if (error) { setLobbyStatus('Не удалось открыть комнату · попробуй ещё раз', 'error'); return; }
      state.connected = true;
      setLobbyStatus('Комната создана · ждём игроков', 'connected');
      publishLobby();
    });
  });
  client.on('reconnect', () => { if (state.screen === 'lobbyScreen') setLobbyStatus('Связь потеряна · переподключаемся…'); });
  client.on('close', () => { if (state.isHost) { state.connected = false; if (state.screen === 'lobbyScreen') setLobbyStatus('Связь потеряна · переподключаемся…'); } });
  client.on('error', error => {
    console.error('MQTT host error:', error.message || error);
    if (!client.connected && state.screen === 'lobbyScreen' && state.mqtt === client) setLobbyStatus('Нет связи с сервером комнат · проверяем соединение…', 'error');
  });
  client.on('message', (topic, payload) => {
    if (topic !== inTopic) return;
    let message;
    try { message = JSON.parse(payload.toString()); } catch { return; }
    if (message.type === 'join' && message.player) {
      if (message.code && message.code !== state.roomCode) return;
      const existing = state.players.find(player => player.id === message.player.id);
      if (!existing) {
        if (state.players.length >= 8) return;
        state.players.push({ id: message.player.id, name: String(message.player.name || 'Игрок').slice(0, 18), host: false });
      }
      publishLobby();
      if (state.screen === 'gameScreen') {
        client.publish(outTopic, JSON.stringify({ type: 'start', category: state.category }));
        client.publish(outTopic, JSON.stringify({ type: 'round', round: state.round }));
      }
    }
    if (message.type === 'leave' && message.id) {
      state.players = state.players.filter(player => player.id !== message.id || player.host);
      publishLobby();
    }
  });
}

function setupGuestRoom() {
  disconnectRoom();
  if (!window.mqtt) { setLobbyStatus('Не удалось загрузить модуль комнат · обнови страницу', 'error'); return; }
  state.isHost = false;
  state.playerId = makeId('guest');
  state.players = [{ id: state.playerId, name: state.playerName, host: false }];
  renderPlayers();
  setLobbyStatus('Подключаемся к комнате…');
  const inTopic = roomTopic(state.roomCode, 'in');
  const outTopic = roomTopic(state.roomCode, 'out');
  const client = mqtt.connect(MQTT_URL, MQTT_OPTIONS);
  state.mqtt = client;
  const sendJoin = () => {
    if (!client.connected) return;
    client.publish(inTopic, JSON.stringify({ type: 'join', code: state.roomCode, player: { id: state.playerId, name: state.playerName, host: false } }));
  };
  client.on('connect', () => {
    client.subscribe(outTopic, error => {
      if (error) { setLobbyStatus('Не удалось подключиться к комнате · попробуй ещё раз', 'error'); return; }
      setLobbyStatus('Ищем комнату ведущего…');
      sendJoin();
      clearInterval(state.joinRetry);
      state.joinRetry = setInterval(sendJoin, 3000);
      clearTimeout(state.joinTimeout);
      state.joinTimeout = setTimeout(() => {
        if (!state.connected) {
          $('#joinError').textContent = 'Комната не найдена. Убедись, что ведущий запустил игру, создал комнату и не закрывает приложение, затем проверь код.';
          setLobbyStatus('Ведущий пока не отвечает · всё ещё ищем…', 'error');
          toast('Комната не найдена — проверь код или попроси новую ссылку');
        }
      }, 15000);
    });
  });
  client.on('close', () => { if (!state.isHost && state.screen === 'lobbyScreen') setLobbyStatus('Связь потеряна · переподключаемся…', 'error'); });
  client.on('error', error => {
    console.error('MQTT guest error:', error.message || error);
    if (!client.connected && state.screen === 'lobbyScreen' && state.mqtt === client) setLobbyStatus('Нет связи с сервером комнат · проверяем соединение…', 'error');
  });
  client.on('message', (topic, payload) => {
    if (topic !== outTopic) return;
    let message;
    try { message = JSON.parse(payload.toString()); } catch { return; }
    if (message.code && message.code !== state.roomCode) return;
    if (message.type === 'lobby' && Array.isArray(message.players)) {
      const firstConnect = !state.connected;
      state.connected = true;
      clearInterval(state.joinRetry);
      state.joinRetry = null;
      clearTimeout(state.joinTimeout);
      state.players = message.players;
      renderPlayers();
      if (firstConnect && state.screen === 'lobbyScreen') {
        setLobbyStatus('Подключено к комнате · список общий', 'connected');
        $('#joinError').textContent = '';
        toast('Подключение к комнате установлено');
      }
    }
    if (message.type === 'start' && state.isHost === false) {
      state.category = scenes[message.category] ? message.category : 'mix';
      startGame(false);
    }
    if (message.type === 'round' && state.isHost === false && state.screen === 'gameScreen') {
      const round = Math.max(1, Math.min(5, Number(message.round) || 1));
      state.round = round;
      renderScene();
    }
    if (message.type === 'closed') {
      state.connected = false;
      if (state.screen === 'lobbyScreen') setLobbyStatus('Ведущий закрыл комнату', 'error');
      if (state.screen === 'gameScreen') toast('Ведущий закрыл комнату');
    }
  });
}

function initials(name) { return (name || '?').trim().slice(0, 2).toUpperCase(); }

function renderPlayers() {
  $('#playerCount').textContent = state.players.length;
  $('#playersList').innerHTML = state.players.map(player => `<div class="player-chip"><span>${initials(player.name)}</span>${escapeHtml(player.name)}${player.host ? ' · ведущий' : ''}</div>`).join('');
}

function escapeHtml(text) {
  return text.replace(/[&<>'"]/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;' }[char]));
}

function openLobby(name) {
  state.playerName = name.trim() || 'Игрок';
  localStorage.setItem('dub-name', state.playerName);
  state.roomCode = randomCode();
  state.players = [{ name: state.playerName, host: true }];
  $('#headerAvatar').textContent = initials(state.playerName);
  $('#roomCode').textContent = state.roomCode;
  $('#roomLink').textContent = inviteLink();
  $('#copyCodeButton').disabled = true;
  renderPlayers();
  showScreen('lobbyScreen');
  setupHostRoom();
}

function getScene() { return scenes[state.category][state.round - 1] || scenes[state.category][0]; }

function renderScene() {
  const scene = getScene();
  $('#roundNumber').textContent = String(state.round).padStart(2, '0');
  $('#sceneTitle').textContent = scene.title;
  $('#sceneDescription').textContent = scene.description;
  $('#sceneHint').textContent = scene.hint;
  $('#myScore').textContent = state.score;
  const emoji = $('#sceneVisual .croissant');
  if (emoji) emoji.textContent = scene.visual;
  $('#roundResult').classList.remove('show');
  $('#lineInput').value = '';
  $('#recordStatus').textContent = 'Микрофон не включён · можно записать дубль';
  $('#recordingAudio').hidden = true;
  $('#submitButton').disabled = false;
  startTimer();
}

function startGame(broadcast = true) {
  if (broadcast && state.isHost && state.connected) publishRoom({ type: 'start', category: state.category });
  state.round = 1;
  state.score = 0;
  state.submissions = [];
  showScreen('gameScreen');
  renderScene();
}

function startTimer() {
  clearInterval(state.timer);
  state.seconds = 45;
  updateTimer();
  state.timer = setInterval(() => {
    state.seconds -= 1;
    updateTimer();
    if (state.seconds <= 0) { clearInterval(state.timer); submitLine(true); }
  }, 1000);
}

function updateTimer() {
  $('#timerValue').textContent = state.seconds;
  $('#timerProgress').style.strokeDashoffset = String(113 - (113 * state.seconds / 45));
  if (state.seconds <= 10) $('#timerProgress').style.stroke = 'var(--orange)';
  else $('#timerProgress').style.stroke = 'var(--lime)';
}

async function toggleRecording() {
  if (state.recording) {
    state.mediaRecorder?.stop();
    return;
  }
  if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) {
    toast('Запись недоступна — напиши реплику ниже');
    $('#lineInput').focus();
    return;
  }
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    state.chunks = [];
    state.mediaRecorder = new MediaRecorder(stream);
    state.mediaRecorder.ondataavailable = event => state.chunks.push(event.data);
    state.mediaRecorder.onstop = () => {
      stream.getTracks().forEach(track => track.stop());
      const blob = new Blob(state.chunks, { type: 'audio/webm' });
      $('#recordingAudio').src = URL.createObjectURL(blob);
      $('#recordingAudio').hidden = false;
      state.recording = false;
      $('#recordButton').classList.remove('recording');
      $('#recordLabel').textContent = 'Записать заново';
      $('#recordStatus').textContent = 'Дубль записан · прослушай или отправь его';
    };
    state.mediaRecorder.start();
    state.recording = true;
    $('#recordButton').classList.add('recording');
    $('#recordLabel').textContent = 'Остановить запись';
    $('#recordStatus').textContent = 'Записываем… говори громче!';
  } catch (error) {
    toast('Доступ к микрофону не получен');
  }
}

function submitLine(auto = false) {
  if ($('#roundResult').classList.contains('show')) return;
  if (state.recording) { toggleRecording(); return; }
  const text = $('#lineInput').value.trim();
  const hasAudio = !$('#recordingAudio').hidden;
  if (!text && !hasAudio && !auto) { toast('Запиши голос или напиши реплику'); $('#lineInput').focus(); return; }
  clearInterval(state.timer);
  state.submissions.push({ name: state.playerName, text: text || 'Голосовой дубль', score: Math.floor(Math.random() * 5) + 1 });
  $('#resultTitle').textContent = auto ? 'Время вышло!' : ['Вот это подача!', 'Дубль принят!', 'Киношно!', 'Зал аплодирует!'][Math.floor(Math.random() * 4)];
  $('#resultText').textContent = auto ? 'Следующий раз успеешь придумать ещё смешнее.' : 'Твой дубль отправлен. Время оценить остальных.';
  state.score += 1 + Math.floor(Math.random() * 3);
  $('#myScore').textContent = state.score;
  $('#roundResult').classList.add('show');
}

function nextRound() {
  if (state.round >= 5) { showResults(); return; }
  state.round += 1;
  if (state.isHost && state.connected) publishRoom({ type: 'round', round: state.round });
  renderScene();
}

function showResults() {
  clearInterval(state.timer);
  const results = [...state.players.map(player => ({ name: player.name, score: Math.floor(Math.random() * 12) + 8 })), { name: state.playerName, score: state.score + 10 }];
  const unique = results.filter((item, index, list) => list.findIndex(other => other.name === item.name) === index).sort((a, b) => b.score - a.score).slice(0, 3);
  const medals = ['🥇', '🥈', '🥉'];
  const classes = ['first', 'second', 'third'];
  $('#podium').innerHTML = unique.map((player, index) => `<div class="podium-place ${classes[index]}"><div class="podium-medal">${medals[index]}</div><div class="podium-name">${escapeHtml(player.name)}</div><div class="podium-points">${player.score} очков</div></div>`).join('');
  showScreen('resultsScreen');
}

async function copyCode() {
  try { await navigator.clipboard.writeText(`${state.roomCode} — ${inviteLink()}`); toast('Код и ссылка скопированы'); }
  catch { toast(`Код комнаты: ${state.roomCode}`); }
}

function leaveRoom() {
  clearInterval(state.timer);
  if (state.mqtt && state.connected && !state.isHost && state.roomCode) {
    try { state.mqtt.publish(roomTopic(state.roomCode, 'in'), JSON.stringify({ type: 'leave', id: state.playerId })); } catch {}
  }
  disconnectRoom();
  state.roomCode = '';
  state.players = [];
  state.isHost = false;
  showScreen('homeScreen');
}

function addBot() {
  if (state.players.length >= 8) { toast('В комнате уже максимум игроков'); return; }
  const names = ['Аня', 'Марк', 'Соня', 'Костя', 'Лера', 'Илья'];
  state.players.push({ id: makeId('bot'), name: names[state.players.length - 1] || `Игрок ${state.players.length + 1}`, host: false });
  if (state.mqtt?.connected && state.roomCode) state.mqtt.publish(roomTopic(state.roomCode, 'out'), JSON.stringify({ type: 'lobby', code: state.roomCode, players: state.players }));
  renderPlayers();
}

$$('[data-action]').forEach(button => button.addEventListener('click', () => {
  const action = button.dataset.action;
  if (action === 'rules') $('#rulesModal').classList.remove('hidden');
  if (action === 'close-rules') $('#rulesModal').classList.add('hidden');
  if (action === 'home') { $('#rulesModal').classList.add('hidden'); leaveRoom(); }
  if (action === 'create-room') showScreen('setupScreen');
  if (action === 'join-open') { $('#joinName').value = state.playerName || ''; showScreen('joinScreen'); }
  if (action === 'create-lobby') openLobby($('#hostName').value);
  if (action === 'copy-code') copyCode();
  if (action === 'add-bot') addBot();
  if (action === 'start-game') startGame();
  if (action === 'leave-room') leaveRoom();
  if (action === 'record') toggleRecording();
  if (action === 'submit-line') submitLine();
  if (action === 'next-round') nextRound();
  if (action === 'play-again') startGame();
}));

$$('.category').forEach(category => category.addEventListener('click', () => { $$('.category').forEach(item => item.classList.remove('active')); category.classList.add('active'); state.category = category.dataset.category; }));
$('#joinCode').addEventListener('input', event => { event.target.value = normalizeRoomCode(event.target.value); });
const joinButton = document.querySelector('[data-action="join-room"]');
joinButton.addEventListener('click', () => {
  const code = normalizeRoomCode($('#joinCode').value);
  $('#joinCode').value = code;
  if (code.length !== 6) { $('#joinError').textContent = 'Код должен состоять из 6 символов'; return; }
  const name = $('#joinName').value.trim() || 'Игрок';
  state.roomCode = code;
  state.playerName = name;
  localStorage.setItem('dub-name', name);
  state.players = [{ name, host: false }];
  $('#headerAvatar').textContent = initials(name);
  $('#roomCode').textContent = code;
  $('#roomLink').textContent = inviteLink(code);
  $('#joinError').textContent = '';
  renderPlayers();
  showScreen('lobbyScreen');
  setupGuestRoom();
  toast('Подключаемся к комнате…');
});

window.addEventListener('keydown', event => { if (event.key === 'Escape') $('#rulesModal').classList.add('hidden'); });
window.addEventListener('beforeunload', () => {
  if (state.mqtt && state.connected && !state.isHost && state.roomCode) {
    try { state.mqtt.publish(roomTopic(state.roomCode, 'in'), JSON.stringify({ type: 'leave', id: state.playerId })); } catch {}
  }
});
const params = new URLSearchParams(location.search);
if (params.get('room')) {
  $('#joinCode').value = normalizeRoomCode(params.get('room'));
  $('#joinName').value = state.playerName || '';
  showScreen('joinScreen');
}
$('#headerAvatar').textContent = initials(state.playerName);
startPingMonitor();
