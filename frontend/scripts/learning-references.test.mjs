/** 공통 근거 열람 화면의 실제 JSX와 동작을 검증합니다. 키보드·외부 링크·본문 조회만 대역을 씁니다. */
import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import ts from 'typescript';

const code = ts.transpileModule(readFileSync(new URL('../src/components/game/LearningReferences.tsx', import.meta.url), 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
}).outputText;

const paragraphs = ['첫 문장', '둘째 문장', '셋째 문장', '근거 문장', '마지막 문장'].map((text, i) =>
  ({ id: 'p' + i, text, highlighted: i === 3 }));
const material = { documentId: 'test', title: '기회비용', paragraphs, references: [] };
const citation = { publisher: '자료 기관', title: '자료 제목', url: 'https://example.org/record', attribution: '기관 표시', changes: '요약' };

function reader(t, sources) {
  const openURL = t.mock.fn();
  const dismiss = t.mock.fn();
  const state = [];
  let index = 0;
  const jsx = (type, props) => ({ type, props });
  const modules = {
    'react/jsx-runtime': { jsx, jsxs: jsx },
    react: { useState: initial => {
      const i = index++;
      return [state[i] ??= initial, value => { state[i] = value; }];
    } },
    'react-native': { Linking: { openURL }, Keyboard: { dismiss }, StyleSheet: { create: s => s } },
    '../../constants/theme': { COLORS: {}, TYPOGRAPHY: {} },
    '../../services/learningSources': { resolveLearningSources: list => list.filter(item => item.paragraphs) },
    '../ui/BottomSheet': { __esModule: true, default: 'sheet' },
  };
  const context = { exports: {}, require: key => modules[key] ?? {}, URL };
  vm.runInNewContext(code, context);
  // 실제 화면에 보여 주는 미리보기 또는 전체 본문만 따라갑니다.
  function render(full = false) {
    index = 0;
    const nodes = [];
    function visit(node) {
      if (Array.isArray(node)) return node.forEach(visit);
      if (!node?.props) return;
      if (typeof node.type === 'function') return visit(node.type(node.props));
      nodes.push(node.props);
      visit(node.type === 'sheet' && !full ? node.props.preview : node.props.children);
    }
    visit(context.exports.default({ sources }));
    return nodes;
  }
  return { render, dismiss, openURL };
}

test('연결 가능한 문서가 없으면 빈 영역도 표시하지 않는다', t => {
  assert.deepEqual(reader(t, []).render(), []);
});

test('열람할 수 없는 자료의 중복 제목은 한 번만 읽기 전용으로 남기며 내부 ID는 보여 주지 않는다', t => {
  const old = { documentId: 'old', title: '자료 이전 버전' };
  const nodes = reader(t, [old, old, { documentId: 'internal', title: 'internal' }]).render();
  const text = nodes.flatMap(p => p.children).filter(value => typeof value === 'string');
  assert.equal(text.filter(value => value === old.title).length, 1);
  assert.ok(!text.includes('internal'));
  assert.ok(!nodes.some(p => p.onPress));
});

test('선택한 자료의 강조 구절은 미리보기에서 바로 보이고 자체 자료에는 외부 링크가 없다', t => {
  const ui = reader(t, [material]);
  ui.render().find(p => p.accessibilityLabel === '기회비용').onPress();
  assert.equal(ui.dismiss.mock.callCount(), 1);
  const preview = ui.render();
  assert.ok(preview.some(p => p.children === '근거 문장' && p.style.backgroundColor));
  assert.ok(!preview.some(p => p.children === '첫 문장'));
  const full = ui.render(true);
  assert.ok(full.some(p => p.children === '첫 문장'));
  assert.ok(full.some(p => p.children === 'Leren 자체 학습 자료'));
  assert.ok(!full.some(p => p.accessibilityRole === 'link'));
  full.find(p => p.onClose).onClose();
  assert.ok(!ui.render().some(p => p.onClose));
});

test('선택한 외부 자료의 기관과 이용 표기를 읽은 뒤 HTTPS 링크를 누를 때만 외부로 이동한다', async t => {
  const second = { ...material, documentId: 'ref', title: '화폐', references: [
    citation, { ...citation, url: 'file:///private' }, { ...citation, url: 'https://user@example.org/' },
  ] };
  const ui = reader(t, [material, second]);
  ui.render().find(p => p.accessibilityLabel === '화폐').onPress();
  const full = ui.render(true);
  for (const text of ['자료 기관', '자료 제목', '기관 표시', '요약']) assert.ok(full.some(p => p.children === text));
  const links = full.filter(p => p.accessibilityRole === 'link');
  assert.equal(links.length, 1);
  assert.equal(ui.openURL.mock.callCount(), 0);
  await links[0].onPress();
  assert.equal(ui.openURL.mock.callCount(), 1);
  assert.equal(ui.openURL.mock.calls[0].arguments[0], citation.url);
});
