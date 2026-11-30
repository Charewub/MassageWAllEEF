import {collection, doc, getDocFromServer, onSnapshot, orderBy, query, runTransaction, serverTimestamp} from 'https://www.gstatic.com/firebasejs/12.7.0/firebase-firestore.js';
import {connect} from './firebase.js';

const byId = id => document.getElementById(id);
const status = byId('status');
const cardList = byId('cards');
const random = byId('random');
const dialog = byId('letter-dialog');
const cards = new Map();
const openedHere = new Set();

function presentLetter(message, author) {
  byId('letter-message').textContent = message;
  byId('letter-author').textContent = author;
  dialog.showModal();
  dialog.querySelector('.letter-sheet').scrollTop = 0;
}

dialog.addEventListener('click', event => {
  if (event.target === dialog) dialog.close();
});
let busy = false;

function updateRandom() {
  random.disabled = busy || cards.size === 0;
}

function removeCard(id) {
  cards.get(id)?.remove();
  cards.delete(id);
}

function renderCard(id, openCard) {
  const card = document.createElement('article');
  const seal = document.createElement('span');
  seal.textContent = '✉';
  seal.className = 'card-envelope';
  seal.setAttribute('aria-hidden', 'true');
  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = 'เปิดการ์ด';
  button.onclick = () => openCard([id], false);
  card.append(seal, button);
  return card;
}

try {
  const {db} = connect();

  async function openCard(candidates, isRandom) {
    if (busy || dialog.open) return;
    busy = true;
    updateRandom();
    let selected;
    try {
      while (candidates.length && !selected) {
        const index = isRandom ? Math.floor(Math.random() * candidates.length) : 0;
        const [id] = candidates.splice(index, 1);
        const message = await runTransaction(db, async transaction => {
          const ref = doc(db, 'cards', id);
          const snapshot = await transaction.get(ref);
          if (!snapshot.exists() || snapshot.data().revealedAt !== null) return null;
          transaction.update(ref, {revealedAt: serverTimestamp()});
          return snapshot.data().message;
        });
        if (message !== null) {
          selected = {id, message};
          openedHere.add(id);
        }
        removeCard(id);
      }
      if (!selected) {
        status.textContent = cards.size ? 'การ์ดใบนี้ถูกเปิดแล้ว' : 'เปิดครบทุกการ์ดแล้ว';
        return;
      }
      const sender = await getDocFromServer(doc(db, 'senders', selected.id));
      if (!sender.exists()) throw Error('Missing sender');
      presentLetter(selected.message, 'จาก ' + sender.data().name);
      status.textContent = cards.size ? '' : 'เปิดครบทุกการ์ดแล้ว';
    } catch (error) {
      console.error(error);
      status.textContent = selected
        ? 'บันทึกการเปิดแล้ว แต่โหลดชื่อผู้ส่งไม่สำเร็จ'
        : 'เปิดการ์ดไม่สำเร็จ กรุณาลองอีกครั้ง';
    } finally {
      busy = false;
      updateRandom();
    }
  }

  random.onclick = () => openCard([...cards.keys()], true);

  status.textContent = 'กำลังโหลดข้อความ…';
  onSnapshot(query(collection(db, 'cards'), orderBy('createdAt', 'desc')), snapshot => {
    const unopened = snapshot.docs.filter(card =>
      card.data({serverTimestamps: 'estimate'}).revealedAt === null && !openedHere.has(card.id)
    );
    const visible = new Set(unopened.map(card => card.id));
    for (const id of cards.keys()) {
      if (!visible.has(id)) removeCard(id);
    }
    unopened.forEach(({id}, index) => {
      const card = cards.get(id) ?? renderCard(id, openCard);
      cards.set(id, card);
      if (cardList.children[index] !== card) {
        cardList.insertBefore(card, cardList.children[index] ?? null);
      }
    });
    updateRandom();
    if (!busy) {
      status.textContent = unopened.length ? '' : (snapshot.empty ? 'ยังไม่มีข้อความ' : 'เปิดครบทุกการ์ดแล้ว');
    }
  }, error => {
    console.error(error);
    status.textContent = 'โหลดข้อความไม่สำเร็จ กรุณาตรวจสอบสิทธิ์ Firestore';
  });
} catch (error) {
  status.textContent = error.message;
}
