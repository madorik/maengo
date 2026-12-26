import { inflateRawSync } from 'node:zlib';
import { DART_CORPS, dartText, isConsolidated, isPrelimReport, isScheduleReport, parseEarningsDate, parsePrelim, type DartCorp, type EarningsDate, type Prelim } from '@maengo/core/dart';
import { mapLimit } from './limit';

// OpenDART 받기(2026-12-26, 규칙은 packages/core/src/dart.ts). 키는 무료, 하루 2만 번 안팎. 주소에 키가 들어 있어 주소를 기록에 남기지 않는다.
// 실패하면 빈 결과(일정·결과는 예전처럼 기사로만 간다)

const API = 'https://opendart.fss.or.kr/api';

/** 한 번 부를 때와 통틀어 기다리는 시간. 전자공시가 느려도 이번 주 일정·결과 만들기를 잡아먹지 않게, 넘으면 그때까지 찾은 것만 쓴다 */
const CALL_MS = 12_000;
const TOTAL_MS = 30_000;

interface Filing {
  report_nm: string;
  rcept_no: string;
  rcept_dt: string;
}

async function call(path: string, params: Record<string, string>, stop: AbortSignal): Promise<Response> {
  const res = await fetch(`${API}/${path}?${new URLSearchParams(params)}`, { signal: AbortSignal.any([AbortSignal.timeout(CALL_MS), stop]) });
  if (!res.ok) throw new Error(`DART ${path} HTTP ${res.status}`);
  return res;
}

const compact = (day: string) => day.replaceAll('-', '');
const dashed = (day: string) => day.replace(/^(\d{4})(\d{2})(\d{2})$/, '$1-$2-$3');

/** 회사 하나의 거래소 공시(from~to). 013은 '조회된 데이터 없음' */
async function filings(key: string, corp: DartCorp, from: string, to: string, stop: AbortSignal): Promise<Filing[]> {
  const out: Filing[] = [];
  for (let page = 1; page <= 3; page++) {
    const res = await call('list.json', { crtfc_key: key, corp_code: corp.code, bgn_de: compact(from), end_de: compact(to), pblntf_ty: 'I', page_count: '100', page_no: String(page) }, stop);
    const j = (await res.json()) as { status: string; message?: string; list?: Filing[]; total_page?: number };
    if (j.status === '013') break;
    if (j.status !== '000') throw new Error(`DART ${j.status} ${j.message ?? ''}`.slice(0, 80));
    out.push(...(j.list ?? []));
    if (page >= (j.total_page ?? 1)) break;
  }
  return out;
}

/** zip의 첫 파일(공시 원문은 파일 하나짜리 zip으로 온다) */
export function unzipFirst(buf: Buffer): Buffer {
  const end = buf.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  if (end < 0) throw new Error('DART 원문이 zip이 아님');
  const dir = buf.readUInt32LE(end + 16);
  const method = buf.readUInt16LE(dir + 10);
  const size = buf.readUInt32LE(dir + 20);
  const at = buf.readUInt32LE(dir + 42);
  const start = at + 30 + buf.readUInt16LE(at + 26) + buf.readUInt16LE(at + 28);
  const data = buf.subarray(start, start + size);
  return method === 0 ? data : inflateRawSync(data);
}

async function documentText(key: string, rcept: string, stop: AbortSignal): Promise<string> {
  const res = await call('document.xml', { crtfc_key: key, rcept_no: rcept }, stop);
  const raw = unzipFirst(Buffer.from(await res.arrayBuffer()));
  const utf8 = raw.toString('utf8');
  return dartText(utf8.includes('\uFFFD') ? new TextDecoder('euc-kr').decode(raw) : utf8);
}

const warn = (what: string, e: unknown) => console.warn(`[dart] ${what}`, String((e as Error)?.message ?? e).slice(0, 100));

/** from~to(이번 주)에 실적을 발표한다고 미리 알린 큰 기업. 예고는 대개 1~3주 전에 낸다. 고쳐 낸 공시가 있으면 나중 것 */
export async function earningsDates(key: string, from: string, to: string, today: string): Promise<EarningsDate[]> {
  if (!key) return [];
  const stop = AbortSignal.timeout(TOTAL_MS);
  const since = new Date(Date.parse(`${from}T00:00:00Z`) - 35 * 86_400_000).toISOString().slice(0, 10);
  const until = today < to ? today : to;
  const found = await mapLimit([...DART_CORPS], 4, async (corp): Promise<EarningsDate | null> => {
    if (stop.aborted) return null;
    try {
      const all = await filings(key, corp, since, until, stop);
      const done = all.filter((f) => isPrelimReport(f.report_nm) && isConsolidated(f.report_nm)).map((f) => dashed(f.rcept_dt));
      const list = all.filter((f) => isScheduleReport(f.report_nm)).sort((a, b) => b.rcept_no.localeCompare(a.rcept_no));
      for (const f of list.slice(0, 6)) {
        const hit = parseEarningsDate(await documentText(key, f.rcept_no, stop), dashed(f.rcept_dt));
        // 며칠 전에 실적을 이미 냈으면 뒤이은 설명회다(현대모비스 10-30 발표 뒤 11-02 설명회). 삼성전자·LG전자처럼 3주 앞서 어림값을 먼저 내는 곳은 발표가 맞다
        if (hit && done.some((d) => d < hit.date && Date.parse(hit.date) - Date.parse(d) < 14 * 86_400_000)) continue;
        if (hit && hit.date >= from && hit.date <= to) return { ...hit, name: corp.name };
      }
    } catch (e) {
      warn(`${corp.name} 실적 예고 못 읽음`, e);
    }
    return null;
  });
  return found.filter((x): x is EarningsDate => !!x);
}

/** from~to에 나온 잠정실적 공시(연결 먼저, 그다음 나중 것). 없으면 null */
export async function prelimResult(key: string, corp: DartCorp, from: string, to: string): Promise<{ prelim: Prelim; url: string } | null> {
  if (!key) return null;
  const stop = AbortSignal.timeout(TOTAL_MS);
  try {
    const list = (await filings(key, corp, from, to, stop)).filter((f) => isPrelimReport(f.report_nm)).sort((a, b) => Number(isConsolidated(b.report_nm)) - Number(isConsolidated(a.report_nm)) || b.rcept_no.localeCompare(a.rcept_no));
    for (const f of list.slice(0, 3)) {
      const prelim = parsePrelim(await documentText(key, f.rcept_no, stop));
      if (prelim) return { prelim, url: `https://dart.fss.or.kr/dsaf001/main.do?rcpNo=${f.rcept_no}` };
    }
  } catch (e) {
    warn(`${corp.name} 잠정실적 못 읽음`, e);
  }
  return null;
}
