# 혜택노트

정부지원금·세금 환급·생활 혜택 정보 블로그. Claude가 매일 글 초안을 PR로 올리고, 운영자가 머지하면 GitHub Pages에 게시됩니다.

## 명령

```
node scripts/check.mjs   # 글 규칙 점검
node scripts/build.mjs   # dist/ 빌드
```

## 처음 한 번 설정

1. GitHub에 `blogs` 저장소를 만들고 이 폴더를 푸시합니다.
2. 저장소 Settings → Pages → Source를 **GitHub Actions**로 바꿉니다.
3. `site.config.json`의 `url`이 실제 주소(`https://<아이디>.github.io/blogs`)와 같은지 확인합니다.
4. [Google Search Console](https://search.google.com/search-console)과 [네이버 서치어드바이저](https://searchadvisor.naver.com)에 사이트를 등록하고, 받은 인증 코드를 `site.config.json`의 `verification`에 넣은 뒤 `sitemap.xml`을 제출합니다.
5. 글이 20~30편 쌓이면 Google AdSense를 신청하고, 받은 `ca-pub-...` ID를 `adsenseClient`에 넣습니다.

## 매일 운영

예약 작업이 `CLAUDE.md`의 "매일 하는 일"대로 점검하고 새 글 PR을 엽니다. PR을 읽고, 확신이 없다고 적힌 부분을 확인한 뒤 머지하면 몇 분 안에 게시됩니다.
