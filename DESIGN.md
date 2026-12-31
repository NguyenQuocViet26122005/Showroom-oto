# Thiết kế

## Ý tưởng

Một studio chụp xe ấm và yên, chiếc xe là nhân vật chính. Mọi thứ khác lùi lại. Khung trang bám theo Figure 8 của đề bài; phần sáng tạo thêm nằm ở chính chiếc xe và sân khấu.

| Từ Figure 8 | Thêm vào |
| --- | --- |
| Tiêu đề lớn, tab Exterior / Interior, thẻ "Make it yours" bên phải | Chuyển giữa ES90 và EX90 ngay trên đầu trang |
| Mũi tên cong hai bên, nút "360° view · Drag to rotate" | Vòng chia độ dưới xe; nút đọc ra hướng đang xem khi xoay |
| Năm màu sơn, Mulberry Red chọn sẵn | Thêm Denim Blue, Sand Dune, Forest Lake và màu tự chọn |
| Charcoal, Cardamom và ảnh nhỏ nội thất | Gộp làm một: ảnh nhỏ chính là nút chọn, chụp từ mô hình thật; thêm Dawn |
| Save configuration, Book a test drive | Đường link chia sẻ, tải ảnh xe, bản tiếng Việt |

## Màu

| Token | Giá trị | Dùng cho |
| --- | --- | --- |
| `--accent` | `#5b1528` | Mulberry. Chỉ cho lựa chọn đang bật và hành động chính |
| `--ink` / `--ink-soft` | `#211b1c` / `#4d4346` | Chữ chính / chữ phụ |
| `--card` | `#faf7f6` | Thẻ, hộp thoại |
| Tường / sàn studio | `#ddd4d2` / `#d6cdcb` | Pha thêm 3–8% màu sơn đang chọn |

Chữ đạt tương phản tối thiểu 4.5:1, kể cả trên nền studio tối nhất (xe đen).

## Chữ

Familjen Grotesk cho toàn trang: nét grotesk Bắc Âu, có đủ dấu tiếng Việt. Viết hoa chữ đầu câu, không dùng nhãn in hoa.

## Hình khối

Bo góc 10px cho nút và ô nhập, 16px cho thẻ. Chỉ thẻ cấu hình và nút 360° có bóng đổ, vì chúng nổi trên sân khấu.

## Chuyển động

- **Một khoảnh khắc chính:** xe lăn bánh vào sân khấu, bánh quay đúng quãng đường.
- **Đổi màu:** lớp sơn mới chạy từ đầu xe tới đuôi xe.
- **Vào khoang:** hình tối đi rất ngắn rồi mở ra ở ghế trước. Khi quay ra sau, điểm nhìn trượt vào giữa hai ghế để thấy hàng ghế sau.
- Giao diện phản hồi dưới 300ms. Bật "giảm chuyển động" trong máy thì xe đứng yên sẵn, đổi màu tức thì.

## Dùng được cho mọi người

- Xoay xe bằng chuột, chạm, nút, hoặc phím mũi tên và Page Up / Page Down; trình đọc màn hình nghe được hướng xe.
- Hộp thoại đóng bằng Esc, nút đóng, hoặc bấm ra ngoài.
- Trên điện thoại, vuốt ngang để xoay xe, vuốt dọc vẫn cuộn trang; mọi nút cao từ 40px.
