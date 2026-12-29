import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import * as ask from '../alert-ask';

/** 알림을 묻는 자리. 새로 만들면 여기에도 넣는다 */
const PLACES = [
  'components/today/FeatureTour.tsx',
  'components/app/AppPushOffer.tsx',
  'components/app-install/WebAppNudges.tsx',
  'components/report/ReportAppHint.tsx',
  'components/premium/PremiumTour.tsx',
  'app/join/JoinView.tsx',
];
const COMMUTE = /출근길|퇴근길|출퇴근/;

test('알림을 묻는 글에는 출근길·퇴근길도 시각도 없다', () => {
  const texts = Object.values(ask).flatMap((v) => (typeof v === 'string' ? [v] : Object.values(v)));
  assert.ok(texts.length >= 8);
  for (const t of texts) assert.doesNotMatch(t, new RegExp(`${COMMUTE.source}|\\d+시|오전|오후`), t);
});

test("묻는 자리는 모두 '네, 알려주세요'로 답하고, 묻는 줄에 출근길·퇴근길을 넣지 않는다", () => {
  for (const path of PLACES) {
    const code = readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8')
      .split('\n')
      .filter((l) => !/^\s*(\/\/|\*|\/\*|\{\/\*)/.test(l));
    assert.ok(code.some((l) => l.includes('ALERT_YES')), path);
    assert.ok(!code.some((l) => l.includes('네, 받을게요')), path);
    for (const l of code.filter((l) => /알려 드릴까요|ALERT_/.test(l))) assert.doesNotMatch(l, new RegExp(`${COMMUTE.source}|slotName|notifyLabel`), `${path}: ${l.trim()}`);
  }
});
