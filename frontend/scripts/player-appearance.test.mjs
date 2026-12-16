/** 실제 회원 응답 해석부터 캐릭터·코스튬·적 이미지 선택까지 로컬 파일로 검증합니다. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';
import { memberDecoder } from '../src/services/backend.ts';

// 화면 렌더링 의존성만 대체하고 앱의 실제 코드와 정적 PNG 경로를 사용합니다.
function load(path, modules = {}) {
  const url = new URL('../src/' + path, import.meta.url);
  const { outputText } = ts.transpileModule(readFileSync(url, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
  });
  const context = { exports: {}, require(id) {
    if (id.endsWith('.png')) return new URL(id, url).href;
    if (id in modules) return modules[id];
    if (['react/jsx-runtime', 'react-native', 'expo-image'].includes(id)) return {};
    throw new Error('알 수 없는 모듈 ' + id);
  } };
  vm.runInNewContext(outputText, context);
  return context.exports;
}

const appearance = load('constants/playerAppearance.ts', {
  './costumeImages': load('constants/costumeImages.ts'),
  './heroImage': load('constants/heroImage.ts', { '../screens/mypage/heroCatalog': load('screens/mypage/heroCatalog.ts') }),
});
const { getPlayerAppearance } = appearance;
const { battleHero, battleMonster } = load('components/game/BattleArt.tsx', {
  '../../constants/playerAppearance': appearance,
});

function checkImage(actual, path) {
  const expected = new URL('../assets/' + path + '.png', import.meta.url);
  assert.equal(actual, expected.href);
  assert.equal(readFileSync(expected).subarray(0, 8).toString('hex'), '89504e470d0a1a0a', path);
}

const jobs = { warrior: '검사', mage: '마법사', archer: '궁수' };
function member(job, outfits = []) {
  return memberDecoder({
    userId: 'fixture', nickname: '레니', email: null, level: 1, totalExp: 0,
    economyLevel: 1, economyExp: 0, coinBalance: 0, completedStageCount: 0,
    characterClass: job ? { classCode: job, name: jobs[job] } : null,
    equippedCostumes: outfits.map((item, i) => ({ itemId: String(i), ...item })),
  });
}

test('세 직업은 등록되지 않은 의상이나 이름 없는 항목 대신 현재 직업의 기본 이미지를 표시한다', () => {
  for (const [job, name] of Object.entries(jobs)) {
    for (const items of [[], [{ name: null }], [{ name: '미등록', costumeCode: 'UNKNOWN' }], [{ name: '기본 검사 의상' }]]) {
      const player = getPlayerAppearance(member(job, items));
      checkImage(player.hero, 'characters/leren_' + job);
      assert.equal(player.name, name);
      assert.equal(player.classCode, job.toUpperCase());
      assert.equal(player.costume, undefined);
    }
  }
});

test('상점 의상 9종을 코드 또는 이름으로 찾아 전투와 같은 모습과 직업을 사용한다', () => {
  const outfits = [
    ['warrior', 'GOLDEN_GUARDIAN', '황금 수호자'], ['warrior', 'EMBER_SENTINEL', '잿불 파수꾼'],
    ['warrior', 'FROST_VANGUARD', '서리 선봉대'], ['mage', 'BLUE_DAWN_ROBE', '푸른 새벽 로브'],
    ['mage', 'STARLIGHT_ROBE', '별빛 로브'], ['mage', 'TWILIGHT_ORACLE', '황혼의 현자'],
    ['archer', 'JADE_FOREST_TRACKER', '비취숲 추적자'], ['archer', 'CRIMSON_HAWK', '붉은매 사냥꾼'],
    ['archer', 'MOONLIT_RANGER', '달숲 길잡이'],
  ];
  for (const [job, code, name] of outfits) {
    for (const item of [{ name: '  ' + name + '  ' }, { costumeCode: code.toLowerCase(), name: null }]) {
      const equipped = member(job, [{ name: '기본 의상' }, { name: null }, item]);
      const player = getPlayerAppearance(equipped);
      checkImage(player.hero, 'costumes/' + code.toLowerCase());
      assert.equal(player.costume.code, code);
      assert.equal(player.classCode, job.toUpperCase());
      assert.equal(player.name, name);
      assert.deepEqual(battleHero(equipped), player);
    }
  }
});

test('의상 코드를 우선하며 직업 변경, 로그아웃과 재로그인 후 이전 모습이 남지 않는다', () => {
  const mage = member('mage', [{ costumeCode: 'STARLIGHT_ROBE', name: '푸른 새벽 로브' }]);
  for (const missing of [undefined, null, member(null)]) {
    checkImage(battleHero(mage).hero, 'costumes/starlight_robe');
    checkImage(getPlayerAppearance(member('archer')).hero, 'characters/leren_archer');
    for (const field of ['hero', 'classCode', 'costume', 'name']) assert.equal(getPlayerAppearance(missing)[field], undefined);
  }
});

test('일반과 보스를 번갈아 열어도 해당 적의 이름과 실제 이미지가 일치한다', () => {
  for (const boss of [false, true, false]) {
    const monster = battleMonster(boss);
    assert.equal(monster.name, boss ? '지식 골렘' : '선택 슬라임');
    checkImage(monster.image, boss ? 'monsters/knowledge_golem' : 'monsters/slime');
  }
});
