import { Stack } from 'expo-router/stack';

import { Imali } from '@/screens/imali';

export default function Home() {
  return (
    <>
      <Stack.Screen options={{ title: 'Imali' }} />
      <Imali />
    </>
  );
}
