# SEO: tận dụng tín hiệu "mẫu thiệp báo hỷ online"

## Context
Search Console (28 ngày): trang `/templates/bao-hy` có click đầu tiên từ query "mẫu thiệp báo hỷ online", nhưng Google vẫn hiện URL domain cũ `taothiepcuoi.raystudio.com.vn` với title cũ ("Mẫu Báo Hỷ | MỘC Wedding"). Redirect 308 từ domain cũ sang `taothiepcuoimienphi` đã deploy ngày 2026-10-20 (`fc892561`), nhưng Google chưa gộp xong. Mục tiêu:
1. Mỗi trang mẫu khớp intent "mẫu thiệp X online miễn phí".
2. Dựng cụm nội dung "thiệp báo hỷ": trang mẫu, FAQ, bài blog và link nội bộ. Mỗi trang giữ một intent: trang mẫu nhắm "mẫu thiệp báo hỷ online", bài blog nhắm "thiệp báo hỷ là gì / cách ghi".
3. Checklist việc làm tay trong Search Console.

Chủ dự án đã chọn cả 4 hướng.

Ràng buộc:
- Copy của 4 landing giữ đúng design, không thêm khối SEO vào đó.
- Title ≤60 ký tự kể cả " | MỘC Wedding" (tức phần title ≤46). Description 70–160 ký tự, không trùng nhau. `tests/seo.test.ts` kiểm các điều này.
- Không commit; đưa lệnh cho chủ dự án tự chạy.

⚠️ **Đánh đổi "miễn phí":** PROGRESS đã ghi copy "miễn phí toàn bộ" mâu thuẫn với migration `invitation-tiers`. Thêm "miễn phí" vào 50 title và bài blog sẽ làm tăng số chỗ phải sửa nếu sau này có mẫu thu phí. Nếu muốn an toàn, chỉ dùng "online" (đổi một dòng trong `templateSeo`).

## 1. Title trang mẫu: `lib/seo.ts` `templateSeo()`
- Công thức:
  - Thử `Mẫu thiệp cưới ${name} online miễn phí`.
  - Nếu cộng `TITLE_SUFFIX` mà vượt `TITLE_MAX`, dùng `Mẫu thiệp cưới ${name} online`.
  - Nếu vẫn vượt, giữ `Mẫu thiệp cưới ${name}`.
- Thêm map override `TEMPLATE_TITLE` trong `lib/seo.ts`:
  - `bao-hy` → `Mẫu thiệp báo hỷ online miễn phí` (32 ký tự, 46 khi có suffix, chứa đúng query).
  - `song-hy` → `Mẫu thiệp cưới chữ Song Hỷ online miễn phí` (42 ký tự, 56 khi có suffix).
- Test hiện có đã kiểm độ dài và tính duy nhất. Thêm một assert: title của `bao-hy` chứa "thiệp báo hỷ".

## 2. Description và FAQ trang bao-hy
- `lib/templates.ts`, dòng `bao-hy`: viết lại description để chứa "thiệp báo hỷ online" (70–160 ký tự).
- `lib/template-copy.ts`:
  - Thêm `templateFaq: Partial<Record<string, Faq[]>>`, import bằng `import type { Faq } from "./marketing/help.ts"` (type-only, đường dẫn tương đối, vì `npm test` chạy Node type-strip).
  - Chỉ điền cho `bao-hy`, 3–4 câu: thiệp báo hỷ là gì; khác thiệp mời cưới thế nào; cần ghi gì; gửi online cho người lớn tuổi được không.
  - Chỉ khẳng định tính năng có thật.
- `components/templates/TemplateAbout.tsx`: nếu có `templateFaq[id]`, render `<h2>Câu hỏi thường gặp</h2>` cùng `<FaqList items schema />`. Dùng lại `components/marketing/FaqList.tsx`, component này tự sinh FAQPage JSON-LD.
- Lợi ích nằm ở copy hiển thị trên trang. Không kỳ vọng rich result FAQ, vì Google đã giới hạn từ 2023.
- `DESIGN.md`: thêm một dòng ghi khối FAQ là phần mở rộng của deviation `TemplateAbout` đã có.

## 3. Bài blog `thiep-bao-hy` (intent thông tin)
- File mới `lib/blog/posts/thiep-bao-hy.ts` theo type `Post`, làm mẫu theo `gui-thiep-cuoi-truoc-bao-lau.ts`. Đăng ký trong `lib/blog/index.ts`.
- Metadata:
  - keyword: "thiệp báo hỷ"
  - title: "Thiệp báo hỷ là gì? Cách ghi thiệp báo hỷ"; metaTitle ≤46 ký tự
  - category: "Lời mời"; `date` và `updated`: 2026-10-25
  - cover: dùng lại `/photos/hy-phuc-do.jpg` hoặc `ao-dai-do.jpg`, lấy w/h thật bằng `sips`
- Dàn ý:
  - Báo hỷ khác thiệp mời và thiệp cưới thế nào.
  - Cần ghi gì: nhà trai và nhà gái, lễ vu quy hoặc thành hôn, giờ, địa điểm, cách xưng hô.
  - Mẫu câu báo hỷ.
  - Báo hỷ khi cưới nhỏ hoặc không tổ chức tiệc.
  - Gửi online qua Zalo.
  - Block `link` tới `/templates/bao-hy` với anchor "mẫu thiệp báo hỷ online".
  - Danh sách link tới `hy-su`, `song-hy`, `song-phung`.
- FAQ 3–4 câu. `related`: `cach-viet-loi-moi-cuoi`, `gui-thiep-cuoi-truoc-bao-lau`, `cach-lam-thiep-cuoi-online`.
- Sitemap và llms tự sinh từ `posts`. Nếu có test đếm cứng số URL (78/77), sửa con số trong test.
- `SEO_PAGES["/blog"].lastModified` → 2026-10-25.
- Copy do agent viết; chủ dự án duyệt trước khi deploy.

## 4. Liên kết nội bộ (không đụng 4 landing)
- Thêm một câu có link `[thiệp báo hỷ](/blog/thiep-bao-hy)` vào đoạn phù hợp trong `cach-viet-loi-moi-cuoi.ts` và `gui-thiep-cuoi-truoc-bao-lau.ts`. Thêm `thiep-bao-hy` vào `related` của một bài.
- `TemplateAbout`, với mẫu archetype `traditional`:
  - Thêm một dòng link "Thiệp báo hỷ là gì, cần ghi những gì" tới `/blog/thiep-bao-hy`.
  - Copy đặt trong `template-copy.ts`, không hard-code id trong component.
- FAQ của `/templates` (`app/templates/page.tsx:101`):
  - Nếu đã có câu về mẫu truyền thống, thêm anchor "mẫu thiệp báo hỷ" tới `/templates/bao-hy`.
  - Nếu chưa có thì bỏ qua, không thêm khối ngoài design.

## 5. Sitemap
- `app/sitemap.ts`: đổi `TEMPLATE_LASTMOD` sang ngày implement, vì title của 50 mẫu thay đổi.

## 6. Checklist Search Console (việc tay, ghi vào mục ▶ của PROGRESS)
Ảnh chụp cho thấy property Domain `raystudio.com.vn`. Property này đã gồm cả 2 subdomain, nên không cần Change of address; redirect 308 đã đủ.
1. URL Inspection → `https://taothiepcuoimienphi.raystudio.com.vn/templates/bao-hy` → Request indexing. Lặp lại cho `/blog/thiep-bao-hy`, `/templates` và `/`.
2. Sitemaps: gửi lại `https://taothiepcuoimienphi.raystudio.com.vn/sitemap.xml`, xoá sitemap của domain cũ nếu còn.
3. Chỉ khi có property URL-prefix riêng cho domain cũ: vào Settings → Change of address → chọn domain mới.
4. Theo dõi 2–4 tuần: Performance → lọc query chứa "báo hỷ", kiểm tra URL đã chuyển sang domain mới chưa.

## Verification
- Chạy `npm test` (`tests/seo.test.ts` kiểm title/description/tính duy nhất, cộng assert title bao-hy và dữ liệu FAQ), `npm run typecheck`, `npm run build:next`.
- Chạy `next start` local, dùng `curl` kiểm tra rồi kill server:
  - `<title>` của `/templates/bao-hy`.
  - Có FAQPage JSON-LD trên trang đó.
  - `/blog/thiep-bao-hy` trả 200 và có trong `/sitemap.xml`.
- Không QA bằng trình duyệt vì đang giữa feature.
- Cập nhật `PROGRESS.md`: bảng SEO, một dòng nhật ký, mục ▶ (deploy và checklist Search Console).
- Đưa lệnh commit cho chủ dự án.
