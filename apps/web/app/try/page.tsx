import { redirect } from "next/navigation";

// 로그인 없이 둘러보기(2026-11-07~11-28)는 2026-11-29 사용자 '로그인 없이 둘러보기 제거해'로 없앴다(맹고-문서/둘러보기.md).
// 예전 글·광고·쇼츠 댓글에 남은 /try 주소는 출처 표시(UTM)를 그대로 붙여 소개 페이지로 보낸다
export default async function TryPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(await searchParams)) for (const x of [v].flat()) if (x != null) q.append(k, x);
  redirect(q.size ? `/?${q}` : "/");
}
