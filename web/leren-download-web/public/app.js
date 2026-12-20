/* 공개용 API나 계정 없이 동작하는 소개 페이지입니다. 다운로드만 기존 Expo APK로 연결합니다. */
'use strict';
const find = (selector, root = document) => root.querySelector(selector);
const all = (selector, root = document) => Array.from(root.querySelectorAll(selector));
const setText = (selector, text) => { find(selector).textContent = text; };
function selectOne(buttons, selected) {
  buttons.forEach((button, i) => button.setAttribute('aria-pressed', String(i === selected)));
}

const menu = find('.menu');
const nav = find('#nav');
function toggleMenu(open) {
  nav.classList.toggle('open', open);
  menu.setAttribute('aria-expanded', String(open));
  menu.setAttribute('aria-label', open ? '메뉴 닫기' : '메뉴 열기');
  find('use', menu).setAttribute('href', open ? '#i-close' : '#i-menu');
}
menu.addEventListener('click', () => toggleMenu(!nav.classList.contains('open')));
document.addEventListener('click', event => {
  if (!menu.contains(event.target) && nav.classList.contains('open')) toggleMenu(false);
});
document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && nav.classList.contains('open')) {
    toggleMenu(false);
    menu.focus();
  }
});
const sections = all('main>section');
const menuItems = all('#nav a');
const motion = matchMedia('(prefers-reduced-motion: reduce)');
const dock = find('footer .wide');
const usableBottom = () => Math.min(innerHeight, dock.getBoundingClientRect().top) - 12;

// 섹션 링크의 실제 주소와 뒤로 가기를 유지하면서 브라우저에 관계없이 같은 가감속을 적용합니다.
let scrollFrame = 0;
function stopTravel() {
  cancelAnimationFrame(scrollFrame);
  scrollFrame = 0;
}
function travel(target) {
  stopTravel();
  const from = window.scrollY;
  const offset = find('.top').getBoundingClientRect().height + (parseFloat(getComputedStyle(target).scrollMarginTop) || 0);
  const maxY = Math.max(0, document.documentElement.scrollHeight - document.documentElement.clientHeight);
  const to = Math.max(0, Math.min(maxY, from + target.getBoundingClientRect().top - offset));
  const delta = to - from;
  const duration = Math.min(580, 250 + Math.abs(delta) * .1);
  const start = performance.now();
  function step(time) {
    const part = motion.matches ? 1 : Math.min(1, Math.max(0, (time - start) / duration));
    const eased = part * part * (3 - 2 * part);
    window.scrollTo(0, from + delta * eased);
    scrollFrame = part < 1 ? requestAnimationFrame(step) : 0;
  }
  if (motion.matches || Math.abs(delta) < 2) window.scrollTo(0, to);
  else scrollFrame = requestAnimationFrame(step);
}
// 사용자가 움직이기 시작하면 즉시 제어권을 돌려줍니다.
for (const type of ['wheel','touchstart','pointerdown','keydown','popstate','hashchange']) {
  window.addEventListener(type, stopTravel, {passive:true});
}
all('a[href^="#"]').forEach(link => link.addEventListener('click', event => {
  if (event.defaultPrevented || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
  const target = document.getElementById(link.hash.slice(1));
  if (!target) return;
  event.preventDefault();
  if (nav.classList.contains('open')) toggleMenu(false);
  if (location.hash !== link.hash) {
    try { history.pushState(null, '', link.hash); }
    catch { location.hash = link.hash; return; }
  }
  target.setAttribute('tabindex','-1');
  target.focus({preventScroll:true});
  travel(target);
}));

// 고정 메뉴 뒤로 밀려난 해설과 키보드 포커스를 다시 보이는 위치에 놓습니다.
function revealEnd(element) {
  const box = element.getBoundingClientRect();
  const top = find('.top').getBoundingClientRect().bottom + 12;
  const gap = Math.min(box.bottom - usableBottom(), box.top - top);
  if (gap > 1) window.scrollBy({top:gap, behavior:motion.matches ? 'auto' : 'smooth'});
}
document.addEventListener('focusin', event => {
  if (!event.target.matches('main :is(button,summary,a,input):focus-visible')) return;
  const box = event.target.getBoundingClientRect();
  const top = find('.top').getBoundingClientRect().bottom + 6;
  if (box.top < top) window.scrollBy(0, box.top - top);
  else if (box.bottom > usableBottom()) window.scrollBy(0, box.bottom - usableBottom());
});
function highlightSection() {
  const current = sections.filter(el => el.getBoundingClientRect().top < innerHeight * .42).pop();
  const end = Math.ceil(scrollY + innerHeight) >= document.documentElement.scrollHeight - 5;
  const guide = find('#install').getBoundingClientRect();
  const atGuide = guide.bottom > find('.top').getBoundingClientRect().bottom &&
    (guide.top < innerHeight * .55 || (end && guide.top < innerHeight));
  menuItems.forEach(link => {
    if (link.hash === '#' + (atGuide ? 'install' : current?.id) && scrollY > 60) link.setAttribute('aria-current', 'location');
    else link.removeAttribute('aria-current');
  });
}
window.addEventListener('scroll', highlightSection, {passive:true});
window.addEventListener('resize', highlightSection);
all('.release-panel details').forEach(panel => panel.addEventListener('toggle',highlightSection));
highlightSection();

/* 지도, 지역 카드와 캐릭터 위치가 한 번에 바뀌도록 선택한 번호를 공유합니다. */
const markers = all('.landmark');
const player = find('.player');
let regionIndex = 0;
function showRegion(index) {
  regionIndex = (index + markers.length) % markers.length;
  const marker = markers[regionIndex];
  const region = window.LEREN_REGIONS[regionIndex];
  selectOne(markers, regionIndex);
  player.style.left = marker.style.getPropertyValue('--x');
  player.style.top = marker.style.getPropertyValue('--y');
  setText('#region-number', String(regionIndex + 1).padStart(2, '0'));
  for (const key of ['name','subject','teaser','lesson']) {
    setText(key === 'name' ? '#region-name' : '#' + key, region[key]);
  }
}
markers.forEach((marker, i) => marker.addEventListener('click', () => showRegion(i)));
find('.region-card .back').onclick = () => showRegion(regionIndex - 1);
find('.region-card .forward').onclick = () => showRegion(regionIndex + 1);
showRegion(0);

/* 간단한 한 문항 체험이며 앱의 진행 상황, 보상에는 영향을 주지 않습니다. */
const party = all('.party button');
const game = find('.game');
const answers = all('.answers button');
const replay = find('#replay');
party.forEach((button, i) => button.addEventListener('click', () => {
  selectOne(party, i);
  find('#fighter').src = find('img', button).src;
  find('#fighter').alt = button.textContent;
}));
answers.forEach((answer, i) => answer.addEventListener('click', () => {
  const won = i === 1;
  game.classList.toggle('won', won);
  setText('#hp', won ? 'HP 0 / 1' : 'HP 1 / 1');
  answers.forEach(button => { button.disabled = true; });
  answer.classList.add(won ? 'correct' : 'incorrect');
  setText('.response', won
    ? '정답이에요! 영화를 보느라 포기한 산책의 즐거움이 기회비용이에요.'
    : '다시 생각해 볼까요? 영화가 무료여도 그 시간에 할 수 있었던 다른 활동은 포기해야 해요.');
  replay.hidden = false;
  replay.focus({preventScroll:true});
  // 작은 화면에서 답을 눌렀을 때 아래에 추가된 해설과 다시 풀기를 바로 보여 줍니다.
  revealEnd(find('.response'));
  revealEnd(replay);
}));
replay.addEventListener('click', () => {
  answers.forEach(button => {
    button.disabled = false;
    button.classList.remove('correct', 'incorrect');
  });
  game.classList.remove('won');
  setText('#hp', 'HP 1 / 1');
  setText('.response', '');
  replay.hidden = true;
  answers[0].focus({preventScroll:true});
});

/* 아래 문구는 개념 설명을 위한 예시입니다. 실제 AI 질문 횟수는 사용하지 않습니다. */
const examples = [
  {
    ask:'기회비용이 뭔가요?',
    reply:'무언가를 선택할 때 포기한 것 중 가장 가치 있는 것이에요. 한 시간 동안 독서 대신 산책을 했다면, 독서에서 얻을 수 있었던 즐거움이 기회비용이죠.',
    source:'기회비용과 선택 가능한 대안',
    excerpt:'여러 가지 중 하나만 고를 수 있다면, 포기한 대안의 가치를 모두 더하지 않아요. 그중 가장 좋은 대안 하나와 비교해요.'
  },
  {
    ask:'화폐에는 어떤 기능이 있나요?',
    reply:'돈으로 빵을 사면 교환의 매개, 빵과 우유의 가격을 비교하면 가치의 척도, 다음 주에 쓰려고 돈을 모아 두면 가치의 저장 기능을 쓰는 거예요.',
    source:'화폐의 세 기능',
    excerpt:'화폐는 거래할 때 값을 치르고, 서로 다른 상품의 가치를 같은 단위로 나타내고, 지금의 구매력을 나중으로 옮기는 역할을 해요.'
  }
];
const topics = all('.topics button');
function showExample(i) {
  selectOne(topics, i);
  find('.reply details').open = false;
  for (const [key,text] of Object.entries(examples[i])) setText('#' + key, text);
}
function fadeContent(element) {
  if (motion.matches || !element.animate) return;
  element.animate([{opacity:.4,transform:'translateY(5px)'},{opacity:1,transform:'none'}], {duration:220,easing:'ease-in-out'});
}
topics.forEach((button,i) => button.onclick = () => {
  showExample(i);
  fadeContent(find('.conversation'));
  revealEnd(find('.chat'));
});
showExample(0);

// 펼치기와 접기는 브라우저가 처리하고, 사용자가 연 답변만 화면 안으로 옮깁니다.
all('#faq details,.reply details').forEach(row => {
  const summary = find('summary',row);
  summary.addEventListener('click', () => requestAnimationFrame(() => {
    if (row.open) {
      fadeContent(find('p',row));
      revealEnd(row);
    }
    highlightSection();
  }));
});

// 하단 고정 바에서 선택한 문서가 먼저 열리고, 본문만 독립적으로 스크롤됩니다.
const policy = find('#policy');
const tabs = all('.policy-tabs button',policy);
function selectPolicy(index) {
  selectOne(tabs,index);
  tabs.forEach((button,i) => { document.getElementById(button.getAttribute('aria-controls')).hidden = i !== index; });
  setText('#policy-title',tabs[index].textContent);
  find('.policy-scroll',policy).scrollTop = 0;
}
tabs.forEach((button,i) => button.onclick = () => selectPolicy(i));
all('footer [data-policy]').forEach(button => {
  button.onclick = () => {
    selectPolicy(button.dataset.policy === 'privacy' ? 0 : 1);
    policy.showModal();
  };
});
find('.policy-end button').onclick = () => policy.close();

// 첫 화면과 다운로드 카드에서 같은 설치 QR을 보여 줍니다.
all('.qr-open').forEach(button => button.onclick = () => find('#qr').showModal());

const gallery = find('#gallery');
const screens = all('.screens img');
let screenIndex = 0;
function showScreen(index) {
  screenIndex = (index + screens.length) % screens.length;
  screens.forEach((screen,i) => { screen.hidden = i !== screenIndex; });
  setText('#gallery .pager span', screens[screenIndex].alt + '  ·  ' + (screenIndex + 1) + ' / ' + screens.length);
}
find('.phone').onclick = () => { showScreen(0); gallery.showModal(); };
find('.back',gallery).onclick = () => showScreen(screenIndex - 1);
find('.forward',gallery).onclick = () => showScreen(screenIndex + 1);
gallery.addEventListener('keydown', e => {
  if (e.key === 'ArrowLeft') showScreen(screenIndex - 1);
  if (e.key === 'ArrowRight') showScreen(screenIndex + 1);
});
all('dialog').forEach(dialog => {
  find('.dismiss',dialog).onclick = () => dialog.close();
  dialog.addEventListener('click', event => {
    if (event.target !== dialog) return;
    const r = dialog.getBoundingClientRect();
    if (event.clientX < r.left || event.clientX > r.right || event.clientY < r.top || event.clientY > r.bottom) dialog.close();
  });
});
