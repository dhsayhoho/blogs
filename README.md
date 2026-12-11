# 혜택노트

https://infonote-dd.github.io

정부지원금·세금 환급·생활 혜택 정보 블로그. Claude가 매일 점검·노출 보완·새 글 초안을 PR로 올리고, 운영자가 머지하면 GitHub Pages에 게시됩니다.

## 명령

```
node scripts/check.mjs   # 글 규칙 점검
node scripts/build.mjs   # dist/ 빌드
```

## 구조

- `content/posts/`: 글, `content/pages/`: 고정 페이지, `content/topics.md`: 쓸 주제
- `static/`: 사이트 맨 위에 그대로 올라가는 파일 (네이버 확인 파일, 대표 이미지)
- `.claude/settings.json`: 글 파일을 고칠 때마다 점검을 자동 실행하는 훅
- `CLAUDE.md`: 매일 작업 순서와 글·검색 노출 규칙

## 매일 운영

예약 작업이 매일 오전 7시 `CLAUDE.md`의 "매일 하는 일"대로 실행되어 PR을 열고, 검사를 통과하면 직접 머지해 게시합니다. 배포가 끝나면 `scripts/indexnow.mjs`가 바뀐 글 주소를 네이버와 IndexNow 검색엔진에 자동으로 알립니다 (키 파일: `static/<indexnowKey>.txt`). 게시된 글의 사실 검증 표는 머지된 PR에서 볼 수 있습니다.
