import './ui/styles.css';
import { createWorldEngine, WEATHER_META } from './world/sceneEngine.js';
import {
  COLLIDERS,
  clamp,
  getGroundY,
  getTerrainHeight,
  isParkPlaza,
  isRoad,
  isSidewalk,
  resolveMovement
} from './world/terrain.js';
import { FARM_PLOTS } from './world/architecture.js';
import {
  CAR_COLORS,
  DAYS_VN,
  ITEMS,
  PLACES,
  SHIRT_COLORS,
  createInitialState,
  fmtHour,
  fmtVND,
  isPlaceOpen
} from './game/state.js';
import { AmbientAudio } from './game/audio.js';
import {
  deleteGuestbookMessage,
  fetchGuestbook,
  fetchLeaderboard,
  getStandaloneUrl,
  isEmbeddedFrame,
  loadPlayerSave,
  postGuestbookMessage,
  savePlayerProgress,
  signInWithGoogle,
  signOutUser,
  watchAuth
} from './firebase/cloud.js';

const state = createInitialState();
const audio = new AmbientAudio();
const canvas = document.getElementById('game-canvas');
const engine = createWorldEngine(canvas, {
  quality: state.quality,
  carColor: state.carColor,
  shirtColor: state.shirtColor
});

// --- UI ELEMENT REFS ---
const toastStack = document.getElementById('toast-stack');
const modalBackdrop = document.getElementById('modal-backdrop');
const modalKicker = document.getElementById('modal-kicker');
const modalTitle = document.getElementById('modal-title');
const modalSub = document.getElementById('modal-sub');
const modalTabs = document.getElementById('modal-tabs');
const modalBody = document.getElementById('modal-body');
const mmCanvas = document.getElementById('minimap');
const mmCtx = mmCanvas.getContext('2d');

let modalOpen = false;
let activeFishing = null;
let currentTarget = null;
let activePhoneTab = 'life';
let cachedLeaderboard = [];
let cachedGuestbook = [];

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function showToast(msg, type = 'info') {
  const el = document.createElement('div');
  el.className = `toast glass-luxe ${type !== 'info' ? type : ''}`;
  el.textContent = msg;
  toastStack.appendChild(el);
  while (toastStack.children.length > 4) toastStack.removeChild(toastStack.firstChild);
  setTimeout(() => {
    el.style.opacity = '0';
    el.style.transition = 'opacity 0.35s ease';
    setTimeout(() => el.remove(), 380);
  }, 3600);
}

function showIframeFallbackHint(containerEl, customMsg = '') {
  if (!containerEl) return;
  const url = getStandaloneUrl();
  containerEl.innerHTML = `${customMsg ? escapeHtml(customMsg) + ' ' : ''}Để đăng nhập Google mượt mà, hãy <a href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer">Mở trong trình duyệt mới để đăng nhập</a>.`;
  containerEl.classList.remove('hidden');
}

// Show embedded frame hint preemptively if opened inside a sandboxed preview iframe
if (isEmbeddedFrame()) {
  showIframeFallbackHint(
    document.getElementById('auth-iframe-hint'),
    'Cửa sổ xem trước nhúng có thể chặn popup đăng nhập.'
  );
}

function openModal({ kicker = 'BÌNH MINH VALLEY', title, sub = '', tabsHtml = '', bodyHtml }) {
  modalOpen = true;
  modalKicker.textContent = kicker;
  modalTitle.textContent = title;
  modalSub.textContent = sub;
  if (tabsHtml) {
    modalTabs.innerHTML = tabsHtml;
    modalTabs.classList.remove('hidden');
  } else {
    modalTabs.innerHTML = '';
    modalTabs.classList.add('hidden');
  }
  modalBody.innerHTML = bodyHtml;
  modalBackdrop.classList.add('open');
}

function closeModal() {
  modalOpen = false;
  activeFishing = null;
  modalBackdrop.classList.remove('open');
}
document.getElementById('modal-close').onclick = closeModal;
modalBackdrop.addEventListener('click', (e) => {
  if (e.target === modalBackdrop) closeModal();
});

// --- SIMULATION HELPERS ---
function addInv(id, qty = 1) {
  state.inv[id] = (state.inv[id] || 0) + qty;
  if (state.inv[id] <= 0) delete state.inv[id];
}
function hasInv(id, qty = 1) {
  return (state.inv[id] || 0) >= qty;
}
function changeMoney(delta) {
  state.money += delta;
  if (delta > 0) state.totalEarned += delta;
}

function updateFarmGrowth(hrs) {
  const rainBonus = state.weather === 'rain' ? 1.35 : 1.0;
  for (const p of FARM_PLOTS) {
    if (!p.crop) continue;
    if (state.weather === 'rain') p.watered = true;
    const growHours = p.crop === 'greens' ? 4.0 : p.crop === 'tomato' ? 6.0 : 7.5;
    const rate = p.watered ? (hrs / growHours) * rainBonus : (hrs / growHours) * 0.25;
    p.progress = Math.min(1.0, p.progress + rate);
    p.stage = p.progress >= 1.0 ? 3 : p.progress >= 0.45 ? 2 : 1;
    if (hrs > 2.5 && state.weather !== 'rain') p.watered = false;
  }
  engine.arch.syncFarmVisuals();
}

function checkDailyBill() {
  if (state.hour >= 7.0 && state.lastBillDay < state.day) {
    state.lastBillDay = state.day;
    const bill = 60000 + (state.homeTier - 1) * 25000;
    state.money -= bill;
    showToast(`🧾 Hóa đơn điện nước Ngày ${state.day}: -${fmtVND(bill)}`, 'warn');
  }
}

function advanceHours(hrs) {
  state.hour += hrs;
  while (state.hour >= 24) {
    state.hour -= 24;
    state.day += 1;
  }
  updateFarmGrowth(hrs);
  checkDailyBill();
}

function gainCareerXP(xp) {
  state.skills.careerXP += xp;
  const need = state.skills.career * 100;
  if (state.skills.careerXP >= need) {
    state.skills.careerXP -= need;
    state.skills.career += 1;
    showToast(`🎉 Thăng tiến sự nghiệp lên Cấp ${state.skills.career}! Lương công việc đã tăng!`, 'good');
    audio.chime(784, 0.28);
  }
}

function setWaypoint(place) {
  state.waypoint = { id: place.id, name: place.name, x: place.x, z: place.z };
  engine.beacon.mesh.position.set(place.x, getTerrainHeight(place.x, place.z), place.z);
  engine.beacon.mesh.visible = true;
  showToast(`📍 Đã bật cột sáng dẫn đường tới ${place.name}!`, 'good');
  audio.chime(640, 0.16);
}
function clearWaypoint() {
  state.waypoint = null;
  engine.beacon.mesh.visible = false;
}
document.getElementById('btn-clear-wp').onclick = clearWaypoint;

function checkDeliveryAt(placeId) {
  if (state.delivery && state.delivery.targetId === placeId) {
    const rw = state.delivery.reward;
    changeMoney(rw);
    gainCareerXP(40);
    state.needs.mood = clamp(state.needs.mood + 10, 0, 100);
    showToast(`📦 Giao hàng hoàn tất! Nhận thưởng +${fmtVND(rw)}`, 'good');
    audio.chime(740, 0.26);
    state.delivery = null;
    if (state.waypoint && state.waypoint.id === placeId) clearWaypoint();
  }
}

// --- CLOUD AUTH & SYNC ---
function serializeStateForCloud() {
  return {
    day: state.day,
    hour: state.hour,
    weather: state.weather,
    money: state.money,
    totalEarned: state.totalEarned,
    homeTier: state.homeTier,
    carColor: state.carColor,
    shirtColor: state.shirtColor,
    careerLevel: state.skills.career,
    fullState: {
      lastBillDay: state.lastBillDay,
      finesPaid: state.finesPaid,
      needs: state.needs,
      skills: state.skills,
      inv: state.inv,
      delivery: state.delivery,
      player: { x: state.player.x, z: state.player.z, rot: state.player.rot },
      car: { x: state.car.x, z: state.car.z, rot: state.car.rot, fuel: state.car.fuel },
      plots: FARM_PLOTS.map((p) => ({
        crop: p.crop,
        stage: p.stage,
        watered: p.watered,
        progress: p.progress
      }))
    }
  };
}

function applyCloudSave(docData) {
  if (!docData) return;
  state.day = docData.day || 1;
  state.hour = typeof docData.hour === 'number' ? docData.hour : 8.25;
  state.weather = WEATHER_META[docData.weather] ? docData.weather : 'clear';
  state.money = typeof docData.money === 'number' ? docData.money : 500000;
  state.totalEarned = docData.totalEarned || 0;
  state.homeTier = clamp(docData.homeTier || 1, 1, 3);
  state.carColor = docData.carColor || '#265c61';
  state.shirtColor = docData.shirtColor || '#ece6d8';
  state.lastSyncedAt = docData.updatedAt || null;

  try {
    const full = JSON.parse(docData.stateJson || '{}');
    if (full.lastBillDay) state.lastBillDay = full.lastBillDay;
    if (typeof full.finesPaid === 'number') state.finesPaid = full.finesPaid;
    if (full.needs) Object.assign(state.needs, full.needs);
    if (full.skills) Object.assign(state.skills, full.skills);
    if (full.inv) state.inv = full.inv;
    state.delivery = full.delivery || null;
    if (full.player) {
      state.player.x = full.player.x;
      state.player.z = full.player.z;
      state.player.rot = full.player.rot || 0;
    }
    if (full.car) {
      state.car.x = full.car.x;
      state.car.z = full.car.z;
      state.car.rot = full.car.rot || 0;
      state.car.fuel = full.car.fuel ?? 88;
    }
    if (Array.isArray(full.plots)) {
      full.plots.forEach((p, i) => {
        if (FARM_PLOTS[i]) Object.assign(FARM_PLOTS[i], p);
      });
    }
  } catch {}

  engine.arch.setHomeTier(state.homeTier);
  engine.arch.syncFarmVisuals();
  engine.carEntity.setColor(state.carColor);
  engine.playerModel.setShirtColor(state.shirtColor);
}

function updateCloudButtonsUI() {
  const dot = document.getElementById('cloud-dot');
  const lbl = document.getElementById('cloud-label');
  const titleGoogleLbl = document.getElementById('title-google-label');
  const btnStart = document.getElementById('btn-start').querySelector('span');
  if (state.user) {
    dot.classList.add('synced');
    const first = (state.user.displayName || 'Cư dân').split(' ').slice(-1)[0];
    lbl.textContent = `☁️ ${first}`;
    titleGoogleLbl.textContent = `Đã đăng nhập: ${state.user.displayName || 'Google'}`;
    if (state.lastSyncedAt) btnStart.textContent = `Tiếp tục cuộc sống (Ngày ${state.day})`;
  } else {
    dot.classList.remove('synced');
    lbl.textContent = 'Lưu đám mây';
    titleGoogleLbl.textContent = 'Đăng nhập bằng Google';
  }
}

async function handleCloudSaveAction() {
  try {
    showToast('☁️ Đang đồng bộ tiến trình cuộc sống...', 'info');
    const res = await savePlayerProgress(serializeStateForCloud());
    if (res) {
      state.lastSyncedAt = res.savePayload.updatedAt;
      updateCloudButtonsUI();
      showToast('☁️ Đã lưu tiến trình & cập nhật hồ sơ cư dân thành công!', 'good');
      audio.chime(720, 0.22);
    }
  } catch (err) {
    if (err?.needsBrowserOpen) {
      openModal({
        kicker: 'ĐĂNG NHẬP GOOGLE',
        title: 'Mở trình duyệt để đăng nhập',
        sub: 'Cửa sổ popup đăng nhập bị chặn trong khung xem trước.',
        bodyHtml: `
          <div class="metric-box" style="line-height:1.6;font-size:13px;">
            Vui lòng mở trò chơi ở một tab trình duyệt độc lập để hoàn tất đăng nhập Google và lưu tiến trình lên đám mây.
          </div>
          <a class="btn-gold" style="text-decoration:none;" href="${escapeHtml(err.standaloneUrl)}" target="_blank" rel="noopener noreferrer">
            Mở trong trình duyệt để đăng nhập →
          </a>
        `
      });
    } else {
      showToast('⚠️ Không thể lưu lúc này: ' + (err?.message || 'Lỗi kết nối'), 'danger');
    }
  }
}

watchAuth(async (user) => {
  state.user = user;
  updateCloudButtonsUI();
  if (user) {
    try {
      const saved = await loadPlayerSave(user.uid);
      if (saved) {
        applyCloudSave(saved);
        updateCloudButtonsUI();
        showToast(`☁️ Đã khôi phục cuộc sống Ngày ${state.day} của ${saved.displayName}!`, 'good');
      }
    } catch (err) {
      console.warn('Could not load saved profile:', err);
    }
  }
});

// --- BUILDING & NPC MODALS ---
function openPlaceModal(place) {
  checkDeliveryAt(place.id);
  const open = isPlaceOpen(place, state.hour);
  const hoursTxt =
    place.hours[1] === 24
      ? 'Mở cửa 24/7'
      : `Giờ mở cửa: ${fmtHour(place.hours[0])} – ${fmtHour(place.hours[1])}`;

  if (!open) {
    openModal({
      kicker: 'QUY TẮC GIỜ MỞ CỬA',
      title: place.name,
      sub: `${hoursTxt} • Hiện đã đóng cửa`,
      bodyHtml: `
        <div class="metric-box" style="font-size:13px;line-height:1.65;">
          Hiện tại là <strong>${fmtHour(state.hour)}</strong>. Địa điểm này chỉ hoạt động từ
          <strong>${fmtHour(place.hours[0])}</strong> đến <strong>${fmtHour(place.hours[1])}</strong>.
          Bạn hãy về Biệt Thự Bình Minh nghỉ ngơi hoặc ngắm cảnh hồ đêm chờ trời sáng nhé!
        </div>
      `
    });
    return;
  }

  if (place.id === 'home') {
    const canEgg = hasInv('egg_bread');
    const canGreens = hasInv('greens');
    const canFish = hasInv('fish_perch') || hasInv('fish_carp');
    const canPho = hasInv('beef_spice');
    const sleepBonus = state.homeTier >= 3 ? '+28 Tinh thần' : state.homeTier >= 2 ? '+20 Tinh thần' : '+15 Tinh thần';
    openModal({
      kicker: `TỔ ẤM CẤP ${state.homeTier}/3`,
      title: place.name,
      sub: 'Nghỉ ngơi, nấu ăn và chăm sóc bản thân',
      bodyHtml: `
        <div class="list-stack">
          <div class="row-card">
            <div class="row-info"><span class="row-title">🛏️ Ngủ sâu (8 giờ)</span><span class="row-desc">Hồi 100% Năng lượng, +25 Sức khỏe, ${sleepBonus}</span></div>
            <button class="btn-glass" onclick="window._act('sleep8')">Ngủ 8h</button>
          </div>
          <div class="row-card">
            <div class="row-info"><span class="row-title">😴 Chợp mắt trưa (2 giờ)</span><span class="row-desc">Hồi +36 Năng lượng, +6 Sức khỏe</span></div>
            <button class="btn-glass" onclick="window._act('sleep2')">Ngủ 2h</button>
          </div>
          <div class="row-card">
            <div class="row-info"><span class="row-title">🚿 Tắm nước ấm (20 phút)</span><span class="row-desc">Hồi 100% Vệ sinh & +14 Tinh thần</span></div>
            <button class="btn-glass" onclick="window._act('shower')">Tắm rửa</button>
          </div>
          <div class="row-card">
            <div class="row-info"><span class="row-title">🍳 Nấu Trứng ốp la & Bánh mì</span><span class="row-desc">Cần: Trứng & Bánh mì (Có: ${state.inv.egg_bread || 0}) • +44 Độ no</span></div>
            <button class="btn-glass" ${canEgg ? '' : 'disabled'} onclick="window._act('cook_egg')">Nấu ăn</button>
          </div>
          <div class="row-card">
            <div class="row-info"><span class="row-title">🥗 Nấu Canh rau vườn hữu cơ</span><span class="row-desc">Cần: Rau xanh (Có: ${state.inv.greens || 0}) • +40 Độ no, +12 Sức khỏe</span></div>
            <button class="btn-glass" ${canGreens ? '' : 'disabled'} onclick="window._act('cook_greens')">Nấu ăn</button>
          </div>
          <div class="row-card">
            <div class="row-info"><span class="row-title">🍲 Nấu Cơm cá kho tộ</span><span class="row-desc">Cần: Cá rô hoặc Cá chép • +68 Độ no, +16 Tinh thần</span></div>
            <button class="btn-glass" ${canFish ? '' : 'disabled'} onclick="window._act('cook_fish')">Nấu ăn</button>
          </div>
          <div class="row-card">
            <div class="row-info"><span class="row-title">🍜 Nấu Phở bò đặc biệt</span><span class="row-desc">Cần: Thịt bò & Gia vị (Có: ${state.inv.beef_spice || 0}) • +88 Độ no, +22 Sức khỏe</span></div>
            <button class="btn-glass" ${canPho ? '' : 'disabled'} onclick="window._act('cook_pho')">Nấu ăn</button>
          </div>
        </div>
      `
    });
  } else if (place.id === 'cafe') {
    const pay = 145000 + (state.skills.career - 1) * 35000;
    openModal({
      kicker: 'ẨM THỰC & VIỆC LÀM BÁN THỜI GIAN',
      title: place.name,
      sub: `${hoursTxt} • Không gian rang xay nhìn ra mặt hồ`,
      bodyHtml: `
        <div class="list-stack">
          <div class="row-card">
            <div class="row-info"><span class="row-title">☕ Cà phê sữa đá ven hồ</span><span class="row-desc">+30 Năng lượng, +20 Tinh thần</span></div>
            <div class="row-right"><span class="row-price">35.000₫</span><button class="btn-glass" onclick="window._act('drink_coffee')">Gọi món</button></div>
          </div>
          <div class="row-card">
            <div class="row-info"><span class="row-title">🥐 Bánh sừng bò & Điểm tâm</span><span class="row-desc">+48 Độ no, +16 Tinh thần</span></div>
            <div class="row-right"><span class="row-price">55.000₫</span><button class="btn-glass" onclick="window._act('eat_pastry')">Thưởng thức</button></div>
          </div>
          <div class="row-card">
            <div class="row-info"><span class="row-title">🧑‍🍳 Làm ca Pha chế (2 giờ)</span><span class="row-desc">Tốn 25 Năng lượng, 14 Vệ sinh • Yêu cầu Vệ sinh ≥ 25%</span></div>
            <div class="row-right"><span class="row-price">+${fmtVND(pay)}</span><button class="btn-glass" onclick="window._act('work_cafe')">Vào ca</button></div>
          </div>
        </div>
      `
    });
  } else if (place.id === 'market') {
    const buyIds = ['egg_bread', 'beef_spice', 'seed_tomato', 'seed_greens', 'seed_sunflw', 'bait'];
    const sellIds = ['tomato', 'greens', 'sunflower', 'fish_perch', 'fish_carp', 'fish_salmon'];
    const buyHtml = buyIds
      .map((id) => {
        const it = ITEMS[id];
        return `<div class="row-card">
          <div class="row-info"><span class="row-title">${it.name} <span style="opacity:.6;font-weight:400;">(Có: ${state.inv[id] || 0})</span></span><span class="row-desc">${it.desc}</span></div>
          <div class="row-right"><span class="row-price">${fmtVND(it.price)}</span><button class="btn-glass" onclick="window._act('buy:${id}')">Mua</button></div>
        </div>`;
      })
      .join('');
    const sellRows = sellIds
      .filter((id) => hasInv(id))
      .map((id) => {
        const it = ITEMS[id];
        const q = state.inv[id];
        return `<div class="row-card">
          <div class="row-info"><span class="row-title">Bán ${it.name} (×${q})</span><span class="row-desc">Thu mua tươi: ${fmtVND(it.sell)} / cái</span></div>
          <button class="btn-glass" onclick="window._act('sell:${id}')">Bán (+${fmtVND(it.sell * q)})</button>
        </div>`;
      })
      .join('');
    openModal({
      kicker: 'MUA SẮM & THU MUA NÔNG SẢN',
      title: place.name,
      sub: `${hoursTxt} • Số dư hiện tại: ${fmtVND(state.money)}`,
      bodyHtml: `
        <div class="drawer-kicker">Thực phẩm & Hạt giống</div>
        <div class="list-stack">${buyHtml}</div>
        <div class="drawer-kicker" style="margin-top:8px;">Bán nông sản & Cá tươi</div>
        ${sellRows ? `<div class="list-stack">${sellRows}</div>` : `<div class="metric-box" style="font-size:12.5px;color:var(--ink-soft);">Bạn chưa có nông sản hoặc cá tươi. Hãy trồng vườn hoặc câu cá tại Bến Thuyền nhé!</div>`}
      `
    });
  } else if (place.id === 'office') {
    const shiftPay = 280000 + (state.skills.career - 1) * 85000;
    openModal({
      kicker: `SỰ NGHIỆP CẤP ${state.skills.career}`,
      title: place.name,
      sub: `${hoursTxt} • Môi trường sáng tạo chuyên nghiệp`,
      bodyHtml: `
        <div class="grid-2">
          <div class="metric-box"><div class="metric-k">Cấp bậc hiện tại</div><div class="metric-v">Cấp ${state.skills.career} (${state.skills.careerXP}/${state.skills.career * 100} XP)</div></div>
          <div class="metric-box"><div class="metric-k">Thu nhập mỗi ca 3h</div><div class="metric-v gold">${fmtVND(shiftPay)}</div></div>
        </div>
        <div class="list-stack">
          <div class="row-card">
            <div class="row-info"><span class="row-title">💼 Làm ca Thiết kế & Vận hành (3 giờ)</span><span class="row-desc">Tốn 34 Năng lượng, 18 Độ no • Yêu cầu Vệ sinh ≥ 25%</span></div>
            <button class="btn-glass" onclick="window._act('work_office')">Làm việc</button>
          </div>
          <div class="row-card">
            <div class="row-info"><span class="row-title">📦 Nhận đơn Giao bưu kiện quanh thị trấn</span><span class="row-desc">${state.delivery ? 'Đang có đơn giao tới ' + state.delivery.targetName : 'Tự động bật cột sáng dẫn đường • Thưởng +180.000₫'}</span></div>
            <button class="btn-glass" ${state.delivery ? 'disabled' : ''} onclick="window._act('start_delivery')">Nhận đơn</button>
          </div>
        </div>
      `
    });
  } else if (place.id === 'farm') {
    const cropNames = { tomato: '🍅 Cà chua', greens: '🥬 Rau hữu cơ', sunflower: '🌻 Hướng dương' };
    const rows = FARM_PLOTS.map((p) => {
      if (!p.crop) {
        return `<div class="row-card">
          <div class="row-info"><span class="row-title">Luống đất #${p.id + 1} — Trống</span><span class="row-desc">Chọn hạt giống từ túi đồ để gieo trồng</span></div>
          <div class="row-right" style="flex-wrap:wrap;justify-content:flex-end;">
            <button class="btn-glass" ${hasInv('seed_greens') ? '' : 'disabled'} onclick="window._act('plant:${p.id}:greens')">Rau (${state.inv.seed_greens || 0})</button>
            <button class="btn-glass" ${hasInv('seed_tomato') ? '' : 'disabled'} onclick="window._act('plant:${p.id}:tomato')">Cà chua (${state.inv.seed_tomato || 0})</button>
            <button class="btn-glass" ${hasInv('seed_sunflw') ? '' : 'disabled'} onclick="window._act('plant:${p.id}:sunflower')">Hoa (${state.inv.seed_sunflw || 0})</button>
          </div>
        </div>`;
      }
      const pct = Math.round(p.progress * 100);
      return `<div class="row-card">
        <div class="row-info">
          <span class="row-title">Luống #${p.id + 1}: ${cropNames[p.crop]} (${pct}%)</span>
          <span class="row-desc">${p.stage >= 3 ? '✨ Đã chín rực rỡ — sẵn sàng thu hoạch!' : p.watered ? '💧 Đất đủ ẩm, đang lớn nhanh' : '🌵 Đất khô — cần tưới nước'}</span>
        </div>
        ${p.stage >= 3
          ? `<button class="btn-glass" onclick="window._act('harvest:${p.id}')">Thu hoạch</button>`
          : `<button class="btn-glass" ${p.watered ? 'disabled' : ''} onclick="window._act('water:${p.id}')">${p.watered ? 'Đã tưới' : 'Tưới nước'}</button>`
        }
      </div>`;
    }).join('');
    openModal({
      kicker: `NÔNG NGHIỆP CẤP ${state.skills.farming}`,
      title: place.name,
      sub: 'Trời mưa sẽ tự động tưới ẩm toàn bộ luống cây của bạn!',
      bodyHtml: `<div class="list-stack">${rows}</div>`
    });
  } else if (place.id === 'pier') {
    openModal({
      kicker: `CÂU CÁ CẤP ${state.skills.fishing}`,
      title: place.name,
      sub: 'Mặt hồ phản chiếu trong vắt • Thả cần săn cá hồi quý',
      bodyHtml: `
        <div class="metric-box">
          <div class="metric-k">Mồi câu hiện có: <strong>${state.inv.bait || 0}</strong></div>
          <div id="fish-ui" style="margin-top:10px;">
            <p style="font-size:12.5px;color:var(--ink-soft);margin-bottom:12px;">
              Bấm <strong>Thả cần câu</strong> rồi canh đúng thời điểm thanh vàng chạy vào vùng xanh để giật cần!
            </p>
            <button class="btn-gold" ${hasInv('bait') ? '' : 'disabled'} onclick="window._act('fish_start')">🎣 Thả cần câu (Tốn 1 mồi)</button>
          </div>
        </div>
        <div class="row-card">
          <div class="row-info"><span class="row-title">🌅 Ngồi bến thuyền ngắm hồ (30 phút)</span><span class="row-desc">Thư giãn tâm trí • +24 Tinh thần, +12 Năng lượng</span></div>
          <button class="btn-glass" onclick="window._act('relax_pier')">Thư giãn</button>
        </div>
      `
    });
  } else if (place.id === 'fuel') {
    const missing = Math.max(0, Math.round(100 - state.car.fuel));
    const cost = missing * 2200;
    openModal({
      kicker: 'NHIÊN LIỆU THỰC TẾ',
      title: place.name,
      sub: 'Đổ xăng cho xe ô tô của bạn',
      bodyHtml: `
        <div class="grid-2">
          <div class="metric-box"><div class="metric-k">Mức xăng còn lại</div><div class="metric-v">${Math.round(state.car.fuel)}%</div></div>
          <div class="metric-box"><div class="metric-k">Chi phí đổ đầy bình</div><div class="metric-v gold">${fmtVND(cost)}</div></div>
        </div>
        <button class="btn-gold" ${missing < 2 ? 'disabled' : ''} onclick="window._act('refuel')">⛽ Đổ đầy bình xăng (${fmtVND(cost)})</button>
      `
    });
  } else if (place.id === 'park') {
    openModal({
      kicker: 'KHÔNG GIAN XANH TRUNG TÂM',
      title: place.name,
      sub: 'Đài phun nước đá tự nhiên & hàng hoa anh đào',
      bodyHtml: `
        <div class="list-stack">
          <div class="row-card">
            <div class="row-info"><span class="row-title">🪑 Ngồi ghế gỗ hóng gió (30 phút)</span><span class="row-desc">+18 Năng lượng, +18 Tinh thần</span></div>
            <button class="btn-glass" onclick="window._act('park_rest')">Nghỉ chân</button>
          </div>
          <div class="row-card">
            <div class="row-info"><span class="row-title">🏃 Chạy bộ quanh đài phun nước (1 giờ)</span><span class="row-desc">+20 Sức khỏe, +16 Tinh thần, +1 Thể chất (Tốn 22 Năng lượng, 18 Vệ sinh)</span></div>
            <button class="btn-glass" onclick="window._act('park_jog')">Chạy bộ</button>
          </div>
        </div>
      `
    });
  }
}

function openNPCModal(npc) {
  const line = npc.lines[Math.floor(Math.random() * npc.lines.length)];
  const greet =
    state.hour < 11 ? 'Buổi sáng tốt lành!' : state.hour < 17 ? 'Chào buổi chiều!' : 'Buổi tối an lành nhé!';
  const weatherNote = state.weather === 'rain' ? ' Trời đang mưa đấy, cẩn thận đường trơn nhé!' : '';
  state.needs.mood = clamp(state.needs.mood + 6, 0, 100);
  audio.chime(560, 0.14);
  openModal({
    kicker: 'CƯ DÂN BÌNH MINH VALLEY',
    title: `💬 ${npc.name}`,
    sub: npc.role,
    bodyHtml: `
      <div class="metric-box" style="font-size:13.5px;line-height:1.68;">
        “${greet}${weatherNote} ${line}”
      </div>
      <div style="font-size:12px;color:var(--emerald);">✨ Trò chuyện thân thiện (+6 Tinh thần)</div>
    `
  });
}

// --- IN-GAME SMARTPHONE ("ĐIỆN THOẠI BÌNH MINH") ---
async function openSmartphone(tab = activePhoneTab) {
  activePhoneTab = tab;
  const tabs = [
    ['life', '📋 Cuộc sống'],
    ['upgrade', '🏡 Nâng cấp'],
    ['map', '📍 Dẫn đường'],
    ['rank', '🏆 Xếp hạng'],
    ['guestbook', '✍️ Lưu bút']
  ];
  const tabsHtml = tabs
    .map(
      ([id, label]) =>
        `<button class="tab-btn ${id === tab ? 'active' : ''}" onclick="window._phoneTab('${id}')">${label}</button>`
    )
    .join('');

  let bodyHtml = '';
  if (tab === 'life') {
    const netWorth = state.money + (state.homeTier - 1) * 1500000;
    bodyHtml = `
      <div class="grid-2">
        <div class="metric-box"><div class="metric-k">Tiền mặt hiện có</div><div class="metric-v gold">${fmtVND(state.money)}</div></div>
        <div class="metric-box"><div class="metric-k">Tổng tài sản ước tính</div><div class="metric-v">${fmtVND(netWorth)}</div></div>
        <div class="metric-box"><div class="metric-k">Sự nghiệp / Nấu ăn</div><div class="metric-v">Cấp ${state.skills.career} • Cấp ${state.skills.cooking}</div></div>
        <div class="metric-box"><div class="metric-k">Nông trại / Câu cá / Thể chất</div><div class="metric-v">Cấp ${state.skills.farming} • Cấp ${state.skills.fishing} • Cấp ${state.skills.fitness}</div></div>
      </div>
      <div class="row-card">
        <div class="row-info">
          <span class="row-title">☁️ Đồng bộ Hồ Sơ Đám Mây</span>
          <span class="row-desc">${state.user ? `Đang đăng nhập: ${escapeHtml(state.user.displayName || state.user.email || 'Google')}` : 'Đăng nhập bằng Google để lưu cuộc sống & xuất hiện trên Bảng Xếp Hạng.'}</span>
        </div>
        <div class="row-right">
          <button class="btn-glass" onclick="window._act('cloud_save')">${state.user ? 'Lưu ngay' : 'Đăng nhập & Lưu'}</button>
          ${state.user ? `<button class="btn-glass danger" onclick="window._act('cloud_signout')">Thoát</button>` : ''}
        </div>
      </div>
      <div class="metric-box" style="font-size:12px;line-height:1.68;color:var(--ink-soft);">
        <strong style="color:var(--gold);">Quy tắc đời thực tại Bình Minh Valley:</strong><br/>
        • Giờ mở cửa thực: Café (06:30–22:00), Siêu thị (07:00–21:30), Studio (08:00–17:30).<br/>
        • Vệ sinh &lt; 25% không được vào ca làm; kiệt sức sẽ phải cấp cứu (180.000₫).<br/>
        • 07:00 sáng mỗi ngày tự thanh toán hóa đơn điện nước (từ 60.000₫).<br/>
        • Lái xe phải đổ xăng và chạy trên đường nhựa; phi xe vào công viên sẽ bị phạt 100.000₫.
      </div>
    `;
  } else if (tab === 'upgrade') {
    const carSwatches = CAR_COLORS.map(
      (c) =>
        `<button class="swatch-btn ${state.carColor === c.hex ? 'selected' : ''}" style="background:${c.hex};" title="${c.name}" onclick="window._act('car_color:${c.hex}')"></button>`
    ).join('');
    const shirtSwatches = SHIRT_COLORS.map(
      (c) =>
        `<button class="swatch-btn ${state.shirtColor === c.hex ? 'selected' : ''}" style="background:${c.hex};" title="${c.name}" onclick="window._act('shirt_color:${c.hex}')"></button>`
    ).join('');
    bodyHtml = `
      <div class="list-stack">
        <div class="row-card">
          <div class="row-info">
            <span class="row-title">🌿 Nâng cấp Biệt Thự Cấp 2 — Nhà Kính & Giàn Gỗ</span>
            <span class="row-desc">Xây thêm phòng trà nhà kính ngay trên mô hình 3D biệt thự + ngủ hồi thêm tinh thần.</span>
          </div>
          ${state.homeTier >= 2
            ? `<span style="color:var(--emerald);font-weight:700;font-size:12px;">✓ Đã sở hữu</span>`
            : `<div class="row-right"><span class="row-price">1.200.000₫</span><button class="btn-glass" onclick="window._act('upgrade_home:2')">Nâng cấp</button></div>`}
        </div>
        <div class="row-card">
          <div class="row-info">
            <span class="row-title">✨ Nâng cấp Biệt Thự Cấp 3 — Ban Công Kính & Đèn Sân</span>
            <span class="row-desc">Thêm ban công kính tầng 2 & trụ đèn sân vườn phát sáng rực rỡ vào ban đêm.</span>
          </div>
          ${state.homeTier >= 3
            ? `<span style="color:var(--emerald);font-weight:700;font-size:12px;">✓ Đã sở hữu</span>`
            : `<div class="row-right"><span class="row-price">2.800.000₫</span><button class="btn-glass" ${state.homeTier < 2 ? 'disabled' : ''} onclick="window._act('upgrade_home:3')">Nâng cấp</button></div>`}
        </div>
      </div>
      <div class="metric-box">
        <div class="metric-k">🎨 Sơn đổi màu xe ô tô 3D (Miễn phí)</div>
        <div class="swatch-row">${carSwatches}</div>
      </div>
      <div class="metric-box">
        <div class="metric-k">👕 Đổi màu trang phục nhân vật (Miễn phí)</div>
        <div class="swatch-row">${shirtSwatches}</div>
      </div>
    `;
  } else if (tab === 'map') {
    bodyHtml = `<div class="list-stack">${PLACES.map((p) => {
      const open = isPlaceOpen(p, state.hour);
      const hrs = p.hours[1] === 24 ? '24/7' : `${fmtHour(p.hours[0])}–${fmtHour(p.hours[1])}`;
      return `<div class="row-card">
        <div class="row-info">
          <span class="row-title"><span style="color:${p.color};">●</span> ${p.name}</span>
          <span class="row-desc">${hrs} • ${open ? '<span style="color:var(--emerald);">Đang mở cửa</span>' : '<span style="color:var(--coral);">Đóng cửa</span>'}</span>
        </div>
        <button class="btn-glass" onclick="window._act('wp:${p.id}')">📍 Dẫn đường</button>
      </div>`;
    }).join('')}</div>`;
  } else if (tab === 'rank') {
    bodyHtml = `<div id="rank-wrap" class="metric-box" style="font-size:12.5px;color:var(--ink-soft);">Đang tải Bảng Xếp Hạng cư dân...</div>`;
  } else if (tab === 'guestbook') {
    bodyHtml = `
      <form class="gb-form" id="gb-form">
        <input id="gb-msg" class="gb-input" type="text" maxlength="240" placeholder="Chia sẻ cảm nhận về Bình Minh Valley hôm nay..." required />
        <div style="display:flex;gap:8px;align-items:center;">
          <select id="gb-mood" class="gb-select" style="flex:1;">
            <option value="thu_thai">🌿 Thư thái ven hồ</option>
            <option value="tuyet_voi">🌅 Hoàng hôn tuyệt đẹp</option>
            <option value="cham_chi">💼 Chăm chỉ làm việc</option>
            <option value="lang_man">🌸 Lãng mạn công viên</option>
          </select>
          <button type="submit" class="btn-gold" style="width:auto;padding:10px 16px;font-size:13px;">Gửi lưu bút</button>
        </div>
      </form>
      <div id="gb-list" class="list-stack"><div class="metric-box" style="font-size:12.5px;color:var(--ink-soft);">Đang tải Sổ Lưu Bút...</div></div>
    `;
  }

  openModal({
    kicker: 'ĐIỆN THOẠI BÌNH MINH',
    title: `Ngày ${state.day} • ${DAYS_VN[(state.day - 1) % 7]}`,
    sub: `${fmtHour(state.hour)} • ${WEATHER_META[state.weather].icon} ${WEATHER_META[state.weather].label}`,
    tabsHtml,
    bodyHtml
  });

  // Hydrate live Cloud tabs (only query Firestore once authenticated)
  if (tab === 'rank') {
    const wrap = document.getElementById('rank-wrap');
    if (!state.user) {
      if (wrap) {
        wrap.innerHTML = `
          <div style="line-height:1.6;margin-bottom:12px;">
            Đăng nhập bằng Google để xem <strong>Bảng Xếp Hạng Cư Dân</strong> của Bình Minh Valley và đồng bộ hồ sơ của bạn!
          </div>
          <button class="btn-gold" onclick="window._act('cloud_save')">Đăng nhập bằng Google & Xem Xếp Hạng</button>
        `;
      }
      return;
    }
    try {
      cachedLeaderboard = await fetchLeaderboard(20);
      if (!wrap) return;
      if (!cachedLeaderboard.length) {
        wrap.innerHTML = `Chưa có cư dân nào ghi danh trên Bảng Xếp Hạng. Hãy bấm <strong>Lưu đám mây</strong> để trở thành cư dân đầu tiên của Bình Minh Valley!`;
      } else {
        wrap.outerHTML = `<div class="list-stack">${cachedLeaderboard
          .map(
            (r, i) => `<div class="row-card">
              <div class="row-info">
                <span class="row-title">${i === 0 ? '🥇' : i === 1 ? '🥈' : i === 2 ? '🥉' : `#${i + 1}`} ${escapeHtml(r.displayName)}</span>
                <span class="row-desc">Ngày ${r.day} • Sự nghiệp Cấp ${r.careerLevel} • Biệt thự Cấp ${r.homeTier}</span>
              </div>
              <span class="row-price">${fmtVND(r.netWorth)}</span>
            </div>`
          )
          .join('')}</div>`;
      }
    } catch {
      if (wrap) wrap.textContent = 'Không thể tải bảng xếp hạng lúc này. Hãy thử lại sau ít phút.';
    }
  } else if (tab === 'guestbook') {
    const form = document.getElementById('gb-form');
    if (form) {
      form.onsubmit = async (e) => {
        e.preventDefault();
        const msgInput = document.getElementById('gb-msg');
        const moodSel = document.getElementById('gb-mood');
        const text = msgInput.value.trim();
        if (!text) return;
        try {
          await postGuestbookMessage({ message: text, mood: moodSel.value, day: state.day });
          msgInput.value = '';
          showToast('✍️ Đã ghi lời nhắn vào Sổ Lưu Bút Thị Trấn!', 'good');
          audio.chime(690, 0.2);
          openSmartphone('guestbook');
        } catch (err) {
          if (err?.needsBrowserOpen) {
            handleCloudSaveAction();
          } else {
            showToast('⚠️ ' + (err?.message || 'Không thể gửi lời nhắn'), 'danger');
          }
        }
      };
    }
    const list = document.getElementById('gb-list');
    if (!state.user) {
      if (list) {
        list.innerHTML = `<div class="metric-box" style="font-size:12.5px;line-height:1.6;">
          Đăng nhập bằng Google để đọc lời nhắn của các cư dân khác và gửi lưu bút của riêng bạn.<br/>
          <button class="btn-glass" style="margin-top:10px;" onclick="window._act('cloud_save')">Đăng nhập bằng Google</button>
        </div>`;
      }
      return;
    }
    try {
      cachedGuestbook = await fetchGuestbook(25);
      if (!list) return;
      const moodLabel = {
        thu_thai: '🌿 Thư thái',
        tuyet_voi: '🌅 Tuyệt đẹp',
        cham_chi: '💼 Chăm chỉ',
        lang_man: '🌸 Lãng mạn'
      };
      if (!cachedGuestbook.length) {
        list.innerHTML = `<div class="metric-box" style="font-size:12.5px;color:var(--ink-soft);">Sổ lưu bút đang chờ dòng đầu tiên từ bạn!</div>`;
      } else {
        list.innerHTML = cachedGuestbook
          .map((g) => {
            const canDel = state.user && state.user.uid === g.ownerId;
            return `<div class="row-card">
              <div class="row-info">
                <span class="row-title">${escapeHtml(g.authorName)} <span style="font-weight:400;font-size:11px;color:var(--gold);">• ${moodLabel[g.mood] || '🌿'} • Ngày ${g.day}</span></span>
                <span class="row-desc" style="color:var(--ink);font-size:12.5px;margin-top:2px;">${escapeHtml(g.message)}</span>
              </div>
              ${canDel ? `<button class="btn-glass danger" style="padding:6px 10px;font-size:11px;" onclick="window._act('del_gb:${escapeHtml(g.id)}')">Xóa</button>` : ''}
            </div>`;
          })
          .join('');
      }
    } catch {
      if (list) list.innerHTML = `<div class="metric-box" style="font-size:12.5px;">Không thể tải sổ lưu bút lúc này.</div>`;
    }
  }
}

window._phoneTab = (tab) => openSmartphone(tab);

// --- ACTION DISPATCHER ---
window._act = async function (cmd) {
  const n = state.needs;
  if (cmd === 'sleep8' || cmd === 'sleep2') {
    const hrs = cmd === 'sleep8' ? 8 : 2;
    advanceHours(hrs);
    const tierMood = hrs === 8 ? 15 + (state.homeTier - 1) * 6 : 6;
    n.energy = clamp(n.energy + (hrs === 8 ? 100 : 36), 0, 100);
    n.health = clamp(n.health + (hrs === 8 ? 25 : 6), 0, 100);
    n.mood = clamp(n.mood + tierMood, 0, 100);
    n.hunger = clamp(n.hunger - hrs * 3.0, 0, 100);
    showToast(`🛏️ Bạn đã ngủ sâu ${hrs} giờ! Hiện là ${fmtHour(state.hour)}.`, 'good');
    audio.chime(523, 0.24);
    closeModal();
  } else if (cmd === 'shower') {
    advanceHours(0.35);
    n.hygiene = 100;
    n.mood = clamp(n.mood + 14, 0, 100);
    showToast('🚿 Tắm nước ấm sảng khoái! Vệ sinh đạt 100%.', 'good');
    audio.chime(620, 0.18);
    closeModal();
  } else if (cmd.startsWith('cook_')) {
    const map = {
      cook_egg: { item: 'egg_bread', hunger: 44, health: 4, mood: 8, name: 'Trứng ốp la & Bánh mì' },
      cook_greens: { item: 'greens', hunger: 40, health: 12, mood: 10, name: 'Canh rau vườn hữu cơ' },
      cook_pho: { item: 'beef_spice', hunger: 88, health: 22, mood: 24, name: 'Phở bò đặc biệt' }
    };
    if (cmd === 'cook_fish') {
      const fid = hasInv('fish_carp') ? 'fish_carp' : hasInv('fish_perch') ? 'fish_perch' : null;
      if (!fid) return;
      addInv(fid, -1);
      advanceHours(0.5);
      n.hunger = clamp(n.hunger + 68, 0, 100);
      n.mood = clamp(n.mood + 16, 0, 100);
      n.health = clamp(n.health + 12, 0, 100);
      state.skills.cooking += 1;
      showToast('🍲 Thưởng thức Cơm cá kho tộ thơm nức nhà!', 'good');
    } else {
      const r = map[cmd];
      if (!r || !hasInv(r.item)) return;
      addInv(r.item, -1);
      advanceHours(0.4);
      n.hunger = clamp(n.hunger + r.hunger, 0, 100);
      n.health = clamp(n.health + r.health, 0, 100);
      n.mood = clamp(n.mood + r.mood, 0, 100);
      state.skills.cooking += 1;
      showToast(`🍽️ Đã nấu và thưởng thức ${r.name}!`, 'good');
    }
    audio.chime(660, 0.2);
    openPlaceModal(PLACES[0]);
  } else if (cmd === 'drink_coffee') {
    if (state.money < 35000) return showToast('Không đủ tiền mặt!', 'danger');
    changeMoney(-35000);
    advanceHours(0.3);
    n.energy = clamp(n.energy + 30, 0, 100);
    n.mood = clamp(n.mood + 20, 0, 100);
    showToast('☕ Cà phê sữa đá đậm đà bên mặt hồ thật tuyệt!', 'good');
    audio.chime(680, 0.18);
    closeModal();
  } else if (cmd === 'eat_pastry') {
    if (state.money < 55000) return showToast('Không đủ tiền mặt!', 'danger');
    changeMoney(-55000);
    advanceHours(0.4);
    n.hunger = clamp(n.hunger + 48, 0, 100);
    n.mood = clamp(n.mood + 16, 0, 100);
    showToast('🥐 Bánh sừng bò giòn rụm mới ra lò!', 'good');
    audio.chime(640, 0.18);
    closeModal();
  } else if (cmd === 'work_cafe') {
    if (n.hygiene < 25) return showToast('💧 Cô Lan nhắc: Cháu nhớ về nhà tắm rửa sạch sẽ trước khi đứng quầy nhé!', 'warn');
    if (n.energy < 24) return showToast('⚡ Bạn hơi mệt, hãy nghỉ ngơi trước khi làm ca!', 'warn');
    const pay = 145000 + (state.skills.career - 1) * 35000;
    advanceHours(2.0);
    changeMoney(pay);
    gainCareerXP(45);
    n.energy = clamp(n.energy - 25, 0, 100);
    n.hygiene = clamp(n.hygiene - 14, 0, 100);
    n.hunger = clamp(n.hunger - 12, 0, 100);
    showToast(`☕ Hoàn thành ca pha chế! Nhận lương +${fmtVND(pay)}.`, 'good');
    audio.chime(780, 0.24);
    closeModal();
  } else if (cmd === 'work_office') {
    if (n.hygiene < 25) return showToast('💧 Quy định Studio: Hãy vệ sinh cá nhân sạch sẽ trước khi đi làm!', 'warn');
    if (n.energy < 32) return showToast('⚡ Năng lượng quá thấp để tập trung làm việc!', 'warn');
    const pay = 280000 + (state.skills.career - 1) * 85000;
    advanceHours(3.0);
    changeMoney(pay);
    gainCareerXP(70);
    n.energy = clamp(n.energy - 34, 0, 100);
    n.hunger = clamp(n.hunger - 18, 0, 100);
    n.hygiene = clamp(n.hygiene - 10, 0, 100);
    n.mood = clamp(n.mood - 5, 0, 100);
    showToast(`💼 Hoàn thành ca làm việc tại Studio! Nhận lương +${fmtVND(pay)}.`, 'good');
    audio.chime(820, 0.26);
    closeModal();
  } else if (cmd === 'start_delivery') {
    const targets = PLACES.filter((p) => ['cafe', 'market', 'pier', 'home'].includes(p.id));
    const pick = targets[Math.floor(Math.random() * targets.length)];
    state.delivery = { targetId: pick.id, targetName: pick.name, reward: 180000 };
    setWaypoint(pick);
    showToast(`📦 Nhận đơn giao bưu kiện đến ${pick.name} (+180.000₫)!`, 'good');
    closeModal();
  } else if (cmd.startsWith('buy:')) {
    const id = cmd.slice(4);
    const it = ITEMS[id];
    if (!it) return;
    if (state.money < it.price) return showToast('Không đủ tiền mua món này!', 'danger');
    changeMoney(-it.price);
    addInv(id, 1);
    showToast(`🛒 Đã mua ${it.name} (-${fmtVND(it.price)})`, 'good');
    audio.chime(640, 0.14);
    openPlaceModal(PLACES[2]);
  } else if (cmd.startsWith('sell:')) {
    const id = cmd.slice(5);
    const it = ITEMS[id];
    const q = state.inv[id] || 0;
    if (!it || q <= 0) return;
    const total = it.sell * q;
    addInv(id, -q);
    changeMoney(total);
    showToast(`💰 Đã bán ${q} ${it.name} (+${fmtVND(total)})`, 'good');
    audio.chime(780, 0.22);
    openPlaceModal(PLACES[2]);
  } else if (cmd.startsWith('plant:')) {
    const [, idxStr, crop] = cmd.split(':');
    const seedKey = crop === 'greens' ? 'seed_greens' : crop === 'tomato' ? 'seed_tomato' : 'seed_sunflw';
    if (!hasInv(seedKey)) return;
    const p = FARM_PLOTS[Number(idxStr)];
    addInv(seedKey, -1);
    p.crop = crop;
    p.stage = 1;
    p.progress = 0.12;
    p.watered = state.weather === 'rain';
    n.energy = clamp(n.energy - 5, 0, 100);
    n.hygiene = clamp(n.hygiene - 5, 0, 100);
    engine.arch.syncFarmVisuals();
    audio.chime(560, 0.15);
    openPlaceModal(PLACES[4]);
  } else if (cmd.startsWith('water:')) {
    const p = FARM_PLOTS[Number(cmd.split(':')[1])];
    p.watered = true;
    n.energy = clamp(n.energy - 3, 0, 100);
    engine.arch.syncFarmVisuals();
    showToast(`💧 Đã tưới ẩm luống #${p.id + 1}!`, 'good');
    audio.chime(500, 0.14);
    openPlaceModal(PLACES[4]);
  } else if (cmd.startsWith('harvest:')) {
    const p = FARM_PLOTS[Number(cmd.split(':')[1])];
    if (!p.crop || p.stage < 3) return;
    const qty = state.skills.farming >= 3 ? 2 : 1;
    addInv(p.crop, qty);
    state.skills.farming += 1;
    showToast(`🌾 Thu hoạch được ${qty} ${ITEMS[p.crop].name}!`, 'good');
    p.crop = null;
    p.stage = 0;
    p.progress = 0;
    p.watered = false;
    engine.arch.syncFarmVisuals();
    n.mood = clamp(n.mood + 10, 0, 100);
    audio.chime(760, 0.22);
    openPlaceModal(PLACES[4]);
  } else if (cmd === 'fish_start') {
    if (!hasInv('bait')) return;
    addInv('bait', -1);
    const zStart = 26 + Math.random() * 42;
    const zWidth = Math.max(15, 25 - Math.min(state.skills.fishing, 6));
    activeFishing = { pos: 0, dir: 1, speed: 92 + Math.random() * 42, zStart, zEnd: zStart + zWidth };
    const ui = document.getElementById('fish-ui');
    if (ui) {
      ui.innerHTML = `
        <div class="fish-track">
          <div class="fish-zone" style="left:${zStart}%;width:${zWidth}%;"></div>
          <div class="fish-cursor" id="fish-cur" style="left:0%;"></div>
        </div>
        <button class="btn-gold" onclick="window._act('fish_catch')">⚡ GIẬT CẦN NGAY!</button>
      `;
    }
  } else if (cmd === 'fish_catch') {
    if (!activeFishing) return;
    const hit = activeFishing.pos >= activeFishing.zStart && activeFishing.pos <= activeFishing.zEnd;
    activeFishing = null;
    advanceHours(0.35);
    n.energy = clamp(n.energy - 8, 0, 100);
    if (hit) {
      const r = Math.random();
      const fid = r > 0.8 ? 'fish_salmon' : r > 0.44 ? 'fish_carp' : 'fish_perch';
      addInv(fid, 1);
      state.skills.fishing += 1;
      n.mood = clamp(n.mood + 15, 0, 100);
      showToast(`🎣 Tuyệt vời! Bạn vừa câu được ${ITEMS[fid].name}!`, 'good');
      audio.chime(820, 0.24);
    } else {
      showToast('🌊 Cá đã tuột lưỡi câu rồi, thử thả cần lại nhé!', 'warn');
    }
    openPlaceModal(PLACES[5]);
  } else if (cmd === 'relax_pier' || cmd === 'park_rest') {
    advanceHours(0.5);
    n.mood = clamp(n.mood + 22, 0, 100);
    n.energy = clamp(n.energy + 15, 0, 100);
    showToast('🌿 Không khí trong lành giúp tâm trí bạn thư thái hẳn!', 'good');
    audio.chime(580, 0.2);
    closeModal();
  } else if (cmd === 'park_jog') {
    if (n.energy < 22) return showToast('Bạn hơi mệt, hãy nghỉ chút trước khi chạy bộ!', 'warn');
    advanceHours(1.0);
    n.health = clamp(n.health + 20, 0, 100);
    n.mood = clamp(n.mood + 16, 0, 100);
    n.energy = clamp(n.energy - 22, 0, 100);
    n.hygiene = clamp(n.hygiene - 18, 0, 100);
    state.skills.fitness += 1;
    showToast(`🏃 Chạy bộ xong! Thể chất tăng lên Cấp ${state.skills.fitness}.`, 'good');
    audio.chime(660, 0.2);
    closeModal();
  } else if (cmd === 'refuel') {
    const missing = Math.max(0, Math.round(100 - state.car.fuel));
    const cost = missing * 2200;
    if (state.money < cost) return showToast('Không đủ tiền đổ xăng!', 'danger');
    changeMoney(-cost);
    state.car.fuel = 100;
    showToast(`⛽ Đã đổ đầy bình xăng (-${fmtVND(cost)})!`, 'good');
    audio.chime(620, 0.2);
    closeModal();
  } else if (cmd.startsWith('upgrade_home:')) {
    const tier = Number(cmd.split(':')[1]);
    const cost = tier === 2 ? 1200000 : 2800000;
    if (state.money < cost) return showToast(`Cần ${fmtVND(cost)} để nâng cấp Biệt Thự Cấp ${tier}!`, 'danger');
    changeMoney(-cost);
    state.homeTier = tier;
    engine.arch.setHomeTier(tier);
    showToast(`🏡 Chúc mừng! Biệt Thự Bình Minh đã nâng cấp lên Cấp ${tier} trực tiếp trên bản đồ 3D!`, 'good');
    audio.chime(880, 0.35);
    openSmartphone('upgrade');
  } else if (cmd.startsWith('car_color:')) {
    state.carColor = cmd.slice(10);
    engine.carEntity.setColor(state.carColor);
    showToast('🚗 Đã sơn lại màu xe ô tô 3D!', 'good');
    openSmartphone('upgrade');
  } else if (cmd.startsWith('shirt_color:')) {
    state.shirtColor = cmd.slice(12);
    engine.playerModel.setShirtColor(state.shirtColor);
    showToast('👕 Đã thay đổi trang phục nhân vật!', 'good');
    openSmartphone('upgrade');
  } else if (cmd.startsWith('wp:')) {
    const pid = cmd.slice(3);
    const pl = PLACES.find((p) => p.id === pid);
    if (pl) {
      setWaypoint(pl);
      closeModal();
    }
  } else if (cmd === 'cloud_save') {
    await handleCloudSaveAction();
    if (modalOpen) openSmartphone('life');
  } else if (cmd === 'cloud_signout') {
    await signOutUser();
    showToast('Đã đăng xuất tài khoản Google.');
    openSmartphone('life');
  } else if (cmd.startsWith('del_gb:')) {
    const id = cmd.slice(7);
    try {
      await deleteGuestbookMessage(id);
      showToast('Đã xóa lời nhắn của bạn.');
      openSmartphone('guestbook');
    } catch (err) {
      showToast('⚠️ ' + (err?.message || 'Không thể xóa lời nhắn'), 'danger');
    }
  }
};

// --- CONTROLS & QUICK BUTTONS ---
const keys = {};
window.addEventListener('keydown', (e) => {
  if (e.target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName)) {
    if (e.code === 'Escape' && modalOpen) closeModal();
    return;
  }
  if (e.code === 'Escape' && modalOpen) {
    closeModal();
    return;
  }
  keys[e.code] = true;
  if (!state.started || modalOpen) return;
  if (e.code === 'KeyE') triggerInteract();
  if (e.code === 'KeyF') toggleDriveCar();
  if (e.code === 'KeyV') toggleCameraMode();
  if (e.code === 'KeyH') togglePhotoMode();
  if (e.code === 'KeyP') openSmartphone('life');
  if (e.code === 'KeyL' && state.car.driving) toggleHeadlights();
});
window.addEventListener('keyup', (e) => {
  keys[e.code] = false;
});

let dragging = false;
let lastMX = 0;
let lastMY = 0;
canvas.addEventListener('pointerdown', (e) => {
  if (!state.started || modalOpen) return;
  dragging = true;
  lastMX = e.clientX;
  lastMY = e.clientY;
  canvas.setPointerCapture(e.pointerId);
});
canvas.addEventListener('pointermove', (e) => {
  if (!dragging) return;
  const dx = e.clientX - lastMX;
  const dy = e.clientY - lastMY;
  lastMX = e.clientX;
  lastMY = e.clientY;
  state.cam.yaw -= dx * 0.0055;
  state.cam.pitch = clamp(state.cam.pitch + dy * 0.0045, state.cam.firstPerson ? -0.65 : 0.04, 0.92);
});
canvas.addEventListener('pointerup', () => {
  dragging = false;
});
canvas.addEventListener(
  'wheel',
  (e) => {
    if (!state.started || modalOpen) return;
    state.cam.dist = clamp(state.cam.dist + e.deltaY * 0.005, 3.2, 16.5);
  },
  { passive: true }
);

// Touch Virtual Joystick
const touchPad = document.getElementById('touch-pad');
const touchKnob = document.getElementById('touch-knob');
const touchVec = { x: 0, y: 0 };
let touchId = null;
touchPad.addEventListener('pointerdown', (e) => {
  touchId = e.pointerId;
  touchPad.setPointerCapture(e.pointerId);
  updateTouch(e);
});
touchPad.addEventListener('pointermove', (e) => {
  if (e.pointerId === touchId) updateTouch(e);
});
touchPad.addEventListener('pointerup', () => {
  touchId = null;
  touchVec.x = 0;
  touchVec.y = 0;
  touchKnob.style.transform = 'translate(0px, 0px)';
});
function updateTouch(e) {
  const r = touchPad.getBoundingClientRect();
  const dx = e.clientX - (r.left + r.width / 2);
  const dy = e.clientY - (r.top + r.height / 2);
  const maxR = r.width * 0.36;
  const dist = Math.hypot(dx, dy) || 1;
  const cl = Math.min(dist, maxR);
  touchVec.x = (dx / dist) * (cl / maxR);
  touchVec.y = (dy / dist) * (cl / maxR);
  touchKnob.style.transform = `translate(${touchVec.x * maxR}px, ${touchVec.y * maxR}px)`;
}

function toggleCameraMode() {
  state.cam.firstPerson = !state.cam.firstPerson;
  document.getElementById('btn-cam').textContent = state.cam.firstPerson ? '👁️ Góc 1' : '👁️ Góc 3';
  document.getElementById('crosshair').classList.toggle('visible', state.cam.firstPerson && !state.cam.photoMode);
}
function togglePhotoMode() {
  state.cam.photoMode = !state.cam.photoMode;
  document.getElementById('hud').classList.toggle('photo-mode', state.cam.photoMode);
  document.getElementById('photo-exit').classList.toggle('hidden', !state.cam.photoMode);
  document.getElementById('crosshair').classList.toggle('visible', state.cam.firstPerson && !state.cam.photoMode);
}
function toggleHeadlights() {
  state.car.headlights = !state.car.headlights;
  document.getElementById('btn-headlight').classList.toggle('active', state.car.headlights);
}

document.getElementById('btn-start').onclick = () => {
  state.started = true;
  document.getElementById('title-screen').classList.add('dismissed');
  audio.init();
  audio.chime(587, 0.3);
  showToast('🌅 Chào mừng tới Bình Minh Valley! Bấm F gần xe để lái, hoặc bấm P mở Điện thoại.', 'good');
};

document.getElementById('btn-title-google').onclick = async () => {
  try {
    await signInWithGoogle();
  } catch (err) {
    if (err?.needsBrowserOpen) {
      showIframeFallbackHint(
        document.getElementById('auth-iframe-hint'),
        'Popup đăng nhập Google bị chặn.'
      );
    } else {
      showToast('⚠️ ' + (err?.message || 'Đăng nhập chưa thành công'), 'warn');
    }
  }
};

document.getElementById('btn-quality').onclick = () => {
  state.quality = state.quality === 'high' ? 'medium' : 'high';
  engine.setQuality(state.quality);
  document.getElementById('btn-quality').textContent =
    state.quality === 'high' ? '✨ Đồ họa: Cao' : '✨ Đồ họa: Mượt';
};

document.getElementById('btn-cloud').onclick = handleCloudSaveAction;
document.getElementById('btn-cam').onclick = toggleCameraMode;
document.getElementById('btn-photo').onclick = togglePhotoMode;
document.getElementById('photo-exit').onclick = togglePhotoMode;
document.getElementById('btn-headlight').onclick = toggleHeadlights;
document.getElementById('btn-exit-car').onclick = toggleDriveCar;
document.getElementById('btn-phone').onclick = () => openSmartphone('life');

document.getElementById('btn-audio').onclick = () => {
  audio.setEnabled(!audio.enabled);
  document.getElementById('btn-audio').textContent = audio.enabled ? '🔊' : '🔇';
};

const atmoDrawer = document.getElementById('atmo-drawer');
document.getElementById('btn-atmo').onclick = () => {
  atmoDrawer.classList.toggle('open');
  document.getElementById('btn-atmo').classList.toggle('active', atmoDrawer.classList.contains('open'));
};
document.querySelectorAll('[data-settime]').forEach((btn) => {
  btn.onclick = () => {
    state.hour = parseFloat(btn.dataset.settime);
    showToast(`🕒 Đã chuyển thời gian sang ${fmtHour(state.hour)}`);
  };
});
document.querySelectorAll('[data-setweather]').forEach((btn) => {
  btn.onclick = () => {
    state.weather = btn.dataset.setweather;
    const wm = WEATHER_META[state.weather];
    showToast(`${wm.icon} Thời tiết: ${wm.label}`);
  };
});
document.querySelectorAll('[data-setspeed]').forEach((btn) => {
  btn.onclick = () => {
    state.timeSpeed = parseFloat(btn.dataset.setspeed);
    showToast(`⏩ Tốc độ thời gian: ${state.timeSpeed}x`);
  };
});

document.getElementById('btn-bag').onclick = () => {
  const entries = Object.entries(state.inv).filter(([, q]) => q > 0);
  const bodyHtml = entries.length
    ? `<div class="list-stack">${entries
        .map(([id, q]) => {
          const it = ITEMS[id] || { name: id, desc: '' };
          return `<div class="row-card"><div class="row-info"><span class="row-title">${it.name}</span><span class="row-desc">${it.desc}</span></div><span class="row-price">×${q}</span></div>`;
        })
        .join('')}</div>`
    : `<div class="metric-box" style="font-size:13px;color:var(--ink-soft);">Túi đồ đang trống. Hãy ghé Siêu Thị Minh Tâm, làm vườn hoặc câu cá nhé!</div>`;
  openModal({ kicker: 'HÀNH TRANG', title: '🎒 Túi Đồ Cá Nhân', sub: `Số dư: ${fmtVND(state.money)}`, bodyHtml });
};

document.getElementById('btn-help').onclick = () => {
  openModal({
    kicker: 'HƯỚNG DẪN ĐIỀU KHIỂN',
    title: '⌨️ Phím Tắt & Mẹo Sinh Sống',
    sub: 'Hỗ trợ cả Bàn phím/Chuột và Điện thoại cảm ứng',
    bodyHtml: `
      <div class="metric-box" style="font-size:13px;line-height:1.8;">
        • <strong>W A S D</strong> / Phím mũi tên: Di chuyển hoặc lái xe (giữ <strong>Shift</strong> để chạy nhanh)<br/>
        • <strong>Kéo chuột</strong>: Xoay góc nhìn 360° • <strong>Con lăn chuột</strong>: Phóng to / thu nhỏ<br/>
        • <strong>E</strong>: Tương tác địa điểm, nấu ăn, làm việc, làm vườn, câu cá, trò chuyện cư dân<br/>
        • <strong>F</strong>: Lên / Xuống xe ô tô • <strong>L</strong>: Bật / Tắt đèn pha khi lái xe<br/>
        • <strong>P</strong>: Mở <strong>Điện thoại Bình Minh</strong> (Nâng cấp Biệt thự 3D, đổi màu xe, Dẫn đường, Xếp hạng, Lưu bút)<br/>
        • <strong>V</strong>: Đổi Góc nhìn Thứ 3 ↔ Thứ 1 • <strong>H</strong>: Ẩn toàn bộ giao diện chụp ảnh
      </div>
    `
  });
};

function findNearestTarget() {
  const px = state.car.driving ? state.car.x : state.player.x;
  const pz = state.car.driving ? state.car.z : state.player.z;

  if (!state.car.driving && Math.hypot(px - state.car.x, pz - state.car.z) < 4.5) {
    return {
      type: 'car',
      key: 'F',
      label: 'Lên xe Sedan Bình Minh',
      sub: `Nhiên liệu: ${Math.round(state.car.fuel)}% • Tuân thủ làn đường nhựa`
    };
  }
  let best = null;
  let bestD = 999;
  for (const p of PLACES) {
    if (state.car.driving && p.id !== 'fuel') continue;
    const d = Math.hypot(px - p.x, pz - p.z);
    if (d < p.r && d < bestD) {
      bestD = d;
      const open = isPlaceOpen(p, state.hour);
      best = {
        type: 'place',
        place: p,
        key: 'E',
        label: p.name,
        sub: p.hours[1] === 24 ? 'Mở cửa 24/7' : open ? `Đang mở • ${fmtHour(p.hours[0])}–${fmtHour(p.hours[1])}` : `Đóng cửa • Mở từ ${fmtHour(p.hours[0])}`
      };
    }
  }
  if (best) return best;

  if (!state.car.driving) {
    for (const npc of engine.npcs) {
      if (Math.hypot(px - npc.x, pz - npc.z) < 3.4) {
        return { type: 'npc', npc, key: 'E', label: `Trò chuyện với ${npc.name}`, sub: npc.role };
      }
    }
  }
  return null;
}

function triggerInteract() {
  if (!currentTarget) return;
  if (currentTarget.type === 'car') toggleDriveCar();
  else if (currentTarget.type === 'place') openPlaceModal(currentTarget.place);
  else if (currentTarget.type === 'npc') openNPCModal(currentTarget.npc);
}
document.getElementById('interact-card').onclick = triggerInteract;

function toggleDriveCar() {
  if (state.car.driving) {
    state.car.driving = false;
    state.car.speed = 0;
    state.player.x = state.car.x - Math.cos(state.car.rot) * 2.3;
    state.player.z = state.car.z + Math.sin(state.car.rot) * 2.3;
    showToast('🚶 Đã đỗ xe và bước xuống.');
  } else {
    const d = Math.hypot(state.player.x - state.car.x, state.player.z - state.car.z);
    if (d < 5.0) {
      state.car.driving = true;
      showToast('🚗 Đã lên xe! Dùng WASD lái xe, L bật đèn pha. Chú ý chạy đúng đường nhựa!', 'good');
      audio.chime(440, 0.2);
    } else {
      showToast(`🚗 Xe của bạn đang đậu cách đây ${Math.round(d)}m (chấm xanh ngọc trên radar).`, 'warn');
    }
  }
}

// --- UPDATE SIMULATION & HUD ---
function updateSimulation(dt, atmo) {
  if (state.started && !modalOpen) {
    const dHours = (dt * state.timeSpeed) / 60.0;
    state.hour += dHours;
    if (state.hour >= 24) {
      state.hour -= 24;
      state.day += 1;
    }
    checkDailyBill();
    updateFarmGrowth(dHours);

    state.weatherTimer -= dHours;
    if (state.weatherTimer <= 0) {
      const pool = ['clear', 'clear', 'cloudy', 'rain', 'mist'];
      state.weather = pool[Math.floor(Math.random() * pool.length)];
      state.weatherTimer = 5 + Math.random() * 7;
      const wm = WEATHER_META[state.weather];
      showToast(`${wm.icon} Thời tiết thung lũng chuyển sang: ${wm.label}`);
    }

    const n = state.needs;
    const sprinting = !state.car.driving && (keys.ShiftLeft || keys.ShiftRight) && state.player.speed > 0.5;
    n.hunger = clamp(n.hunger - dHours * 3.0, 0, 100);
    n.energy = clamp(n.energy - dHours * (sprinting ? 8.2 : 3.5), 0, 100);
    n.hygiene = clamp(n.hygiene - dHours * (sprinting ? 4.2 : 1.7), 0, 100);
    const rainPenalty = state.weather === 'rain' && !state.car.driving ? -4.5 : 0.9;
    n.mood = clamp(n.mood + dHours * (rainPenalty - (n.hunger < 25 ? 5 : 0) - (n.hygiene < 25 ? 4 : 0)), 0, 100);
    if (n.hunger < 15 || n.energy < 10) {
      n.health = clamp(n.health - dHours * 7.5, 0, 100);
    } else if (n.hunger > 60 && n.energy > 50) {
      n.health = clamp(n.health + dHours * 1.6, 0, 100);
    }

    if (n.energy <= 0.1 || n.health <= 0.1) {
      state.car.driving = false;
      state.car.speed = 0;
      state.player.x = -24.5;
      state.player.z = 1.0;
      advanceHours(6);
      state.money -= 180000;
      n.energy = 78;
      n.health = 70;
      n.hunger = Math.max(n.hunger, 45);
      showToast('🚑 Bạn kiệt sức và được đưa về nhà chăm sóc! Phí y tế: -180.000₫.', 'danger');
    }
  }

  // Fishing minigame bar
  if (activeFishing) {
    activeFishing.pos += activeFishing.dir * activeFishing.speed * dt;
    if (activeFishing.pos >= 96) {
      activeFishing.pos = 96;
      activeFishing.dir = -1;
    }
    if (activeFishing.pos <= 0) {
      activeFishing.pos = 0;
      activeFishing.dir = 1;
    }
    const cur = document.getElementById('fish-cur');
    if (cur) cur.style.left = activeFishing.pos + '%';
  }

  // Living Townsfolk NPC walking & articulated limb animation
  for (const npc of engine.npcs) {
    const tgt = npc.route[npc.rIdx];
    const dx = tgt[0] - npc.x;
    const dz = tgt[1] - npc.z;
    const dist = Math.hypot(dx, dz);
    if (dist < 0.6) {
      npc.rIdx = (npc.rIdx + 1) % npc.route.length;
    } else {
      npc.x += (dx / dist) * npc.speed * dt;
      npc.z += (dz / dist) * npc.speed * dt;
      npc.rot = Math.atan2(dx, dz);
      npc.walkPhase += dt * npc.speed * 4.2;
    }
    npc.model.mesh.position.set(npc.x, getGroundY(npc.x, npc.z), npc.z);
    npc.model.mesh.rotation.y = npc.rot;
    npc.model.animate(npc.walkPhase, 0.85);
  }

  // Player / Car Movement
  if (state.started && !modalOpen) {
    let fwd = (keys.KeyW || keys.ArrowUp ? 1 : 0) - (keys.KeyS || keys.ArrowDown ? 1 : 0);
    let side = (keys.KeyD || keys.ArrowRight ? 1 : 0) - (keys.KeyA || keys.ArrowLeft ? 1 : 0);
    if (Math.abs(touchVec.y) > 0.08 || Math.abs(touchVec.x) > 0.08) {
      fwd = -touchVec.y;
      side = touchVec.x;
    }

    if (state.car.driving) {
      const c = state.car;
      if (c.fuel <= 0.1 && Math.abs(fwd) > 0.1) {
        fwd = 0;
        if (Math.random() < 0.03) showToast('⛽ Xe đã hết xăng! Bấm F xuống xe hoặc ghé Trạm Xăng.', 'danger');
      }
      const maxSpd = 18.0;
      if (fwd > 0) c.speed = Math.min(maxSpd, c.speed + 12.0 * dt * fwd);
      else if (fwd < 0) c.speed = Math.max(-6.8, c.speed + 14.5 * dt * fwd);
      else c.speed *= Math.pow(0.16, dt);

      c.steer += (-side - c.steer) * Math.min(1, dt * 8);
      if (Math.abs(c.speed) > 0.35) {
        const sign = c.speed >= 0 ? 1 : -1;
        c.rot -= side * 2.15 * dt * sign * Math.min(1, Math.abs(c.speed) / 4.2);
      }
      const nx = c.x + Math.sin(c.rot) * c.speed * dt;
      const nz = c.z + Math.cos(c.rot) * c.speed * dt;
      const [rx, rz] = resolveMovement(c.x, c.z, nx, nz, 1.35);
      if (rx === c.x && rz === c.z && Math.abs(c.speed) > 1.0) c.speed *= -0.25;
      c.x = rx;
      c.z = rz;
      c.y = getGroundY(c.x, c.z);
      c.fuel = clamp(c.fuel - Math.abs(c.speed) * dt * 0.04, 0, 100);
      state.player.x = c.x;
      state.player.z = c.z;
      state.player.y = c.y;

      if (!dragging && Math.abs(c.speed) > 1.0) {
        const targetYaw = c.rot + Math.PI;
        const diff = ((targetYaw - state.cam.yaw + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
        state.cam.yaw += diff * Math.min(1, dt * 2.6);
      }

      const kmh = Math.abs(c.speed) * 3.6;
      c.offroadWarn = Math.max(0, c.offroadWarn - dt);
      const illegal = isParkPlaza(c.x, c.z) || (!isRoad(c.x, c.z) && !isSidewalk(c.x, c.z) && kmh > 28);
      if (illegal && kmh > 10 && c.offroadWarn <= 0) {
        c.offroadWarn = 8.0;
        if (state.finesPaid === 0 && !isParkPlaza(c.x, c.z)) {
          showToast('⚠️ Nhắc nhở giao thông: Vui lòng lái xe trên làn đường nhựa!', 'warn');
          state.finesPaid = 1;
        } else {
          state.money -= 100000;
          state.finesPaid += 100000;
          showToast('🚨 Phạt vi phạm giao thông (Lái xe vào khu đi bộ / chạy ẩu): -100.000₫', 'danger');
        }
      }
    } else {
      const p = state.player;
      const mag = Math.hypot(fwd, side);
      if (mag > 0.05) {
        const canSprint = (keys.ShiftLeft || keys.ShiftRight) && state.needs.energy > 12;
        const spd = canSprint ? 7.9 : 4.6;
        const camFwdX = -Math.sin(state.cam.yaw);
        const camFwdZ = -Math.cos(state.cam.yaw);
        const camRightX = Math.cos(state.cam.yaw);
        const camRightZ = -Math.sin(state.cam.yaw);
        const mx = (camFwdX * fwd + camRightX * side) / Math.max(1, mag);
        const mz = (camFwdZ * fwd + camRightZ * side) / Math.max(1, mag);
        const [rx, rz] = resolveMovement(p.x, p.z, p.x + mx * spd * dt, p.z + mz * spd * dt, 0.45);
        p.x = rx;
        p.z = rz;
        p.speed = spd;
        p.walkPhase += dt * spd * 2.15;
        p.rot = Math.atan2(mx, mz);
      } else {
        p.speed = 0;
      }
      p.y = getGroundY(p.x, p.z);
    }

    // Auto-clear waypoint upon arrival
    if (state.waypoint) {
      const px = state.car.driving ? state.car.x : state.player.x;
      const pz = state.car.driving ? state.car.z : state.player.z;
      if (Math.hypot(px - state.waypoint.x, pz - state.waypoint.z) < 7.0) {
        showToast(`📍 Đã đến ${state.waypoint.name}!`, 'good');
        clearWaypoint();
      }
    }
  }

  // Sync 3D Player & Car transforms
  engine.playerModel.mesh.visible = !state.car.driving && (!state.cam.firstPerson || !state.started);
  engine.playerModel.mesh.position.set(state.player.x, state.player.y, state.player.z);
  engine.playerModel.mesh.rotation.y = state.player.rot;
  engine.playerModel.animate(state.player.walkPhase, clamp(state.player.speed / 5.5, 0, 1.25));

  engine.carEntity.mesh.position.set(state.car.x, state.car.y, state.car.z);
  engine.carEntity.mesh.rotation.y = state.car.rot;
  const lightsOn = state.car.headlights || (atmo.nightFactor > 0.35 && state.car.driving) || atmo.nightFactor > 0.55;
  engine.carEntity.updateWheels(state.car.speed, state.car.steer, dt, lightsOn);
}

function updateHUD(atmo) {
  const wm = WEATHER_META[state.weather];
  document.getElementById('hud-time').textContent = fmtHour(state.hour);
  document.getElementById('hud-day').textContent = `Ngày ${state.day} • ${DAYS_VN[(state.day - 1) % 7]}`;
  document.getElementById('hud-dial').textContent = atmo.nightFactor > 0.5 ? '🌙' : atmo.goldenFactor > 0.4 ? '🌅' : '☀️';
  document.getElementById('hud-weather').textContent = `${wm.icon} ${wm.label}`;
  document.getElementById('hud-temp').textContent = `${atmo.tempC}°C • ${state.weather === 'rain' ? 'Đường ướt' : 'Gió nhẹ'}`;
  document.getElementById('hud-money').textContent = fmtVND(state.money);

  const qEl = document.getElementById('hud-quest');
  if (state.delivery) {
    qEl.innerHTML = `<span>📦 <strong>Giao bưu kiện:</strong> Tới <strong>${escapeHtml(state.delivery.targetName)}</strong> (+${fmtVND(state.delivery.reward)})</span>`;
    qEl.classList.remove('hidden');
  } else {
    qEl.classList.add('hidden');
  }

  const wpEl = document.getElementById('hud-waypoint');
  if (state.waypoint) {
    const px = state.car.driving ? state.car.x : state.player.x;
    const pz = state.car.driving ? state.car.z : state.player.z;
    const dist = Math.round(Math.hypot(px - state.waypoint.x, pz - state.waypoint.z));
    document.getElementById('waypoint-text').innerHTML = `📍 <strong>${escapeHtml(state.waypoint.name)}</strong> • Còn ${dist}m`;
    wpEl.classList.remove('hidden');
  } else {
    wpEl.classList.add('hidden');
  }

  const bars = [
    ['health', '#ee6f65'],
    ['energy', '#f2c572'],
    ['hunger', '#eba058'],
    ['mood', '#5fd196'],
    ['hygiene', '#7cc4ec']
  ];
  for (const [k, col] of bars) {
    const v = Math.round(state.needs[k]);
    const el = document.getElementById('bar-' + k);
    el.style.width = v + '%';
    el.style.background = v < 22 ? '#f05454' : col;
    document.getElementById('val-' + k).textContent = v;
  }

  currentTarget = state.started && !modalOpen ? findNearestTarget() : null;
  const iCard = document.getElementById('interact-card');
  if (currentTarget) {
    document.getElementById('interact-key').textContent = currentTarget.key;
    document.getElementById('interact-text').textContent = currentTarget.label;
    document.getElementById('interact-sub').textContent = currentTarget.sub || '';
    iCard.classList.add('visible');
  } else {
    iCard.classList.remove('visible');
  }

  const cCluster = document.getElementById('car-cluster');
  cCluster.classList.toggle('visible', state.car.driving);
  if (state.car.driving) {
    document.getElementById('car-speed').textContent = Math.round(Math.abs(state.car.speed) * 3.6);
    const fuelPct = Math.round(state.car.fuel);
    document.getElementById('car-fuel').textContent = fuelPct + '%';
    document.getElementById('car-fuel-bar').style.width = fuelPct + '%';
  }

  const px = state.car.driving ? state.car.x : state.player.x;
  const pz = state.car.driving ? state.car.z : state.player.z;
  let zone = 'Đại Lộ Ven Hồ';
  let minD = 22;
  for (const p of PLACES) {
    const d = Math.hypot(px - p.x, pz - p.z);
    if (d < minD) {
      minD = d;
      zone = p.short;
    }
  }
  document.getElementById('hud-zone').textContent = zone;

  // Circular Radar Minimap
  const W = mmCanvas.width;
  const H = mmCanvas.height;
  mmCtx.clearRect(0, 0, W, H);
  mmCtx.fillStyle = '#1f3628';
  mmCtx.fillRect(0, 0, W, H);
  const toM = (wx, wz) => [W * 0.5 + (wx / 165) * W, H * 0.44 + (wz / 150) * H];
  // Lake
  mmCtx.fillStyle = '#144963';
  const [, lakeY] = toM(0, 21.5);
  mmCtx.fillRect(0, lakeY, W, H - lakeY);
  // Roads
  mmCtx.strokeStyle = 'rgba(130, 146, 164, 0.55)';
  mmCtx.lineWidth = 4;
  const [rx1, ry1] = toM(-62, -46);
  const [rx2, ry2] = toM(62, 12);
  mmCtx.strokeRect(rx1, ry1, rx2 - rx1, ry2 - ry1);
  const [cx0, cy0] = toM(0, -46);
  const [cx1, cy1] = toM(0, 12);
  mmCtx.beginPath();
  mmCtx.moveTo(cx0, cy0);
  mmCtx.lineTo(cx1, cy1);
  mmCtx.stroke();
  // Landmarks
  for (const p of PLACES) {
    const [mx, my] = toM(p.x, p.z);
    const isGoal = (state.waypoint && state.waypoint.id === p.id) || (state.delivery && state.delivery.targetId === p.id);
    mmCtx.fillStyle = p.color;
    mmCtx.beginPath();
    mmCtx.arc(mx, my, isGoal ? 5.2 : 3.2, 0, Math.PI * 2);
    mmCtx.fill();
  }
  // Car dot
  const [carX, carY] = toM(state.car.x, state.car.z);
  mmCtx.fillStyle = '#62edd6';
  mmCtx.fillRect(carX - 2.6, carY - 2.6, 5.2, 5.2);
  // Player FOV cone & white dot
  const [plX, plY] = toM(px, pz);
  mmCtx.fillStyle = 'rgba(242, 197, 114, 0.24)';
  mmCtx.beginPath();
  mmCtx.moveTo(plX, plY);
  const dirAngle = Math.atan2(-Math.cos(state.cam.yaw), -Math.sin(state.cam.yaw));
  mmCtx.arc(plX, plY, 20, dirAngle - 0.45, dirAngle + 0.45);
  mmCtx.closePath();
  mmCtx.fill();
  mmCtx.fillStyle = '#ffffff';
  mmCtx.beginPath();
  mmCtx.arc(plX, plY, 3.8, 0, Math.PI * 2);
  mmCtx.fill();
}

// --- MAIN ANIMATION LOOP ---
let lastTime = performance.now();
let elapsed = 0;

function tick(now) {
  if (engine.isSoftwareGPU) {
    setTimeout(() => requestAnimationFrame(tick), 55);
  } else {
    requestAnimationFrame(tick);
  }
  const dt = Math.min((now - lastTime) / 1000, 0.05);
  lastTime = now;
  elapsed += dt;

  const atmo = engine.computeAtmosphere(state.hour, state.weather);
  updateSimulation(dt, atmo);
  audio.update(dt, atmo.rainFactor, atmo.dayFactor, state.car.driving, state.car.speed);

  // Camera framing
  const cam = engine.camera;
  if (!state.started) {
    // Sweeping cinematic aerial drone orbit showing the mirror lake, sailboat, café, park & mountains
    const a = elapsed * 0.095 + 0.65;
    const focusX = -6;
    const focusZ = 8;
    cam.position.set(focusX + Math.sin(a) * 54, 15.5 + Math.sin(elapsed * 0.22) * 2.4, focusZ + Math.cos(a) * 50);
    cam.lookAt(focusX, 3.8, focusZ - 8);
  } else {
    const tx = state.car.driving ? state.car.x : state.player.x;
    const tz = state.car.driving ? state.car.z : state.player.z;
    const ty = state.car.driving ? state.car.y + 1.52 : state.player.y + 1.58;
    const sy = Math.sin(state.cam.yaw);
    const cy = Math.cos(state.cam.yaw);
    const sp = Math.sin(state.cam.pitch);
    const cp = Math.cos(state.cam.pitch);

    if (state.cam.firstPerson) {
      cam.position.set(tx, ty + (state.car.driving ? -0.1 : 0.08), tz);
      cam.lookAt(cam.position.x - sy * cp * 10, cam.position.y - sp * 10, cam.position.z - cy * cp * 10);
    } else {
      let dist = state.car.driving ? Math.max(state.cam.dist, 8.6) : state.cam.dist;
      for (let step = 1; step <= 8; step++) {
        const dTest = (dist * step) / 8;
        const cx = tx + sy * cp * dTest;
        const cz = tz + cy * cp * dTest;
        if (COLLIDERS.some((c) => Math.abs(cx - c.x) < c.hx + 0.3 && Math.abs(cz - c.z) < c.hz + 0.3)) {
          dist = Math.max(2.2, dTest - 0.85);
          break;
        }
      }
      const ex = tx + sy * cp * dist;
      const ez = tz + cy * cp * dist;
      const ey = Math.max(ty + sp * dist, getTerrainHeight(ex, ez) + 0.85);
      cam.position.set(ex, ey, ez);
      cam.lookAt(tx, ty, tz);
    }
  }

  // Keep directional shadow frustum centered near camera focus
  const sx = clamp(state.player.x, -42, 42);
  const sz = clamp(state.player.z, -38, 32);
  engine.sunLight.target.position.set(sx, 2, sz);
  engine.sunLight.position.add(engine.sunLight.target.position);

  engine.arch.updateArchitecture(elapsed, atmo.nightFactor);
  engine.nature.updateNature(elapsed, dt, cam.position, atmo);
  engine.beacon.update(elapsed);

  engine.render(dt);
  updateHUD(atmo);
}

requestAnimationFrame(tick);
