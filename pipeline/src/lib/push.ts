import { check, db } from './db';
import { env } from './env';
import { errorNote, failureCodes, fcmReady, sendPush, type PushMessage, type PushOutcome } from './fcm';
import { mapLimit } from './limit';

// 한 사람의 모든 기기로 푸시를 보낸다(배송 알림, 체험 끝 알림). 그 토큰 문제로 실패한 토큰만 지운다(lib/fcm.ts classifyFcmError).

export type UserPushResult =
  | { status: 'sent' }
  /** 보낼 기기가 없다(토큰 없음·모두 죽은 토큰·FCM 설정 없음) */
  | { status: 'no_device'; note: string }
  /** 잠깐의 실패(429·5xx·인증·네트워크): 잠시 뒤 다시 보내 볼 만하다 */
  | { status: 'retry'; note: string }
  /** 다시 보내도 같은 실패(APNs 인증 키 없음·메시지 모양 등). 토큰은 둔다 */
  | { status: 'error'; note: string };

/** 받은 알림 목록에서 다시 보는 기간(이보다 오래된 줄은 보낼 때 지운다). 2026-12-04 사용자 '보관기간 14일이야': 30일 → 14일 */
const KEEP_DAYS = 14;

/**
 * 받은 알림 목록(notifications, 2026-12-02 사용자 '내가 받은 알림 목록에서 다시 볼 수 있게')에 남긴다. 한 기기라도 보냈을 때만.
 * 남기지 못해도(표가 아직 없는 등) 알림 보내기는 그대로 성공으로 둔다
 */
async function rememberNotification(userId: string, msg: PushMessage): Promise<void> {
  try {
    const { error } = await db.from('notifications').insert({ user_id: userId, title: msg.title, body: msg.body, path: msg.path });
    if (error) throw new Error(error.message);
    await db.from('notifications').delete().eq('user_id', userId).lt('created_at', new Date(Date.now() - KEEP_DAYS * 86_400_000).toISOString());
  } catch (e) {
    console.warn(`[push] 받은 알림 남기기 실패: ${String((e as Error).message ?? e).slice(0, 120)}`);
  }
}

export async function pushToUser(userId: string, msg: PushMessage): Promise<UserPushResult> {
  const tokens = (check(await db.from('device_tokens').select('token').eq('user_id', userId), 'device_tokens') as { token: string }[]).map((t) => t.token);
  if (!tokens.length) return { status: 'no_device', note: '등록된 기기 없음' };
  if (!fcmReady()) return { status: 'no_device', note: 'FCM 서비스 계정 없음' };
  let thrown = '';
  const results = await mapLimit(tokens, 5, (t) =>
    sendPush(t, msg, env.siteUrl).catch((e): PushOutcome => {
      // 인증(접근 토큰 받기)·네트워크 실패는 던진다: 잠깐의 실패로 본다
      thrown = String((e as Error).message ?? e).slice(0, 120);
      return { result: 'retry' };
    }),
  );
  const kinds = results.map((r) => r.result);
  const dead = tokens.filter((_, i) => kinds[i] === 'dead');
  if (dead.length) await db.from('device_tokens').delete().in('token', dead);
  if (kinds.includes('ok')) {
    await rememberNotification(userId, msg);
    return { status: 'sent' };
  }
  if (kinds.includes('retry')) return { status: 'retry', note: thrown || `FCM 잠깐 실패(${failureCodes(results, 'retry') || '429·5xx·인증'})` };
  if (kinds.includes('error')) return { status: 'error', note: errorNote(failureCodes(results, 'error')) };
  return { status: 'no_device', note: '살아 있는 기기 토큰 없음' };
}
