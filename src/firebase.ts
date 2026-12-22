import { initializeApp } from 'firebase/app';
import { getFirestore } from 'firebase/firestore';
import { getDatabase } from 'firebase/database';

const firebaseConfig = {
  // ... config kamu yang sudah ada ...
};

export const app = initializeApp(firebaseConfig);
export const db = getFirestore(app);
export const rtdb = getDatabase(
  app,
  'https://eiger-tac-sto-default-rtdb.asia-southeast1.firebasedatabase.app'
);
