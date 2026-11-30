import {collection, doc, serverTimestamp, writeBatch} from 'https://www.gstatic.com/firebasejs/12.7.0/firebase-firestore.js';
import {connect} from './firebase.js';

const form = document.querySelector('#entry');
const button = form.querySelector('button');
const status = document.querySelector('#status');

try {
  const {db} = connect();
  status.textContent = '';
  button.disabled = false;
  form.onsubmit = async event => {
    event.preventDefault();
    const fields = new FormData(form);
    const name = fields.get('name').trim();
    const message = fields.get('message').trim();
    if (!name || !message) {
      status.textContent = 'กรุณากรอกชื่อและข้อความ';
      return;
    }
    button.disabled = true;
    status.textContent = 'กำลังบันทึก…';
    try {
      const card = doc(collection(db, 'cards'));
      const batch = writeBatch(db);
      batch.set(card, {message, createdAt: serverTimestamp(), revealedAt: null});
      batch.set(doc(db, 'senders', card.id), {name});
      await batch.commit();
      form.reset();
      status.textContent = 'บันทึกข้อความแล้ว ขอบคุณที่ร่วมกิจกรรมครับ';
    } catch (error) {
      console.error(error);
      status.textContent = 'บันทึกไม่สำเร็จ กรุณาลองอีกครั้ง';
    } finally {
      button.disabled = false;
    }
  };
} catch (error) {
  status.textContent = error.message;
}
