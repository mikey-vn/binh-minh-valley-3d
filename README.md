# Bình Minh Valley 3D

Game 3D mô phỏng cuộc sống thực trong thung lũng ven hồ (xây dựng bằng Vite, Three.js PBR, Firebase Auth/Firestore và Express trên Google Cloud Run).

## Chạy thử và chỉnh sửa trên máy cá nhân

Yêu cầu: **Node.js 20+**

```bash
git clone https://github.com/mikey-vn/binh-minh-valley-3d.git
cd binh-minh-valley-3d
npm install
npm run dev
```

Mở trình duyệt tại địa chỉ Vite hiển thị (mặc định `http://localhost:5173`).

### Build production & chạy thử bản build

```bash
npm run build
npm start
```

## Cấu trúc thư mục chính

- `index.html` — Khung HTML màn hình tiêu đề, HUD, điện thoại, modal
- `src/ui/styles.css` — Toàn bộ giao diện, màu sắc, hiệu ứng kính mờ, layout desktop/mobile
- `src/main.js` — Vòng lặp game, HUD, radar, điều khiển nhân vật/xe, cửa sổ tương tác
- `src/game/state.js` — Dữ liệu vật phẩm, địa điểm, màu xe/trang phục, trạng thái khởi tạo
- `src/game/audio.js` — Âm thanh môi trường & động cơ (WebAudio)
- `src/world/` — Thế giới 3D Three.js:
  - `sceneEngine.js` — Bầu trời khí quyển, ánh sáng, mặt nước, thời tiết, NPC
  - `terrain.js` — Địa hình, đường xá, va chạm
  - `architecture.js` — Biệt thự 3 cấp, quán cà phê, chợ, văn phòng, nông trại, bến tàu
  - `nature.js` — Cây cối, cỏ, hoa, mây, chim, mưa, đom đóm
  - `entities.js` — Xe hơi, nhân vật, đèn pha
  - `textures.js` — Texture PBR tạo thủ tục
- `src/firebase/cloud.js` — Đăng nhập Google, lưu/tải tiến trình Firestore, bảng xếp hạng, sổ lưu bút
- `firestore.rules` — Luật bảo mật Firestore
- `server.js` — Express server phục vụ bản build `dist/` trên Cloud Run
