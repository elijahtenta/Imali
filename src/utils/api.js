import Constants from 'expo-constants';
import { Platform } from 'react-native';

// Imali's thinking runs on the computer that serves this app, at the same address the app was
// loaded from, so nothing has to be typed on the phone.
function findBase() {
  if (Platform.OS === 'web') return '';
  const from = Constants.expoConfig?.hostUri ?? Constants.experienceUrl ?? Constants.linkingUri ?? '';
  const match = from.replace(/^[a-z+.-]+:\/\//i, '').match(/^([^/?#]+)/);
  if (!match) return null;
  // A tunnel address (away from the computer's Wi-Fi) is reached over https; a local one over http.
  const local = /^(\d{1,3}\.){3}\d{1,3}(:\d+)?$/.test(match[1]) || match[1].startsWith('localhost');
  return (local ? 'http://' : 'https://') + match[1];
}

const base = findBase();
const UNREACHABLE = 'Could not reach Imali on your computer. Check that the computer is on and the app is still running there.';

async function call(path, options) {
  if (base === null) return { ok: false, error: UNREACHABLE };
  try {
    const response = await fetch(base + path, options);
    return await response.json();
  } catch {
    return { ok: false, error: UNREACHABLE };
  }
}

export const getAdvice = () => call('/api/advice');
export const getPractice = () => call('/api/practice');
export const getStrategies = () => call('/api/strategies');
export const sayYes = (signalId) =>
  call('/api/practice', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ signalId }) });
