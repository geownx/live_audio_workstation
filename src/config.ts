export interface FirebaseConfig { apiKey: string; authDomain: string; projectId: string; appId: string }

// Firebase 콘솔 > 프로젝트 설정 > 내 앱 에 나오는 값. 공개돼도 되는 값이고, 데이터는 firestore.rules가 지킨다.
// null이면 로그인 없이 이 기기에만 저장한다.
const live: FirebaseConfig | null = null

export const EMULATOR = import.meta.env.VITE_EMULATOR === '1'
export const firebaseConfig: FirebaseConfig | null = EMULATOR ? { apiKey: 'demo', authDomain: 'localhost', projectId: 'demo-law', appId: 'demo' } : live

/** PC 앱(X32 연결용) 내려받기 주소. 배포한 뒤에만 채운다. null이면 버튼을 숨긴다. */
export const DOWNLOADS: string | null = import.meta.env.VITE_DOWNLOADS || null
