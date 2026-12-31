import { initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signOut,
  onAuthStateChanged
} from 'firebase/auth';
import {
  getFirestore,
  doc,
  getDoc,
  setDoc,
  collection,
  addDoc,
  deleteDoc,
  getDocs,
  query,
  orderBy,
  limit
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';

const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);

export const OperationType = {
  CREATE: 'create',
  UPDATE: 'update',
  DELETE: 'delete',
  LIST: 'list',
  GET: 'get',
  WRITE: 'write'
};

export function handleFirestoreError(error, operationType, path) {
  const u = auth.currentUser;
  const errInfo = {
    error: error instanceof Error ? error.message : String(error),
    operationType,
    path,
    authInfo: {
      userId: u?.uid || null,
      email: u?.email || null,
      emailVerified: u?.emailVerified ?? null,
      isAnonymous: u?.isAnonymous ?? null,
      tenantId: u?.tenantId || null,
      providerInfo:
        u?.providerData?.map((p) => ({
          providerId: p.providerId,
          email: p.email
        })) || []
    }
  };
  console.error('Firestore Error:', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export function getStandaloneUrl() {
  const u = new URL(window.location.href);
  if (u.hostname === '127.0.0.1') u.hostname = 'localhost';
  return u.toString();
}

export function isEmbeddedFrame() {
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

export async function signInWithGoogle() {
  const standaloneUrl = new URL(window.location.href);
  if (standaloneUrl.hostname === '127.0.0.1') {
    standaloneUrl.hostname = 'localhost';
    window.location.replace(standaloneUrl.toString());
    return null;
  }
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  try {
    const cred = await signInWithPopup(auth, provider);
    return cred.user;
  } catch (err) {
    const code = err?.code || '';
    if (
      code === 'auth/popup-blocked' ||
      code === 'auth/popup-closed-by-user' ||
      code === 'auth/cancelled-popup-request' ||
      code === 'auth/unauthorized-domain'
    ) {
      const wrapped = new Error(code);
      wrapped.needsBrowserOpen = true;
      wrapped.standaloneUrl = getStandaloneUrl();
      throw wrapped;
    }
    throw err;
  }
}

export async function signOutUser() {
  await signOut(auth);
}

export function watchAuth(callback) {
  return onAuthStateChanged(auth, callback);
}

export async function loadPlayerSave(uid) {
  const path = `playerSaves/${uid}`;
  try {
    const snap = await getDoc(doc(db, 'playerSaves', uid));
    return snap.exists() ? snap.data() : null;
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }
}

export async function savePlayerProgress(stateSnapshot) {
  let user = auth.currentUser;
  if (!user) {
    user = await signInWithGoogle();
    if (!user) return null;
  }
  const uid = user.uid;
  const nowIso = new Date().toISOString();
  const displayName = (String(user.displayName || '').trim() || 'Cư Dân Bình Minh').slice(0, 60);
  const allowedWeather = ['clear', 'cloudy', 'rain', 'mist'];
  const weather = allowedWeather.includes(stateSnapshot.weather) ? stateSnapshot.weather : 'clear';
  const hexOk = (v, fb) => (/^#[0-9a-fA-F]{6}$/.test(String(v || '')) ? String(v) : fb);
  const carColor = hexOk(stateSnapshot.carColor, '#265c61');
  const shirtColor = hexOk(stateSnapshot.shirtColor, '#ece6d8');
  const money = Math.max(-10000000, Math.min(10000000000, Math.round(stateSnapshot.money || 0)));
  const totalEarned = Math.max(0, Math.min(10000000000, Math.round(stateSnapshot.totalEarned || 0)));
  const day = Math.max(1, Math.min(100000, Math.floor(stateSnapshot.day || 1)));
  const hour = Math.max(0, Math.min(24, Number((stateSnapshot.hour || 0).toFixed(3))));
  const homeTier = Math.min(3, Math.max(1, Math.floor(stateSnapshot.homeTier || 1)));

  const savePayload = {
    ownerId: uid,
    displayName,
    day,
    hour,
    weather,
    money,
    totalEarned,
    homeTier,
    carColor,
    shirtColor,
    stateJson: JSON.stringify(stateSnapshot.fullState || {}).slice(0, 15800),
    updatedAt: nowIso
  };

  const homeBonus = (homeTier - 1) * 1500000;
  const residentPayload = {
    ownerId: uid,
    displayName,
    careerLevel: Math.min(99, Math.max(1, Math.floor(stateSnapshot.careerLevel || 1))),
    netWorth: Math.max(0, Math.min(10000000000, Math.round(money + homeBonus))),
    day,
    homeTier,
    carColor,
    updatedAt: nowIso
  };

  try {
    await setDoc(doc(db, 'playerSaves', uid), savePayload);
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `playerSaves/${uid}`);
  }

  try {
    await setDoc(doc(db, 'residents', uid), residentPayload);
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `residents/${uid}`);
  }

  return { savePayload, residentPayload };
}

export async function fetchLeaderboard(maxCount = 20) {
  const path = 'residents';
  try {
    const q = query(collection(db, 'residents'), orderBy('netWorth', 'desc'), limit(maxCount));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function fetchGuestbook(maxCount = 25) {
  const path = 'guestbook';
  try {
    const q = query(collection(db, 'guestbook'), orderBy('createdAt', 'desc'), limit(maxCount));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function postGuestbookMessage({ message, mood, day }) {
  let user = auth.currentUser;
  if (!user) {
    user = await signInWithGoogle();
    if (!user) return null;
  }
  const cleanMsg = String(message || '').trim().slice(0, 240);
  if (!cleanMsg) throw new Error('Vui lòng nhập lời nhắn trước khi gửi.');

  const allowedMoods = ['tuyet_voi', 'thu_thai', 'cham_chi', 'lang_man'];
  const cleanMood = allowedMoods.includes(mood) ? mood : 'thu_thai';

  const entry = {
    ownerId: user.uid,
    authorName: (user.displayName || 'Cư Dân Bình Minh').slice(0, 60),
    message: cleanMsg,
    mood: cleanMood,
    day: Math.max(1, Math.floor(day || 1)),
    createdAt: new Date().toISOString()
  };

  try {
    const ref = await addDoc(collection(db, 'guestbook'), entry);
    return { id: ref.id, ...entry };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, 'guestbook');
  }
}

export async function deleteGuestbookMessage(entryId) {
  if (!auth.currentUser) throw new Error('Bạn cần đăng nhập để xóa lời nhắn.');
  try {
    await deleteDoc(doc(db, 'guestbook', entryId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `guestbook/${entryId}`);
  }
}
