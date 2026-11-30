import {getAuth, GoogleAuthProvider, onAuthStateChanged, signInWithPopup, signOut} from 'https://www.gstatic.com/firebasejs/12.7.0/firebase-auth.js';
import {collection, doc, getDocFromServer, onSnapshot, orderBy, query, runTransaction, serverTimestamp} from 'https://www.gstatic.com/firebasejs/12.7.0/firebase-firestore.js';
import {connect} from './firebase.js';

const byId = id => document.getElementById(id);
const status = byId('status');
const cardList = byId('cards');
const random = byId('random');
const login = byId('login');
const cards = new Map();
const views = new Map();
let busy = false;
let unsubscribe = () => {};
let session = 0;

function updateRandom() {
  random.disabled = busy || !Array.from(cards.values()).some(card => card.revealedAt === null && !card.openedHere);
}

function renderCard(id, openCard) {
  const card = document.createElement('article');
  const copy = document.createElement('p');
  const author = document.createElement('small');
  const button = document.createElement('button');
  const closed = document.createElement('span');
  closed.textContent = '✉';
  closed.className = 'card-envelope';
  closed.setAttribute('aria-hidden', 'true');
  copy.hidden = true;
  author.hidden = true;
  button.textContent = 'เปิดการ์ด';
  button.setAttribute('aria-expanded', 'false');
  button.onclick = () => {
    if (busy) return;
    if (copy.hidden) {
      openCard([id], false);
      return;
    }
    copy.hidden = true;
    author.hidden = true;
    copy.textContent = '';
    author.textContent = '';
    closed.hidden = false;
    button.textContent = 'เปิดการ์ด';
    button.setAttribute('aria-expanded', 'false');
    card.classList.remove('selected', 'turn');
  };
  card.append(closed, copy, author, button);
  return {card, copy, author, closed, button};
}

try {
  const {app, db} = connect();
  const auth = getAuth(app);
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({prompt: 'select_account'});

  async function openCard(candidates, isRandom) {
    if (busy) return;
    const activeSession = session;
    busy = true;
    updateRandom();
    try {
      let selected;
      while (candidates.length && !selected && activeSession === session) {
        const index = isRandom ? Math.floor(Math.random() * candidates.length) : 0;
        const [id] = candidates.splice(index, 1);
        const ref = doc(db, 'cards', id);
        const available = await runTransaction(db, async transaction => {
          const snapshot = await transaction.get(ref);
          if (!snapshot.exists()) return false;
          const revealed = snapshot.data().revealedAt !== null;
          if (revealed) return !isRandom;
          transaction.update(ref, {revealedAt: serverTimestamp()});
          return true;
        });
        if (activeSession !== session) return;
        if (cards.has(id)) cards.get(id).openedHere = true;
        if (available) selected = id;
      }
      if (activeSession !== session) return;
      if (!selected) {
        status.textContent = 'ไม่มีการ์ดที่ยังไม่เปิด';
        return;
      }
      const sender = await getDocFromServer(doc(db, 'senders', selected));
      if (activeSession !== session) return;
      if (!sender.exists()) throw Error('Missing sender');
      const {card, copy, author, closed, button} = views.get(selected);
      cardList.querySelector('.selected')?.classList.remove('selected');
      card.classList.remove('turn');
      void card.offsetWidth;
      copy.textContent = cards.get(selected).message;
      author.textContent = 'จาก ' + sender.data().name;
      closed.hidden = true;
      copy.hidden = false;
      author.hidden = false;
      button.textContent = 'ปิดการ์ด';
      button.setAttribute('aria-expanded', 'true');
      card.classList.add('selected', 'turn');
      if (isRandom) card.scrollIntoView({block: 'nearest'});
      status.textContent = 'เปิดการ์ดแล้ว';
    } catch (error) {
      console.error(error);
      if (activeSession === session) status.textContent = 'เปิดการ์ดไม่สำเร็จ กรุณาลองอีกครั้ง';
    } finally {
      if (activeSession === session) {
        busy = false;
        updateRandom();
      }
    }
  }

  login.onclick = async () => {
    login.disabled = true;
    try {
      await signInWithPopup(auth, provider);
    } catch (error) {
      console.error(error);
      status.textContent = 'เข้าสู่ระบบไม่สำเร็จ กรุณาตรวจสอบบัญชีและโดเมน';
      login.disabled = false;
    }
  };
  byId('logout').onclick = () => signOut(auth).catch(error => {
    console.error(error);
    status.textContent = 'ออกจากระบบไม่สำเร็จ';
  });
  random.onclick = () => openCard(Array.from(cards)
    .filter(([, row]) => row.revealedAt === null && !row.openedHere)
    .map(([id]) => id), true);

  onAuthStateChanged(auth, async user => {
    const activeSession = ++session;
    unsubscribe();
    cards.clear();
    views.clear();
    cardList.replaceChildren();
    busy = false;
    updateRandom();
    byId('dashboard').hidden = true;
    byId('access').hidden = false;
    login.disabled = !!user;
    status.textContent = user ? 'กำลังตรวจสอบสิทธิ์…' : '';
    if (!user) return;
    try {
      const grant = await getDocFromServer(doc(db, 'wallAdmins', user.uid));
      if (activeSession !== session) return;
      if (!grant.exists()) {
        await signOut(auth);
        if (activeSession === session || !auth.currentUser) status.textContent = 'บัญชีนี้ยังไม่ได้รับสิทธิ์ผู้จัดกิจกรรม';
        return;
      }
      byId('access').hidden = true;
      byId('dashboard').hidden = false;
      status.textContent = 'กำลังโหลดข้อความ…';
      unsubscribe = onSnapshot(query(collection(db, 'cards'), orderBy('createdAt', 'desc')), snapshot => {
        if (activeSession !== session) return;
        for (const change of snapshot.docChanges()) {
          const {id} = change.doc;
          if (change.type === 'removed') {
            views.get(id)?.card.remove();
            views.delete(id);
            cards.delete(id);
            continue;
          }
          const row = change.doc.data();
          cards.set(id, {...row, openedHere: cards.get(id)?.openedHere || row.revealedAt !== null});
          if (!views.has(id)) {
            const view = renderCard(id, openCard);
            views.set(id, view);
            cardList.insertBefore(view.card, cardList.children[change.newIndex] ?? null);
          }
        }
        updateRandom();
        if (!snapshot.size) status.textContent = 'ยังไม่มีข้อความ';
        else if (['กำลังโหลดข้อความ…', 'ยังไม่มีข้อความ'].includes(status.textContent)) status.textContent = '';
      }, error => {
        console.error(error);
        status.textContent = 'โหลดข้อความไม่สำเร็จ กรุณาตรวจสอบสิทธิ์ Firestore';
      });
    } catch (error) {
      console.error(error);
      if (activeSession !== session) return;
      try { await signOut(auth); } catch (failure) { console.error(failure); }
      status.textContent = 'ตรวจสอบสิทธิ์ไม่สำเร็จ';
      login.disabled = false;
    }
  });
} catch (error) {
  status.textContent = error.message;
}
