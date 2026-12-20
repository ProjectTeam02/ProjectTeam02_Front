'use strict';

const $ = selector => document.querySelector(selector);
const rows = $('#rows');
const detail = $('#detail');
const search = $('input[type="search"]');
const dialog = $('dialog');
const comment = $('#comment');
const confirm = $('#confirm');
const api = '/api/v1/admin/reviews';
const statuses = { queue: 'REVIEW_PENDING', approved: 'APPROVED', rejected: 'REJECTED', all: 'ALL' };
const labels = { REVIEW_PENDING: '검수 대기', APPROVED: '승인', REJECTED: '반려', ALL: '전체 요청' };
const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const limit = 30;
const mobile = matchMedia('(max-width: 820px)');
const date = new Intl.DateTimeFormat('ko-KR', {
  year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit',
  timeZone: 'Asia/Seoul', hourCycle: 'h23'
});

let route, page, selected, read, decision, noticeTimer;
let saving = false;

// All dynamic text is inserted as text nodes, including AI output and reviewer comments.
function el(tag, cls, ...children) {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  for (const child of children) {
    if (child != null && child !== false) node.append(child instanceof Node ? child : String(child));
  }
  return node;
}
function button(text, cls, onClick) {
  const item = el('button', cls, text);
  item.type = 'button';
  item.addEventListener('click', onClick);
  return item;
}
function link(text, href, cls) {
  const item = el('a', cls, text);
  item.href = href;
  return item;
}
function current(item, active) {
  if (active) item.setAttribute('aria-current', 'page');
  else item.removeAttribute('aria-current');
}
function badge(status) {
  return el('span', 'tag ' + status, labels[status] || '상태 미확인');
}
function stamp(value) {
  const time = new Date(value);
  return value && Number.isFinite(time.getTime()) ? date.format(time) : '시간 정보 없음';
}
function picture(name) {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  const use = document.createElementNS(ns, 'use');
  use.setAttribute('href', '/subjects.svg#' + name);
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('class', 'sprite');
  svg.append(use);
  return svg;
}
function subject(topic) {
  if (/시장|공급|수요|교환/.test(topic)) return 'market';
  if (/시간|기회|선택/.test(topic)) return 'hourglass';
  if (/은행|금리|대출|채권/.test(topic)) return 'bank';
  if (/화폐|물가|인플레이션|가격/.test(topic)) return 'coins';
  return 'receipt';
}
function message(title, copy, action) {
  const box = el('div', 'message', el('h2', '', title), copy && el('p', '', copy), action);
  box.setAttribute('role', 'status');
  return box;
}
function notify(text) {
  $('#notice').textContent = text;
  clearTimeout(noticeTimer);
  noticeTimer = setTimeout(() => { $('#notice').textContent = ''; }, 5000);
}

async function request(path, payload, signal) {
  const controller = new AbortController();
  const abort = () => controller.abort();
  if (signal?.aborted) abort();
  signal?.addEventListener('abort', abort, { once: true });
  const timer = setTimeout(abort, 30000);
  const options = {
    method: payload ? 'POST' : 'GET', credentials: 'same-origin', mode: 'same-origin',
    redirect: 'manual', referrerPolicy: 'same-origin', cache: 'no-store', signal: controller.signal,
    headers: { Accept: 'application/json', 'X-Leren-Review': '1' }
  };
  if (payload) {
    options.headers['Content-Type'] = 'application/json';
    options.body = JSON.stringify(payload);
  }
  try {
    const response = await fetch(api + path, options);
    const isJSON = response.headers.get('content-type')?.includes('application/json');
    if (response.type === 'opaqueredirect' || response.status === 401 || (response.ok && !isJSON)) {
      throw Object.assign(new Error('인증이 만료되었습니다. 페이지를 다시 열어 로그인해 주세요.'), { expired: true });
    }
    const body = isJSON ? await response.json() : null;
    if (!response.ok || body?.success !== true || !body.data) {
      const fallback = response.status === 403 ? '이 계정으로 문항을 검수할 권한이 없습니다.'
        : '요청을 처리하지 못했습니다. 연결 상태를 확인해 주세요.';
      const reason = typeof body?.message === 'string' && response.status < 500 ? body.message : '';
      throw new Error(reason || fallback);
    }
    return body.data;
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', abort);
  }
}
function errorMessage(error) {
  if (error.name === 'AbortError') return '서버 응답이 늦어지고 있습니다.';
  if (error instanceof TypeError || error instanceof SyntaxError) return '서버 응답을 확인하지 못했습니다.';
  return error.message;
}
function failed(error) {
  return message('불러오지 못했습니다', errorMessage(error), error.expired
    ? button('다시 로그인', 'primary', () => location.reload())
    : button('다시 시도', 'outline', refresh));
}

function readRoute() {
  const [, tab, number, id] = location.hash.match(/^#(queue|approved|rejected|all)\/([1-9]\d{0,5})(?:\/([^/]+))?$/) || [];
  const base = '#' + (tab || 'queue') + '/' + (number || 1);
  return { tab: tab || 'queue', number: Number(number || 1), id: uuid.test(id) ? id : null, base };
}
function routeTo(hash) {
  if (hash === location.hash) refresh();
  else location.hash = hash;
}
function tabs() {
  const logs = ['approved', 'rejected'].includes(route.tab);
  current($('#history'), logs);
  for (const key of Object.keys(statuses)) current($('#' + key), route.tab === key);
  $('.switch').hidden = !logs;
  $('#list-heading').textContent = logs ? '검수 이력' : labels[statuses[route.tab]];
  if (!page) {
    document.querySelectorAll('nav span, .switch span').forEach(node => { node.textContent = ''; });
    return;
  }
  const { REVIEW_PENDING: waiting, APPROVED: yes, REJECTED: no } = page.counts;
  $('#queue span').textContent = waiting;
  $('#approved span').textContent = yes;
  $('#rejected span').textContent = no;
  $('#history span').textContent = yes + no;
  $('#history').href = yes === 0 && no > 0 ? '#rejected/1' : '#approved/1';
  $('#all span').textContent = waiting + yes + no;
}
function visible() {
  const normal = str => str.toLowerCase().replace(/[\s·#]/g, '');
  const query = normal(search.value);
  return page.items.filter(r => normal([r.concept, r.preview, r.requestId].join(' ')).includes(query));
}
function renderRows() {
  const result = visible();
  const scroll = rows.scrollTop;
  rows.replaceChildren();
  if (!result.length) {
    rows.append(search.value
      ? message('검색 결과가 없습니다', '현재 페이지 안에서만 검색합니다.', button('검색 지우기', 'text', clearSearch))
      : message('목록이 비어 있습니다', null, route.tab !== 'all' && link('전체 요청 보기', '#all/1', 'text')));
  }
  for (const r of result) {
    const title = el('strong', '', r.concept);
    const meta = el('small', '', '#' + r.requestId.slice(0, 8) + ' · ' + r.questionCount + '문항');
    const info = el('span', 'row-content', title, el('span', 'preview', r.preview), meta);
    const item = link(info, route.base + '/' + r.requestId, 'row');
    item.prepend(picture(subject(r.concept)));
    item.append(route.tab === 'all' ? badge(r.status) : el('span', 'chevron', '›'));
    item.title = stamp(r.requestedAt) + ' 요청';
    current(item, r.requestId === selected);
    rows.append(item);
  }
  rows.scrollTop = scroll;
}
function pagination() {
  const pages = $('#pages');
  pages.replaceChildren();
  if (!page.total) return;
  const n = route.number;
  const end = Math.ceil(page.total / limit);
  const to = target => '#' + route.tab + '/' + target;
  if (n > 1) pages.append(link('‹ 이전', to(n - 1), 'text'));
  pages.append(el('small', '', n + ' / ' + end + ' 페이지 · 총 ' + page.total + '건'));
  if (n < end) pages.append(link('다음 ›', to(n + 1), 'text'));
}
function clearSearch() {
  search.value = '';
  renderRows();
  search.focus();
}
function showDetail(...content) {
  detail.replaceChildren(link('‹ 목록으로', route.base, 'back'), ...content);
  detail.scrollTop = 0;
}
async function refresh() {
  if (saving) return;
  if (dialog.open) dialog.close();
  read?.abort();
  read = new AbortController();
  const signal = read.signal;
  const next = readRoute();
  const newPage = next.base !== route?.base;
  const keepPage = !newPage && page && next.id !== route.id;
  if (newPage) {
    search.value = '';
    rows.scrollTop = 0;
  }
  route = next;
  selected = route.id;
  $('main').classList.toggle('reading', !!selected);
  showDetail(message('문항을 불러오는 중입니다'));
  if (!keepPage) {
    page = null;
    tabs();
    search.disabled = true;
    rows.replaceChildren(message('목록을 불러오는 중입니다'));
    $('#pages').replaceChildren();
    try {
      const data = await request('?status=' + statuses[route.tab] + '&limit=' + limit +
        '&offset=' + ((route.number - 1) * limit), null, signal);
      if (signal.aborted) return;
      const valid = Array.isArray(data.items) && data.items.every(r => uuid.test(r.requestId)) &&
        Number.isInteger(data.total) && ['REVIEW_PENDING', 'APPROVED', 'REJECTED'].every(key =>
          Number.isInteger(data.counts?.[key]));
      if (!valid) throw new Error('요청 목록의 형식을 확인해 주세요.');
      if (route.number > 1 && !data.items.length) {
        location.replace('#' + route.tab + '/1' + (route.id ? '/' + route.id : ''));
        return;
      }
      page = data;
      search.disabled = false;
      tabs();
      pagination();
    } catch (error) {
      if (signal.aborted) return;
      rows.replaceChildren(failed(error));
      if (!selected) {
        showDetail(message('목록을 불러온 뒤 검수를 시작하세요.'));
        return;
      }
    }
  }
  if (page) {
    if (!selected && !mobile.matches) selected = visible()[0]?.requestId;
    renderRows();
  }
  if (!selected) {
    const empty = message('선택한 요청이 없습니다', '목록에서 확인할 요청을 선택하세요.');
    if (route.tab === 'queue' && !page?.total) {
      const done = message('대기 중인 검수가 없습니다', '접수된 문항은 이곳에 표시됩니다.',
        link('검수 이력 보기', $('#history').getAttribute('href'), 'outline'));
      done.prepend(picture('chest'));
      showDetail(done);
    } else showDetail(empty);
    if (mobile.matches) $('#list-heading').focus({ preventScroll: true });
    return;
  }
  if (route.id) detail.focus({ preventScroll: true });
  try {
    const r = await request('/' + selected, null, signal);
    if (signal.aborted) return;
    if (r.requestId !== selected || !Array.isArray(r.questions) || !['REVIEW_PENDING', 'APPROVED', 'REJECTED'].includes(r.status)) {
      throw new Error('요청 상세 정보를 다시 확인해 주세요.');
    }
    renderDetail(r);
  } catch (error) {
    if (!signal.aborted) showDetail(failed(error));
  }
}

function documentInfo(r) {
  const meta = el('div', 'meta', badge(r.status), el('small', '', stamp(r.requestedAt) + ' 요청'),
    el('small', '', r.questionCount + '문항'));
  const id = el('small', 'identifier', '요청 번호 ' + r.requestId);
  const heading = el('header', 'heading', meta, el('h2', '', r.concept), id);
  if (r.originalQuestion) {
    const original = typeof r.originalQuestion === 'string' ? r.originalQuestion : r.originalQuestion.questionText;
    if (original) heading.append(el('details', 'original', el('summary', '', '원래 문제 보기'), el('p', 'copy', original)));
  }
  return heading;
}
function receipt(r) {
  const allowed = r.status === 'APPROVED';
  const outcome = allowed ? (r.reusable ? '재사용 승인' : '요청자 전용 승인') : '반려';
  const info = allowed
    ? r.reusable ? '요청자에게 제공하며, 조건이 맞는 다른 학습자에게도 배정할 수 있습니다.'
      : '요청한 학습자만 복습 노트의 유사 문항에서 풀 수 있습니다.'
    : '이 요청에서 생성한 문항은 학습자에게 제공하지 않습니다.';
  return el('section', 'receipt ' + r.status,
    el('div', 'meta', el('h3', '', outcome), el('small', '', stamp(r.reviewedAt))),
    el('p', '', info), el('h4', '', '검수 의견'), el('p', 'copy', r.reviewComment || '등록된 의견이 없습니다.'),
    link('검수 대기 목록으로', '#queue/1', 'text'));
}
function issues(q) {
  const problems = [];
  if (q.shapeOk !== true || !Array.isArray(q.choices) || q.choices.length !== 4 ||
    q.choices.filter(c => c.isCorrect === true).length !== 1) problems.push('보기 또는 정답 구성을 확인해 주세요.');
  if (q.sourcesCurrent !== true || !q.sources?.length) problems.push('출처의 승인 상태와 최신 판본을 확인해 주세요.');
  return problems;
}
function itemView(q, index) {
  const paper = el('article', 'paper');
  if (q.learningObjective) paper.append(el('p', 'objective', el('b', '', '학습 목표'), q.learningObjective));
  paper.append(el('h3', 'question copy', el('span', '', 'Q' + (index + 1) + '. '), q.questionText));
  const choices = el('ol', 'choices');
  const ordered = [...(q.choices || [])].sort((a, b) => a.baseOrder - b.baseOrder);
  ordered.forEach((answer, i) => {
    const correct = answer.isCorrect === true;
    const content = el('div', 'choice-body', el('strong', 'copy', answer.choiceText));
    if (answer.feedbackText) content.append(el('p', 'copy', answer.feedbackText));
    const line = el('li', correct ? 'correct' : '', el('span', 'ordinal', i + 1), content);
    if (correct) line.append(el('strong', 'right-label', '✓ 정답'));
    choices.append(line);
  });
  paper.append(choices, el('section', 'explanation', el('h4', '', '해설'), el('p', 'copy', q.explanation || '해설이 없습니다.')));
  const sources = el('section', 'sources', el('h4', '', '근거 자료'));
  for (const s of q.sources || []) {
    const info = el('div', '', el('strong', '', s.title || s.documentId || '자료명 없음'),
      el('small', '', '생성 시 판본 ' + (s.generatedVersion ?? '미확인') + ' · 현재 판본 ' + (s.currentVersion ?? '미확인')));
    sources.append(el('div', 'source', picture('receipt'), info));
  }
  if (!q.sources?.length) sources.append(el('p', '', '연결된 자료가 없습니다.'));
  const problems = issues(q);
  sources.append(el('p', problems.length ? 'warning' : 'verified',
    problems.length ? problems.join(' ') : '✓ 보기 4개 · 정답 1개 · 출처 판본 일치'));
  paper.append(sources);
  return paper;
}
function renderDetail(r) {
  const pending = r.status === 'REVIEW_PENDING';
  const content = el('div', 'document', documentInfo(r));
  if (!pending) content.append(receipt(r));
  const selector = el('div', 'selector');
  const paper = el('div');
  const controls = el('footer', 'controls');
  const seen = new Set();
  const complete = r.questions.length === r.questionCount && r.questionCount > 0;
  const valid = complete && r.questions.every(q => !issues(q).length);
  const ready = typeof r.version === 'string' && r.version.length > 0 && complete;
  function select(index, scroll) {
    if (r.questions[index]) seen.add(index);
    const next = r.questions.findIndex((_, i) => !seen.has(i));
    selector.replaceChildren();
    if (r.questions.length > 1) {
      const group = el('div', 'group');
      r.questions.forEach((q, i) => {
        const tab = button((i + 1) + '번' + (seen.has(i) && i !== index ? ' ✓' : ''), '', () => select(i, true));
        tab.setAttribute('aria-pressed', i === index ? 'true' : 'false');
        group.append(tab);
      });
      selector.append(group, el('small', '', seen.size + ' / ' + r.questions.length + '문항 열람'));
    }
    paper.replaceChildren(r.questions[index] ? itemView(r.questions[index], index) : message('표시할 문항이 없습니다'));
    controls.replaceChildren();
    if (pending && !ready) {
      controls.append(el('p', 'warning', '요청 정보가 불완전합니다. 목록을 새로고침한 뒤 다시 확인하세요.'));
    } else if (pending && next !== -1) {
      controls.append(el('p', '', '이 요청의 문항을 모두 확인한 뒤 한 번에 검수합니다.'),
        button((next + 1) + '번 문항 확인하기 ›', 'primary', () => select(next, true)));
    } else if (pending) {
      const actions = el('div', 'actions',
        button('반려', 'danger', () => ask(r, 'REJECT', false)));
      if (valid) actions.append(
        button('재사용 승인', 'outline', () => ask(r, 'APPROVE', true)),
        button('요청자 전용 승인', 'primary', () => ask(r, 'APPROVE', false)));
      controls.append(el('p', valid ? '' : 'warning', valid
        ? '한 번에 ' + r.questionCount + '문항을 처리합니다. 기본 승인 범위는 요청자 전용입니다.'
        : '확인이 필요한 문항이 있어 승인할 수 없습니다.'), actions);
    } else if (index + 1 < r.questions.length) {
      controls.append(button('다음 문항 ›', 'outline', () => select(index + 1, true)));
    }
    if (scroll) {
      selector.scrollIntoView({ block: 'start' });
      selector.querySelector('[aria-pressed="true"]')?.focus({ preventScroll: true });
    }
  }
  select(0, false);
  content.append(selector, paper, controls);
  showDetail(content);
}
function validate() {
  const n = comment.value.length;
  $('#counter').textContent = n + ' / 1,000자';
  confirm.disabled = saving || !comment.value.trim() || n > 1000;
}
function ask(r, action, reusable) {
  if (saving || dialog.open || r.requestId !== selected || r.status !== 'REVIEW_PENDING') return;
  decision = { requestId: r.requestId, version: r.version, action, reusable };
  const reject = action === 'REJECT';
  const label = reject ? '반려' : reusable ? '재사용 승인' : '요청자 전용 승인';
  $('#confirm-title').textContent = label + ' 확인';
  $('#confirm-request').textContent = r.concept + ' · ' + r.questionCount + '문항 · #' + r.requestId.slice(0, 8);
  $('#confirm-info').textContent = reject ? '이 요청의 모든 문항을 반려합니다. 학습자에게 제공되지 않습니다.'
    : reusable ? '요청자에게 제공하고, 조건이 맞는 다른 학습자에게도 별도 검수 없이 배정할 수 있도록 허용합니다.'
      : '이 요청의 모든 문항을 요청자에게만 제공합니다. 다른 학습자에게는 배정하지 않습니다.';
  $('#failure').hidden = true;
  $('#recheck').hidden = true;
  $('#cancel').textContent = '취소';
  confirm.className = reject ? 'primary reject' : 'primary';
  confirm.textContent = label + ' 확정';
  confirm.hidden = false;
  comment.value = '';
  comment.readOnly = false;
  validate();
  dialog.showModal();
}
async function submit(event) {
  event.preventDefault();
  if (saving || !decision || !dialog.open || confirm.hidden || selected !== decision.requestId ||
    !comment.value.trim() || comment.value.length > 1000) return;
  const { requestId, action, reusable, version } = decision;
  saving = true;
  confirm.disabled = true;
  confirm.textContent = '처리 중…';
  comment.readOnly = true;
  $('#cancel').disabled = true;
  const expected = action === 'APPROVE' ? 'APPROVED' : 'REJECTED';
  try {
    const result = await request('/' + requestId + '/decision', {
      decision: action, reusable, version, comment: comment.value.trim()
    });
    if (result.requestId !== requestId || result.status !== expected) {
      throw new Error('처리 결과가 요청과 일치하지 않습니다.');
    }
    dialog.close();
    notify(result.questionCount + '문항을 ' + labels[expected] + '했습니다.');
    page = null;
    saving = false;
    routeTo((expected === 'APPROVED' ? '#approved/1/' : '#rejected/1/') + requestId);
  } catch (error) {
    // A lost response can mean the write succeeded. Require a fresh read before any further decision.
    decision = null;
    $('#failure').textContent = errorMessage(error) + ' 재처리 전에 현재 검수 상태를 확인하세요.';
    $('#failure').hidden = false;
    confirm.hidden = true;
    $('#cancel').textContent = '닫기';
    $('#recheck').hidden = false;
    $('#recheck').textContent = error.expired ? '다시 로그인' : '상태 다시 확인';
    $('#recheck').focus();
  } finally {
    saving = false;
    $('#cancel').disabled = false;
  }
}

$('.refresh').addEventListener('click', refresh);
search.addEventListener('input', () => {
  if (!page) return;
  rows.scrollTop = 0;
  renderRows();
});
comment.addEventListener('input', validate);
$('form').addEventListener('submit', submit);
$('#cancel').addEventListener('click', () => { if (!saving) dialog.close(); });
$('#recheck').addEventListener('click', () => {
  if ($('#recheck').textContent === '다시 로그인') location.reload();
  else dialog.close();
});
dialog.addEventListener('cancel', event => { if (saving) event.preventDefault(); });
dialog.addEventListener('close', () => {
  const mustCheck = !$('#failure').hidden;
  decision = null;
  comment.value = '';
  if (mustCheck) {
    $('#failure').hidden = true;
    page = null;
    refresh();
  }
});
window.addEventListener('hashchange', refresh);
window.addEventListener('pageshow', event => { if (event.persisted) refresh(); });
mobile.addEventListener('change', () => { if (!route.id && !dialog.open) refresh(); });
refresh();
