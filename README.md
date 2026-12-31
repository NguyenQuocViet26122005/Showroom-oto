# Volvo Virtual Showroom

Showroom ảo tương tác cho **Volvo ES90** (sedan) và **EX90** (SUV): xoay xe 360°, đổi màu sơn (có cả màu tự chọn), vào ngồi trong khoang, lưu cấu hình và xem thử form đặt lái thử.

**Xem trực tiếp:** https://showroom-oto.pages.dev

> Đây là bản mô phỏng 3D độc lập, không thuộc Volvo Cars. Form lái thử không gửi hay lưu gì cả.

## Chạy thử

Cần [Node.js](https://nodejs.org) 22.18 trở lên.

```bash
npm install     # chỉ lần đầu
npm run dev     # mở địa chỉ hiện ra trong terminal
```

| Lệnh | Việc |
| --- | --- |
| `npm run dev` | Chạy khi đang phát triển |
| `npm run build` | Kiểm tra kiểu rồi đóng gói vào `dist/` |
| `npm run build:claude` | Đóng gói vào `dist-claude/`, bản dành riêng cho trang trên claude.ai |
| `npm run preview` | Xem thử bản trong `dist/` |
| `npm test` | Chạy test |
| `npm run typecheck` | Kiểm tra kiểu cho cả web lẫn công cụ dựng xe |
| `npm run models` | Dựng lại mô hình 3D từ số đo |

Mở thẳng `dist/index.html` bằng cách bấm đúp sẽ không chạy, vì trình duyệt chặn tải file 3D từ ổ đĩa. Hãy dùng `npm run preview` hoặc đưa thư mục `dist/` lên một máy chủ tĩnh.

## Cấu trúc thư mục

```
src/
  app/                    Khung trang, thanh đầu trang, trạng thái chung (Zustand)
  data/                   Xe, màu sơn, nội thất, cách lưu cấu hình. Sửa nội dung ở đây
  features/
    showroom/             Sân khấu 3D, nút xoay 360°, tab Exterior / Interior
      engine/             Three.js thuần, không dính React
    configurator/         Thẻ "Make it yours", chọn màu, chọn nội thất, hộp lưu cấu hình
    test-drive/           Form lái thử và phần kiểm tra dữ liệu nhập
  shared/                 Nút, hộp thoại, icon, bản dịch Anh / Việt
  styles/                 Token thiết kế (màu, chữ, khoảng cách) và CSS nền
public/models/            Bốn file GLB do công cụ bên dưới dựng ra
tools/vite/               Bước nén và đặt tên file xe khi đóng gói, lưu ảnh nội thất
tools/modeler/            Công cụ dựng xe, không nằm trong bản web
  cars/                   Số đo từng xe
  parts/                  Thân, chi tiết ngoài, mâm, khoang lái
  lib/                    Hình học, ánh sáng tính sẵn, xuất GLB
```

Quy tắc chung: `features` dùng `data` và `shared`, không làm ngược lại. React chỉ báo cho `engine` biết người dùng chọn gì; mọi thứ về 3D nằm trong `engine`.

## Sửa những thứ hay cần sửa

- **Thêm màu sơn:** thêm một dòng vào `src/data/paints.ts`.
- **Đổi tông nội thất:** sửa `tones` trong `src/data/upholsteries.ts`. Ba ảnh nhỏ để chọn nội thất là ảnh chụp sẵn trong `src/data/cabins/`. Đổi tông hay đổi khoang lái xong, chạy lại `npm run dev` rồi mở từng xe một lần để trang tự chụp và lưu ảnh mới. Nếu quên, web vẫn hiện đúng nhưng ảnh ra chậm hơn vài giây.
- **Đổi chữ, bản dịch:** `src/shared/i18n.ts`.
- **Đổi màu giao diện, cỡ chữ:** `src/styles/tokens.css`.
- **Đổi dáng xe:** sửa số trong `tools/modeler/cars/`, rồi chạy `npm run models -- es90 --draft` để xem nhanh, bỏ `--draft` khi đã ưng.

## Về mô hình 3D

Hai chiếc xe được dựng bằng code từ số đo, không lấy mô hình hay hình ảnh của Volvo. Dáng và chi tiết vì thế gần giống chứ không chính xác từng milimét như bản CAD của hãng.

Nếu nhóm có mô hình được cấp phép, có thể thay file trong `public/models/`:

- `es90.glb`, `ex90.glb`: một node thân xe và bốn node bánh `wheel_0` đến `wheel_3`.
- `es90-interior.glb`, `ex90-interior.glb`: khoang lái.
- Đơn vị mét, mặt đất ở `y = 0`, tâm xe ở gốc toạ độ, đầu xe hướng về `-X`.
- Tên vật liệu phải khớp với `src/features/showroom/engine/materials.ts` (ví dụ `paint`, `glass`, `tyre`, `seat`). Gặp tên lạ, trang sẽ báo lỗi và ghi tên đó vào console.
- Chỉnh vị trí mắt người ngồi bằng `eye` trong `src/data/cars.ts`.

Để máy yếu vẫn chạy mượt, mỗi phần của xe có thêm vài bản ít tam giác hơn nằm chung file. Trang chỉ dùng bản gọn khi độ lệch nhỏ hơn mức mắt thấy được, nên phóng to là về lại bản đầy đủ. Ngưỡng chọn nằm trong `src/features/showroom/engine/detail.ts`, cách tạo các bản nằm trong `tools/modeler/lib/gltf.ts`. Mô hình tự thay vào không cần có các bản này.

## Đưa lên mạng

Tên và kiểu dáng xe thuộc về Volvo Cars. Trang có ghi chú về bản mô phỏng độc lập ở cuối trang và thẻ `noindex` để máy tìm kiếm bỏ qua.

Trang chính chạy trên Cloudflare Pages và nối thẳng với repo này: đẩy code lên nhánh `main` là trang tự cập nhật. Cài đặt bên Cloudflare: lệnh đóng gói `npm run build`, thư mục kết quả `dist`, phiên bản Node lấy từ `.node-version`.

Để trang mở nhanh, bản đóng gói nén sẵn các file xe, đặt tên theo nội dung để trình duyệt giữ lại cho lần sau (`public/_headers`), tải chiếc xe đầu tiên cùng lúc với code, và tự tải lại khi đường truyền bị treo. Phần này nằm trong `tools/vite/models.ts` và `src/features/showroom/engine/model-file.ts`.

Bản trên claude.ai đóng gói bằng `npm run build:claude`. Bản này khác bản thường ở ba chỗ:

- Mô hình 3D nằm trong file `.json` (cùng dữ liệu, dạng base64), vì khách mở link công khai ở đó không nhận được file nhị phân.
- Nút chép link dùng địa chỉ `VITE_SHARE_URL` trong `.env.claude`. Đăng ở địa chỉ khác thì sửa dòng này.
- Nút tải ảnh tự ẩn khi trang bị đặt trong khung, vì khung đó chặn tải file.

Cấu hình xe nằm sau dấu `#` của link, ví dụ `#ex90-denim-blue-dawn` hoặc `#es90-12ab9f-charcoal` với màu tự chọn.
