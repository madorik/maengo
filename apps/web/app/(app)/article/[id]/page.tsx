import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { ArticleView } from "@/components/article/ArticleView";
import { kstDate } from "@maengo/core/kst";
import { personalOn, pickQuestion } from "@/lib/context";
import { articleInsight } from "@/lib/server/article-insight";
import { findFeedItem } from "@/lib/server/feed";
import { mergedInto } from "@/lib/server/merged";
import { getUserContext } from "@/lib/server/user-context";
import { articleToken, decodeArticleToken } from "@/lib/server/share-token";
import { requireProfile } from "@/lib/server/session";

// 주소의 [id]는 소식 번호가 아니라 토큰(/article/<token>, 2026-11-08 사용자: 글 번호가 주소에 보이지 않게).
// 숫자 주소는 404. 다만 홈 화면 위젯(앱 1.3, 소식 번호로 연다)에서 온 것(?from=widget)만 그 사람이 받은 소식이면 토큰 주소로 넘긴다.
type Props = { params: Promise<{ id: string }>; searchParams: Promise<{ from?: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const id = decodeArticleToken((await params).id);
  const found = id ? await findFeedItem(await requireProfile(), id) : null;
  return { title: found?.item.title ?? "소식" };
}

// 오늘 글이든 보관함의 지난 글이든, 이 사용자가 받은 적 있는 글만 연다
export default async function ArticlePage({ params, searchParams }: Props) {
  const raw = (await params).id;
  const profile = await requireProfile();
  const id = decodeArticleToken(raw);
  if (!id) {
    const { from } = await searchParams;
    const asked = from === "widget" && /^\d{1,12}$/.test(raw) ? Number(raw) : null;
    // 위젯에 남아 있던 소식이 그사이 다른 묶음으로 합쳐졌으면 남긴 소식으로(2027-01-02)
    const mine = asked && ((await findFeedItem(profile, asked)) ? asked : await mergedInto(asked));
    if (mine && (mine === asked || (await findFeedItem(profile, mine)))) {
      redirect(`/article/${articleToken(mine)}?from=widget`);
    }
    notFound();
  }
  const [found, ctx] = await Promise.all([findFeedItem(profile, id), getUserContext(profile.id).catch(() => ({}))]);
  if (!found) {
    // 받은 뒤 같은 소식으로 합쳐졌으면 남긴 소식으로 넘긴다(열어 둔 글 주소·공유·위젯, 2027-01-02)
    const kept = await mergedInto(id);
    if (kept && (await findFeedItem(profile, kept))) redirect(`/article/${articleToken(kept)}`);
    notFound();
  }
  // 이 소식과 관계있고 아직 모르는 내 맞춤 정보 질문(기사 아래 작은 줄, 하루에 하나, 2026-11-11)
  const day = kstDate();
  const personal = personalOn(ctx);
  const question = personal ? pickQuestion(ctx, [found.item], day) : null;
  // 이 소식이 든 이슈 분석 조각(기사 G: 숫자로 보면·나에게 주는 영향·이어서 볼 일정). 이미 만든 인사이트만 읽고, 못 읽으면 없이 연다
  const insight = await articleInsight(profile.id, found.item, personal).catch(() => null);
  return <ArticleView key={id} item={found.item} isToday={found.isToday} question={question} day={day} insight={insight} />;
}
