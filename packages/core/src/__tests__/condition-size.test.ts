import assert from 'node:assert/strict';
import { test } from 'node:test';
import { withConditionSize } from '../condition-size';

const SOURCE = '한국은행은 금리가 0.25%p 오르면 자영업자의 연간 이자 부담이 1조 9천억 원 늘고, 1인당 60만 원 는다고 추산했어요.';

test('숫자의 조건에 크기가 빠지면 소식의 크기를 넣는다(2026-12-27 일요일 오후 연습)', () => {
  assert.equal(withConditionSize('자영업자 대출 1,097조 원, 금리 오르면 이자 1.9조 원 증가', SOURCE), '자영업자 대출 1,097조 원, 금리 0.25%p 오르면 이자 1.9조 원 증가');
  assert.equal(
    withConditionSize('자영업자 대출 금리가 오를 경우 연간 이자 부담이 1조 9천억 원 늘어날 것으로 한국은행이 추산했습니다.', SOURCE, { spoken: true }),
    '자영업자 대출 금리가 0.25%포인트 오를 경우 연간 이자 부담이 1조 9천억 원 늘어날 것으로 한국은행이 추산했습니다.',
  );
});

test('크기가 이미 있거나, 뒤에 숫자가 없거나, 소식의 크기가 하나가 아니면 그대로', () => {
  for (const t of ['금리 0.25%p 오르면 이자 1.9조 원 증가', '금리가 오르면 취약한 자영업자의 부담이 커집니다.', '금리가 오르면 부담이 커집니다. 대출은 1,097조 원입니다.', '금리 내리면 이자 1.9조 원 감소'])
    assert.equal(withConditionSize(t, SOURCE), t);
  assert.equal(withConditionSize('금리 오르면 이자 1.9조 원 증가', `${SOURCE} 금리가 0.5%p 오르면 3조 8천억 원 늘어요.`), '금리 오르면 이자 1.9조 원 증가');
  assert.equal(withConditionSize('유가 오르면 물가 0.2% 상승', '유가가 10% 상승하면 물가가 0.2% 오른다'), '유가 10% 오르면 물가 0.2% 상승');
});
