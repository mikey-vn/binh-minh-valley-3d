export const DAYS_VN = ['Thứ Hai', 'Thứ Ba', 'Thứ Tư', 'Thứ Năm', 'Thứ Sáu', 'Thứ Bảy', 'Chủ Nhật'];

export const ITEMS = {
  egg_bread:   { name: 'Trứng & Bánh mì',       price: 25000, desc: 'Nguyên liệu nấu bữa sáng nhanh tại nhà.' },
  beef_spice:  { name: 'Thịt bò & Gia vị Phở',  price: 65000, desc: 'Nguyên liệu nấu Phở bò đặc biệt bổ dưỡng.' },
  seed_tomato: { name: 'Hạt giống Cà chua',     price: 20000, desc: 'Trồng tại Vườn Cộng Đồng, chín sau 6 giờ.' },
  seed_greens: { name: 'Hạt giống Rau hữu cơ',  price: 15000, desc: 'Lớn nhanh trong 4 giờ, nấu canh hoặc bán.' },
  seed_sunflw: { name: 'Hạt giống Hướng dương', price: 30000, desc: 'Hoa nở rực rỡ, bán giá cao tại siêu thị.' },
  bait:        { name: 'Mồi câu cá ven hồ',     price: 12000, desc: 'Dùng để câu cá tại Bến Thuyền.' },
  tomato:      { name: 'Cà chua chín mọng',     sell: 60000,  desc: 'Nông sản sạch từ Vườn Cộng Đồng.' },
  greens:      { name: 'Rau xanh hữu cơ',       sell: 45000,  desc: 'Nấu canh tại nhà hoặc bán siêu thị.' },
  sunflower:   { name: 'Hoa hướng dương',       sell: 90000,  desc: 'Được yêu thích khắp Bình Minh Valley.' },
  fish_perch:  { name: 'Cá rô Hồ Bình Minh',    sell: 58000,  desc: 'Cá tươi vừa câu từ bến thuyền.' },
  fish_carp:   { name: 'Cá chép vàng',          sell: 98000,  desc: 'Cá béo ngọt, kho tộ cực ngon.' },
  fish_salmon: { name: 'Cá hồi thung lũng',     sell: 175000, desc: 'Đặc sản hiếm vùng hồ nước trong.' }
};

export const PLACES = [
  { id: 'home',   name: 'Biệt Thự Bình Minh',       short: 'Nhà riêng',     x: -28,   z: -4.2,  r: 5.5, hours: [0, 24],   color: '#f2c572' },
  { id: 'cafe',   name: 'Quán Café Hoàng Hôn',      short: 'Café Hoàng Hôn', x: -26,   z: 8.6,   r: 5.5, hours: [6.5, 22], color: '#e88b5a' },
  { id: 'market', name: 'Siêu Thị Minh Tâm',        short: 'Siêu Thị',      x: 26,    z: -2.0,  r: 5.8, hours: [7, 21.5], color: '#5fd196' },
  { id: 'office', name: 'Văn Phòng Bình Minh Studio', short: 'Studio',      x: 28,    z: -24.5, r: 6.2, hours: [8, 17.5], color: '#7cc4ec' },
  { id: 'farm',   name: 'Vườn Nông Trại Cộng Đồng', short: 'Nông Trại',     x: -29.5, z: -29.0, r: 7.5, hours: [0, 24],   color: '#9ad468' },
  { id: 'pier',   name: 'Bến Thuyền & Bãi Câu Cá',  short: 'Bến Thuyền',    x: -12,   z: 43.2,  r: 5.8, hours: [0, 24],   color: '#63d2d9' },
  { id: 'fuel',   name: 'Trạm Xăng Bình Minh',      short: 'Trạm Xăng',     x: 48,    z: 1.5,   r: 6.5, hours: [0, 24],   color: '#ee7562' },
  { id: 'park',   name: 'Công Viên Đài Phun Nước',  short: 'Công Viên',     x: 0,     z: -17.0, r: 8.8, hours: [0, 24],   color: '#e5a4c9' }
];

export const CAR_COLORS = [
  { hex: '#265c61', name: 'Xanh Đại Dương' },
  { hex: '#ece9e1', name: 'Trắng Ngọc Trai' },
  { hex: '#9e2a2b', name: 'Đỏ Ruby' },
  { hex: '#22262e', name: 'Đen Obsidian' },
  { hex: '#c8a45c', name: 'Vàng Champagne' },
  { hex: '#2c5439', name: 'Xanh Rừng Thông' }
];

export const SHIRT_COLORS = [
  { hex: '#ece6d8', name: 'Trắng Kem' },
  { hex: '#395b7a', name: 'Xanh Hải Quân' },
  { hex: '#b5563c', name: 'Đất Nung' },
  { hex: '#3b6e52', name: 'Xanh Lá Xô' },
  { hex: '#2a2d34', name: 'Đen Tối Giản' },
  { hex: '#d89c6a', name: 'Be Nắng Ấm' }
];

export function createInitialState() {
  return {
    started: false,
    quality: 'high',
    day: 1,
    hour: 8.25, // 08:15 sunlit morning
    timeSpeed: 1,
    weather: 'clear',
    weatherTimer: 6.5,
    money: 500000,
    lastBillDay: 1,
    totalEarned: 0,
    finesPaid: 0,
    homeTier: 1,
    carColor: '#265c61',
    shirtColor: '#ece6d8',
    needs: { health: 100, energy: 92, hunger: 86, mood: 88, hygiene: 95 },
    skills: { career: 1, careerXP: 0, cooking: 1, farming: 1, fishing: 1, fitness: 1 },
    inv: { egg_bread: 2, seed_tomato: 2, seed_greens: 2, bait: 4, greens: 1 },
    delivery: null,
    waypoint: null, // { id, name, x, z }
    player: { x: -23.5, y: 2.13, z: 17.6, rot: 1.05, speed: 0, walkPhase: 0 },
    car: { x: -15.0, y: 2.05, z: 10.6, rot: Math.PI * 0.5, speed: 0, steer: 0, fuel: 88, driving: false, headlights: false, offroadWarn: 0 },
    cam: { yaw: -0.92, pitch: 0.18, dist: 6.8, firstPerson: false, photoMode: false },
    user: null,
    lastSyncedAt: null
  };
}

export const fmtVND = (n) => Math.round(n).toLocaleString('vi-VN') + '₫';

export function fmtHour(h) {
  const norm = ((h % 24) + 24) % 24;
  const hh = Math.floor(norm);
  const mm = Math.floor((norm - hh) * 60);
  return String(hh).padStart(2, '0') + ':' + String(mm).padStart(2, '0');
}

export function isPlaceOpen(place, hour) {
  return hour >= place.hours[0] && hour < place.hours[1];
}
