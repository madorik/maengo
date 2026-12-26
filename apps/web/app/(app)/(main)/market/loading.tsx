// 증시로 옮길 때 바로 보이는 뼈대: 남색 머리와 줄 자리
export default function Loading() {
  return (
    <div className="mx-auto max-w-[640px]" role="status" aria-label="증시 불러오는 중">
      <div className="h-[430px] bg-[#1F2340]" />
      <div className="px-5 pt-6">
        {[0, 1, 2, 3, 4].map((i) => (
          <div key={i} className="my-4 h-5 animate-pulse rounded bg-snow" />
        ))}
      </div>
    </div>
  );
}
