import {initializeApp} from 'https://www.gstatic.com/firebasejs/12.7.0/firebase-app.js';
import {getFirestore} from 'https://www.gstatic.com/firebasejs/12.7.0/firebase-firestore.js';
import {firebaseConfig} from './firebase-config.js';

export function connect() {
  if (!firebaseConfig.apiKey || !firebaseConfig.projectId || !firebaseConfig.authDomain || !firebaseConfig.appId) {
    throw Error('กรุณาตั้งค่า Firebase ในไฟล์ firebase-config.js');
  }
  const app = initializeApp(firebaseConfig);
  return {app, db: getFirestore(app)};
}
